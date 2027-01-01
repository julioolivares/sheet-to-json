import { readFile } from 'node:fs/promises'
import type { CellObject, WorkBook, WorkSheet } from '@e965/xlsx'
import type { CellValue } from './cell.interface'
import { selectSheets } from './sheetOptions'
import type { Worksheet, WorksheetRow } from './worksheet.interface'

/** How many rows are emitted before the timers and the I/O of the program get their turn. */
const ROWS_PER_GROUP = 500

/** The text that Excel shows for each error code of the file. */
const ERROR_TEXTS: Record<number, string> = {
  0x00: '#NULL!',
  0x07: '#DIV/0!',
  0x0f: '#VALUE!',
  0x17: '#REF!',
  0x1d: '#NAME?',
  0x24: '#NUM!',
  0x2a: '#N/A',
}

/** The library leaves holes in the place of the cells and rows that the file does not have. */
type SparseCells = (CellObject | undefined)[]

interface XlsSheet {
  name: string
  /** A damaged file can name a sheet that it does not have. */
  content?: WorkSheet
}

async function loadWorkbook(file: string | Buffer): Promise<WorkBook> {
  // Imported here so that only the programs that read .xls files load the library
  const { read, set_cptable } = await import('@e965/xlsx')
  // The files of Excel 95 and older have their texts in the encoding of each country
  set_cptable(await import('@e965/xlsx/dist/cpexcel'))

  const content = typeof file === 'string' ? await readFile(file) : file
  try {
    return read(content, { dense: true, cellHTML: false, cellText: false })
  } catch (error) {
    const reason = error instanceof Error ? error.message : error
    throw new Error(`The Excel file is damaged or has a password: ${reason}`, { cause: error })
  }
}

function toCellValue({ t: type, v: value, f: formula }: CellObject): CellValue | undefined {
  // The dates are numbers too: the library only gives `Date` objects with its option `cellDates`
  const result =
    type === 'e'
      ? { error: ERROR_TEXTS[value as number] ?? '#ERROR!' }
      : (value as string | number | boolean | undefined)
  if (formula !== undefined) return result === undefined ? { formula } : { formula, result }
  return result === '' ? undefined : result
}

function toRowValues(cells: SparseCells): CellValue[] {
  const values: CellValue[] = []
  cells.forEach((cell, columnIndex) => {
    const value = cell && toCellValue(cell)
    if (value !== undefined) values[columnIndex] = value
  })
  return values
}

async function* readRows({ name, content }: XlsSheet): AsyncGenerator<WorksheetRow[]> {
  if (!content) throw new Error(`The Excel file is damaged: the sheet "${name}" has no content`)

  // The option `dense` always gives this property
  const sheetCells = content['!data'] as (SparseCells | undefined)[]
  for (let start = 0; start < sheetCells.length; start += ROWS_PER_GROUP) {
    const end = Math.min(start + ROWS_PER_GROUP, sheetCells.length)
    const rows: WorksheetRow[] = []
    for (let rowIndex = start; rowIndex < end; rowIndex++) {
      const rowCells = sheetCells[rowIndex]
      if (rowCells) rows.push({ rowNumber: rowIndex + 1, values: toRowValues(rowCells) })
    }
    yield rows
    // The whole file is in memory, so nothing else here gives a turn to the event loop
    await new Promise((resolve) => setImmediate(resolve))
  }
}

/**
 * Yields the worksheets of an .xls, or only the one called `sheetName`. This format cannot be streamed, so the whole
 * file is in memory. It has 65,536 rows for each sheet at most.
 * @param file - The path of the file, or its whole content.
 */
async function* readXls(file: string | Buffer, sheetName?: string): AsyncGenerator<Worksheet> {
  const workbook = await loadWorkbook(file)
  const allSheets: XlsSheet[] = workbook.SheetNames.map((name) => ({
    name,
    content: workbook.Sheets[name],
  }))
  // Chart sheets have no rows
  const worksheets = allSheets.filter(({ content }) => content?.['!type'] !== 'chart')

  const selectedSheets = selectSheets(worksheets, sheetName)
  const sheetNames = selectedSheets.map(({ name }) => name)
  for (const sheet of selectedSheets) {
    yield { name: sheet.name, sheetNames, rows: readRows(sheet) }
  }
}

export { readXls }
