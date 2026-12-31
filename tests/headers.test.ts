import { describe, it } from 'node:test'
import assert from 'node:assert/strict'
import path from 'node:path'
import { sheetToJson } from '../src/index'
import { FIXTURES, fixture, readAll, rowsOf } from './helpers'

type Options = Parameters<typeof sheetToJson>[0]

const TITLE_CSV = fixture('csv/title-above-table.csv')
const TITLE_XLSX = fixture('xlsx/title-above-table.xlsx')
const LOW_TABLE_XLSX = fixture('xlsx/starts-in-row-3.xlsx')
const REPEATED_CSV = fixture('csv/repeated-headers.csv')
const REPEATED_XLSX = fixture('xlsx/repeated-headers.xlsx')

/** Reads a whole file and returns its events in order. A row is its content, and a warning its data. */
function eventsOf(options: Options): Promise<unknown[]> {
    return new Promise((resolve, reject) => {
        const events: unknown[] = []
        sheetToJson(options)
            .on('warning', ({ message, ...data }) => {
                assert.match(message, /several columns with the same name/)
                events.push(data)
            })
            .on('row', ({ row }) => events.push(row))
            .on('error', reject)
            .on('end', () => resolve(events))
            .start()
    })
}

describe('Headers – headerRow', () => {
    it('should use the headers of the row asked for, and leave out the rows above it', async () => {
        assert.deepEqual(await readAll(TITLE_CSV, { headerRow: 3 }), [
            { sheetName: 'title-above-table.csv', rowNumber: 4, row: { id: '1', name: 'Ana' } },
            { sheetName: 'title-above-table.csv', rowNumber: 5, row: { id: '2', name: 'Eva' } },
        ])
    })

    it('should use the same row in every sheet of an Excel file', async () => {
        assert.deepEqual(await readAll(TITLE_XLSX, { headerRow: 3 }), [
            { sheetName: 'S', rowNumber: 4, row: { id: 1, name: 'Ana' } },
            { sheetName: 'T', rowNumber: 4, row: { x: 5 } },
        ])
    })

    it('should use the next row when the one asked for is empty', async () => {
        assert.deepEqual(await rowsOf(TITLE_XLSX, { headerRow: 2, sheetName: 'S' }), [{ id: 1, name: 'Ana' }])
    })

    it('should work together with headers, includeFirstRow and maxRows', async () => {
        const headers = [['a', 'b']]
        assert.deepEqual(await rowsOf(TITLE_CSV, { headerRow: 3, headers }), [{ a: '1', b: 'Ana' }, { a: '2', b: 'Eva' }])
        assert.deepEqual(await rowsOf(TITLE_CSV, { headerRow: 3, includeFirstRow: true, maxRows: 2 }), [
            { id: 'id', name: 'name' },
            { id: '1', name: 'Ana' },
        ])
    })

    it('should end without rows when the file is shorter', async () => {
        assert.deepEqual(await rowsOf(TITLE_CSV, { headerRow: 50 }), [])
    })

    it('should use the first row when it is 0 or not a number', async () => {
        const expected = await rowsOf(path.join(FIXTURES, 'sample.csv'))
        for (const headerRow of [undefined, 0, NaN, 1]) {
            assert.deepEqual(await rowsOf(path.join(FIXTURES, 'sample.csv'), { headerRow }), expected)
        }
    })
})

describe('Headers – a table that starts in a lower row', () => {
    it('should not emit the headers as data', async () => {
        assert.deepEqual(await readAll(LOW_TABLE_XLSX), [{ sheetName: 'S', rowNumber: 4, row: { id: 1, name: 'Ana' } }])
    })

    it('should emit them with includeFirstRow', async () => {
        assert.deepEqual(await rowsOf(LOW_TABLE_XLSX, { includeFirstRow: true }), [
            { id: 'id', name: 'name' },
            { id: 1, name: 'Ana' },
        ])
    })

    it('should emit every row with custom headers, because none of them gives the headers', async () => {
        assert.deepEqual(await rowsOf(LOW_TABLE_XLSX, { headers: [['a', 'b']] }), [{ a: 'id', b: 'name' }, { a: 1, b: 'Ana' }])
    })
})

describe('Headers – columns without a name', () => {
    it('should use an empty name when there are fewer custom headers than columns', async () => {
        const [row] = await rowsOf(path.join(FIXTURES, 'sample.csv'), { headers: [['name', 'age']] })
        assert.deepEqual(row, { name: 'Alice', age: '30', '': 'New York' })
    })
})

describe('Headers – cells that are not a text', () => {
    it('should use what Excel shows for an error and a formula, and an empty name for a formula without result', async () => {
        assert.deepEqual(await rowsOf(fixture('xlsx/headers-without-text.xlsx')), [
            { '#N/A': 1, '#DIV/0!': 2, '': 3, 2026: 4 },
        ])
    })
})

describe('Headers – columns with the same name', () => {
    it('should emit one warning before the rows, without the columns that have no name', async () => {
        assert.deepEqual(await eventsOf({ path: REPEATED_CSV }), [
            { sheetName: 'repeated-headers.csv', headers: ['phone', 'id'] },
            { id: '3', phone: '20', '': '' },
        ])
    })

    it('should emit it only for the sheet that has the problem', async () => {
        assert.deepEqual(await eventsOf({ path: REPEATED_XLSX }), [
            { id: 1 },
            { sheetName: 'T', headers: ['a'] },
            { a: 2 },
            { a: 3 },
        ])
    })

    it('should not emit it when custom headers have different names, and emit it when they do not', async () => {
        const headers = [['id', 'home', 'work', 'x', 'y', 'z']]
        assert.deepEqual(await eventsOf({ path: REPEATED_CSV, headers }), [{ id: '1', home: '10', work: '20', x: '', y: '', z: '3' }])
        const [warning] = await eventsOf({ path: path.join(FIXTURES, 'sample.csv'), headers: [['a', 'a', 'b']] })
        assert.deepEqual(warning, { sheetName: 'sample.csv', headers: ['a'] })
    })

    it('should not emit rows after a listener of the warning destroys the reader', async () => {
        const events: string[] = []
        const reader = sheetToJson({ path: REPEATED_CSV, includeFirstRow: true })
        reader.on('warning', () => reader.destroy())
        reader.on('row', () => events.push('row'))
        await new Promise<void>((resolve) => reader.on('end', () => resolve(void events.push('end'))).start())
        await new Promise((resolve) => setTimeout(resolve, 50))
        assert.deepEqual(events, ['end'])
    })

    it('should show it as a warning of Node.js when nobody listens', async (t) => {
        const emitWarning = t.mock.method(process, 'emitWarning', () => {})
        await readAll(REPEATED_CSV)
        await eventsOf({ path: REPEATED_CSV })
        assert.equal(emitWarning.mock.callCount(), 1)
        assert.match(String(emitWarning.mock.calls[0].arguments[0]), /"repeated-headers\.csv" has several columns with the same name: "phone", "id"/)
    })
})
