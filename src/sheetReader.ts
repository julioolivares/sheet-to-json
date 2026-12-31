import { EventEmitter } from 'node:events'
import { createReadStream, existsSync, type ReadStream } from 'node:fs'
import { basename } from 'node:path'
import { readCsvRows } from './csv'
import type { Events } from './Events.interface'
import { readExcelFile } from './excel'
import type { RowFilter } from './filter.interface'
import type { RowMapper } from './mapper.interface'
import type { ReaderOptions } from './readerOptions.interface'
import { toHeaders, toRowObject } from './rowObject'
import type { Worksheet } from './worksheet.interface'

type Worksheets = AsyncIterable<Worksheet> | Iterable<Worksheet>

const CSV_EXTENSION = /\.csv$/i

function assertFileExists(path: string): void {
  if (!path) {
    throw new Error('File path is required')
  }

  if (!existsSync(path)) {
    throw new Error(`File does not exist: ${path}`)
  }
}

/** Emits the rows of a file as events, and controls when it reads: `start`, `pause`, `resume` and `destroy`. */
class SheetReader extends EventEmitter {
  private readonly path: string
  private readonly encoding: BufferEncoding
  private readonly delimiter: string
  private readonly headers?: string[][]
  private readonly includeFirstRow: boolean
  private readonly maxRows?: number
  private readonly sheetName?: string
  private readonly mappers?: RowMapper[]
  private readonly filters?: RowFilter[]

  /** Only for a CSV: an Excel file is closed by its own reader. */
  private csvStream?: ReadStream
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
    filters,
  }: ReaderOptions) {
    super()
    assertFileExists(path)
    this.path = path
    // `||` because an empty text also means the default
    this.encoding = encoding || 'utf-8'
    this.delimiter = delimiter || ','
    this.headers = headers
    this.includeFirstRow = includeFirstRow || false
    this.maxRows = maxRows
    this.sheetName = sheetName
    this.mappers = mappers
    this.filters = filters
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

      // Two readings at the same time would emit every row twice
      if (!this.reading) {
        const worksheets = this.openWorksheets()
        this.reading = true
        this.emittedRows = 0
        // A reader that is destroyed or reached `maxRows` has nothing else to emit
        this.ended = this.isStopped()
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
   * @param event - `'row'`, `'end'` or `'error'`.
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
    // A paused reader has to wake up to close the file
    this.wakeUp?.()
    this.emitEnd()
  }

  /** A CSV is read as a file with only one worksheet, which has the name of the file. */
  private openWorksheets(): Worksheets {
    if (!CSV_EXTENSION.test(this.path)) return readExcelFile(this.path, this.sheetName)

    this.csvStream = createReadStream(this.path, { encoding: this.encoding })
    return [{ name: basename(this.path), rows: readCsvRows(this.csvStream, this.delimiter) }]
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

    for await (const { name: sheetName, rows } of worksheets) {
      const mapper = this.mappers?.[sheetIndex]
      const filter = this.filters?.[sheetIndex]
      let headers = this.headers?.[sheetIndex]
      sheetIndex++

      for await (const group of rows) {
        for (const { rowNumber, values } of group) {
          while (this.mustWait()) await this.waitForWakeUp()
          if (this.isStopped()) return

          headers ||= toHeaders(values)
          if (rowNumber === 1 && !this.includeFirstRow) continue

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

export { SheetReader }
