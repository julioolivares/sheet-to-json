import { posix } from 'node:path'
import { readXml } from './xml'
import type { ZipArchive } from './zip'

interface WorkbookSheet {
  name: string
  partPath: string
}

interface Workbook {
  sheets: WorkbookSheet[]
  sharedStringsPartPath?: string
}

/** A link from one part of the .xlsx to another. */
interface Relationship {
  id: string
  /** Last part of the type: `worksheet`, `sharedStrings`... */
  type: string
  targetPartPath: string
}

/** The source of the relationships of the whole file, which belong to no part. */
const PACKAGE_ROOT = ''
const DEFAULT_WORKBOOK_PART_PATH = 'xl/workbook.xml'

async function readRelationships(zip: ZipArchive, sourcePartPath: string): Promise<Relationship[]> {
  const folder = posix.dirname(sourcePartPath)
  const relationshipsPartPath = posix.join(
    folder,
    '_rels',
    `${posix.basename(sourcePartPath)}.rels`
  )
  const relationships: Relationship[] = []
  await readXml(await zip.openPart(relationshipsPartPath), {
    onOpenTag(name, { Id, Type, Target, TargetMode }) {
      if (name !== 'Relationship' || !Type || !Target || TargetMode === 'External') return
      relationships.push({
        id: Id,
        type: posix.basename(Type),
        targetPartPath: Target.startsWith('/') ? Target.slice(1) : posix.join(folder, Target),
      })
    },
  })
  return relationships
}

async function readWorkbook(zip: ZipArchive): Promise<Workbook> {
  const packageRelationships = await readRelationships(zip, PACKAGE_ROOT)
  const workbookPartPath =
    packageRelationships.find(({ type }) => type === 'officeDocument')?.targetPartPath ??
    DEFAULT_WORKBOOK_PART_PATH
  const relationships = await readRelationships(zip, workbookPartPath)

  const sheets: WorkbookSheet[] = []
  await readXml(await zip.openPart(workbookPartPath), {
    onOpenTag(tagName, attributes) {
      if (tagName !== 'sheet') return
      // It is usually `r:id`, but each file chooses the prefix
      const idKey = Object.keys(attributes).find((key) => key.endsWith(':id'))
      const target = relationships.find(({ id }) => idKey && id === attributes[idKey])
      // Chart sheets have no rows
      if (target?.type === 'worksheet') {
        sheets.push({ name: attributes.name, partPath: target.targetPartPath })
      }
    },
  })
  return {
    sheets,
    sharedStringsPartPath: relationships.find(({ type }) => type === 'sharedStrings')
      ?.targetPartPath,
  }
}

/* node:coverage disable */
export { readWorkbook }
