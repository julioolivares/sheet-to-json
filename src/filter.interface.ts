interface RowFilter {
  /**
   * A function that takes a row object and decides whether it is emitted. This allows you to skip the rows that you do not need as the data is being read.
   * @param {Row} row - The original row object read from the sheet, before the mapper transforms it.
   * @returns {boolean} - `true` to emit the row. With `false`, or any other falsy value, the row is not emitted.
   */
  (row: any): boolean
}

export type { RowFilter }
