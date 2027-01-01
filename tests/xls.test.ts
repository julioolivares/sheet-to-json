import { describe, it } from 'node:test'
import assert from 'node:assert/strict'
import path from 'node:path'
import { sheetToJson } from '../src/index'
import { NUMBERS_COUNT, mixedRows } from './fixtures/data'
import { FIXTURES, fixture, readAll, rowsOf } from './helpers'

const LIBREOFFICE = path.join(FIXTURES, 'libreoffice.xls')

describe('XLS', () => {
    it('should read a file of LibreOffice with every type of value', async () => {
        const rows = await readAll(LIBREOFFICE, { sheetName: 'Año' })
        assert.equal(rows.length, 199)
        assert.deepEqual(rows[1], {
            sheetName: 'Año',
            rowNumber: 3,
            row: {
                id: 2,
                ñandú: 'niño €2',
                fecha: 43833.25,
                ok: { formula: 'true', result: true },
                calc: { formula: 'A3*0', result: 0 },
                err: { formula: '1/0', result: { error: '#DIV/0!' } },
                multi: 'a\nb "c", d',
            },
        })
    })

    it('should decode the texts of Excel 95, which are not Unicode', async () => {
        const rows = await readAll(path.join(FIXTURES, 'excel95.xls'))
        assert.deepEqual(rows[0], { sheetName: 'Año', rowNumber: 2, row: { id: 1, ñandú: 'José €5 ¿qué?', v: 1.5 } })
    })

    it('should tell .xls from .xlsx by the content, not by the extension', async () => {
        assert.deepEqual(await readAll(fixture('xlsx/is-really-xls.xlsx')), await readAll(LIBREOFFICE))
        assert.deepEqual((await rowsOf(fixture('xls/is-really-xlsx.xls')))[0], { id: 1, name: 'Alice' })
    })

    it('should support the same options as .xlsx', async () => {
        const file = fixture('xls/two-sheets.xls')
        assert.deepEqual(await rowsOf(file), [{ a: 1 }, { a: 2, b: 'x' }, { c: 3 }, { c: 4 }])
        assert.deepEqual(await rowsOf(file, { sheetName: 'Two' }), [{ c: 3 }, { c: 4 }])
        assert.deepEqual(await rowsOf(file, { maxRows: 3 }), [{ a: 1 }, { a: 2, b: 'x' }, { c: 3 }])
        assert.deepEqual(await rowsOf(file, { includeFirstRow: true, sheetName: 'Two', headers: [['z']] }), [
            { z: 'c' },
            { z: 3 },
            { z: 4 },
        ])
        assert.deepEqual(await rowsOf(file, { mappers: [({ a }) => a, ({ c }) => c * 10] }), [1, 2, 30, 40])
        assert.deepEqual(await rowsOf(file, { filters: [({ a }) => a > 1, ({ c }) => c < 4] }), [
            { a: 2, b: 'x' },
            { c: 3 },
        ])
    })

    it('should let the rest of the program run while it emits the rows', async () => {
        const file = fixture('xls/numbers.xls')
        assert.deepEqual(await rowsOf(file), Array.from({ length: NUMBERS_COUNT }, (_, n) => ({ n })))

        const rows = await new Promise<number>((resolve, reject) => {
            let rows = 0
            const reader = sheetToJson({ path: file })
            reader.on('row', () => {
                if (++rows === 1) setImmediate(() => reader.destroy())
            })
            reader.on('error', reject)
            reader.on('end', () => resolve(rows))
            reader.start()
        })
        assert.ok(rows < NUMBERS_COUNT, `destroy() had no effect until the last row (${rows})`)
    })

    it('should accept a formula whose result cannot be read and an unknown error', async () => {
        const [{ formula, error }] = await rowsOf(fixture('xls/unknown-values.xls'))
        assert.deepEqual(Object.keys(formula), ['formula'])
        assert.deepEqual(error, { error: '#ERROR!' })
    })

    it('should emit an error when the file names a sheet that it does not have', async () => {
        const file = fixture('xls/sheet-without-content.xls')
        const error = /^Error: The Excel file is damaged: the sheet "Two" has no content$/
        await assert.rejects(readAll(file), error)
        await assert.rejects(readAll(file, { sheetName: 'Two' }), error)
        assert.deepEqual(await rowsOf(file, { sheetName: 'One' }), [{ a: 1 }, { a: 2, b: 'x' }])
    })

    it('should emit an error when the file is cut short', async () => {
        for (const percent of [10, 50, 90]) {
            await assert.rejects(readAll(fixture(`xls/cut-at-${percent}-percent.xls`)), /damaged/)
        }
    })

    it('should emit an error with the reason when a number is cut short', async () => {
        await assert.rejects(readAll(fixture('xls/short-number.xls')), {
            message: 'The Excel file is damaged or has a password: XLS Xnum Buffer underflow',
        })
    })
})

describe('The same data in every format', () => {
    it('should be equal in .xls, .xlsx and .csv', async () => {
        // An empty text is an empty cell in Excel, and every value of a CSV is a text
        const inExcel = mixedRows.map(({ long, ...row }) => (long ? { ...row, long } : row))
        assert.deepEqual(await rowsOf(fixture('xls/mixed.xls')), inExcel)
        assert.deepEqual(await rowsOf(fixture('xlsx/mixed.xlsx')), inExcel)
        assert.deepEqual(
            await rowsOf(fixture('csv/mixed.csv')),
            mixedRows.map((row) => ({ ...row, number: String(row.number) }))
        )
    })
})
