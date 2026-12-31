## [2.1.0](https://github.com/julioolivares/sheet-to-json/compare/v2.0.0...v2.1.0) (2026-12-31)

### Features

* add changelog for version 2.1.0 with new features and bug fixes ([14bca93](https://github.com/julioolivares/sheet-to-json/commit/14bca9360029be6d1389a500615d035d7bda1e53))
* read public files from URLs, add headerRow and warn about repeated columns ([d5fd6bd](https://github.com/julioolivares/sheet-to-json/commit/d5fd6bd7609f8b1558b4bd42164bd12bfa3c677c))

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

### Features

* add changelog and releasing guide, update package.json for versioning ([cff4351](https://github.com/julioolivares/sheet-to-json/commit/cff435131960dc0b0f339d7b40b607efb10bac95))
* add filters option to skip rows ([a4f7a76](https://github.com/julioolivares/sheet-to-json/commit/a4f7a76c5374c07f2289549679f5a3767f0dc935))
* add support for custom CSV delimiters and improve error handling ([15c3554](https://github.com/julioolivares/sheet-to-json/commit/15c35548885cdf8989e37f186b238e6be127f74e))
* update .prettierignore, enhance README.md, and add release check script ([d622c61](https://github.com/julioolivares/sheet-to-json/commit/d622c6162d20c41e3de4b5625836eebde2bf11eb))

### Bug Fixes

* avoid wrong or duplicated rows and split modules by concern ([4745fb6](https://github.com/julioolivares/sheet-to-json/commit/4745fb64ad6f0d9320e245836c635419df35f34a))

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
