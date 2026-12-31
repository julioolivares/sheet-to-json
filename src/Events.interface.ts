interface RowEvent {
  /**
   * Emitted for each row read from the sheet. The `row` parameter contains the data of the row as an object, and `sheetName` indicates which sheet the row belongs to.
   * @param {object} params - The parameters for the row event.
   * @param {object} params.row - The data of the row as an object.
   * @param {string} params.sheetName - The name of the sheet the row belongs to.
   * @param {number} params.rowNumber - The number of the row in the sheet.
   */
  (params: { row: object; sheetName: string; rowNumber: number }): void
}

interface ErrorEvent {
  /**
   * Emitted when an error occurs during reading.
   * @param {Error} error - The error that occurred.
   */
  (error: Error): void
}

interface EndEvent {
  /**
   * Emitted once, when the whole file has been read, `maxRows` is reached or the reader is destroyed.
   */
  (): void
}

interface WarningEvent {
  /**
   * Emitted before the rows of a sheet when several of its columns have the same name, because an object can only keep one of their values. Without a listener, Node.js shows the message in the console.
   * @param {object} params - The parameters for the warning event.
   * @param {string} params.message - The explanation of the problem.
   * @param {string} params.sheetName - The name of the sheet with the problem.
   * @param {string[]} params.headers - The names that several columns have.
   */
  (params: { message: string; sheetName: string; headers: string[] }): void
}

interface Events {
  row: RowEvent
  end: EndEvent
  error: ErrorEvent
  warning: WarningEvent
}

export type { RowEvent, ErrorEvent, EndEvent, WarningEvent, Events }
