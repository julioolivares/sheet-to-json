import { open } from 'node:fs/promises'
import type { Worksheet } from './worksheet.interface'
import { readXls } from './xls'
import { readXlsx } from './xlsx'

/** The first bytes of the container of the .xls files, and also of the .xlsx files with a password. */
const COMPOUND_FILE_SIGNATURE = Buffer.from('d0cf11e0a1b11ae1', 'hex')
/** The first bytes of the .xlsx files, which are a ZIP. */
const ZIP_FILE_SIGNATURE = Buffer.from('504b0304', 'hex')

const startsWith = (content: Buffer, signature: Buffer): boolean =>
  content.subarray(0, signature.length).equals(signature)

const isCompoundFile = (start: Buffer): boolean => startsWith(start, COMPOUND_FILE_SIGNATURE)

const isZipFile = (start: Buffer): boolean => startsWith(start, ZIP_FILE_SIGNATURE)

async function readStart(filePath: string): Promise<Buffer> {
  const file = await open(filePath, 'r')
  try {
    const { buffer } = await file.read(Buffer.alloc(COMPOUND_FILE_SIGNATURE.length))
    return buffer
  } finally {
    await file.close()
  }
}

/**
 * Yields the worksheets of an Excel file, or only the one called `sheetName`. The content tells whether it is an .xlsx
 * or an .xls, not the extension.
 */
async function* readExcelFile(filePath: string, sheetName?: string): AsyncGenerator<Worksheet> {
  const readWorksheets = isCompoundFile(await readStart(filePath)) ? readXls : readXlsx
  yield* readWorksheets(filePath, sheetName)
}

/* node:coverage disable */
export { isCompoundFile, isZipFile, readExcelFile }
