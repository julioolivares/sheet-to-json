import type { CellValue } from './cell.interface'

interface WorksheetRow {
  rowNumber: number
  /** One value for each column, starting at column A. The empty cells are holes in the array. */
  values: CellValue[]
}

interface Worksheet {
  name: string
  /** The names of all the worksheets that are read, also this one, in order. */
  sheetNames: string[]
  /** The rows in groups, in order. */
  rows: AsyncIterable<WorksheetRow[]>
}

export type { Worksheet, WorksheetRow }
