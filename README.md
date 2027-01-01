# sheet-to-json

[![Test coverage: 100%](https://img.shields.io/badge/coverage-100%25-brightgreen)](https://github.com/julioolivares/sheet-to-json/tree/main/tests)

A streaming library that converts Excel (.xlsx, .xls) and CSV files into JSON objects — row by row, sheet by sheet. It streams the file and emits each row as a plain JavaScript object via events, so it can handle large files without loading everything into memory. The file can be in your computer or at a public URL. It also ships with a CLI for quick conversions from the terminal.

## Table of Contents

- [Installation](#installation)
- [API](#api)
- [Usage examples](#usage-examples)
  - [Basic](#basic)
  - [Filter and transform the rows](#filter-and-transform-the-rows)
  - [Headers](#headers)
  - [Excel files with several sheets](#excel-files-with-several-sheets)
    - [Read only one sheet with `sheetName`](#read-only-one-sheet-with-sheetname)
  - [Advanced](#advanced)
- [CLI](#cli)
- [Node.js compatibility](#nodejs-compatibility)
- [License](#license)

## Installation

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

> **Requires Node.js 22.2 or later.** For older versions, see [Node.js compatibility](#nodejs-compatibility).

---

## API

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
| `headers` | `string[]` or `string[][]` | — | Custom names for the columns. If omitted, the headers of the file are used as keys. With several sheets, [one list for each sheet](#one-sheet-or-several). |
| `headerRow` | `number` | `1` | Number of the row that has the headers. The rows above it, such as a title, are not emitted. It is the same for all the sheets. |
| `includeFirstRow` | `boolean` | `false` | When `true`, the first row is also emitted as data. It is still used as keys, unless `headers` is given. |
| `maxRows` | `number` | — | Stop reading after emitting this many data rows. |
| `sheetName` | `string` | — | [Read only the sheet with this name](#read-only-one-sheet-with-sheetname) (Excel only). If omitted, all sheets are read. If no sheet has this name, there is an `'error'` event. |
| `mappers` | `Function` or `Function[]` | — | Transforms each emitted row: it receives the row and returns the new one. With several sheets, [one function for each sheet](#one-sheet-or-several). |
| `filters` | `Function` or `Function[]` | — | Receives each row, and returns `false` for the ones that must not be emitted. With several sheets, [one function for each sheet](#one-sheet-or-several). |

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

### One sheet or several

The form of `headers`, `mappers` and `filters` depends on how many sheets are read:

| What you read | Form | Example |
| --- | --- | --- |
| A CSV, or an Excel file with one sheet | The function or the list of names | `filters: fn` |
| Only one sheet of an Excel file with several, with `sheetName` | The function or the list of names | `sheetName: 'Orders', filters: fn` |
| All the sheets of an Excel file with several | An array with one element for each sheet, in order | `filters: [fn1, fn2]` |

- If several sheets are read, an option that is not an array gives an `'error'` event before the first row. The message has the names of the sheets. The empty and the hidden sheets also count.
- The array also works with one sheet, which uses its first element: `filters: [fn]` is the same as `filters: fn`.
- If the array has fewer elements than the file has sheets, the other sheets are read without that option.

See [the examples with several sheets](#excel-files-with-several-sheets).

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
import { ExcelUtils } from 'sheet-to-json'

const date = ExcelUtils.excelSerialToDate(44927)
console.log(date) // 2023-01-01T00:00:00.000Z
```

### Type exports

- **`RowEvent`** — Signature of the `'row'` event listener: `(params: { row: object; sheetName: string; rowNumber: number }) => void`
- **`EndEvent`** — Signature of the `'end'` event listener: `() => void`
- **`ErrorEvent`** — Signature of the `'error'` event listener: `(error: Error) => void`
- **`WarningEvent`** — Signature of the `'warning'` event listener: `(params: { message: string; sheetName: string; headers: string[] }) => void`

---

## Usage examples

They go from the simplest to the most complex. Each one is complete: copy it, change the path and run it.

| Example | What it uses |
| --- | --- |
| **Basic** | |
| [Read a CSV file](#read-a-csv-file) | `path` |
| [Read an Excel file](#read-an-excel-file) | `path` |
| [Get all the rows in an array](#get-all-the-rows-in-an-array) | `path` |
| [Read a CSV with another separator](#read-a-csv-with-another-separator) | `delimiter` |
| [Read a CSV with another encoding](#read-a-csv-with-another-encoding) | `encoding` |
| [Limit the number of rows](#limit-the-number-of-rows) | `maxRows` |
| **Filter and transform the rows** | |
| [Skip rows with `filters`](#skip-rows-with-filters) | `filters` |
| [Transform rows with `mappers`](#transform-rows-with-mappers) | `mappers` |
| [Use `filters` and `mappers` together](#use-filters-and-mappers-together) | `filters`, `mappers` |
| [Convert Excel dates](#convert-excel-dates) | `mappers`, `ExcelUtils` |
| [Get the results of the formulas](#get-the-results-of-the-formulas) | `mappers` |
| **Headers** | |
| [Read a file without headers](#read-a-file-without-headers) | `headers`, `includeFirstRow` |
| [Replace the headers of the file](#replace-the-headers-of-the-file) | `headers` |
| [Headers that are not in the first row](#headers-that-are-not-in-the-first-row) | `headerRow` |
| [Find columns with the same name](#find-columns-with-the-same-name) | `'warning'` event |
| [Keep the values of the columns with the same name](#keep-the-values-of-the-columns-with-the-same-name) | `headers` |
| **Excel files with several sheets** | |
| [Read all the sheets](#read-all-the-sheets) | `path` |
| [Read only one sheet with `sheetName`](#read-only-one-sheet-with-sheetname) | `sheetName` |
| [Filter and transform only one sheet](#filter-and-transform-only-one-sheet) | `sheetName`, `filters`, `mappers` |
| [Filter and transform each sheet](#filter-and-transform-each-sheet) | `filters`, `mappers` |
| [Replace the headers of each sheet](#replace-the-headers-of-each-sheet) | `headers` |
| [Transform only some sheets](#transform-only-some-sheets) | `mappers` |
| [Skip a sheet](#skip-a-sheet) | `filters` |
| [Group the rows by sheet](#group-the-rows-by-sheet) | `path` |
| [When the sheet does not exist](#when-the-sheet-does-not-exist) | `'error'` event |
| [When an option needs an array](#when-an-option-needs-an-array) | `'error'` event |
| **Advanced** | |
| [Read a file from a URL](#read-a-file-from-a-url) | `path` |
| [Pause and resume (back-pressure)](#pause-and-resume-back-pressure) | `pause`, `resume` |
| [Stop before the end of the file](#stop-before-the-end-of-the-file) | `destroy` |

### Basic

The examples with `users.csv` and `users.xlsx` read this table:

| name | age | city |
| --- | --- | --- |
| Alice | 30 | New York |
| Bob | 25 | London |

#### Read a CSV file

```ts
import { sheetToJson } from 'sheet-to-json'

const reader = sheetToJson({ path: './users.csv' })

reader.on('row', ({ row, rowNumber }) => {
  console.log(rowNumber, row)
  // 2 { name: 'Alice', age: '30', city: 'New York' }
  // 3 { name: 'Bob', age: '25', city: 'London' }
})

reader.on('end', () => console.log('Done!'))
reader.on('error', (err) => console.error(err.message))

reader.start()
```

#### Read an Excel file

It is the same code. The numbers of an Excel file are numbers, not strings:

```ts
import { sheetToJson } from 'sheet-to-json'

const reader = sheetToJson({ path: './users.xlsx' })

reader.on('row', ({ row }) => {
  console.log(row)
  // { name: 'Alice', age: 30, city: 'New York' }
  // { name: 'Bob', age: 25, city: 'London' }
})

reader.on('end', () => console.log('Done!'))
reader.on('error', (err) => console.error(err.message))

reader.start()
```

If the file has several sheets, all of them are read. To read only one, [use `sheetName`](#read-only-one-sheet-with-sheetname).

#### Get all the rows in an array

Put the reader in a promise, and wait for it:

```ts
import { sheetToJson } from 'sheet-to-json'

function readRows(path: string): Promise<object[]> {
  return new Promise((resolve, reject) => {
    const rows: object[] = []
    const reader = sheetToJson({ path })

    reader.on('row', ({ row }) => rows.push(row))
    reader.on('end', () => resolve(rows))
    reader.on('error', reject)

    reader.start()
  })
}

try {
  const rows = await readRows('./users.csv')
  console.log(rows.length, rows[0])
  // 2 { name: 'Alice', age: '30', city: 'New York' }
} catch (err) {
  console.error(err)
}
```

This keeps all the rows in memory, so do not use it with very large files.

#### Read a CSV with another separator

```ts
import { sheetToJson } from 'sheet-to-json'

const reader = sheetToJson({
  path: './semicolons.csv', // name;age;city
  delimiter: ';',
})

reader.on('row', ({ row }) => {
  console.log(row)
  // { name: 'Alice', age: '30', city: 'New York' }
  // { name: 'Bob', age: '25', city: 'London' }
})

reader.on('end', () => console.log('Done!'))
reader.on('error', (err) => console.error(err.message))

reader.start()
```

For a file separated by tabs, use `delimiter: '\t'`.

#### Read a CSV with another encoding

If the accents look wrong, such as `Mar�a`, the file is probably not in UTF-8. The CSV files of older programs are usually in `latin1`:

```ts
import { sheetToJson } from 'sheet-to-json'

const reader = sheetToJson({
  path: './old-program.csv',
  encoding: 'latin1',
})

reader.on('row', ({ row }) => {
  console.log(row)
  // { name: 'María', city: 'Málaga' }
})

reader.on('end', () => console.log('Done!'))
reader.on('error', (err) => console.error(err.message))

reader.start()
```

#### Limit the number of rows

```ts
import { sheetToJson } from 'sheet-to-json'

const reader = sheetToJson({
  path: './users.csv',
  maxRows: 1,
})

reader.on('row', ({ row }) => {
  console.log(row) // { name: 'Alice', age: '30', city: 'New York' }
})

reader.on('end', () => console.log('Done!'))
reader.on('error', (err) => console.error(err.message))

reader.start()
```

The rest of the file is not read. The row of the headers does not count.

### Filter and transform the rows

#### Skip rows with `filters`

Use a filter to emit only the rows your app needs. Return `true` to emit the row. With `false`, or any other falsy value, the row is skipped.

```ts
import { sheetToJson } from 'sheet-to-json'

const reader = sheetToJson({
  path: './users.csv',
  filters: (row) => row.city === 'London',
})

reader.on('row', ({ row, rowNumber }) => {
  console.log(rowNumber, row) // 3 { name: 'Bob', age: '25', city: 'London' }
})

reader.on('end', () => console.log('Done!'))
reader.on('error', (err) => console.error(err.message))

reader.start()
```

The skipped rows do not count for `maxRows`, and `rowNumber` is still the position of the row in the file.

#### Transform rows with `mappers`

Use a mapper to convert each row into the object your app actually needs. You can also write the types of both:

```ts
import { sheetToJson } from 'sheet-to-json'

interface CsvRow {
  name: string
  age: string
  city: string
}

interface User {
  fullName: string
  age: number
}

const reader = sheetToJson({
  path: './users.csv',
  mappers: (row: CsvRow): User => ({
    fullName: row.name,
    age: Number(row.age),
  }),
})

reader.on('row', ({ row }) => {
  console.log(row)
  // { fullName: 'Alice', age: 30 }
  // { fullName: 'Bob', age: 25 }
})

reader.on('end', () => console.log('Done!'))
reader.on('error', (err) => console.error(err.message))

reader.start()
```

#### Use `filters` and `mappers` together

The filter receives the original row, and the mapper only the rows that the filter accepts:

```ts
import { sheetToJson } from 'sheet-to-json'

const reader = sheetToJson({
  path: './users.csv',
  filters: (row) => Number(row.age) >= 30,
  mappers: (row) => ({ fullName: row.name, age: Number(row.age) }),
})

reader.on('row', ({ row }) => {
  console.log(row) // { fullName: 'Alice', age: 30 }
})

reader.on('end', () => console.log('Done!'))
reader.on('error', (err) => console.error(err.message))

reader.start()
```

#### Convert Excel dates

Excel saves the dates as numbers. Convert them in a mapper:

```ts
import { sheetToJson, ExcelUtils } from 'sheet-to-json'

const reader = sheetToJson({
  path: './birthdays.xlsx',
  mappers: (row) => ({
    name: row.name,
    birthday: ExcelUtils.excelSerialToDate(row.birthday), // from 44927
  }),
})

reader.on('row', ({ row }) => {
  console.log(row) // { name: 'Alice', birthday: 2023-01-01T00:00:00.000Z }
})

reader.on('end', () => console.log('Done!'))
reader.on('error', (err) => console.error(err.message))

reader.start()
```

#### Get the results of the formulas

The value of a cell with a formula is an object with the formula and its result. To keep only the result, use a mapper:

```ts
import { sheetToJson } from 'sheet-to-json'

const reader = sheetToJson({
  path: './invoice.xlsx',
  mappers: (row) => ({
    product: row.product,
    total: row.total.result, // from { formula: 'B2*C2', result: 20 }
  }),
})

reader.on('row', ({ row }) => {
  console.log(row) // { product: 'Pen', total: 20 }
})

reader.on('end', () => console.log('Done!'))
reader.on('error', (err) => console.error(err.message))

reader.start()
```

### Headers

#### Read a file without headers

Give the names of its columns. Add `includeFirstRow`, because the first row is already data:

```ts
import { sheetToJson } from 'sheet-to-json'

const reader = sheetToJson({
  path: './raw-data.csv', // 1,Alice,alice@example.com
  headers: ['id', 'full_name', 'email'],
  includeFirstRow: true,
})

reader.on('row', ({ row }) => {
  console.log(row) // { id: '1', full_name: 'Alice', email: 'alice@example.com' }
})

reader.on('end', () => console.log('Done!'))
reader.on('error', (err) => console.error(err.message))

reader.start()
```

#### Replace the headers of the file

Give only `headers`. The first row, which has the old ones, is skipped:

```ts
import { sheetToJson } from 'sheet-to-json'

const reader = sheetToJson({
  path: './users.csv', // name,age,city
  headers: ['full_name', 'years', 'town'],
})

reader.on('row', ({ row }) => {
  console.log(row)
  // { full_name: 'Alice', years: '30', town: 'New York' }
  // { full_name: 'Bob', years: '25', town: 'London' }
})

reader.on('end', () => console.log('Done!'))
reader.on('error', (err) => console.error(err.message))

reader.start()
```

#### Headers that are not in the first row

Many reports have a title above the table. Use `headerRow` to say which row has the headers:

```ts
import { sheetToJson } from 'sheet-to-json'

const reader = sheetToJson({
  path: './sales.xlsx', // row 1: "Sales report 2026", row 2: empty, row 3: the headers
  headerRow: 3,
})

reader.on('row', ({ row, rowNumber }) => {
  console.log(rowNumber, row) // 4 { id: 1, total: 250 }
})

reader.on('end', () => console.log('Done!'))
reader.on('error', (err) => console.error(err.message))

reader.start()
```

In an Excel file, it is the number that Excel shows. In a CSV, the empty lines also count. If you also give `headers`, they replace the ones of that row.

#### Find columns with the same name

An object cannot have the same key twice, so each row keeps only one of the values. The reader tells you with the `'warning'` event:

```ts
import { sheetToJson } from 'sheet-to-json'

const reader = sheetToJson({
  path: './contacts.csv', // id,phone,phone
})

reader.on('warning', ({ message, headers }) => {
  console.warn(message)
  console.warn(headers) // [ 'phone' ]
})

reader.on('row', ({ row }) => {
  console.log(row) // { id: '1', phone: '777' }
})

reader.on('end', () => console.log('Done!'))
reader.on('error', (err) => console.error(err.message))

reader.start()
```

Without a listener for it, Node.js shows the message in the console.

#### Keep the values of the columns with the same name

Give the columns different names:

```ts
import { sheetToJson } from 'sheet-to-json'

const reader = sheetToJson({
  path: './contacts.csv', // id,phone,phone
  headers: ['id', 'home_phone', 'work_phone'],
})

reader.on('row', ({ row }) => {
  console.log(row) // { id: '1', home_phone: '555', work_phone: '777' }
})

reader.on('end', () => console.log('Done!'))
reader.on('error', (err) => console.error(err.message))

reader.start()
```

### Excel files with several sheets

The file of these examples, `report.xlsx`, has two sheets. `Users`:

| id | name | city |
| --- | --- | --- |
| 1 | Alice | New York |
| 2 | Bob | London |

And `Orders`:

| id | total |
| --- | --- |
| 10 | 250 |
| 11 | 40 |

#### Read all the sheets

They are read one after the other, in the order of the file. `sheetName` tells you the sheet of each row:

```ts
import { sheetToJson } from 'sheet-to-json'

const reader = sheetToJson({ path: './report.xlsx' })

reader.on('row', ({ row, sheetName, rowNumber }) => {
  console.log(sheetName, rowNumber, row)
  // Users 2 { id: 1, name: 'Alice', city: 'New York' }
  // Users 3 { id: 2, name: 'Bob', city: 'London' }
  // Orders 2 { id: 10, total: 250 }
  // Orders 3 { id: 11, total: 40 }
})

reader.on('end', () => console.log('All the sheets were read'))
reader.on('error', (err) => console.error(err.message))

reader.start()
```

`'end'` is emitted only once, after the last sheet.

#### Read only one sheet with `sheetName`

Give the name of the sheet, and the rows of the other ones are not read:

```ts
import { sheetToJson } from 'sheet-to-json'

const reader = sheetToJson({
  path: './report.xlsx',
  sheetName: 'Orders',
})

reader.on('row', ({ row }) => {
  console.log(row)
  // { id: 10, total: 250 }
  // { id: 11, total: 40 }
})

reader.on('end', () => console.log('Done!'))
reader.on('error', (err) => console.error(err.message))

reader.start()
```

The name has to be the same as in the file, also the capital letters. Otherwise, [the reader emits `'error'`](#when-the-sheet-does-not-exist).

#### Filter and transform only one sheet

Because only one sheet is read, `filters`, `mappers` and `headers` do not need an array:

```ts
import { sheetToJson } from 'sheet-to-json'

const reader = sheetToJson({
  path: './report.xlsx',
  sheetName: 'Orders',
  filters: (order) => order.total > 100,
  mappers: (order) => ({ orderId: order.id, total: order.total }),
})

reader.on('row', ({ row }) => {
  console.log(row) // { orderId: 10, total: 250 }
})

reader.on('end', () => console.log('Done!'))
reader.on('error', (err) => console.error(err.message))

reader.start()
```

#### Filter and transform each sheet

Give an array with one function for each sheet, in the order of the file:

```ts
import { sheetToJson } from 'sheet-to-json'

const reader = sheetToJson({
  path: './report.xlsx',
  filters: [
    (user) => user.city === 'London', // Users
    (order) => order.total > 100, // Orders
  ],
  mappers: [
    (user) => ({ userId: user.id, fullName: user.name }), // Users
    (order) => ({ orderId: order.id, total: order.total }), // Orders
  ],
})

reader.on('row', ({ row, sheetName }) => {
  console.log(sheetName, row)
  // Users { userId: 2, fullName: 'Bob' }
  // Orders { orderId: 10, total: 250 }
})

reader.on('end', () => console.log('Done!'))
reader.on('error', (err) => console.error(err.message))

reader.start()
```

#### Replace the headers of each sheet

Give an array with one list of names for each sheet, in the order of the file:

```ts
import { sheetToJson } from 'sheet-to-json'

const reader = sheetToJson({
  path: './report.xlsx',
  headers: [
    ['user_id', 'full_name', 'city'], // Users
    ['order_id', 'amount'], // Orders
  ],
})

reader.on('row', ({ row, sheetName }) => {
  console.log(sheetName, row)
  // Users { user_id: 1, full_name: 'Alice', city: 'New York' }
  // Users { user_id: 2, full_name: 'Bob', city: 'London' }
  // Orders { order_id: 10, amount: 250 }
  // Orders { order_id: 11, amount: 40 }
})

reader.on('end', () => console.log('Done!'))
reader.on('error', (err) => console.error(err.message))

reader.start()
```

#### Transform only some sheets

For the sheets that do not change, use `(row) => row` as the mapper, or `() => true` as the filter:

```ts
import { sheetToJson } from 'sheet-to-json'

const reader = sheetToJson({
  path: './report.xlsx',
  mappers: [
    (user) => user, // Users: the same rows
    (order) => ({ ...order, currency: 'USD' }), // Orders
  ],
})

reader.on('row', ({ row, sheetName }) => {
  console.log(sheetName, row)
  // Users { id: 1, name: 'Alice', city: 'New York' }
  // Users { id: 2, name: 'Bob', city: 'London' }
  // Orders { id: 10, total: 250, currency: 'USD' }
  // Orders { id: 11, total: 40, currency: 'USD' }
})

reader.on('end', () => console.log('Done!'))
reader.on('error', (err) => console.error(err.message))

reader.start()
```

#### Skip a sheet

Its filter always returns `false`:

```ts
import { sheetToJson } from 'sheet-to-json'

const reader = sheetToJson({
  path: './report.xlsx',
  filters: [
    () => false, // Users: no rows
    () => true, // Orders: all the rows
  ],
})

reader.on('row', ({ row }) => {
  console.log(row)
  // { id: 10, total: 250 }
  // { id: 11, total: 40 }
})

reader.on('end', () => console.log('Done!'))
reader.on('error', (err) => console.error(err.message))

reader.start()
```

#### Group the rows by sheet

```ts
import { sheetToJson } from 'sheet-to-json'

const sheets: Record<string, object[]> = {}

const reader = sheetToJson({ path: './report.xlsx' })

reader.on('row', ({ row, sheetName }) => {
  sheets[sheetName] ??= []
  sheets[sheetName].push(row)
})

reader.on('end', () => {
  console.log(sheets.Users) // [ { id: 1, name: 'Alice', city: 'New York' }, { id: 2, name: 'Bob', city: 'London' } ]
  console.log(sheets.Orders) // [ { id: 10, total: 250 }, { id: 11, total: 40 } ]
})
reader.on('error', (err) => console.error(err.message))

reader.start()
```

This keeps all the rows in memory, so do not use it with very large files.

#### When the sheet does not exist

If no sheet has the name of `sheetName`, the reader emits `'error'` with the names of the sheets of the file:

```ts
import { sheetToJson } from 'sheet-to-json'

const reader = sheetToJson({
  path: './report.xlsx',
  sheetName: 'orders', // it is called Orders
})

reader.on('row', ({ row }) => {
  console.log(row)
})

reader.on('end', () => console.log('Done!'))
reader.on('error', (err) => {
  console.error(err.message)
  // The Excel file has no sheet "orders". Its sheets are: "Users", "Orders".
})

reader.start()
```

#### When an option needs an array

A function or a simple list of names does not say which sheet it is for. If several sheets are read, the reader emits `'error'` before the first row:

```ts
import { sheetToJson } from 'sheet-to-json'

const reader = sheetToJson({
  path: './report.xlsx',
  filters: (user) => user.city === 'London', // for Users or for Orders?
})

reader.on('row', ({ row }) => {
  console.log(row)
})

reader.on('end', () => console.log('Done!'))
reader.on('error', (err) => {
  console.error(err.message)
  // The Excel file has 2 sheets: "Users", "Orders". The option "filters" must be an array with one function for each sheet, in order. To read only one sheet, use the option "sheetName".
})

reader.start()
```

To solve it, [give a function for each sheet](#filter-and-transform-each-sheet) or [read only one of them](#filter-and-transform-only-one-sheet).

### Advanced

#### Read a file from a URL

Give the URL instead of a path. It works with any public file, and the URL does not need an extension:

```ts
import { sheetToJson } from 'sheet-to-json'

const reader = sheetToJson({ path: 'https://example.com/users.xlsx' })

reader.on('row', ({ row }) => {
  console.log(row)
  // { name: 'Alice', age: 30, city: 'New York' }
  // { name: 'Bob', age: 25, city: 'London' }
})

reader.on('end', () => console.log('Done!'))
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

#### Pause and resume (back-pressure)

If you do something slow with each row, such as saving it, pause the reader until it ends. Otherwise, the rows are read faster than they are saved, and they accumulate in memory:

```ts
import { setTimeout as wait } from 'node:timers/promises'
import { sheetToJson } from 'sheet-to-json'

/** Replace it with your own code. */
async function saveToDatabase(row: object): Promise<void> {
  await wait(100)
  console.log('Saved:', row)
  // Saved: { name: 'Alice', age: '30', city: 'New York' }
  // Saved: { name: 'Bob', age: '25', city: 'London' }
}

const reader = sheetToJson({ path: './users.csv' })

reader.on('row', async ({ row }) => {
  reader.pause()
  try {
    await saveToDatabase(row)
  } catch (err) {
    console.error('Not saved:', row, err)
  }
  reader.resume()
})

reader.on('end', () => console.log('All the rows were read'))
reader.on('error', (err) => console.error(err.message))

reader.start()
```

#### Stop before the end of the file

When you have what you need, `destroy` closes the file. `'end'` is also emitted:

```ts
import { sheetToJson } from 'sheet-to-json'

const reader = sheetToJson({ path: './users.csv' })

reader.on('row', ({ row }) => {
  const user = row as { name: string; age: string; city: string }
  if (user.name !== 'Alice') return

  console.log('Found:', user) // Found: { name: 'Alice', age: '30', city: 'New York' }
  reader.destroy()
})

reader.on('end', () => console.log('Done!'))
reader.on('error', (err) => console.error(err.message))

reader.start()
```

---

## CLI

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
| `-h` | `--headers` | Comma-separated list of header names (e.g. `"id,name,email"`). In an Excel file with several sheets, they are for the first one. |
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

## Node.js compatibility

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

## License

MIT
