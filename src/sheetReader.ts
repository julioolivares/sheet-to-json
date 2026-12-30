import { EventEmitter } from 'node:events'
import { ReadStream, createReadStream, existsSync } from 'node:fs'
import path from 'node:path'

import { CellValue } from './cell.interface'
import { readCsvRecords } from './csv'
import { Events } from './Events.interface'
import { readExcelFile } from './excel'
import { RowMapper } from './mapper.interface'

const FILE_TYPES = {
  EXCEL: 'EXCEL',
  CSV: 'CSV',
} as const

/** A header can also be a formula or a text with several formats. */
function getHeaderText(value: CellValue): string {
  if (typeof value !== 'object') return String(value)
  if ('richText' in value) return value.richText.map(({ text }) => text).join('')
  if ('formula' in value) return getHeaderText(value.result ?? '')
  return value.error
}

export class SheetReader extends EventEmitter {
  /**
   * The path to the Excel or CSV file to be read.
   * @private
   * @property {string} path
   */
  private path: string

  /**
   * The encoding of the file. Defaults to 'utf-8' for CSV files. This property is used only when the file type is CSV.
   * @private
   * @property {BufferEncoding} encoding
   */
  private encoding: BufferEncoding = 'utf-8'

  /**
   * The character between the fields. This property is used only when the file type is CSV.
   * @private
   * @property {string} delimiter
   */
  private delimiter: string = ','

  /**
   * An optional array of strings representing the key names for the json object. This property is optional and if not provided, the rows will be emitted using the first row of the sheet as the keys for the json object. -- Is expected to be an array of arrays, where each inner array represents the headers for a specific sheet in the case of Excel files with multiple sheets.
   * @private
   * @property {Array<Array<string>>} headers
   */
  private headers?: Array<Array<string>>

  /**
   * A boolean indicating whether to include the first row of the sheet as part of the emitted data. If set to `true`, the first row will be included in the emitted data; if set to `false`, the first row will be treated as headers and will not be included in the emitted data. Defaults to `false`.
   * @private
   * @property {boolean} includeFirstRow
   */
  private includeFirstRow: boolean = false

  /**
   * The maximum number of data rows to read. If set, the reader will stop after emitting this many rows. Defaults to `undefined` (no limit).
   * @private
   * @property {number | undefined} maxRows
   */
  private maxRows?: number

  /**
   * Counter for emitted data rows.
   * @private
   */
  private _emittedRows = 0

  /**
   * The type of the file being read, either 'EXCEL' or 'CSV'. This is determined based on the file extension of the provided path.
   * @private
   * @property {keyof typeof FILE_TYPES} fileType
   */
  private fileType: keyof typeof FILE_TYPES = FILE_TYPES.EXCEL

  /**
   * The read stream
   * @private
   * @property {ReadStream} reader - The read stream used to read the file. This stream is created based on the file type and is used to emit 'row' events as data is read from the file.
   */
  private reader?: ReadStream

  /**
   * A boolean indicating whether the reader is currently paused. This is used to control the flow of data when reading from the file, allowing the reader to be paused and resumed as needed.
   * @private
   * @property {boolean} _paused
   */
  private _paused = false

  /**
   * A function that resolves the promise used to pause the reader. This is set when the reader is paused and is called when the reader is resumed to allow the reading process to continue.
   * @private
   * @property {(() => void) | null} _resumeResolve
   */
  private _resumeResolve: (() => void) | null = null

  /**
   * Set by `destroy()`. Unlike a pause, it cannot be undone: no more rows are read.
   * @private
   */
  private _destroyed = false

  /**
   * Whether the reader emitted `maxRows` rows. No more rows are read, but 'end' still waits for `resume()`, as at the end of the file.
   * @private
   */
  private _limitReached = false

  /**
   * Whether the 'end' event was already emitted, because it is emitted only once.
   * @private
   */
  private _ended = false

  /**
   * An optional sheet name to filter which sheet is read in Excel files. If provided, only the sheet with this name will be emitted.
   * @private
   * @property {string | undefined} sheetName
   */
  private sheetName?: string

  /**
   * An optional function that takes a row object and returns a transformed version of that object. This allows you to modify the data as it's being read, such as changing property names, filtering out certain properties, or transforming values.
   * @private
   * @property {RowMapper[] | undefined} mappers
   */
  private mappers?: RowMapper[]

