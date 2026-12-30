import path from 'node:path'
import { sheetToJson } from '../src/index'

const FIXTURES = path.resolve('tests', 'fixtures')

/** The path of a file of tests/fixtures/files, such as `csv/bom.csv`. */
const fixture = (name: string) => path.join(FIXTURES, 'files', name)

type Options = Parameters<typeof sheetToJson>[0]
type Row = { row: any; sheetName: string; rowNumber: number }

/** Reads a whole file. It rejects if the reader emits an error. */
function readAll(file: string, options: Omit<Options, 'path'> = {}): Promise<Row[]> {
    return new Promise((resolve, reject) => {
        const rows: Row[] = []
        sheetToJson({ path: file, ...options })
            .on('row', (data) => rows.push(data))
            .on('error', reject)
            .on('end', () => resolve(rows))
            .start()
    })
}

const rowsOf = async (file: string, options?: Omit<Options, 'path'>) =>
    (await readAll(file, options)).map(({ row }) => row)

export { FIXTURES, fixture, readAll, rowsOf }
