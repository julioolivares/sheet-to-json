import { after, before, describe, it } from 'node:test'
import assert from 'node:assert/strict'
import { once } from 'node:events'
import { createReadStream } from 'node:fs'
import { mkdtemp, readFile, readdir, rm } from 'node:fs/promises'
import { createServer, type IncomingMessage, type Server, type ServerResponse } from 'node:http'
import type { AddressInfo } from 'node:net'
import { tmpdir } from 'node:os'
import path from 'node:path'
import { setTimeout as wait } from 'node:timers/promises'
import { sheetToJson } from '../src/index'
import { FIXTURES, fixture, readAll } from './helpers'

const CSV = path.join(FIXTURES, 'sample.csv')
const XLSX = path.join(FIXTURES, 'libreoffice.xlsx')
const XLS = path.join(FIXTURES, 'libreoffice.xls')
const LATIN1_CSV = fixture('csv/semicolon-latin1.csv')

/** To see that nothing else happens. */
const QUIET = 100

/** The files of the server, by the path of their URL. */
const files: Record<string, string> = {
    '/sample.csv': CSV,
    '/two%20sheets.xlsx': XLSX,
    '/old.xls': XLS,
    '/download': XLSX,
    '/a%C3%B1o.csv': LATIN1_CSV,
    '/100%.csv': CSV,
    '/': CSV,
}

/** Starts a reader and records its events in order. */
function record(url: string, options: Omit<Parameters<typeof sheetToJson>[0], 'path'> = {}) {
    const events: string[] = []
    const reader = sheetToJson({ path: url, ...options })
    reader.on('row', () => events.push('row'))
    reader.on('error', () => events.push('error'))
    reader.on('end', () => events.push('end'))
    return { reader: reader.start(), events }
}

