import { readFile } from 'node:fs/promises'
import type { CellObject, WorkBook, WorkSheet } from '@e965/xlsx'
import { CellValue, FormulaValue } from './cell.interface'
import { Worksheet, WorksheetRow } from './worksheet.interface'

/** How many rows are emitted before the timers and the I/O of the program get their turn. */
const GROUP_SIZE = 500

const ERRORS: Record<number, string> = {
  0x00: '#NULL!',
  0x07: '#DIV/0!',
  0x0f: '#VALUE!',
  0x17: '#REF!',
  0x1d: '#NAME?',
  0x24: '#NUM!',
  0x2a: '#N/A',
}

function toCellValue({ t: type, v: value, f: formula }: CellObject): CellValue | undefined {
  const result =
    type === 'e' ? { error: ERRORS[value as number] ?? '#ERROR!' } : (value as string | number)
  if (formula !== undefined) {
    return (result === undefined ? { formula } : { formula, result }) as FormulaValue
  }
  return result === '' ? undefined : result
}

async function* readRows(sheet: WorkSheet): AsyncGenerator<WorksheetRow[]> {
  const data: (CellObject | undefined)[][] = sheet['!data'] ?? []
  for (let start = 0; start < data.length; start += GROUP_SIZE) {
    const rows: WorksheetRow[] = []
    const end = Math.min(start + GROUP_SIZE, data.length)
    for (let index = start; index < end; index++) {
      if (!data[index]) continue
      const values: CellValue[] = []
      data[index].forEach((cell, column) => {
        const value = cell && toCellValue(cell)
        if (value !== undefined) values[column] = value
      })
      rows.push({ rowNumber: index + 1, values })
    }
    yield rows
    // The whole file is in memory, so nothing else here gives a turn to the event loop
    await new Promise((resolve) => setImmediate(resolve))
  }
}

/**
 * Yields the worksheets of an .xls. This format cannot be streamed, so the whole file is in memory. It has 65,536 rows
 * for each sheet at most.
 */
export async function* readXls(path: string, sheetName?: string): AsyncGenerator<Worksheet> {
  const { read, set_cptable } = await import('@e965/xlsx')
  // The files of Excel 95 and older have their texts in the encoding of each country
  set_cptable(await import('@e965/xlsx/dist/cpexcel'))

  const content = await readFile(path)
  let workbook: WorkBook
  try {
    workbook = read(content, { dense: true, cellHTML: false, cellText: false })
  } catch (error) {
    const message = error instanceof Error ? error.message : error
    throw new Error(`The Excel file is damaged or has a password: ${message}`, { cause: error })
  }

  for (const name of workbook.SheetNames) {
    if (sheetName && name !== sheetName) continue
    const sheet = workbook.Sheets[name]
    // Chart sheets have no rows
    if (sheet['!type'] !== 'chart') yield { name, rows: readRows(sheet) }
  }
}
