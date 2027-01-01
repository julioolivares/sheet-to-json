import { describe, it } from 'node:test'
import assert from 'node:assert/strict'
import { execFile, spawn } from 'node:child_process'
import { once } from 'node:events'
import { existsSync, unlinkSync } from 'node:fs'
import { readFile } from 'node:fs/promises'
import { createServer } from 'node:http'
import type { AddressInfo } from 'node:net'
import path from 'node:path'
import { FIXTURES, fixture } from './helpers'

/** The built CLI, or its source when the coverage is measured. */
const CLI = process.env.NODE_V8_COVERAGE
    ? ['--import', './tests/typescript-imports.mjs', path.resolve('src', 'cli.ts')]
    : [path.resolve('dist', 'cli.mjs')]
const CSV_PATH = path.resolve('tests', 'fixtures', 'sample.csv')
const XLSX_PATH = fixture('large/large_data_set.xlsx')
/** Its sheets are 'Año', with 199 rows, and 'Dos', with 1. The headers of 'Dos' are in row 5. */
const TWO_SHEETS_XLSX = path.join(FIXTURES, 'libreoffice.xlsx')

function run(args: string[], nodeOptions: string[] = []): Promise<{ stdout: string; stderr: string; code: number | null }> {
    return new Promise((resolve) => {
        execFile('node', [...nodeOptions, ...CLI, ...args], { timeout: 30_000 }, (error, stdout, stderr) => {
            resolve({ stdout, stderr, code: error?.code ? Number(error.code) : (error ? 1 : 0) })
        })
    })
}

/** Options for Node.js to run some code inside the CLI just after it reads a row, because a real signal is not exact. */
function atRow(row: number, code: string): string[] {
    const script = `
        import { EventEmitter } from 'node:events'
        const { emit } = EventEmitter.prototype
        let rows = 0
        EventEmitter.prototype.emit = function (event, ...args) {
            const result = emit.call(this, event, ...args)
            if (event === 'row' && ++rows === ${row}) { ${code} }
            return result
        }`
    return ['--import', `data:text/javascript,${encodeURIComponent(script)}`]
}

// ─── CLI – help & version ───────────────────────────────────
describe('CLI – help & version', () => {
    it('should show help with --help', async () => {
        const { stdout, code } = await run(['--help'])
        assert.equal(code, 0)
        assert.ok(stdout.includes('sheet-to-json'))
        assert.ok(stdout.includes('-p, --path'))
        assert.ok(stdout.includes('-n, --number-rows'))
    })

    it('should show version with --version', async () => {
        const { stdout, code } = await run(['--version'])
        assert.equal(code, 0)
        assert.match(stdout.trim(), /^\d+\.\d+\.\d+$/)
    })

    it('should error when no path is provided', async () => {
        const { stderr, code } = await run([])
        assert.equal(code, 1)
        assert.ok(stderr.includes('-p <path> is required'))
    })

    it('should error on unknown option', async () => {
        const { stderr, code } = await run(['--unknown-flag'])
        assert.equal(code, 1)
        assert.ok(stderr.includes('Unknown option'))
    })
})

