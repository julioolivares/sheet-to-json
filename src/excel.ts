import { open } from 'node:fs/promises'
import type { Worksheet } from './worksheet.interface'
import { readXls } from './xls'
import { readXlsx } from './xlsx'

/** The first bytes of the container of the .xls files, and also of the .xlsx files with a password. */
const COMPOUND_FILE_SIGNATURE = Buffer.from('d0cf11e0a1b11ae1', 'hex')

async function isCompoundFile(filePath: string): Promise<boolean> {
  const file = await open(filePath, 'r')
  try {
    const { buffer } = await file.read(Buffer.alloc(COMPOUND_FILE_SIGNATURE.length))
    return buffer.equals(COMPOUND_FILE_SIGNATURE)
  } finally {
    await file.close()
  }
}

/**
 * Yields the worksheets of an Excel file, or only the one called `sheetName`. The content tells whether it is an .xlsx
 * or an .xls, not the extension.
 */
async function* readExcelFile(filePath: string, sheetName?: string): AsyncGenerator<Worksheet> {
  const readWorksheets = (await isCompoundFile(filePath)) ? readXls : readXlsx
  yield* readWorksheets(filePath, sheetName)
}

export { readExcelFile }
