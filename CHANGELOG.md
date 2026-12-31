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
