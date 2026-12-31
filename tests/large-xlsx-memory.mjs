/**
 * Reads the large .xlsx with the built library, as the users of the package do, and fails if the process goes over the
 * memory limit. It is not part of `npm test`. Use `npm run test:large`, which builds the library first, or
 * `node tests/large-xlsx-memory.mjs` to try the current `dist`.
 *
 * To try another file, add its path: `npm run test:large -- path/to/file.xlsx`. The script accepts any contents, and shows
 * how many rows each sheet has and the number of its last row, which is the one that Excel shows with Ctrl+End.
 */
import { fileURLToPath } from 'node:url'
import { sheetToJson } from '../dist/index.mjs'

const LARGE_XLSX = fileURLToPath(new URL('./fixtures/files/large/large_data_set.xlsx', import.meta.url))
const MAX_MEMORY_MB = 150

const ROWS_PER_CHECK = 10_000
const ROWS_PER_REPORT = 200_000

/** The most memory that the process has used until now. The system keeps it, so no peak is missed between two checks. */
const peakMemoryMb = () => Math.round(process.resourceUsage().maxRSS / 1024)

function checkMemory() {
    const peak = peakMemoryMb()
    if (peak > MAX_MEMORY_MB) throw new Error(`The process used ${peak} MB of memory. The limit is ${MAX_MEMORY_MB} MB`)
}

/** Reads a file until its last row and returns how many rows each sheet has, and the number of the last one. */
function readWholeFile(file) {
    return new Promise((resolve, reject) => {
        const sheets = {}
        let total = 0

        sheetToJson({ path: file })
            .on('row', ({ sheetName, rowNumber }) => {
                const sheet = (sheets[sheetName] ??= { rows: 0, lastRow: 0 })
                sheet.rows++
                sheet.lastRow = rowNumber
                total++
                if (total % ROWS_PER_CHECK === 0) checkMemory()
                if (total % ROWS_PER_REPORT === 0) report('Reading...', total)
            })
            .on('error', reject)
            .on('end', () => resolve(sheets))
            .start()
    })
}

function report(state, rows) {
    const seconds = (performance.now() / 1000).toFixed(1)
    console.log(`${state} ${rows.toLocaleString('en').padStart(9)} rows  ${seconds.padStart(5)} s  peak ${peakMemoryMb()} MB`)
}

const sheets = await readWholeFile(process.argv[2] ?? LARGE_XLSX)
const total = Object.values(sheets).reduce((sum, { rows }) => sum + rows, 0)
if (total === 0) throw new Error('The file has no rows')
checkMemory()

report('Finished: ', total)
for (const [sheetName, { rows, lastRow }] of Object.entries(sheets)) {
    console.log(`  "${sheetName}": ${rows.toLocaleString('en')} rows, until row ${lastRow.toLocaleString('en')} of the sheet`)
}

const finalMemoryMb = Math.round(process.memoryUsage.rss() / 2 ** 20)
console.log(`OK. Memory: ${peakMemoryMb()} MB at most, ${finalMemoryMb} MB at the end (limit: ${MAX_MEMORY_MB} MB)`)
