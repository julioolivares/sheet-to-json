import { describe, it } from 'node:test'
import assert from 'node:assert/strict'
import { createReadStream } from 'node:fs'
import type { Readable } from 'node:stream'
import yauzl from 'yauzl'
import { sheetToJson } from '../src/index'
import { fixture, rowsOf } from './helpers'

/**
 * Both files have the same columns, and an `id` that goes 1, 2, 3... until the last row. The tests count the rows of
 * each file, so it can get more rows without changing them.
 */
const LARGE_CSV = fixture('large/large_data_set.csv')
const LARGE_XLSX = fixture('large/large_data_set.xlsx')
const COLUMNS = ['id', 'value_a', 'value_b', 'value_c']

/** The files repeat 4000 different texts of `value_a`, each one always with the same `value_b`. */
const DIFFERENT_TEXTS = 4000

/** Such as 2/1/2025 or 13/01/2025. */
const DATE = /^\d{1,2}\/\d{1,2}\/\d{4}$/

/** The test of the XLSX needs about 120 MB, and more than 400 MB if the rows are kept in memory. */
const MAX_MEMORY_MB = 200

/**
 * Reads a whole file and returns how many rows it has. It checks each row when it arrives, without keeping it, and
 * rejects at the first one that is missing, repeated, out of order or has a wrong value.
 */
async function readAndCheckRows(file: string): Promise<number> {
    const firstRows = await rowsOf(LARGE_CSV, { maxRows: DIFFERENT_TEXTS })
    const textPairs = new Map(firstRows.map(({ value_a, value_b }) => [value_a, value_b]))
    assert.equal(textPairs.size, DIFFERENT_TEXTS)

    return new Promise((resolve, reject) => {
        let count = 0
        sheetToJson({ path: file })
            .on('row', ({ row, rowNumber }) => {
                const { id, value_a, value_b, value_c } = row as Record<string, unknown>
                count++
                assert.deepEqual(Object.keys(row), COLUMNS)
                assert.equal(Number(id), count)
                assert.equal(rowNumber, count + 1)
                assert.ok(textPairs.has(value_a), `unknown value_a in the row ${count}: ${value_a}`)
                assert.equal(value_b, textPairs.get(value_a))
                // Excel stores a date as a number of days, but it left as texts the ones that it did not recognize
                assert.ok(Number.isInteger(value_c) || DATE.test(String(value_c)), `wrong date in the row ${count}: ${value_c}`)
            })
            .on('error', reject)
            .on('end', () => resolve(count))
            .start()
    })
}

async function countText(stream: Readable, text: string): Promise<number> {
    let count = 0
    let rest = ''
    for await (const chunk of stream) {
        const content = rest + chunk.toString('latin1')
        count += content.split(text).length - 1
        // The text can be cut between two chunks
        rest = content.slice(content.length - (text.length - 1))
    }
    return count
}

/** Counts the rows in the XML of the only sheet, without the library. */
async function countXlsxRows(file: string): Promise<number> {
    const zip = await yauzl.openPromise(file, { lazyEntries: true, autoClose: false })
    try {
        for await (const entry of zip.eachEntry()) {
            if (entry.fileName === 'xl/worksheets/sheet1.xml') {
                return await countText(await zip.openReadStreamPromise(entry), '<row ')
            }
        }
        throw new Error(`${file} has no sheet1.xml`)
    } finally {
        zip.close()
    }
}

describe('large files', () => {
    it('should read every row of a large XLSX with little memory', async () => {
        const count = await readAndCheckRows(LARGE_XLSX)

        // Node.js runs each test file in its own process, so this only includes what this test has used until now
        const peakMb = Math.round(process.resourceUsage().maxRSS / 1024)
        assert.ok(peakMb < MAX_MEMORY_MB, `it used ${peakMb} MB of memory`)

        const headerRows = 1
        assert.equal(count, (await countXlsxRows(LARGE_XLSX)) - headerRows)
    })

    it('should read every row of a large CSV', async () => {
        const count = await readAndCheckRows(LARGE_CSV)

        const headerRows = 1
        assert.equal(count, (await countText(createReadStream(LARGE_CSV), '\n')) - headerRows)
    })
})
