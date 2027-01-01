import { readSharedStrings } from './sharedStrings'
import { readWorkbook } from './workbook'
import { readWorksheet } from './worksheet'
import { ZipArchive, type ZipFileInput } from './zip'
import type { Worksheet } from '../worksheet.interface'

/**
 * Yields the worksheets of an .xlsx in the order of the workbook, or only the one called `sheetName`. The rows of each
 * one are read from the file as they are consumed.
 */
async function* readXlsx(file: ZipFileInput, sheetName?: string): AsyncGenerator<Worksheet> {
  const zip = await ZipArchive.open(file)
  try {
    const { sheets, sharedStringsPartPath } = await readWorkbook(zip)
    const selectedSheets = sheets.filter(({ name }) => !sheetName || name === sheetName)
    if (selectedSheets.length === 0) return

    // Some files link to this part without having it, which is only an error if a cell uses it
    const sharedStrings =
      sharedStringsPartPath && zip.hasPart(sharedStringsPartPath)
        ? await readSharedStrings(await zip.openPart(sharedStringsPartPath))
        : undefined

    const sheetNames = selectedSheets.map(({ name }) => name)
    for (const { name, partPath } of selectedSheets) {
      yield { name, sheetNames, rows: readWorksheet(await zip.openPart(partPath), sharedStrings) }
    }
  } finally {
    zip.close()
  }
}

/* node:coverage disable */
export { readXlsx }