// ─── CLI – CSV output ───────────────────────────────────────
describe('CLI – CSV stdout', () => {
    it('should output JSON lines to stdout for CSV', async () => {
        const { stdout, code } = await run([CSV_PATH])
        assert.equal(code, 0)

        const lines = stdout.trim().split('\n')
        assert.equal(lines.length, 5)

        const first = JSON.parse(lines[0])
        assert.equal(first.name, 'Alice')
        assert.equal(first.age, '30')
        assert.equal(first.city, 'New York')
    })

    it('should accept positional path argument', async () => {
        const { stdout, code } = await run([CSV_PATH])
        assert.equal(code, 0)
        assert.ok(stdout.trim().length > 0)
    })

    it('should accept -p flag', async () => {
        const { stdout, code } = await run(['-p', CSV_PATH])
        assert.equal(code, 0)
        const lines = stdout.trim().split('\n')
        assert.equal(lines.length, 5)
    })

    it('should accept --path long form', async () => {
        const { stdout, code } = await run(['--path', CSV_PATH])
        assert.equal(code, 0)
        const lines = stdout.trim().split('\n')
        assert.equal(lines.length, 5)
    })

    it('should limit rows with -n', async () => {
        const { stdout, code } = await run([CSV_PATH, '-n', '2'])
        assert.equal(code, 0)
        const lines = stdout.trim().split('\n')
        assert.equal(lines.length, 2)
    })

    it('should limit rows with --number-rows', async () => {
        const { stdout, code } = await run([CSV_PATH, '--number-rows', '3'])
        assert.equal(code, 0)
        const lines = stdout.trim().split('\n')
        assert.equal(lines.length, 3)
    })

    it('should use custom headers with -h', async () => {
        const { stdout, code } = await run([CSV_PATH, '-h', 'col1,col2,col3'])
        assert.equal(code, 0)
        const first = JSON.parse(stdout.trim().split('\n')[0])
        assert.ok('col1' in first)
        assert.ok('col2' in first)
        assert.ok('col3' in first)
    })

    it('should use custom headers with --headers', async () => {
        const { stdout, code } = await run([CSV_PATH, '--headers', 'a,b,c'])
        assert.equal(code, 0)
        const first = JSON.parse(stdout.trim().split('\n')[0])
        assert.ok('a' in first)
        assert.ok('b' in first)
    })

    it('should include first row with -i', async () => {
        const { stdout, code } = await run([CSV_PATH, '-i'])
        assert.equal(code, 0)
        const lines = stdout.trim().split('\n')
        assert.equal(lines.length, 6)
        const first = JSON.parse(lines[0])
        assert.equal(first.name, 'name')
    })

    it('should include first row with --include-first', async () => {
        const { stdout, code } = await run([CSV_PATH, '--include-first'])
        assert.equal(code, 0)
        const lines = stdout.trim().split('\n')
        assert.equal(lines.length, 6)
    })

    it('should accept -e encoding flag', async () => {
        const { stdout, code } = await run([CSV_PATH, '-e', 'utf-8'])
        assert.equal(code, 0)
        const lines = stdout.trim().split('\n')
        assert.equal(lines.length, 5)
    })

    it('should accept --encoding long form', async () => {
        const { stdout, code } = await run([CSV_PATH, '--encoding', 'utf-8'])
        assert.equal(code, 0)
        const lines = stdout.trim().split('\n')
        assert.equal(lines.length, 5)
    })

    it('should use the delimiter of -d and --delimiter', async () => {
        const file = path.resolve('tests', 'fixtures', 'semicolon.csv')
        const semicolon = await run([file, '-d', ';'])
        assert.deepEqual(JSON.parse(semicolon.stdout.split('\n')[0]), { id: '1', price: '9,50', 'a\tb': 'x\ty' })
        const tab = await run([file, '--delimiter', '\\t'])
        assert.deepEqual(JSON.parse(tab.stdout.split('\n')[0]), { 'id;price;a': '1;9,50;x', b: 'y' })
    })

    it('should combine multiple flags', async () => {
        const { stdout, code } = await run([CSV_PATH, '-e', 'utf-8', '-h', 'x,y,z', '-i', '-n', '3'])
        assert.equal(code, 0)
        const lines = stdout.trim().split('\n')
        assert.equal(lines.length, 3)
        const first = JSON.parse(lines[0])
        assert.ok('x' in first)
    })
})

// ─── CLI – order and odd values of the arguments ────────────
describe('CLI – order and odd values of the arguments', () => {
    const ALL_ROWS = 5
    const countLines = (text: string) => text.trim().split('\n').length

    it('should act on the first of --help, --version or an unknown option', async () => {
        const version = await run(['--version', '--unknown-flag', '--help'])
        assert.equal(version.code, 0)
        assert.match(version.stdout, /^\d+\.\d+\.\d+\n$/)

        const unknown = await run([CSV_PATH, '--unknown-flag', '--version'])
        assert.equal(unknown.code, 1)
        assert.equal(unknown.stderr, 'Unknown option: --unknown-flag\n')
        assert.ok(unknown.stdout.includes('Usage:'))
    })

    it('should ignore the positional arguments after the path', async () => {
        for (const args of [[CSV_PATH, 'ignored.csv'], ['-p', CSV_PATH, 'ignored.csv']]) {
            const { stdout, code } = await run(args)
            assert.equal(code, 0)
            assert.equal(countLines(stdout), ALL_ROWS)
        }
    })

    it('should read every row when -n is 0 or not a number', async () => {
        for (const value of ['0', 'abc']) {
            const { stdout, code } = await run([CSV_PATH, '-n', value])
            assert.equal(code, 0)
            assert.equal(countLines(stdout), ALL_ROWS)
        }
    })

    it('should print to stdout when -o has no value', async () => {
        const { stdout, code } = await run([CSV_PATH, '-o'])
        assert.equal(code, 0)
        assert.equal(countLines(stdout), ALL_ROWS)
    })
})

