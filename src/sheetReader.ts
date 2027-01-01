import { EventEmitter } from 'node:events'
import { createReadStream, existsSync, type ReadStream } from 'node:fs'
import { basename } from 'node:path'
import { readCsvRows } from './csv'
import type { Events } from './Events.interface'
import { readExcelFile } from './excel'
import { locate } from './fileLocation'
import type { RowFilter } from './filter.interface'
import type { RowMapper } from './mapper.interface'
import type { ReaderOptions } from './readerOptions.interface'
import { readRemoteFile } from './remoteWorksheets'
import { findRepeatedHeaders, toHeaders, toRowObject } from './rowObject'
import { checkSingleSheetOptions, type SheetOptionName, toSheetOptions } from './sheetOptions'
import type { Worksheet } from './worksheet.interface'

type Worksheets = AsyncIterable<Worksheet> | Iterable<Worksheet>

const CSV_EXTENSION = /\.csv$/i

/** Finds the file. It only checks that it exists if it is in this computer. */
function findFile(path: string): string | URL {
  if (!path) {
    throw new Error('File path is required')
  }

  const file = locate(path)
  if (typeof file === 'string' && !existsSync(file)) {
    throw new Error(`File does not exist: ${file}`)
  }
  return file
}

/** Emits the rows of a file as events, and controls when it reads: `start`, `pause`, `resume` and `destroy`. */
class SheetReader extends EventEmitter {
  /** Its path, or its URL if it has to be downloaded. */
  private readonly file: string | URL
  private readonly encoding: BufferEncoding
  private readonly delimiter: string
  private readonly headers?: string[][]
  private readonly headerRow: number
  private readonly includeFirstRow: boolean
  private readonly maxRows?: number
  private readonly sheetName?: string
  private readonly mappers?: RowMapper[]
  private readonly filters?: RowFilter[]
  /** The options that were given for a file with only one sheet. */
  private readonly singleSheetOptions: SheetOptionName[]

  /** Only for a local CSV: an Excel file is closed by its own reader. */
  private csvStream?: ReadStream
  /** Stops the download of a remote file. */
  private readonly abortController = new AbortController()
  private emittedRows = 0
  /** From `start()` until just before 'end' or 'error'. */
  private reading = false
  private paused = false
  /** Continues the reading that waits in `waitForWakeUp`. */
  private wakeUp?: () => void
  /** Set by `destroy()`. Unlike a pause, it cannot be undone: no more rows are read. */
  private destroyed = false
  /** No more rows are read, but 'end' still waits for `resume()`, as at the end of the file. */
  private limitReached = false
  private ended = false

  /**
   * @throws {Error} Will throw an error if the file path is not provided, if the file does not exist or if the URL is not valid.
   */
  constructor({
    path,
    encoding,
    delimiter,
    headers,
    headerRow,
    includeFirstRow,
    maxRows,
    sheetName,
    mappers,
    filters,
  }: ReaderOptions) {
    super()
    this.file = findFile(path)
    // `||` because an empty text also means the default
    this.encoding = encoding || 'utf-8'
    this.delimiter = delimiter || ','
    this.headerRow = headerRow || 1
    this.includeFirstRow = includeFirstRow || false
    this.maxRows = maxRows
    this.sheetName = sheetName

    const sheetOptions = toSheetOptions({ headers, mappers, filters })
    this.headers = sheetOptions.headers
    this.mappers = sheetOptions.mappers
    this.filters = sheetOptions.filters
    this.singleSheetOptions = sheetOptions.singleSheetOptions
  }

  /**
   * Starts reading the file. A listener for the 'row' event has to be registered before. While the file is being read,
   * it does nothing. After 'end', it reads the file again.
   * @returns {SheetReader} The same reader.
   */
  public start(): SheetReader {
    try {
      if (this.listenerCount('row') === 0) {
        throw new Error(
          'No listeners registered for "row" event. Please register a listener before starting the reader.'
        )
      }

      // Two readings at the same time would emit every row twice, and a reader that is destroyed or reached `maxRows` has
      // nothing else to emit
      if (!this.reading && !this.isStopped()) {
        const worksheets = this.openWorksheets()
        this.reading = true
        this.emittedRows = 0
        this.ended = false
        void this.read(worksheets)
      }
    } catch (error) {
      this.emit('error', error)
    } finally {
      // Discards what `emit` throws when nobody listens to 'error', so this method never throws
      return this
    }
  }

  /**
   * Registers a listener for an event.
   *
   * @param event - `'row'`, `'end'`, `'error'` or `'warning'`.
   * @param listener - Receives the data of the event.
   */
  public on<K extends keyof Events>(event: K, listener: Events[K]): this {
    return super.on(event, listener)
  }

  /**
   * Checks if the reader is currently paused.
   * @returns {boolean} `true` if the reader is paused, otherwise `false`.
   */
  public isPaused(): boolean {
    return this.paused
  }

