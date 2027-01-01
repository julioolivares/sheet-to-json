import { describe, it } from 'node:test'
import assert from 'node:assert/strict'
import path from 'node:path'
import { sheetToJson } from '../src/index'
import { selectSheets } from '../src/sheetOptions'
import { FIXTURES, fixture, readAll, rowsOf } from './helpers'

type Options = Omit<Parameters<typeof sheetToJson>[0], 'path'>

const CSV = path.join(FIXTURES, 'sample.csv')
/** A file with only one sheet of each format. */
const ONE_SHEET_FILES = [CSV, fixture('xlsx/few-numbers.xlsx'), fixture('xls/few-numbers.xls')]
/** Its sheets are 'Users', with `id` and `name`, and 'Stock', with `sku` and `qty`. Each one has a row. */
const TWO_SHEETS_XLSX = path.join(FIXTURES, 'mapper-multi-sheet.xlsx')
/** Its sheets are 'One', with `a` and `b`, and 'Two', with `c`. Each one has two rows. */
const TWO_SHEETS_XLS = fixture('xls/two-sheets.xls')
const THREE_SHEETS_XLSX = fixture('xlsx/three-sheets.xlsx')

/** Reads a file that gives an error. Returns its message and how many rows came before. */
function failureOf(file: string, options: Options): Promise<{ message: string; rows: number }> {
    return new Promise((resolve, reject) => {
        let rows = 0
        sheetToJson({ path: file, ...options })
            .on('row', () => rows++)
            .on('error', ({ message }) => resolve({ message, rows }))
            .on('end', () => reject(new Error('The reader ended without an error')))
            .start()
    })
}

describe('Sheet options – files with one sheet', () => {
    it('should filter and transform the rows with a function', async () => {
        const rows = await rowsOf(CSV, {
            filters: (row: { city: string }) => row.city === 'London',
            mappers: (row: { name: string }) => ({ fullName: row.name.toUpperCase() }),
        })
        assert.deepEqual(rows, [{ fullName: 'BOB' }])
    })

    it('should use a list of names as the headers', async () => {
        const [row] = await rowsOf(CSV, { headers: ['who', 'years', 'place'] })
        assert.deepEqual(row, { who: 'Alice', years: '30', place: 'New York' })
    })

    it('should give the same rows with an array, in every format', async () => {
        const headers = ['x', 'y', 'z']
        const mapper = (row: object) => ({ ...row, mapped: true })
        let calls = 0
        const everyOtherRow = () => calls++ % 2 === 0

        for (const file of ONE_SHEET_FILES) {
            calls = 0
            const simple = await readAll(file, { headers, mappers: mapper, filters: everyOtherRow })
            calls = 0
            const array = await readAll(file, { headers: [headers], mappers: [mapper], filters: [everyOtherRow] })
            assert.ok(simple.length > 0, file)
            assert.deepEqual(simple, array, file)
        }
    })

    it('should ignore the empty arrays and the missing values', async () => {
        const expected = await rowsOf(CSV)
        assert.deepEqual(await rowsOf(CSV, { headers: [], mappers: [], filters: [] }), expected)
        const missing = { headers: null, mappers: null, filters: null } as unknown as Options
        assert.deepEqual(await rowsOf(CSV, missing), expected)
    })
})

