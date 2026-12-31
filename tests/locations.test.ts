import { after, afterEach, before, describe, it, mock } from 'node:test'
import assert from 'node:assert/strict'
import { once } from 'node:events'
import { readFileSync } from 'node:fs'
import { Socket, type TcpSocketConnectOpts } from 'node:net'
import path from 'node:path'
import { setTimeout as wait } from 'node:timers/promises'
import { pathToFileURL } from 'node:url'
import { sheetToJson } from '../src/index'
import { FtpServer } from './ftpServer'
import { FIXTURES, readAll } from './helpers'

const CSV = path.join(FIXTURES, 'sample.csv')
const XLSX = path.join(FIXTURES, 'libreoffice.xlsx')
const XLS = path.join(FIXTURES, 'libreoffice.xls')

/** To see that nothing else happens. */
const QUIET = 100

describe('Files of S3 and Google Cloud Storage', () => {
    afterEach(() => mock.restoreAll())

    /** Answers the downloads, and returns the addresses that were asked. */
    function mockFetch(answer: (address: string) => Response): string[] {
        const addresses: string[] = []
        mock.method(globalThis, 'fetch', async (url: URL | string) => {
            addresses.push(String(url))
            return answer(String(url))
        })
        return addresses
    }

    it('should read them from their public address', async () => {
        const addresses = mockFetch(() => new Response('a,b\n1,2\n'))
        const [fromS3] = await readAll('s3://my.bucket/folder/data.csv')
        const [fromGoogle] = await readAll('GS://my-bucket/data.csv')

        assert.deepEqual(fromS3, { row: { a: '1', b: '2' }, sheetName: 'data.csv', rowNumber: 2 })
        assert.deepEqual(fromGoogle, fromS3)
        assert.deepEqual(addresses, [
            'https://s3.amazonaws.com/my.bucket/folder/data.csv',
            'https://storage.googleapis.com/my-bucket/data.csv',
        ])
    })

    it('should support any character in the name of the file', async () => {
        const addresses = mockFetch(() => new Response('a\n1\n'))
        const [{ sheetName }] = await readAll('s3://bucket/año 1/100% #1?.csv')
        assert.equal(sheetName, '100% #1?.csv')
        assert.deepEqual(addresses, ['https://s3.amazonaws.com/bucket/a%C3%B1o%201/100%25%20%231%3F.csv'])
    })

    it('should find the region of the bucket', async () => {
        for (const status of [301, 400]) {
            const addresses = mockFetch((address) =>
                address.startsWith('https://s3.amazonaws.com')
                    ? new Response('<Error/>', { status, headers: { 'x-amz-bucket-region': 'af-south-1' } })
                    : new Response('a\n1\n')
            )
            assert.equal((await readAll('s3://bucket/data.csv')).length, 1)
            assert.equal(addresses[1], 'https://s3.af-south-1.amazonaws.com/bucket/data.csv')
            mock.restoreAll()
        }
    })

    it('should emit an error, and ask only once, when the file is private', async () => {
        const headers = { 'x-amz-bucket-region': 'us-east-1' }
        const addresses = mockFetch(() => new Response('', { status: 403, statusText: 'Forbidden', headers }))
        await assert.rejects(readAll('s3://bucket/data.csv'), /bucket\/data\.csv: the server answered 403 Forbidden/)
        assert.equal(addresses.length, 1)
    })

    it('should give the reason of a failure that is not an Error', async () => {
        mockFetch(() => {
            throw 'offline'
        })
        await assert.rejects(readAll('s3://bucket/data.csv'), /Could not download https:.*\/bucket\/data\.csv: offline$/)
    })

    it('should throw when the bucket or the file is missing', () => {
        for (const url of ['s3://', 's3://bucket', 's3://bucket/', 's3:///data.csv', 'gs://bucket']) {
            assert.throws(() => sheetToJson({ path: url }), { message: `The URL is not valid: ${url}` })
        }
    })
})