  /**
   * Pauses the reading process. This can be used to temporarily stop reading from the file, for example, to manage backpressure or to perform some processing before resuming. The 'end' event also waits until the reader is resumed.
   */
  public pause(): void {
    this.paused = true
  }

  /**
   * Resumes the reading process if it was previously paused. This allows the reader to continue reading from the file after being paused.
   */
  public resume(): void {
    this.paused = false
    this.wakeUp?.()
  }

  /**
   * Destroys the reader and releases any resources associated with it. This should be called when you are done with the reader to ensure that all resources are properly cleaned up.
   */
  public destroy(): void {
    this.pause()
    this.destroyed = true
    this.csvStream?.destroy()
    this.abortController.abort()
    // A paused reader has to wake up to close the file
    this.wakeUp?.()
    this.emitEnd()
  }

  /** A CSV is read as a file with only one worksheet, which has the name of the file. */
  private openWorksheets(): Worksheets {
    const { file, encoding, delimiter, sheetName } = this
    if (file instanceof URL) {
      const { signal } = this.abortController
      return readRemoteFile(file, { encoding, delimiter, sheetName, signal })
    }

    if (!CSV_EXTENSION.test(file)) return readExcelFile(file, sheetName)

    this.csvStream = createReadStream(file, { encoding })
    const name = basename(file)
    return [{ name, sheetNames: [name], rows: readCsvRows(this.csvStream, delimiter) }]
  }

  /** Emits every event of the file, in order: its rows, and then 'end' or 'error'. */
  private async read(worksheets: Worksheets): Promise<void> {
    try {
      await this.emitRows(worksheets)
      // The last row is still being processed if the reader is paused
      while (this.mustWait()) await this.waitForWakeUp()
      this.reading = false
      this.emitEnd()
    } catch (error) {
      this.reading = false
      // Closing the file halfway is not an error for who asked for it
      if (!this.destroyed) this.emit('error', error)
    }
  }

  /** Emits 'row' for the rows of every worksheet. Leaving the loops, also halfway, closes the file. */
  private async emitRows(worksheets: Worksheets): Promise<void> {
    let sheetIndex = 0

    for await (const { name: sheetName, sheetNames, rows } of worksheets) {
      checkSingleSheetOptions(this.singleSheetOptions, sheetNames)
      const mapper = this.mappers?.[sheetIndex]
      const filter = this.filters?.[sheetIndex]
      const customHeaders = this.headers?.[sheetIndex]
      let headers: string[] | undefined
      sheetIndex++

      for await (const group of rows) {
        for (const { rowNumber, values } of group) {
          while (this.mustWait()) await this.waitForWakeUp()
          if (this.isStopped()) return

          if (rowNumber < this.headerRow) continue
          // A row that gives the headers is not data, also when the table starts in a lower row
          const givesHeaders = !headers && !customHeaders
          if (!headers) {
            headers = customHeaders || toHeaders(values)
            this.warnOfRepeatedHeaders(headers, sheetName)
          }
          if ((givesHeaders || rowNumber === this.headerRow) && !this.includeFirstRow) continue

          const rowObject = toRowObject(values, headers)
          if (filter && !filter(rowObject)) continue

          const row = mapper ? mapper(rowObject) : rowObject
          // The filter or the mapper can destroy the reader, and no row can come after 'end'
          if (this.destroyed) return

          this.emitRow({ row, sheetName, rowNumber })
          if (this.isStopped()) return
        }
      }
    }
  }

  private emitRow(data: Parameters<Events['row']>[0]): void {
    this.emit('row', data)
    this.emittedRows++
    if (this.maxRows && this.emittedRows >= this.maxRows) this.limitReached = true
  }

  private warnOfRepeatedHeaders(headers: string[], sheetName: string): void {
    const repeatedHeaders = findRepeatedHeaders(headers)
    if (repeatedHeaders.length === 0) return

    const names = repeatedHeaders.map((header) => `"${header}"`).join(', ')
    const message = `The sheet "${sheetName}" has several columns with the same name: ${names}. Each row keeps only one of their values. Use the option "headers" to give them different names.`
    const hasListener = this.emit('warning', { message, sheetName, headers: repeatedHeaders })
    // The rows lose data, so it is never silent
    if (!hasListener) process.emitWarning(message, 'SheetToJsonWarning')
  }

  private emitEnd(): void {
    if (this.ended) return
    this.ended = true
    this.emit('end')
  }

  /** Whether no more rows can be emitted, not even after `resume()`. */
  private isStopped(): boolean {
    return this.destroyed || this.limitReached
  }

  private mustWait(): boolean {
    return this.paused && !this.destroyed
  }

  /**
   * Resolves with the next `resume()` or `destroy()`. The reader can be paused again before the code after the `await`
   * runs, so that code has to check `mustWait` again.
   */
  private waitForWakeUp(): Promise<void> {
    return new Promise((resolve) => {
      this.wakeUp = resolve
    })
  }
}

/* node:coverage disable */
export { SheetReader }
