import type { Worksheet } from '../worksheet.interface'
import { readSharedStrings } from './sharedStrings'
import { readWorkbook } from './workbook'
import { readWorksheet } from './worksheet'
import { ZipArchive } from './zip'

/**
 * Yields the worksheets of an .xlsx in the order of the workbook, or only the one called `sheetName`. The rows of each
 * one are read from the file as they are consumed, and without temporary files.
 */
async function* readXlsx(filePath: string, sheetName?: string): AsyncGenerator<Worksheet> {
  const zip = await ZipArchive.open(filePath)
  try {
    const { sheets, sharedStringsPartPath } = await readWorkbook(zip)
    const selectedSheets = sheets.filter(({ name }) => !sheetName || name === sheetName)
    if (selectedSheets.length === 0) return

    // Some files link to this part without having it, which is only an error if a cell uses it
    const sharedStrings =
      sharedStringsPartPath && zip.hasPart(sharedStringsPartPath)
        ? await readSharedStrings(await zip.openPart(sharedStringsPartPath))
        : undefined

    for (const { name, partPath } of selectedSheets) {
      yield { name, rows: readWorksheet(await zip.openPart(partPath), sharedStrings) }
    }
  } finally {
    zip.close()
  }
}

export { readXlsx }
