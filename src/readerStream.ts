import type { ReaderOptions } from './readerOptions.interface'
import { SheetReader } from './sheetReader'

/**
 * Reads an Excel or CSV file and returns a reader instance that emits 'row' events for each row read from the file. The reader can be paused and resumed to control the flow of data.
 * @param {object} options - The options for reading the file.
 * @param {string} options.path - The path to the Excel or CSV file to be read. This parameter is required and must point to an existing file.
 * @param {BufferEncoding} [options.encoding='utf-8'] - The encoding of the file. This parameter is optional and defaults to 'utf-8' for CSV files. It is used only when the file type is CSV.
 * @param {string} [options.delimiter=','] - The character between the fields of a CSV file, such as ';' or '\t'. This parameter is optional and defaults to ','. It is used only when the file type is CSV.
 * @param {string[][]} [options.headers] - The key names for the json object: one array of names for each sheet, in order. A CSV file uses the first one. This property is optional and if not provided, the rows will be emitted using the first row of the sheet as the keys for the json object.
 * @param {boolean} [options.includeFirstRow=false] - A boolean indicating whether to include the first row of the sheet in the emitted rows. This property is optional and defaults to false. If set to true, the first row will be included in the emitted rows; if set to false, the first row will be treated as headers and will not be included in the emitted rows.
 * @param {number} [options.maxRows] - The maximum number of data rows to read. If set, the reader will stop after emitting this many rows.
 * @param {RowMapper[]} [options.mappers] - An optional array of functions that take a row object and return a transformed version of that object. This allows you to modify the data as it's being read, such as changing property names, filtering out certain properties, or transforming values. Each function in the array corresponds to a sheet in the case of Excel files with multiple sheets.
 * @param {RowFilter[]} [options.filters] - An optional array of functions that take a row object and return a boolean. The row is emitted only if the function returns `true`: with a falsy value it is skipped, and it does not count for `maxRows`. Each function receives the original row, before the mapper transforms it, and corresponds to a sheet in the case of Excel files with multiple sheets.
 * @param {string} [options.sheetName] - An optional sheet name to filter which sheet is read in Excel files. If provided, only rows from the sheet with this name will be emitted.
 * @returns {SheetReader} A SheetReader instance that emits 'row' events as data is read from the file. The SheetReader instance can be paused and resumed using its pause() and resume() methods, respectively.
 * @throws {Error} Will throw an error if the file path is not provided or if the file does not exist.
 */
const sheetToJson = (options: ReaderOptions): SheetReader => new SheetReader(options)

export { sheetToJson }