describe('Remote files', () => {
    let server: Server
    let origin: string
    /** The paths of the requests that were closed before the end of the file. */
    const stoppedDownloads: string[] = []

    async function answer(request: IncomingMessage, response: ServerResponse): Promise<void> {
        const { pathname } = new URL(request.url!, origin)
        response.on('close', () => {
            if (!response.writableFinished) stoppedDownloads.push(pathname)
        })

        if (files[pathname]) {
            response.end(await readFile(files[pathname]))
        } else if (pathname.startsWith('/slow/')) {
            // A few bytes at a time, so the first ones do not come together
            createReadStream(files[pathname.replace('/slow', '')], { highWaterMark: 3, end: 2000 })
                .on('data', (chunk) => response.write(chunk))
                .on('end', () => createReadStream(files[pathname.replace('/slow', '')], { start: 2001 }).pipe(response))
        } else if (pathname === '/moved') {
            response.writeHead(302, { location: '/sample.csv' }).end()
        } else if (pathname === '/empty.csv') {
            response.writeHead(204).end()
        } else if (pathname === '/private.csv') {
            response.writeHead(403).end('<Error>AccessDenied</Error>')
        } else if (pathname === '/login') {
            response.end('\n<!DOCTYPE html><html><body>Log in</body></html>')
        } else if (pathname === '/fake.xlsx') {
            response.end('a,b\n1,2\n')
        } else if (pathname === '/cut.csv' || pathname === '/cut.xlsx') {
            response.writeHead(200, { 'content-length': 5000 })
            response.write(pathname === '/cut.csv' ? 'a\n1\n' : (await readFile(XLSX)).subarray(0, 1000))
            setTimeout(() => response.destroy(), 30)
        } else if (pathname === '/stalled.csv') {
            // The rest of the file never comes
            response.write(`n\n${'1\n'.repeat(1000)}`)
        } else if (pathname === '/silent') {
            response.write('n\n')
        } else {
            response.writeHead(404).end()
        }
    }

    before(async () => {
        server = createServer(answer).listen(0, '127.0.0.1')
        await once(server, 'listening')
        origin = `http://127.0.0.1:${(server.address() as AddressInfo).port}`
    })

    after(() => {
        server.closeAllConnections()
        server.close()
    })

    it('should read the same as from a local file in every format', async () => {
        assert.deepEqual(await readAll(`${origin}/sample.csv`), await readAll(CSV))
        assert.deepEqual(await readAll(`${origin}/two%20sheets.xlsx`), await readAll(XLSX))
        assert.deepEqual(await readAll(`${origin}/old.xls`), await readAll(XLS))
    })

    it('should need an array of mappers only when the file has several sheets', async () => {
        const mappers = ({ name }: { name: string }) => name
        assert.equal((await readAll(`${origin}/sample.csv`, { mappers }))[0].row, 'Alice')
        for (const file of ['two%20sheets.xlsx', 'old.xls']) {
            await assert.rejects(readAll(`${origin}/${file}`, { mappers }), /The option "mappers" must be an array/)
        }
    })

    it('should give an error when no sheet has the name of sheetName', async () => {
        for (const file of ['two%20sheets.xlsx', 'old.xls']) {
            await assert.rejects(
                readAll(`${origin}/${file}`, { sheetName: 'None' }),
                /The Excel file has no sheet "None"\. Its sheets are: "Año", "Dos"/
            )
        }
    })

    it('should tell the format of a URL without extension, also with a query', async () => {
        assert.deepEqual(await readAll(`${origin}/download?id=5&name=x.csv`), await readAll(XLSX))
    })

    it('should name the sheet of a CSV as its file, or as the server when the URL has no file', async () => {
        const sheetNameOf = async (url: string) => (await readAll(url, { maxRows: 1 }))[0].sheetName
        assert.equal(await sheetNameOf(`${origin}/sample.csv?id=5`), 'sample.csv')
        // This `%` is not the start of an escape
        assert.equal(await sheetNameOf(`${origin}/100%.csv`), '100%.csv')
        assert.equal(await sheetNameOf(`${origin}/?id=5`), new URL(origin).host)
    })

    it('should tell the format when the file comes a few bytes at a time', async () => {
        assert.deepEqual(await readAll(`${origin}/slow/sample.csv`), await readAll(CSV))
        assert.deepEqual(await readAll(`${origin}/slow/download`), await readAll(XLSX))
    })

    it('should accept the protocol in capital letters', async () => {
        assert.equal((await readAll(`${origin.replace('http', 'HTTP')}/sample.csv`)).length, 5)
    })

    it('should follow the redirects', async () => {
        assert.equal((await readAll(`${origin}/moved`)).length, 5)
    })

    it('should end without rows when the file is empty', async () => {
        assert.deepEqual(await readAll(`${origin}/empty.csv`), [])
    })

    it('should support the same options as a local file', async () => {
        assert.deepEqual(await readAll(`${origin}/a%C3%B1o.csv`, { delimiter: ';', encoding: 'latin1' }), [
            { sheetName: 'año.csv', rowNumber: 2, row: { año: '1', b: 'ñ' } },
        ])
        const rows = await readAll(`${origin}/download`, {
            sheetName: 'Año',
            maxRows: 2,
            filters: [({ id }) => id > 5],
            mappers: [({ id }) => ({ id })],
        })
        assert.deepEqual(rows.map(({ row }) => row), [{ id: 6 }, { id: 7 }])
    })

    it('should download it again when start is called after end', async () => {
        const { reader, events } = record(`${origin}/sample.csv`)
        await once(reader, 'end')
        reader.start()
        await once(reader, 'end')
        assert.equal(events.filter((event) => event === 'row').length, 10)
    })

    it('should emit an error with the reason, and without the query', async () => {
        await assert.rejects(readAll(`${origin}/private.csv?signature=secret`), (error: Error) => {
            assert.match(error.message, /^Could not download http.*\/private\.csv: the server answered 403 Forbidden$/)
            assert.doesNotMatch(error.message, /secret/)
            return true
        })
        await assert.rejects(readAll(`${origin}/none.csv`), /the server answered 404 Not Found/)
    })

    it('should emit an error with a reason when nothing listens in the server', async () => {
        const closedServer = createServer().listen(0)
        await once(closedServer, 'listening')
        const { port } = closedServer.address() as AddressInfo
        await new Promise((resolve) => closedServer.close(resolve))
        await assert.rejects(readAll(`http://127.0.0.1:${port}/a.csv`), /\/a\.csv: connect ECONNREFUSED/)
        // It can have two addresses, and then the error has no message of its own
        await assert.rejects(readAll(`http://localhost:${port}/a.csv`), /\/a\.csv: ./)
    })

    it('should emit an error for a web page and for a file that is not an Excel', async () => {
        await assert.rejects(readAll(`${origin}/login`), /"login" is a web page, not a CSV or Excel file/)
        await assert.rejects(readAll(`${origin}/fake.xlsx`), /Not a valid Excel file/)
    })

    it('should emit an error, and not end, when the download is cut', async () => {
        await assert.rejects(readAll(`${origin}/cut.csv`), /Could not download .*\/cut\.csv/)
        await assert.rejects(readAll(`${origin}/cut.xlsx`), /Could not download .*\/cut\.xlsx/)
    })

    it('should stop the download when it is destroyed while it waits for the server', async () => {
        const { reader, events } = record(`${origin}/silent`)
        await wait(QUIET)
        reader.destroy()
        await wait(QUIET)
        assert.deepEqual(events, ['end'])
        assert.ok(stoppedDownloads.includes('/silent'))
    })

    it('should stop the download when it reaches maxRows, also if the server does not answer any more', async () => {
        const { reader, events } = record(`${origin}/stalled.csv`, { maxRows: 500 })
        await once(reader, 'end')
        await wait(QUIET)
        assert.equal(events.length, 501)
        assert.ok(stoppedDownloads.includes('/stalled.csv'))
    })

    it('should not leave temporary files, not even while it reads', async (t) => {
        // Its own folder, because other tests write in the one of the system at the same time
        const folder = await mkdtemp(path.join(tmpdir(), 'tests-'))
        const { TEMP, TMPDIR } = process.env
        t.after(() => {
            Object.assign(process.env, { TEMP, TMPDIR })
            if (TEMP === undefined) delete process.env.TEMP
            if (TMPDIR === undefined) delete process.env.TMPDIR
            return rm(folder, { recursive: true })
        })
        Object.assign(process.env, { TEMP: folder, TMPDIR: folder })
        assert.equal(tmpdir(), folder)

        const { reader } = record(`${origin}/download`)
        await once(reader, 'row')
        // Windows can show the name of a deleted file until it is closed
        if (process.platform !== 'win32') assert.deepEqual(await readdir(folder), [])
        await once(reader, 'end')
        await assert.rejects(readAll(`${origin}/fake.xlsx`))
        await assert.rejects(readAll(`${origin}/cut.xlsx`))
        assert.deepEqual(await readdir(folder), [])
    })

    it('should throw when the URL is not valid', () => {
        assert.throws(() => sheetToJson({ path: 'https://' }), /The URL is not valid/)
    })
})
