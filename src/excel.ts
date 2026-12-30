import { open } from 'node:fs/promises'
import { Worksheet } from './worksheet.interface'
import { readXlsx } from './xlsx'

/** The first bytes of the container of the .xls files, and also of the .xlsx files with a password. */
const COMPOUND_FILE = Buffer.from('d0cf11e0a1b11ae1', 'hex')

async function isCompoundFile(path: string): Promise<boolean> {
  const file = await open(path, 'r')
  try {
    const { buffer } = await file.read(Buffer.alloc(COMPOUND_FILE.length))
    return buffer.equals(COMPOUND_FILE)
  } finally {
    await file.close()
  }
}

/**
 * Yields the worksheets of an Excel file, .xlsx or .xls. The content tells which one it is, not the extension.
 * @param {string} path - The path to the file.
 * @param {string} [sheetName] - Read only the sheet with this name.
 */
export async function* readExcelFile(path: string, sheetName?: string): AsyncGenerator<Worksheet> {
  if (await isCompoundFile(path)) {
    // Only who reads .xls files loads this module and its library
    const { readXls } = await import('./xls')
    yield* readXls(path, sheetName)
  } else {
    yield* readXlsx(path, sheetName)
  }
}
