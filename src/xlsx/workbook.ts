import { posix } from 'node:path'
import { readXml } from './xml'
import { ZipArchive } from './zip'

export interface Workbook {
  sheets: { name: string; path: string }[]
  sharedStringsPath?: string
}

interface Relationship {
  id: string
  /** Last part of the type: `worksheet`, `sharedStrings`... */
  type: string
  path: string
}

async function readRelationships(zip: ZipArchive, partPath: string): Promise<Relationship[]> {
  const folder = posix.dirname(partPath)
  const relsPath = posix.join(folder, '_rels', `${posix.basename(partPath)}.rels`)
  const relationships: Relationship[] = []
  await readXml(await zip.read(relsPath), {
    open(name, { Id, Type, Target, TargetMode }) {
      if (name !== 'Relationship' || !Type || !Target || TargetMode === 'External') return
      relationships.push({
        id: Id,
        type: posix.basename(Type),
        path: Target.startsWith('/') ? Target.slice(1) : posix.join(folder, Target),
      })
    },
  })
  return relationships
}

export async function readWorkbook(zip: ZipArchive): Promise<Workbook> {
  const root = await readRelationships(zip, '')
  const workbookPath = root.find(({ type }) => type === 'officeDocument')?.path ?? 'xl/workbook.xml'
  const relationships = await readRelationships(zip, workbookPath)

  const sheets: Workbook['sheets'] = []
  await readXml(await zip.read(workbookPath), {
    open(name, attributes) {
      if (name !== 'sheet') return
      const idKey = Object.keys(attributes).find((key) => key.endsWith(':id'))
      const target = relationships.find(({ id }) => idKey && id === attributes[idKey])
      // Chart sheets have no rows
      if (target?.type === 'worksheet') sheets.push({ name: attributes.name, path: target.path })
    },
  })
  return {
    sheets,
    sharedStringsPath: relationships.find(({ type }) => type === 'sharedStrings')?.path,
  }
}
