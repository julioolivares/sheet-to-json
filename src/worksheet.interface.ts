import { CellValue } from './cell.interface'

export interface WorksheetRow {
  rowNumber: number
  /** One value for each column, starting at column A. The empty cells are holes in the array. */
  values: CellValue[]
}

export interface Worksheet {
  name: string
  /** The rows in groups, in order. */
  rows: AsyncIterable<WorksheetRow[]>
}