// ─── CLI – file output ──────────────────────────────────────
describe('CLI – file output (-o)', () => {
    const OUTPUT = path.resolve('tests', 'fixtures', '_test_output.json')

    it('should write JSON to a file with -o', async () => {
        const { stdout, code } = await run([CSV_PATH, '-o', OUTPUT])
        assert.equal(code, 0)
        assert.ok(stdout.includes('Written 5 rows'))
        assert.ok(existsSync(OUTPUT))

        const content = JSON.parse(await readFile(OUTPUT, 'utf-8'))
        assert.equal(content.length, 5)
        assert.equal(content[0].name, 'Alice')

        unlinkSync(OUTPUT)
    })

    it('should write JSON to a file with --output', async () => {
        const { stdout, code } = await run([CSV_PATH, '--output', OUTPUT])
        assert.equal(code, 0)
        assert.ok(stdout.includes('Written 5 rows'))

        const content = JSON.parse(await readFile(OUTPUT, 'utf-8'))
        assert.equal(content.length, 5)

        unlinkSync(OUTPUT)
    })

    it('should write limited rows with -n -o', async () => {
        const { stdout, code } = await run([CSV_PATH, '-n', '3', '-o', OUTPUT])
        assert.equal(code, 0)
        assert.ok(stdout.includes('Written 3 rows'))

        const content = JSON.parse(await readFile(OUTPUT, 'utf-8'))
        assert.equal(content.length, 3)

        unlinkSync(OUTPUT)
    })
})

// ─── CLI – XLSX ─────────────────────────────────────────────
describe('CLI – XLSX', () => {
    const OUTPUT = path.resolve('tests', 'fixtures', '_test_xlsx_output.json')

    it('should read xlsx with -n and -o', async () => {
        const { stdout, code } = await run([XLSX_PATH, '-n', '5', '-o', OUTPUT])
        assert.equal(code, 0)
        assert.ok(stdout.includes('Written 5 rows'))

        const content = JSON.parse(await readFile(OUTPUT, 'utf-8'))
        assert.equal(content.length, 5)

        unlinkSync(OUTPUT)
    })

    it('should filter by sheet with -s', async () => {
        const { stdout, code } = await run([TWO_SHEETS_XLSX, '-s', 'Año', '-n', '3', '-o', OUTPUT])
        assert.equal(code, 0)
        assert.ok(stdout.includes('Written 3 rows'))

        const content = JSON.parse(await readFile(OUTPUT, 'utf-8'))
        assert.equal(content.length, 3)

        unlinkSync(OUTPUT)
    })

    it('should filter by sheet with --sheet-name', async () => {
        const { stdout, code } = await run([TWO_SHEETS_XLSX, '--sheet-name', 'Dos', '-o', OUTPUT])
        assert.equal(code, 0)
        assert.ok(stdout.includes('Written 1 rows'))

        const content = JSON.parse(await readFile(OUTPUT, 'utf-8'))
        assert.equal(content.length, 1)

        unlinkSync(OUTPUT)
    })

    it('should show an error in one line, and not write the output, when sheet name does not match', async () => {
        for (const output of [[], ['-o', OUTPUT]]) {
            const { stdout, stderr, code } = await run([TWO_SHEETS_XLSX, '-s', 'Nonexistent', ...output])
            assert.equal(code, 1)
            assert.equal(stdout, '')
            assert.equal(stderr, 'Error: The Excel file has no sheet "Nonexistent". Its sheets are: "Año", "Dos".\n')
        }
        assert.equal(existsSync(OUTPUT), false)
    })
})

// ─── CLI – error handling ───────────────────────────────────
describe('CLI – error handling', () => {
    it('should error on non-existent file', async () => {
        const { stderr, code } = await run(['/does/not/exist.csv'])
        assert.equal(code, 1)
        assert.match(stderr, /^Error: File does not exist: .*\n$/)
    })

    it('should error when -h has no value', async () => {
        for (const flag of ['-h', '--headers']) {
            const { stderr, code } = await run([CSV_PATH, flag])
            assert.equal(code, 1)
            assert.match(stderr, /^Error: .*--headers.*\n$/)
        }
    })

    it('should error when the folder of -o does not exist', async () => {
        const { stdout, stderr, code } = await run([CSV_PATH, '-o', path.resolve('does', 'not', 'exist.json')])
        assert.equal(code, 1)
        assert.equal(stdout, '')
        assert.match(stderr, /^Error: .*exist\.json.*\n$/)
    })

    it('should error when it cannot write to stdout', async () => {
        const failure = "process.stdout.destroy(Object.assign(new Error('no space left'), { code: 'ENOSPC' }))"
        const { stderr, code } = await run([CSV_PATH], atRow(1, failure))
        assert.equal(code, 1)
        assert.match(stderr, /^Error: no space left\n$/)
    })
})

