import { Worksheet } from '../worksheet.interface'
import { SharedStrings } from './sharedStrings'
import { readWorkbook } from './workbook'
import { readWorksheet } from './worksheet'
import { ZipArchive } from './zip'

/**
 * Yields the worksheets of an .xlsx in the order of the workbook. The rows of each one are read from the file as they
 * are consumed, and without temporary files.
 * @param {string} path - The path to the file.
 * @param {string} [sheetName] - Read only the sheet with this name.
 */
export async function* readXlsx(path: string, sheetName?: string): AsyncGenerator<Worksheet> {
  const zip = await ZipArchive.open(path)
  try {
    const { sheets, sharedStringsPath } = await readWorkbook(zip)
    const selected = sheets.filter(({ name }) => !sheetName || name === sheetName)
    if (selected.length === 0) return

    const sharedStrings =
      sharedStringsPath && zip.has(sharedStringsPath)
        ? await SharedStrings.read(await zip.read(sharedStringsPath))
        : undefined

    for (const sheet of selected) {
      yield { name: sheet.name, rows: readWorksheet(await zip.read(sheet.path), sharedStrings) }
    }
  } finally {
    zip.close()
  }
}
