import { describe, it } from 'node:test'
import assert from 'node:assert/strict'
import { readdir } from 'node:fs/promises'
import path from 'node:path'
import { ExcelUtils } from '../src/index'
import { BIT_FLIPS_COUNT, longTexts } from './fixtures/data'
import { FIXTURES, fixture, readAll, rowsOf } from './helpers'

const HEADERS = [Array.from('abcdefghij')]
/** Every row of a file, with the letter of the column as key. */
const cells = (name: string) => rowsOf(fixture(`xlsx/${name}.xlsx`), { headers: HEADERS, includeFirstRow: true })

describe('XLSX – values of the cells', () => {
    it('should read every type of cell', async () => {
        assert.deepEqual(await cells('cell-types'), [
            { a: -1500, b: 'shared', c: 'inline', d: false, e: true, f: { error: '#N/A' }, g: '<x> & y', i: 0 },
        ])
    })

    it('should read formulas with their result, also when it is 0, false, a text or an error', async () => {
        assert.deepEqual(await cells('formulas'), [
            {
                a: { formula: 'B1-B1', result: 0 },
                b: { formula: 'FALSE()', result: false },
                c: { formula: '"a"&"b"', result: 'ab' },
                d: { formula: '1/0', result: { error: '#DIV/0!' } },
                e: { formula: 'NOW()' },
            },
        ])
    })

    it('should read the texts exactly: spaces, entities, emojis, escapes and phonetic guides', async () => {
        assert.deepEqual(await cells('exact-texts'), [
            { a: '  a\nb ', b: '😀 &amp; <b> ñ', c: 'x\r_x0041_', d: '東京' },
        ])
    })

    it('should read an empty text as a value, but leave out the empty shared strings', async () => {
        assert.deepEqual(await cells('empty-texts'), [{ a: { formula: '""', result: '' }, b: '', c: '' }])
    })

    it('should read a text with several formats', async () => {
        assert.deepEqual(await cells('rich-text'), [
            {
                a: {
                    richText: [
                        { font: null, text: 'a ' },
                        { font: { bold: true, size: 12, color: { argb: 'FFFF0000' }, name: 'Arial' }, text: 'b' },
                    ],
                },
            },
        ])
    })

    it('should read the italic, underline, strike, outline, superscript, family and charset of a font', async () => {
        assert.deepEqual(await cells('font-properties'), [
            {
                a: {
                    richText: [
                        { font: null, text: '10 m' },
                        { font: { vertAlign: 'superscript', name: 'Calibri', family: 2, charset: 0 }, text: '2' },
                        { font: { italic: true, underline: true }, text: 'new' },
                        { font: { strike: true, outline: true }, text: 'old' },
                    ],
                },
            },
        ])
    })

    it('should not mark the formats that are turned off', async () => {
        const [{ a }] = await cells('formats-turned-off')
        assert.deepEqual(a.richText, [
            { font: { bold: true, size: 11 }, text: 'bold ' },
            { font: { size: 11 }, text: 'normal ' },
            { font: { bold: true, italic: true, underline: true }, text: 'all' },
        ])
    })

    it('should read the colors of a font, also those of the theme', async () => {
        const [{ a }] = await cells('font-colors')
        assert.deepEqual(a.richText, [
            { font: { color: { argb: 'FF00FF00' } }, text: 'green ' },
            { font: { color: { theme: 0 } }, text: 'first ' },
            { font: { color: { theme: 4 } }, text: 'fifth' },
        ])
    })

    it('should leave out the phonetic guides of the texts that are in their cell', async () => {
        assert.deepEqual(await cells('phonetic-guides-in-cells'), [{ a: '東京', b: '大阪', c: 'next' }])
    })

    it('should leave out the values that are empty, and not read them as 0 or false', async () => {
        assert.deepEqual(await cells('empty-values'), [{ a: { formula: 'SUM(1,1)' }, d: 1 }])
    })

    it('should give dates as a serial number, for ExcelUtils', async () => {
        const [{ a, b }] = await cells('dates')
        assert.equal(a, 46024.5)
        assert.equal(b, 46024.5)
        assert.equal(ExcelUtils.excelSerialToDate(a).toISOString(), '2026-01-02T12:00:00.000Z')
    })

    it('should read dates written as text, without time, without time zone and with one', async () => {
        const [{ a, b, c, d }] = await cells('iso-dates')
        assert.deepEqual([a, b, c], [46024, 46024.5, 46024.5])
        assert.equal(ExcelUtils.excelSerialToDate(d).toISOString(), '2026-01-02T10:00:00.000Z')
    })

    it('should read more shared strings than fit in one block, and long texts', async () => {
        assert.deepEqual(await cells('long-texts'), longTexts.map((a) => ({ a })))
    })

    it('should read the shared strings after two that have half an emoji each', async () => {
        assert.deepEqual(await cells('half-emojis'), [
            { a: 'left\ufffd' },
            { a: '\ufffdright' },
            { a: 'ñ1' },
            { a: 'text 2' },
        ])
    })
})