  /**
   *  Validates the provided file path. Throws an error if the path is invalid or the file does not exist.
   * @param {string} path - The path to the file to be validated.
   * @throws {Error} Will throw an error if the file path is not provided or if the file does not exist.
   */
  private validateFilePath(path: string): void {
    if (!path) {
      throw new Error('File path is required')
    }

    if (!existsSync(path)) {
      throw new Error(`File does not exist: ${path}`)
    }
  }

  /**
   * Waits while the reader is paused. `destroy()` also ends the wait.
   * @private
   */
  private async waitForResume(): Promise<void> {
    while (this._paused && !this._destroyed) {
      await new Promise<void>((resolve) => {
        this._resumeResolve = resolve
      })
    }
  }

  /**
   * Whether no more rows can be emitted, not even after `resume()`.
   * @private
   */
  private isStopped(): boolean {
    return this._destroyed || this._limitReached
  }

  /**
   * Emits a 'row' event for each record of a CSV file.
   * @private
   */
  private async readCsv() {
    const sheetName = this.getFileName()
    const mapper = this.mappers?.[0]

    let rowNumber = 0
    let headers: string[] = []

    for await (const values of readCsvRecords(this.reader!, this.delimiter)) {
      if (this._paused) await this.waitForResume()
      if (this.isStopped()) return
      rowNumber++

      if (rowNumber === 1) {
        headers = this.getHeader(values, 1)
        if (!this.includeFirstRow) continue
      }

      if (!this.emitRow({ row: this.mapRow({ values, headers, mapper }), sheetName, rowNumber })) {
        return
      }
    }
  }

  /**
   * Emits a 'row' event for each row of the worksheets of an Excel file.
   * @private
   *
   */
  private async readExcel() {
    let workBookNumber = 0

    for await (const { name, rows } of readExcelFile(this.path, this.sheetName)) {
      workBookNumber++

      const mapper = this.mappers?.[workBookNumber - 1]
      let headers: string[] = []
      let isHeaderSet = false

      for await (const group of rows) {
        for (const { rowNumber, values } of group) {
          if (this._paused) await this.waitForResume()
          if (this.isStopped()) return

          if (!isHeaderSet) {
            headers = this.getHeader(values, workBookNumber)
            isHeaderSet = true
          }

          if (rowNumber === 1 && !this.includeFirstRow) {
            continue
          }

          const row = this.mapRow({ values, headers, mapper })
          if (!this.emitRow({ row, sheetName: name, rowNumber })) return
        }
      }
    }
  }

  /**
   * Emits a 'row' event and counts it for `maxRows`.
   * @private
   * @returns {boolean} `false` if the reader has to stop.
   */
  private emitRow(data: { row: object; sheetName: string; rowNumber: number }): boolean {
    this.emit('row', data)
    this._emittedRows++

    if (this.maxRows && this._emittedRows >= this.maxRows) this._limitReached = true
    return !this.isStopped()
  }

  /**
   * Maps the values of a row to the corresponding headers.
   * @param values - The values of the row, one for each column. The empty cells of an Excel file are holes, so their keys are not in the result.
   * @param headers - The headers to map the values to.
   * @returns An object representing the mapped row.
   */
  private mapRow({
    values,
    headers,
    mapper,
  }: {
    values: CellValue[]
    headers: string[]
    mapper?: RowMapper
  }) {
    const mappedRow = values.reduce(
      (acc, value, index) => {
        acc[headers[index]] = value
        return acc
      },
      {} as { [key: string]: CellValue }
    )

    return mapper ? mapper(mappedRow) : mappedRow
  }

  /**
   * Retrieves the header for the current sheet. If headers were provided in the constructor, it returns the corresponding header for the current workbook number. Otherwise, it returns the default headers extracted from the first row of the sheet.
   * @param defaultHeaders
   * @param workBookNumber
   * @returns
   */
  private getHeader(defaultHeaders: CellValue[], workBookNumber: number): string[] {
    if (this.headers && this.headers[workBookNumber - 1]) return this.headers[workBookNumber - 1]
    // `map` keeps the holes, so each header stays in its column
    return defaultHeaders.map(getHeaderText)
  }

  private getFileName(): string {
    return path.basename(this.path)
  }