// ─── CLI – stop before the end ──────────────────────────────
describe('CLI – stop before the end', () => {
    const NUMBERS = fixture('csv/numbers.csv')
    /** Its output does not fit in a pipe, so the CLI cannot finish before the test closes it. */
    const BIG_CSV = fixture('large/large_data_set.csv')
    const OUTPUT = path.resolve('tests', 'fixtures', '_test_interrupted_output.json')

    it('should write the rows read so far with Ctrl+C and -o', async () => {
        // npx also sends the signal to the CLI, which gets it twice
        const interrupt = "process.emit('SIGINT', 'SIGINT'); setImmediate(() => process.emit('SIGINT', 'SIGINT'))"
        const { stdout, stderr, code } = await run([NUMBERS, '-o', OUTPUT], atRow(3, interrupt))
        assert.equal(code, 0)
        assert.equal(stderr, '')
        assert.ok(stdout.includes('Written 3 rows'))
        assert.deepEqual(JSON.parse(await readFile(OUTPUT, 'utf-8')), [{ n: '0' }, { n: '1' }, { n: '2' }])

        unlinkSync(OUTPUT)
    })

    it('should stop with Ctrl+C without -o', async () => {
        const { stdout, stderr, code } = await run([NUMBERS], atRow(3, "process.emit('SIGINT', 'SIGINT')"))
        assert.equal(code, 0)
        assert.equal(stderr, '')
        assert.equal(stdout, '{"n":"0"}\n{"n":"1"}\n{"n":"2"}\n')
    })

    it('should stop without an error when the program that reads its output closes it', async () => {
        const cli = spawn('node', [...CLI, BIG_CSV], { stdio: ['ignore', 'pipe', 'pipe'] })
        let stderr = ''
        cli.stderr.on('data', (chunk) => (stderr += chunk))
        const closed = once(cli, 'close')
        await once(cli.stdout, 'data')
        cli.stdout.destroy()
        const [code] = await closed
        assert.equal(stderr, '')
        assert.equal(code, 0)
    })
})

// ─── CLI – XLS ──────────────────────────────────────────────
describe('CLI – XLS', () => {
    it('should read an .xls file', async () => {
        const { stdout, code } = await run([path.resolve('tests', 'fixtures', 'excel95.xls')])
        assert.equal(code, 0)
        const lines = stdout.trim().split('\n')
        assert.deepEqual(JSON.parse(lines[0]), { id: 1, ñandú: 'José €5 ¿qué?', v: 1.5 })
    })

    it('should write the output file once with -n', async () => {
        const OUTPUT = path.resolve('tests', 'fixtures', '_test_xls_output.json')
        const { stdout } = await run([XLSX_PATH, '-n', '2', '-o', OUTPUT])
        unlinkSync(OUTPUT)
        assert.equal(stdout.split('Written').length - 1, 1)
    })

    it('should exit with an error for a damaged file', async () => {
        const { stderr, code } = await run([path.resolve('tests', 'fixtures', 'password.xlsx')])
        assert.equal(code, 1)
        assert.ok(stderr.includes('password'))
    })
})

// ─── CLI – URL and headers ──────────────────────────────────
describe('CLI – URL', () => {
    it('should read a file from a URL, and show its errors in one line', async (t) => {
        const content = await readFile(TWO_SHEETS_XLSX)
        const server = createServer((request, response) => {
            if (request.url === '/report.xlsx') response.end(content)
            else response.writeHead(404).end()
        })
        await once(server.listen(0, '127.0.0.1'), 'listening')
        t.after(() => server.close())
        const origin = `http://127.0.0.1:${(server.address() as AddressInfo).port}`

        const remote = await run([`${origin}/report.xlsx`, '-s', 'Dos'])
        assert.equal(remote.code, 0)
        assert.equal(remote.stdout, (await run([TWO_SHEETS_XLSX, '-s', 'Dos'])).stdout)

        const { stderr, code } = await run(['-p', `${origin}/none.csv`])
        assert.equal(code, 1)
        assert.match(stderr, /^Error: Could not download http.*\/none\.csv: the server answered 404 Not Found\n$/)
    })
})

describe('CLI – headers', () => {
    it('should use the names of -h in the first sheet of an Excel file with several', async () => {
        const { stdout, code } = await run([path.join(FIXTURES, 'mapper-multi-sheet.xlsx'), '-h', 'a,b'])
        assert.equal(code, 0)
        assert.equal(stdout, '{"a":1,"b":"Alice"}\n{"sku":"ABC","qty":8}\n')
    })

    it('should use the headers of the row of -r and --header-row', async () => {
        for (const option of ['-r', '--header-row']) {
            const { stdout } = await run([fixture('csv/title-above-table.csv'), option, '3'])
            assert.equal(stdout, '{"id":"1","name":"Ana"}\n{"id":"2","name":"Eva"}\n')
        }
    })

    it('should show the warning of the repeated columns in stderr, without mixing it with the rows', async () => {
        const { stdout, stderr, code } = await run([fixture('csv/repeated-headers.csv')])
        assert.equal(code, 0)
        assert.equal(stdout, '{"id":"3","phone":"20","":""}\n')
        assert.match(stderr, /^Warning: The sheet "repeated-headers\.csv" has several columns with the same name: "phone", "id"\..*\n$/)
    })
})