describe('XLSX – position of the data', () => {
    it('should leave out the keys of the empty cells', async () => {
        assert.deepEqual(await rowsOf(fixture('xlsx/empty-cells.xlsx')), [{ c: 3 }])
    })

    it('should keep each value under its header when a column has none', async () => {
        assert.deepEqual(await rowsOf(fixture('xlsx/column-without-header.xlsx')), [{ id: 1, '': 'note', price: 9.5 }])
    })

    it('should keep each value under its header when the table does not start in column A', async () => {
        assert.deepEqual(await rowsOf(fixture('xlsx/starts-in-column-c.xlsx')), [{ x: 1, y: 2 }])
    })

    it('should use the text of the headers that are a formula or have several formats', async () => {
        assert.deepEqual(await rowsOf(fixture('xlsx/headers-with-format.xlsx')), [
            { name: 1, total: 2, 2026: 3 },
        ])
    })

    it('should give the row number of the sheet when there are gaps', async () => {
        const rows = await readAll(fixture('xlsx/gaps-between-rows.xlsx'))
        assert.deepEqual(rows.map(({ rowNumber, row }) => [rowNumber, row]), [[5, { a: 1 }], [6, { a: 2 }]])
    })

    it('should read columns after Z', async () => {
        assert.deepEqual(await rowsOf(fixture('xlsx/columns-after-z.xlsx')), [{ aa: 1, last: 2 }])
    })
})

describe('XLSX – sheets', () => {
    it('should read all the sheets with their names, wherever the names are in the file', async () => {
        assert.deepEqual(await readAll(fixture('xlsx/sheet-names.xlsx')), [
            { sheetName: 'Año', rowNumber: 2, row: { a: 1 } },
            { sheetName: 'B & C', rowNumber: 2, row: { b: 2 } },
        ])
    })

    it('should use the headers and the mapper of each sheet', async () => {
        const file = path.join(FIXTURES, 'mapper-multi-sheet.xlsx')
        const rows = await readAll(file, {
            headers: [['id', 'fullName']],
            mappers: [(row) => ({ sheet: 1, ...row }), (row) => ({ sheet: 2, ...row })],
        })
        assert.deepEqual(rows.map(({ sheetName, row }) => [sheetName, row]), [
            ['Users', { sheet: 1, id: 1, fullName: 'Alice' }],
            ['Stock', { sheet: 2, sku: 'ABC', qty: 8 }],
        ])
    })

    it('should use the filter of each sheet, and emit all the rows of a sheet without one', async () => {
        const file = path.join(FIXTURES, 'mapper-multi-sheet.xlsx')
        const users = { id: 1, name: 'Alice' }
        const stock = { sku: 'ABC', qty: 8 }
        assert.deepEqual(await rowsOf(file), [users, stock])
        assert.deepEqual(await rowsOf(file, { filters: [({ id }) => id === 1, ({ qty }) => qty > 8] }), [users])
        assert.deepEqual(await rowsOf(file, { filters: [({ id }) => id !== 1] }), [stock])
    })

    it('should count maxRows through all the sheets', async () => {
        assert.deepEqual(await rowsOf(fixture('xlsx/three-sheets.xlsx'), { maxRows: 2 }), [{ a: 1 }, { b: 2 }])
    })

    it('should find the sheets when the file does not say where its workbook is', async () => {
        assert.deepEqual(await rowsOf(fixture('xlsx/without-link-to-workbook.xlsx')), [{ a: 1 }])
    })

    it('should read files with prefixes in the tags and a byte order mark', async () => {
        assert.deepEqual(await cells('prefixes-and-bom'), [{ a: 9 }])
    })
})

describe('XLSX – damaged files', () => {
    it('should emit an error when the file is cut short', async () => {
        await assert.rejects(readAll(fixture('xlsx/cut-short.xlsx')), /Not a valid Excel file/)
    })

    it('should never give wrong data when one bit changes', async () => {
        const expected = await readAll(path.join(FIXTURES, 'mapper-multi-sheet.xlsx'))
        const names = await readdir(fixture('xlsx/bit-flips'))
        assert.equal(names.length, BIT_FLIPS_COUNT)
        for (const name of names) {
            const rows = await readAll(fixture(`xlsx/bit-flips/${name}`)).catch(() => null)
            if (rows) assert.deepEqual(rows, expected, name)
        }
    })

    it('should emit an error when the XML is not complete or not valid', async () => {
        for (const name of ['xml-cut-short', 'xml-wrong-order', 'xml-is-text', 'xml-empty']) {
            await assert.rejects(readAll(fixture(`xlsx/${name}.xlsx`)), /Invalid \.xlsx/, name)
        }
    })

    it('should emit an error for references that do not exist', async () => {
        await assert.rejects(readAll(fixture('xlsx/missing-shared-string.xlsx')), /shared string 5/)
        await assert.rejects(readAll(fixture('xlsx/without-shared-strings.xlsx')), /shared strings are missing/)
        await assert.rejects(readAll(fixture('xlsx/wrong-reference.xlsx')), /"ZZZZ1"/)
    })

    it('should emit an error, and not another text, when the index of a shared string is not valid', async () => {
        for (const name of ['not-a-number', 'decimal', 'negative', 'over-32-bits']) {
            await assert.rejects(readAll(fixture(`xlsx/shared-string-${name}.xlsx`)), /shared string .* does not exist/, name)
        }
    })

    it('should emit an error for files that are not Excel, are empty or have a password', async () => {
        await assert.rejects(readAll(fixture('xlsx/empty.xlsx')), /Not a valid Excel file/)
        await assert.rejects(readAll(fixture('xls/is-really-html.xls')), /Not a valid Excel file/)
        await assert.rejects(readAll(path.join(FIXTURES, 'password.xlsx')), /password/)
    })
})
