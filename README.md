# sheet-to-json

A streaming library that converts Excel (.xlsx, .xls) and CSV files into JSON objects — row by row, sheet by sheet. It streams the file and emits each row as a plain JavaScript object via events, so it can handle large files without loading everything into memory. It also ships with a CLI for quick conversions from the terminal.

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

The library exposes three things from its main entry point:

```ts
import { sheetToJson, ExcelUtils, RowEvent, EndEvent, ErrorEvent } from 'sheet-to-json'
```

### `sheetToJson(options)`

Creates a streaming reader for the given file and returns a `SheetReader` instance.

| Parameter         | Type             | Default   | Description                                                                                                                                  |
| ----------------- | ---------------- | --------- | -------------------------------------------------------------------------------------------------------------------------------------------- |
| `path`            | `string`         | —         | **(required)** Path to a `.csv`, `.xlsx` or `.xls` file.                                                                                            |
| `encoding`        | `BufferEncoding` | `'utf-8'` | Character encoding (CSV only).                                                                                                               |
| `delimiter`       | `string`         | `','`     | Character between the fields, such as `';'` or `'\t'` (CSV only).                                                                            |
| `headers`         | `string[][]`     | —         | Custom header names. If omitted, the first row of each sheet is used as keys.                                                                |
| `includeFirstRow` | `boolean`        | `false`   | When `true`, the first row is also emitted as data. It is still used as keys, unless `headers` is given.                                     |
| `maxRows`         | `number`         | —         | Stop reading after emitting this many data rows.                                                                                             |
| `sheetName`       | `string`         | —         | Read only the sheet with this name (Excel only). If omitted, all sheets are read.                                                            |
| `mappers`         | `Function[]`     | —         | Optional row transformers that reshape each emitted row. For CSV, the first mapper is used. For Excel, each mapper matches a sheet by index. |
| `filters`         | `Function[]`     | —         | Optional functions that return `false` for the rows that must not be emitted. They match the sheets in the same way as `mappers`.            |

**Returns** a `SheetReader` (extends `EventEmitter`) with these methods and events:

| Method / Event  | Description                                                                                                                                              |
| --------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `.start()`      | Begins reading the file. You must register at least a `'row'` listener before calling this. While the file is being read, calling it again does nothing. |
| `.pause()`      | Pauses reading (useful for back-pressure). `'end'` also waits until the reader is resumed.                                                               |
| `.resume()`     | Resumes reading after a pause.                                                                                                                           |
| `.isPaused()`   | Returns `true` if the reader is currently paused.                                                                                                        |
| `.destroy()`    | Stops reading and cleans up the underlying stream.                                                                                                       |
| `'row'` event   | Fired for each row. Receives `{ row, sheetName, rowNumber }`.                                                                                            |
| `'end'` event   | Fired when reading is complete.                                                                                                                          |
| `'error'` event | Fired on any read error. Receives the `Error` object.                                                                                                    |

### Values of the cells

All the values of a CSV are strings. In an Excel file they depend on the cell:

| Cell                      | Value                                                                                  |
| ------------------------- | -------------------------------------------------------------------------------------- |
| Text, number, true/false  | `string`, `number`, `boolean`                                                          |
| Date                      | `number`: the serial number of Excel. Use `ExcelUtils.excelSerialToDate` to convert it |
| Formula                   | `{ formula, result }`. In `.xlsx`, the cells that were filled down have `formula: ''`  |
| Error                     | `{ error: '#N/A' }`                                                                    |
| Text with several formats | `{ richText: [{ font, text }] }` (only `.xlsx`)                                        |
| Empty                     | The key is not in the row                                                              |

> `.xlsx` and `.csv` files are streamed. The `.xls` format cannot be streamed, so those files are loaded into memory. They have 65,536 rows per sheet at most.

### `ExcelUtils.excelSerialToDate(serial)`

Converts an Excel serial date number into a JavaScript `Date`. Handy when you encounter raw numeric dates in spreadsheet cells.

```ts
ExcelUtils.excelSerialToDate(44927) // → 2023-01-01T00:00:00.000Z
```

### Type exports

- **`RowEvent`** — Signature of the `'row'` event listener: `(params: { row: object; sheetName: string; rowNumber: number }) => void`
- **`EndEvent`** — Signature of the `'end'` event listener: `() => void`
- **`ErrorEvent`** — Signature of the `'error'` event listener: `(error: Error) => void`

---

## 🚀 Usage examples

### Basic CSV reading

```ts
import { sheetToJson } from 'sheet-to-json'

const reader = sheetToJson({ path: './users.csv' })

reader.on('row', ({ row, rowNumber }) => {
  console.log(`Row ${rowNumber}:`, row)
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

reader.on('end', () => console.log('All sheets processed.'))
reader.start()
```

### Custom headers

If the file doesn't have a header row — or you want to override the existing one — pass your own:

```ts
const reader = sheetToJson({
  path: './raw-data.csv',
  headers: [['id', 'full_name', 'email', 'created_at']],
  includeFirstRow: true,
})

reader.on('row', ({ row }) => {
  // row is typed with your custom keys: { id, full_name, email, created_at }
  console.log(row)
})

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
  path: './users.csv',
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

| Flag | Alias             | Description                                                            |
| ---- | ----------------- | ---------------------------------------------------------------------- |
| `-p` | `--path`          | Path to the file. Can also be passed as the first positional argument. |
| `-e` | `--encoding`      | File encoding (default: `utf-8`).                                      |
| `-d` | `--delimiter`     | Character between the fields, such as `";"` or `"\t"` (CSV only).      |
| `-h` | `--headers`       | Comma-separated list of header names (e.g. `"id,name,email"`).         |
| `-i` | `--include-first` | Include the first row as data. Without `-h`, it also gives the keys.   |
| `-n` | `--number-rows`   | Maximum number of rows to read.                                        |
| `-s` | `--sheet-name`    | Read only the sheet with this name (Excel only).                       |
| `-o` | `--output`        | Write output to a `.json` file instead of stdout.                      |
|      | `--help`          | Show the help message.                                                 |
|      | `--version`       | Print the package version.                                             |

### Examples

```bash
# Stream a CSV to stdout (one JSON object per line)
sheet-to-json data.csv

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

# Combine options
sheet-to-json data.csv -h "id,name,email" -i -n 500 -o output.json
```

When `-o` is omitted, each row is printed to stdout as a single JSON line — this makes it easy to pipe into other tools like `jq`, `grep`, or another script.

Press `Ctrl+C` at any time to stop reading gracefully.

---

## 🧩 Node.js compatibility

The latest version needs Node.js 22.2 or later. On an older Node.js, install version 1.2.0:

| Node.js       | Compatible version of `sheet-to-json` | Install                           |
| ------------- | ------------------------------------- | --------------------------------- |
| 22.2 or later | Later than 1.2.0 (latest)             | `npm install sheet-to-json`       |
| 18.0 to 22.1  | 1.2.0                                 | `npm install sheet-to-json@1.2.0` |
| Older than 18 | Not supported                         | —                                 |

Version 1.2.0 has these limitations, which later versions do not have:

- It does not read `.xls` files.
- With some `.xlsx` files that have several sheets, it can miss rows or give `{ sharedString: 2 }` in place of a text.
- It splits a CSV row when a quoted field contains a line break.
- It has no `delimiter` option, so a CSV file must be separated by commas.
- It has no `filters` option.

---

## 📄 License

MIT