describe('Files of an FTP server', () => {
    const server = new FtpServer({
        '/pub/sample.csv': { content: readFileSync(CSV) },
        '/two sheets.xlsx': { content: readFileSync(XLSX) },
        '/100%.csv': { content: readFileSync(CSV) },
        '/old': { content: readFileSync(XLS) },
        '/cut.csv': { content: readFileSync(CSV), sending: 'cut' },
        '/cut.xlsx': { content: readFileSync(XLSX), sending: 'cut' },
        '/stalled.csv': { content: Buffer.from(`n\n${'1\n'.repeat(1000)}`), sending: 'stalled' },
    })
    let origin: string

    before(async () => {
        origin = await server.start()
    })

    afterEach(() => mock.restoreAll())

    after(() => server.stop())

    it('should read the same as from a local file in every format', async () => {
        assert.deepEqual(await readAll(`${origin}/pub/sample.csv`), await readAll(CSV))
        assert.deepEqual(await readAll(`${origin}/two%20sheets.xlsx`), await readAll(XLSX))
        assert.deepEqual(await readAll(`${origin}/old`), await readAll(XLS))
        // This `%` is not the start of an escape
        assert.equal((await readAll(`${origin}/100%.csv`)).length, 5)
    })

    it('should accept the name of the public user', async () => {
        assert.equal((await readAll(`${origin.replace('//', '//anonymous:me@')}/pub/sample.csv`)).length, 5)
    })

    it('should use the port 21 when the URL has none', async () => {
        // Some systems only let an administrator open that port, so the server keeps its own
        const port = Number(new URL(origin).port)
        const { connect } = Socket.prototype
        mock.method(Socket.prototype, 'connect', function (this: Socket, options: TcpSocketConnectOpts, onConnect: () => void) {
            return connect.call(this, options.port === 21 ? { ...options, port } : options, onConnect)
        })
        assert.deepEqual(await readAll('ftp://127.0.0.1/pub/sample.csv'), await readAll(CSV))
    })

    it('should emit an error when the file or the server does not exist', async () => {
        await assert.rejects(readAll(`${origin}/none.csv`), /Could not download ftp:.*\/none\.csv: 550 No such file/)
        await assert.rejects(readAll('ftp://127.0.0.1:1/a.csv'), /Could not download ftp:\/\/127\.0\.0\.1:1\/a\.csv: ./)
    })

    it('should emit an error, and not end, when the download is cut', async () => {
        await assert.rejects(readAll(`${origin}/cut.csv`), /Could not download .*\/cut\.csv: 426/)
        await assert.rejects(readAll(`${origin}/cut.xlsx`), /Could not download .*\/cut\.xlsx: 426/)
    })

    it('should not let a URL send other commands', async () => {
        await assert.rejects(readAll(`${origin}/a.csv%0D%0ADELE%20/pub/sample.csv`), /control characters/)
        assert.ok(!server.commands.some((command) => command.startsWith('DELE')))
    })

    it('should close the connections when it reaches maxRows and when it is destroyed', async () => {
        assert.equal((await readAll(`${origin}/stalled.csv`, { maxRows: 500 })).length, 500)
        await wait(QUIET)
        assert.equal(server.sockets.size, 0)

        const events: string[] = []
        const reader = sheetToJson({ path: `${origin}/stalled.csv` })
        reader.on('row', () => events.push('row')).on('error', () => events.push('error')).on('end', () => events.push('end'))
        reader.start()
        await once(reader, 'row')
        reader.destroy()
        await wait(QUIET)
        assert.equal(events.at(-1), 'end')
        assert.ok(!events.includes('error'))
        assert.equal(server.sockets.size, 0)
    })
})

describe('Other URLs', () => {
    it('should read a file of this computer from its URL', async () => {
        assert.deepEqual(await readAll(pathToFileURL(XLSX).href), await readAll(XLSX))
        assert.deepEqual(await readAll(pathToFileURL(CSV).href), await readAll(CSV))
        const missing = pathToFileURL(path.join(FIXTURES, 'none.csv')).href
        assert.throws(() => sheetToJson({ path: missing }), /File does not exist: .*none\.csv/)
    })

    it('should throw when the protocol is not supported', () => {
        assert.throws(() => sheetToJson({ path: 'sftp://example.com/a.csv' }), /^Error: sftp:\/\/ is not supported\. Use/)
        assert.throws(() => sheetToJson({ path: 'constructor://a/b.csv' }), /constructor:\/\/ is not supported/)
    })

    it('should throw, without the password, when the URL needs a session', () => {
        for (const protocol of ['https', 'ftp']) {
            assert.throws(
                () => sheetToJson({ path: `${protocol}://me:secret@example.com/a.csv` }),
                { message: 'The URL cannot have a user or a password, because only public files are supported' }
            )
        }
    })

    it('should not take a disk of Windows for a protocol', () => {
        assert.throws(() => sheetToJson({ path: 'C://none/a.csv' }), /File does not exist: C:\/\/none\/a\.csv/)
    })
})
