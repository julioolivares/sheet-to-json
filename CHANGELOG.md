## [2.3.0](https://github.com/julioolivares/sheet-to-json/compare/v2.2.0...v2.3.0) (2027-01-01)

### Features

* emit an error with the names of the sheets when sheetName does not exist ([37fea93](https://github.com/julioolivares/sheet-to-json/commit/37fea931fa3f3e60899cda770a13230b65d8ddb9))

### Documentation

* give the complete code of every example and add the missing ones ([0022596](https://github.com/julioolivares/sheet-to-json/commit/00225969af48e6c61d5ee7e6321ed3e7c717f769))

### Tests

* measure the coverage without compiling and require 99% ([9f5785c](https://github.com/julioolivares/sheet-to-json/commit/9f5785cc4ba076322678c991a1cf7c4c0dc1c5f0))

## [2.2.0](https://github.com/julioolivares/sheet-to-json/compare/v2.1.0...v2.2.0) (2027-01-01)

### Features

* accept a single function or list of names in filters, mappers and headers ([1fa6b52](https://github.com/julioolivares/sheet-to-json/commit/1fa6b52a9732156d8fbe2b59f531c5fbbcac9f22))

### Documentation

* order the examples by difficulty and add files with several sheets ([56a73ab](https://github.com/julioolivares/sheet-to-json/commit/56a73ab4bfdc290c37879d9aecf446eb043806b5))

### Tests

* cover the options for files with one sheet and with several ([392c95f](https://github.com/julioolivares/sheet-to-json/commit/392c95fc283d5767c74917e02114bb5ef78a0370))

### Miscellaneous Chores

* include every type of commit in the changelog ([06cd7a2](https://github.com/julioolivares/sheet-to-json/commit/06cd7a29b38a503dee925fa8e317d8823645ff7e))

## [2.1.0](https://github.com/julioolivares/sheet-to-json/compare/v2.0.0...v2.1.0) (2026-12-31)

### Features

* Read public files from a URL in `path`, also in the CLI: `https://`, `http://`, `s3://`, `gs://`, `ftp://` and `file://`. The format is detected by the content, so the URL does not need an extension.
* Read tables that do not start in the first row, with the new `headerRow` option or `-r` in the CLI.
* Emit the new `warning` event when several columns have the same name, because each row keeps only one of their values. Without a listener, Node.js shows the warning in the console.

### Bug Fixes

* **Excel:** do not emit the headers as a row of data when the table starts in a lower row.
* Use `''` as the key of the columns without a header in every format. It was `"undefined"` in Excel files, and when `headers` has fewer names than columns, so change your code if it reads `row.undefined`.
* **Excel:** do not mark as `true` the formats that are turned off in a text with several formats, such as bold.
* **Excel:** give the `theme` of the color of a font as a number. It was a text, so change your code if it compares it with `'1'`.

### Dependencies

* Add `basic-ftp`, which is only loaded to read `ftp://` URLs.

## [2.0.0](https://github.com/julioolivares/sheet-to-json/compare/v1.2.0...v2.0.0) (2026-12-31)

### ⚠ BREAKING CHANGES

* **Node.js 22.2 or later is required.** On Node.js 18 to 22.1, use `sheet-to-json@1.2.0`.
* **`end` waits for `resume()`.** If you pause the reader and never resume it, `end` is not emitted.
* **The results of `.xlsx` formulas are complete.** Results such as `0`, `false` or an error were missing, and `true` was given as `1`. Now you get `{ formula, result: 0 }` or `{ formula, result: true }`.
* **Columns without a header no longer move the other values.** Each value stays under its own header. If you worked around this, remove the workaround.
* **A CSV with a quote that is never closed emits `error`**, instead of rows with wrong data.

### Features

* Skip rows with the new `filters` option: one function per sheet, like `mappers`. Rows are not emitted when it returns a falsy value.
* Read `.xls` files, also from Excel 95.
* Read CSV files with other separators, with the `delimiter` option or `-d` in the CLI.

### Bug Fixes

* **CSV:** keep line breaks inside quoted fields, instead of splitting the row.
* **CSV:** remove the byte order mark from the first header.
* **CSV:** accept the `.CSV` extension in capital letters.
* **Excel:** read `.xlsx` files that failed with `Cannot read properties of undefined`.
* **Excel:** do not miss rows or return `{ sharedString: 2 }` in some files with several sheets.
* **Excel:** emit an error when a damaged file has invalid text references.
* **Reader:** emit `end` once when an Excel file reaches `maxRows`. It was emitted twice.
* **Reader:** never emit a row after `end`.
* **Reader:** ignore `start()` while the file is being read. It duplicated the rows.
* **CLI:** show errors in one line, without the stack trace.
* **CLI:** write the output file with the rows read so far when you press Ctrl+C.

### Dependencies

* Replace `exceljs` with `yauzl`, `sax`, `csv-parse` and `@e965/xlsx`.
