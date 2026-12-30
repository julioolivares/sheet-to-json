import { describe, it } from 'node:test'
import assert from 'node:assert/strict'
import { chunkRows } from './fixtures/data'
import { fixture, readAll, rowsOf } from './helpers'

describe('CSV – content of the cells', () => {
    it('should keep line breaks, commas and quotes inside a quoted field', async () => {
        assert.deepEqual(await readAll(fixture('csv/quoted-fields.csv')), [
            { row: { id: '1', note: 'a, b\r\nc' }, sheetName: 'quoted-fields.csv', rowNumber: 2 },
            { row: { id: '2', note: 'say "hi"\n' }, sheetName: 'quoted-fields.csv', rowNumber: 3 },
            { row: { id: '3', note: 'end' }, sheetName: 'quoted-fields.csv', rowNumber: 4 },
        ])
    })

    it('should keep the text as it is: spaces, zeros, numbers and empty fields', async () => {
        assert.deepEqual(await rowsOf(fixture('csv/plain-text.csv')), [{ a: '  x ', b: '007', c: '1e5', d: '' }])
    })

    it('should accept quotes inside a field without quotes', async () => {
        assert.deepEqual(await rowsOf(fixture('csv/quotes-inside.csv')), [
            { size: '5" pipe', n: '1' },
            { size: 'the "big" one', n: '2' },
        ])
    })
})

describe('CSV – structure of the file', () => {
    it('should accept any line break, also mixed and without the last one', async () => {
        assert.deepEqual(await rowsOf(fixture('csv/mixed-line-breaks.csv')), [
            { a: '1', b: '2' },
            { a: '3', b: '4' },
            { a: '5', b: '6' },
        ])
    })

    it('should not add the byte order mark to the first header', async () => {
        assert.deepEqual(await rowsOf(fixture('csv/bom.csv')), [{ id: '1', b: '2' }])
    })

    it('should keep reading when rows have fewer fields than headers', async () => {
        assert.deepEqual(await rowsOf(fixture('csv/short-rows.csv')), [{ a: '1' }, { a: '1', b: '2', c: '3' }])
    })

    it('should end without rows for an empty file and for one with only headers', async () => {
        assert.deepEqual(await rowsOf(fixture('csv/empty.csv')), [])
        assert.deepEqual(await rowsOf(fixture('csv/only-headers.csv')), [])
    })

    it('should read the extension in capital letters', async () => {
        assert.deepEqual(await rowsOf(fixture('csv/capital-letters.CSV')), [{ a: '1' }])
    })

    it('should use the delimiter asked for', async () => {
        const semicolon = fixture('csv/semicolon.csv')
        assert.deepEqual(await rowsOf(semicolon, { delimiter: ';' }), [{ id: '1', price: '9,50', note: 'a;b\nc' }])
        const tab = fixture('csv/tab.csv')
        assert.deepEqual(await rowsOf(tab, { delimiter: '\t' }), [{ a: '1,5', b: 'x\ty' }])
        const latin1 = fixture('csv/semicolon-latin1.csv')
        assert.deepEqual(await rowsOf(latin1, { delimiter: ';', encoding: 'latin1' }), [{ año: '1', b: 'ñ' }])
    })

    it('should use a comma by default, also for a file with semicolons', async () => {
        const file = fixture('csv/comma-and-semicolon.csv')
        assert.deepEqual(await rowsOf(file), [{ 'a;b': '1;2', c: '3' }])
        assert.deepEqual(await rowsOf(file, { delimiter: undefined }), [{ 'a;b': '1;2', c: '3' }])
    })

    it('should decode other encodings', async () => {
        const utf16 = fixture('csv/utf16le.csv')
        assert.deepEqual(await rowsOf(utf16, { encoding: 'utf16le' }), [{ año: '1', b: 'ñandú €' }])
        const latin1 = fixture('csv/latin1.csv')
        assert.deepEqual(await rowsOf(latin1, { encoding: 'latin1' }), [{ año: 'ñandú' }])
    })

    it('should not lose anything where the file is cut into chunks', async () => {
        assert.deepEqual(await rowsOf(fixture('csv/chunks.csv')), chunkRows)
    })

    it('should emit an error when a quote is never closed', async () => {
        await assert.rejects(readAll(fixture('csv/open-quote.csv')), /Quote Not Closed/)
    })
})
