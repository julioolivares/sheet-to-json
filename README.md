# sheet-to-json

[![Test coverage: 98%](https://img.shields.io/badge/coverage-98%25-brightgreen)](https://github.com/julioolivares/sheet-to-json/tree/main/tests)

A streaming library that converts Excel (.xlsx, .xls) and CSV files into JSON objects — row by row, sheet by sheet. It streams the file and emits each row as a plain JavaScript object via events, so it can handle large files without loading everything into memory. The file can be in your computer or at a public URL. It also ships with a CLI for quick conversions from the terminal.

## Table of Contents

- [📦 Installation](#-installation)
- [🔌 API](#-api)
- [🚀 Usage examples](#-usage-examples)
- [💻 CLI](#-cli)
- [🧩 Node.js compatibility](#-nodejs-compatibility)
- [📄 License](#-license)

## 📦 Installation

### As a library (in your project)

```bash
npm install sheet-to-json
# or
pnpm add sheet-to-json
```

### As a CLI tool (globally)

```bash
npm install -g sheet-to-json
# or
pnpm add -g sheet-to-json
```

After a global install, the `sheet-to-json` command is available everywhere in your terminal.

> **Requires Node.js 22.2 or later.** For older versions, see [Node.js compatibility](#-nodejs-compatibility).

---

## 🔌 API

The library exports a function, some utilities and the types of the events. It works with `import` and with `require`:

```ts
import { sheetToJson, ExcelUtils } from 'sheet-to-json'
import type { RowEvent, EndEvent, ErrorEvent, WarningEvent } from 'sheet-to-json'
```

### `sheetToJson(options)`

Creates a streaming reader for the given file and returns a `SheetReader` instance.

| Parameter | Type | Default | Description |
| --- | --- | --- | --- |
| `path` | `string` | — | **(required)** Path of a `.csv`, `.xlsx` or `.xls` file, or [its public URL](#read-a-file-from-a-url), such as `https://example.com/report.xlsx`. |
| `encoding` | `BufferEncoding` | `'utf-8'` | Character encoding (CSV only). |
| `delimiter` | `string` | `','` | Character between the fields, such as `';'` or `'\t'` (CSV only). |
| `headers` | `string[][]` | — | Custom header names: one list for each sheet, in order. If omitted, the headers of each sheet are used as keys. |
| `headerRow` | `number` | `1` | Number of the row that has the headers. The rows above it, such as a title, are not emitted. It is the same for all the sheets. |
| `includeFirstRow` | `boolean` | `false` | When `true`, the first row is also emitted as data. It is still used as keys, unless `headers` is given. |
| `maxRows` | `number` | — | Stop reading after emitting this many data rows. |
| `sheetName` | `string` | — | Read only the sheet with this name (Excel only). If omitted, all sheets are read. |
| `mappers` | `Function[]` | — | Optional functions that transform each emitted row: one for each sheet, in order. |
| `filters` | `Function[]` | — | Optional functions that return `false` for the rows that must not be emitted: one for each sheet, in order. |

A CSV has only one sheet, so it uses the first of the `headers`, `mappers` and `filters`. An Excel file also uses the first one when you give a `sheetName`, because only that sheet is read.

The function throws an error if the file does not exist, or if the URL is not valid. The errors that happen later, while the file is read, come in the `'error'` event.

**Returns** a `SheetReader` (extends `EventEmitter`) with these methods and events:

| Method / Event | Description |
| --- | --- |
| `.start()` | Begins reading the file. You must register at least a `'row'` listener before calling this. While the file is being read, calling it again does nothing. |
| `.pause()` | Pauses reading (useful for back-pressure). `'end'` also waits until the reader is resumed. |
| `.resume()` | Resumes reading after a pause. |
| `.isPaused()` | Returns `true` if the reader is currently paused. |
| `.destroy()` | Stops reading, and closes the file or the download. |
| `'row'` event | Fired for each row. Receives `{ row, sheetName, rowNumber }`. The first row of a file is number 1. In a CSV, `sheetName` is the name of the file. |
| `'end'` event | Fired when reading is complete, also if it stops because of `maxRows` or `.destroy()`. It is not fired after an error. |
| `'error'` event | Fired on any read error, such as a damaged file. Receives the `Error` object. Always listen to it: without a listener, the error stops your program. |
| `'warning'` event | Fired when several columns of a sheet have the same name. Receives `{ message, sheetName, headers }`. |

### Values of the cells

All the values of a CSV are strings. In an Excel file they depend on the cell:

| Cell | Value |
| --- | --- |
| Text, number, true/false | `string`, `number`, `boolean` |
| Date | `number`: the serial number of Excel. Use `ExcelUtils.excelSerialToDate` to convert it |
| Formula | `{ formula, result }`. In `.xlsx`, the cells that were filled down have `formula: ''` |
| Error | `{ error: '#N/A' }` |
| Text with several formats | `{ richText: [{ font, text }] }` (only `.xlsx`) |
| Empty | The key is not in the row |

If a column has a value but no header, its key is an empty text: `''`.

> `.xlsx` and `.csv` files are streamed. The `.xls` format cannot be streamed, so those files are loaded into memory. They have 65,536 rows per sheet at most.
>
> An `.xlsx` that comes from a URL is saved in a temporary file while it is read, because its index is at the end. It is deleted automatically.

### `ExcelUtils.excelSerialToDate(serial)`

Converts an Excel serial date number into a JavaScript `Date`. Handy when you encounter raw numeric dates in spreadsheet cells.

```ts
ExcelUtils.excelSerialToDate(44927) // → 2023-01-01T00:00:00.000Z
```

### Type exports

- **`RowEvent`** — Signature of the `'row'` event listener: `(params: { row: object; sheetName: string; rowNumber: number }) => void`
- **`EndEvent`** — Signature of the `'end'` event listener: `() => void`
- **`ErrorEvent`** — Signature of the `'error'` event listener: `(error: Error) => void`
- **`WarningEvent`** — Signature of the `'warning'` event listener: `(params: { message: string; sheetName: string; headers: string[] }) => void`

---

## 🚀 Usage examples

### Basic CSV reading

```ts
import { sheetToJson } from 'sheet-to-json'

const reader = sheetToJson({ path: './users.csv' })

reader.on('row', ({ row, rowNumber }) => {
  console.log(`Row ${rowNumber}:`, row)
  // Row 2: { name: 'Alice', age: '30', city: 'New York' }
  // Row 3: { name: 'Bob', age: '25', city: 'London' }
})

reader.on('end', () => {
  console.log('Done!')
})

reader.on('error', (err) => {
  console.error('Something went wrong:', err.message)
})

reader.start()
```

### Excel file with multiple sheets

```ts
const reader = sheetToJson({ path: './report.xlsx' })

reader.on('row', ({ row, sheetName, rowNumber }) => {
  console.log(`[${sheetName}] Row ${rowNumber}:`, row)
})

reader.on('error', (err) => console.error(err.message))
reader.on('end', () => console.log('All sheets processed.'))
reader.start()
```

### Read a file from a URL

Give the URL instead of a path. It works with any public file, and the URL does not need an extension:

```ts
const reader = sheetToJson({ path: 'https://example.com/report.xlsx' })

reader.on('row', ({ row }) => console.log(row))
reader.on('error', (err) => console.error(err.message)) // such as "the server answered 404 Not Found"
reader.start()
```

| Where the file is | `path` |
| --- | --- |
| Web | `https://example.com/report.xlsx`, also with `http://` |
| Amazon S3 | `s3://my-bucket/report.xlsx`, or its `https://` link |
| Google Cloud Storage | `gs://my-bucket/report.xlsx`, or its `https://` link |
| FTP | `ftp://example.com/report.xlsx` |
| Your computer | `file:///home/me/report.xlsx`, or just its path |

The file has to be public: anybody can download it without a user or a password. If it is private, download it first and give the path where you saved it. `sftp://` is not supported, because its servers always ask for a user.

> **Security:** if your users can write the URL, check it before you read it. Otherwise, they could use your server to open private addresses of its network.

### Custom headers

If the file doesn't have a header row, give the names of its columns. Add `includeFirstRow`, because the first row is already data:

```ts
const reader = sheetToJson({
  path: './raw-data.csv',
  headers: [['id', 'full_name', 'email', 'created_at']],
  includeFirstRow: true,
})

reader.on('row', ({ row }) => {
  // row has your custom keys: { id, full_name, email, created_at }
  console.log(row)
})

reader.start()
```

To replace the headers that the file already has, give only `headers`. The first row is skipped.

### Headers that are not in the first row

Many reports have a title above the table. Use `headerRow` to say which row has the headers:

```ts
// Row 1: "Sales report 2026", row 2: empty, row 3: the headers
const reader = sheetToJson({ path: './report.xlsx', headerRow: 3 })

reader.on('row', ({ row, rowNumber }) => {
  console.log(rowNumber, row) // it starts at row 4
})

reader.start()
```

In an Excel file, it is the number that Excel shows. In a CSV, the empty lines also count. If you also give `headers`, they replace the ones of that row.

### Columns with the same name

An object cannot have the same key twice, so each row keeps only one of the values. The reader tells you with the `'warning'` event:

```ts
// The headers of the file are: id, phone, phone
const reader = sheetToJson({ path: './contacts.csv' })

reader.on('warning', ({ message }) => console.warn(message))
reader.on('row', ({ row }) => console.log(row)) // { id, phone }
reader.start()
```

Without a listener for it, Node.js shows the message in the console.

To keep all the values, give the columns different names with `headers`:

```ts
const reader = sheetToJson({
  path: './contacts.csv',
  headers: [['id', 'home_phone', 'work_phone']],
})

reader.on('row', ({ row }) => console.log(row)) // { id, home_phone, work_phone }
reader.start()
```

### Pause and resume (back-pressure)

```ts
const reader = sheetToJson({ path: './big-file.csv' })

reader.on('row', async ({ row }) => {
  reader.pause()
  await saveToDatabase(row) // some slow async operation
  reader.resume()
})

reader.on('end', () => console.log('All rows saved.'))
reader.start()
```

### Limit the number of rows

```ts
const reader = sheetToJson({
  path: './huge-dataset.csv',
  maxRows: 1000,
})

const rows: object[] = []

reader.on('row', ({ row }) => rows.push(row))
reader.on('end', () => {
  console.log(`Got ${rows.length} rows`) // 1000
})

reader.start()
```

### Transform rows with `mappers`

Use a mapper to convert the raw row shape into the object your app actually needs.

```ts
import { sheetToJson } from 'sheet-to-json'

interface UserRow {
  id: number
  name: string
  lastName: string
}

const reader = sheetToJson({
  path: './customers.csv',
  headers: [['a', 'b', 'c', 'd', 'e', 'f']],
  mappers: [
    (row: { a: string; b: string; c: string; d: string; e: string; f: string }): UserRow => ({
      id: Number(row.a),
      name: row.b,
      lastName: row.c,
    }),
  ],
})

reader.on('row', ({ row }) => {
  // row is now: { id, name, lastName }
  console.log(row)
})

reader.start()
```

### Skip rows with `filters`

Use a filter to emit only the rows your app needs. Return `true` to emit the row. With `false`, or any other falsy value, the row is skipped.

```ts
const reader = sheetToJson({
  path: './users.csv',
  filters: [(row: { name: string; city: string }): boolean => row.city === 'London'],
})

reader.on('row', ({ row }) => {
  // only the users of London
  console.log(row)
})

reader.start()
```

The filter receives the original row, before the mapper transforms it. The skipped rows do not count for `maxRows`, and `rowNumber` is still the position of the row in the file.

### Convert Excel serial dates

```ts
import { ExcelUtils } from 'sheet-to-json'

const date = ExcelUtils.excelSerialToDate(44927)
console.log(date.toISOString()) // "2023-01-01T00:00:00.000Z"
```

---

## 💻 CLI

Once installed (globally or via `npx`), you can convert files straight from the terminal.

```
sheet-to-json <file> [options]
```

### Options

| Flag | Alias | Description |
| --- | --- | --- |
| `-p` | `--path` | Path or public URL of the file. Can also be passed as the first positional argument. |
| `-e` | `--encoding` | File encoding (default: `utf-8`). |
| `-d` | `--delimiter` | Character between the fields, such as `";"` or `"\t"` (CSV only). |
| `-h` | `--headers` | Comma-separated list of header names (e.g. `"id,name,email"`). |
| `-r` | `--header-row` | Number of the row that has the headers (default: `1`). |
| `-i` | `--include-first` | Include the first row as data. Without `-h`, it also gives the keys. |
| `-n` | `--number-rows` | Maximum number of rows to read. |
| `-s` | `--sheet-name` | Read only the sheet with this name (Excel only). |
| `-o` | `--output` | Write output to a `.json` file instead of stdout. |
| | `--help` | Show the help message. |
| | `--version` | Print the package version. |

### Examples

```bash
# Stream a CSV to stdout (one JSON object per line)
sheet-to-json data.csv

# The same, without installing it
npx sheet-to-json data.csv

# Convert an Excel file and save the result
sheet-to-json -p report.xlsx -o report.json

# Use custom headers and include the first row as data
sheet-to-json data.csv -h "id,name,email" -i

# Read a CSV separated by semicolons
sheet-to-json data.csv -d ";"

# Read only the first 100 rows
sheet-to-json data.csv -n 100

# Read a specific sheet from an Excel file
sheet-to-json report.xlsx -s "Data sheet" -o data.json

# Read a file from a URL
sheet-to-json https://example.com/report.xlsx

# Use the headers of row 3, below a title
sheet-to-json report.xlsx -r 3

# Combine options
sheet-to-json data.csv -h "id,name,email" -i -n 500 -o output.json
```

When `-o` is omitted, each row is printed to stdout as a single JSON line — this makes it easy to pipe into other tools like `jq`, `grep`, or another script.

Press `Ctrl+C` at any time to stop reading. With `-o`, the file is written with the rows read so far.

---

## 🧩 Node.js compatibility

The library runs in Node.js, not in the browser. The latest version needs Node.js 22.2 or later. On an older Node.js, install version 1.2.0:

| Node.js | Compatible version of `sheet-to-json` | Install |
| --- | --- | --- |
| 22.2 or later | 2.0.0 or later (latest) | `npm install sheet-to-json` |
| 18.0 to 22.1 | 1.2.0 | `npm install sheet-to-json@1.2.0` |
| Older than 18 | Not supported | — |

Version 1.2.0 has these limitations, which the latest version does not have:

- It does not read `.xls` files.
- With some `.xlsx` files that have several sheets, it can miss rows or give `{ sharedString: 2 }` in place of a text.
- It splits a CSV row when a quoted field contains a line break.
- It has no `delimiter` option, so a CSV file must be separated by commas.
- It has no `filters` or `headerRow` options.
- It does not read files from a URL.

---

## 📄 License

MIT
