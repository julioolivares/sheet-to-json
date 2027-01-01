import { SheetReader } from './sheetReader'
import type { ReaderOptions } from './readerOptions.interface'

/**
 * Reads an Excel or CSV file and returns a reader instance that emits 'row' events for each row read from the file. The reader can be paused and resumed to control the flow of data.
 * @param {object} options - The options for reading the file.
 * @param {string} options.path - The path to the Excel or CSV file to be read, which must exist, or its public URL, which starts with `https://`, `http://`, `ftp://`, `s3://` or `gs://`. This parameter is required.
 * @param {BufferEncoding} [options.encoding='utf-8'] - The encoding of the file. This parameter is optional and defaults to 'utf-8' for CSV files. It is used only when the file type is CSV.
 * @param {string} [options.delimiter=','] - The character between the fields of a CSV file, such as ';' or '\t'. This parameter is optional and defaults to ','. It is used only when the file type is CSV.
 * @param {string[] | string[][]} [options.headers] - The key names for the json object: a list of names or, if several sheets are read, an array with one list for each sheet, in order. This property is optional and if not provided, the rows will be emitted using the first row of the sheet as the keys for the json object.
 * @param {number} [options.headerRow=1] - The number of the row that has the headers, starting at 1, for the sheets that have a title or other rows above the table. The rows before it are not emitted. It is the same for all the sheets.
 * @param {boolean} [options.includeFirstRow=false] - A boolean indicating whether to include the first row of the sheet in the emitted rows. This property is optional and defaults to false. If set to true, the first row will be included in the emitted rows; if set to false, the first row will be treated as headers and will not be included in the emitted rows.
 * @param {number} [options.maxRows] - The maximum number of data rows to read. If set, the reader will stop after emitting this many rows.
 * @param {RowMapper | RowMapper[]} [options.mappers] - An optional function that takes a row object and returns a transformed version of that object or, if several sheets are read, an array with one function for each sheet, in order. This allows you to modify the data as it's being read, such as changing property names, filtering out certain properties, or transforming values.
 * @param {RowFilter | RowFilter[]} [options.filters] - An optional function that takes a row object and returns a boolean or, if several sheets are read, an array with one function for each sheet, in order. The row is emitted only if the function returns `true`: with a falsy value it is skipped, and it does not count for `maxRows`. The function receives the original row, before the mapper transforms it.
 * @param {string} [options.sheetName] - An optional sheet name to filter which sheet is read in Excel files. If provided, only rows from the sheet with this name will be emitted. If no sheet has this name, the reader emits 'error' with the names of the sheets.
 * @returns {SheetReader} A SheetReader instance that emits 'row' events as data is read from the file. The SheetReader instance can be paused and resumed using its pause() and resume() methods, respectively. It emits 'error' before the first row if several sheets are read and `headers`, `mappers` or `filters` is for only one.
 * @throws {Error} Will throw an error if the file path is not provided, if the file does not exist or if the URL is not valid.
 */
const sheetToJson = (options: ReaderOptions): SheetReader => new SheetReader(options)

export { sheetToJson }