  /**
   *
   * Initializes a new instance of the SheetReader class.
   * Validates the provided file path and sets up a read stream for the specified file.
   *
   * @param {object} params - An object containing the options.
   * @param {string} params.path - The path to the Excel or CSV file to be read.
   * @param {BufferEncoding} [params.encoding='utf-8'] - The encoding of the file. Defaults to 'utf-8' -- Is used only when file is CSV.
   * @param {string} [params.delimiter=','] - The character between the fields of a CSV file, such as ';' or '\t'. This parameter is optional and defaults to ','. It is used only when the file type is CSV.
   * @param {Array<Array<string>>} [params.headers] - An optional array of strings representing the key names for the json object. This property is optional and if not provided, the rows will be emitted using the first row of the sheet as the keys for the json object. -- Is expected to be an array of arrays, where each inner array represents the headers for a specific sheet in the case of Excel files with multiple sheets.
   * @param {boolean} [params.includeFirstRow=false] - A boolean indicating whether to include the first row of the sheet as part of the emitted data. If set to `true`, the first row will be included in the emitted data; if set to `false`, the first row will be treated as headers and will not be included in the emitted data. Defaults to `false`.
   * @param {number} [params.maxRows] - The maximum number of data rows to read. If set, the reader will stop after emitting this many rows.
   * @param {RowMapper[]} [params.mappers] - An optional array of functions that take a row object and return a transformed version of that object. This allows you to modify the data as it's being read, such as changing property names, filtering out certain properties, or transforming values. Each function in the array corresponds to a sheet in the case of Excel files with multiple sheets.
   * @throws {Error} Will throw an error if the file path is not provided or if the file does not exist.
   */
  constructor({
    path,
    encoding,
    delimiter,
    headers,
    includeFirstRow,
    maxRows,
    sheetName,
    mappers,
  }: {
    path: string
    encoding?: BufferEncoding
    delimiter?: string
    headers?: Array<Array<string>>
    includeFirstRow?: boolean
    maxRows?: number
    sheetName?: string
    mappers?: RowMapper[]
  }) {
    super()
    this.path = path
    this.validateFilePath(path)
    this.fileType = /\.csv$/i.test(path) ? 'CSV' : 'EXCEL'
    this.encoding = encoding || this.encoding
    this.delimiter = delimiter || this.delimiter
    this.headers = headers
    this.includeFirstRow = includeFirstRow || false
    this.maxRows = maxRows
    this.sheetName = sheetName
    this.mappers = mappers
  }

  /**
   * Starts reading the file. A listener for the 'row' event has to be registered before.
   * @public
   * @returns {SheetReader} The same reader.
   */
  public start(): SheetReader {
    try {
      if (this.listenerCount('row') === 0) {
        throw new Error(
          'No listeners registered for "row" event. Please register a listener before starting the reader.'
        )
      }

      if (this.fileType === 'CSV') {
        this.reader = createReadStream(this.path, { encoding: this.encoding })
      }

      const reading = this.fileType === 'CSV' ? this.readCsv() : this.readExcel()
      reading
        // The last row is still being processed if the reader is paused
        .then(() => this.waitForResume())
        .then(() => this.emitEnd())
        .catch((error) => {
          // Closing the file halfway is not an error for who asked for it
          if (!this._destroyed) this.emit('error', error)
        })
    } catch (error) {
      this.emit('error', error as Error)
    } finally {
      return this as SheetReader
    }
  }

  /**
   * Registers a listener that is called for each row read from the sheet.
   *
   * @param event - The `'row'` event.
   * @param listener - Receives the row data and the sheet name it belongs to.
   */
  public on<K extends keyof Events>(event: K, listener: Events[K]): this {
    return super.on(event, listener)
  }

  /**
   *  Checks if the reader is currently paused.
   * @returns {boolean} `true` if the reader is paused, otherwise `false`.
   * @public
   */
  public isPaused(): boolean {
    return this._paused
  }

  /**
   * Pauses the reading process. This can be used to temporarily stop reading from the file, for example, to manage backpressure or to perform some processing before resuming.
   * @public
   */
  public pause(): void {
    this._paused = true
  }

  /**
   * Resumes the reading process if it was previously paused. This allows the reader to continue reading from the file after being paused.
   * @public
   */
  public resume(): void {
    this._paused = false
    if (this._resumeResolve) {
      this._resumeResolve()
      this._resumeResolve = null
    }
  }

  /**
   * Destroys the reader and releases any resources associated with it. This should be called when you are done with the reader to ensure that all resources are properly cleaned up.
   * @public
   */
  public destroy(): void {
    this.pause()
    this._destroyed = true
    if (this.reader) {
      this.reader.destroy()
    }
    // A paused reader has to wake up to close the file
    this._resumeResolve?.()
    this.emitEnd()
  }

  /**
   * Emits the 'end' event, only the first time.
   * @private
   */
  private emitEnd(): void {
    if (this._ended) return
    this._ended = true
    this.emit('end')
  }
}