describe('Sheet options – sheetName', () => {
    it('should give an error with the names of the sheets when none has that name', async () => {
        assert.deepEqual(await failureOf(TWO_SHEETS_XLSX, { sheetName: 'None' }), {
            message: 'The Excel file has no sheet "None". Its sheets are: "Users", "Stock".',
            rows: 0,
        })
        assert.deepEqual(await failureOf(TWO_SHEETS_XLS, { sheetName: 'None' }), {
            message: 'The Excel file has no sheet "None". Its sheets are: "One", "Two".',
            rows: 0,
        })
    })

    it('should need the same capital letters and spaces as in the file', async () => {
        for (const sheetName of ['users', 'USERS', ' Users', 'Users ']) {
            const { message } = await failureOf(TWO_SHEETS_XLSX, { sheetName })
            assert.equal(message, `The Excel file has no sheet "${sheetName}". Its sheets are: "Users", "Stock".`)
        }
    })

    it('should not emit end after the error', async () => {
        const events: string[] = []
        const reader = sheetToJson({ path: TWO_SHEETS_XLSX, sheetName: 'None' })
        reader.on('row', () => events.push('row'))
        reader.on('end', () => events.push('end'))
        await new Promise<void>((resolve) => {
            reader.on('error', () => {
                events.push('error')
                setTimeout(resolve, 50)
            })
            reader.start()
        })
        assert.deepEqual(events, ['error'])
    })

    it('should not give an error when the sheet exists but it is empty', async () => {
        assert.deepEqual(await rowsOf(fixture('xlsx/sheet-names.xlsx'), { sheetName: 'Empty' }), [])
    })

    it('should say that there are no sheets when the file has none', () => {
        assert.throws(() => selectSheets([], 'None'), /^Error: The Excel file has no sheet "None"\. Its sheets are: none\.$/)
    })

    it('should read all the sheets when it is an empty text', async () => {
        assert.deepEqual(await rowsOf(THREE_SHEETS_XLSX, { sheetName: '' }), [{ a: 1 }, { b: 2 }, { c: 3 }])
    })

    it('should ignore it in a CSV, which has no sheets', async () => {
        assert.deepEqual(await rowsOf(CSV, { sheetName: 'None' }), await rowsOf(CSV))
    })
})

describe('Sheet options – files with several sheets', () => {
    it('should give an error before the first row when an option is for only one sheet', async () => {
        const options: [Options, string][] = [
            [{ headers: ['a', 'b'] }, 'The option "headers" must be an array with one list of names for each sheet, in order.'],
            [{ mappers: (row) => row }, 'The option "mappers" must be an array with one function for each sheet, in order.'],
            [{ filters: () => true }, 'The option "filters" must be an array with one function for each sheet, in order.'],
        ]
        for (const [option, solution] of options) {
            assert.deepEqual(await failureOf(TWO_SHEETS_XLSX, option), {
                message: `The Excel file has 2 sheets: "Users", "Stock". ${solution} To read only one sheet, use the option "sheetName".`,
                rows: 0,
            })
        }
    })

    it('should name every option that has to change, and not the ones that are right', async () => {
        const { message } = await failureOf(TWO_SHEETS_XLSX, { headers: [['a']], mappers: (row) => row, filters: () => true })
        assert.match(message, /"mappers".*"filters"/)
        assert.doesNotMatch(message, /"headers"/)
    })

    it('should give the same error for an .xls', async () => {
        const { message, rows } = await failureOf(TWO_SHEETS_XLS, { mappers: (row) => row })
        assert.match(message, /^The Excel file has 2 sheets: "One", "Two"\. The option "mappers"/)
        assert.equal(rows, 0)
    })

    it('should accept the options for one sheet together with sheetName', async () => {
        const options: Options = {
            sheetName: 'Stock',
            headers: ['code', 'units'],
            filters: ({ units }) => units > 5,
            mappers: ({ code }) => ({ code }),
        }
        assert.deepEqual(await rowsOf(TWO_SHEETS_XLSX, options), [{ code: 'ABC' }])
        assert.deepEqual(await rowsOf(TWO_SHEETS_XLS, { sheetName: 'Two', filters: ({ c }) => c > 3 }), [{ c: 4 }])
    })

    it('should still accept arrays with fewer elements than sheets', async () => {
        assert.deepEqual(await rowsOf(THREE_SHEETS_XLSX, { mappers: [({ a }) => a * 10] }), [10, { b: 2 }, { c: 3 }])
        assert.deepEqual(await rowsOf(THREE_SHEETS_XLSX, { filters: [() => false] }), [{ b: 2 }, { c: 3 }])
        assert.deepEqual(await rowsOf(THREE_SHEETS_XLSX, { headers: [['z']] }), [{ z: 1 }, { b: 2 }, { c: 3 }])
    })
})
