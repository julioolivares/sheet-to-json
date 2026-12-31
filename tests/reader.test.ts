import { describe, it, type TestContext } from 'node:test'
import assert from 'node:assert/strict'
import fs from 'node:fs'
import { setTimeout as wait } from 'node:timers/promises'
import { sheetToJson } from '../src/index'
import { FEW_NUMBERS_COUNT, NUMBERS_COUNT } from './fixtures/data'
import { fixture } from './helpers'

type Reader = ReturnType<typeof sheetToJson>

/** Much more than any test needs, also in a slow computer. */
const TIMEOUT = 30_000
/** To see that nothing else is emitted. It starts after the event, so a slow computer cannot make a test fail. */
const QUIET = 50

/** The same table in every format: a column `n` with the numbers from 0. */
const files = {
    CSV: { numbers: fixture('csv/numbers.csv'), fewNumbers: fixture('csv/few-numbers.csv') },
    XLSX: { numbers: fixture('xlsx/numbers.xlsx'), fewNumbers: fixture('xlsx/few-numbers.xlsx') },
    XLS: { numbers: fixture('xls/numbers.xls'), fewNumbers: fixture('xls/few-numbers.xls') },
}

/** Waits for something that has to happen. If it does not, the test fails with a message instead of waiting forever. */
async function inTime(promise: Promise<void>, what: () => string): Promise<void> {
    const timeout = new AbortController()
    const fail = async () => {
        await wait(TIMEOUT, undefined, { signal: timeout.signal })
        throw new Error(`Waited ${TIMEOUT} ms for ${what()}`)
    }
    try {
        await Promise.race([promise, fail()])
    } finally {
        timeout.abort()
    }
}

/** Starts a reader and records its events in order. */
function record(
    options: Parameters<typeof sheetToJson>[0],
    onRow?: (reader: Reader, rows: number) => void,
    start: (reader: Reader) => void = (reader) => reader.start()
) {
    const events: string[] = []
    const reader = sheetToJson(options)
    let rows = 0
    let check = () => {}

    const until = (what: string, isReady: () => boolean) =>
        inTime(
            new Promise((resolve) => {
                check = () => {
                    if (isReady()) resolve()
                }
                check()
            }),
            () => `${what}, but there were ${rows} rows and these events: ${events.join(', ') || 'none'}`
        )
    const isFinished = () => events.includes('end') || events.includes('error')

    reader.on('row', () => {
        rows++
        if (events.at(-1) !== 'row') events.push('row')
        onRow?.(reader, rows)
        check()
    })
    reader.on('end', () => {
        events.push('end')
        check()
    })
    reader.on('error', () => {
        events.push('error')
        check()
    })
    start(reader)
    return {
        reader,
        events,
        rows: () => rows,
        /** Waits for the last event: `end` or `error`. */
        finished: () => until('end or error', isFinished),
        /** Waits for a row, by its position. */
        row: (position: number) => until(`row ${position}`, () => rows >= position || isFinished()),
    }
}

/** Resolves when the file that is opened from now on is closed. */
function closed(t: TestContext, file: string): Promise<void> {
    const { open, close } = fs
    let descriptor: number | undefined
    return new Promise((resolve) => {
        t.mock.method(fs, 'open', (name: string, ...args: any[]) => {
            const callback = args.pop()
            ;(open as any)(name, ...args, (error: Error | null, fd: number) => {
                if (name === file) descriptor = fd
                callback(error, fd)
            })
        })
        t.mock.method(fs, 'close', (fd: number, callback: () => void) => {
            if (fd === descriptor) resolve()
            close(fd, callback)
        })
    })
}

for (const [format, { numbers, fewNumbers }] of Object.entries(files)) {
    describe(`SheetReader – events with ${format}`, () => {
        it('should emit end once, after every row', async () => {
            const { events, rows, finished } = record({ path: numbers })
            await finished()
            await wait(QUIET)
            assert.deepEqual(events, ['row', 'end'])
            assert.equal(rows(), NUMBERS_COUNT)
        })

        it('should emit end once when it reaches maxRows', async () => {
            const { events, rows, finished } = record({ path: numbers, maxRows: 3 })
            await finished()
            await wait(QUIET)
            assert.deepEqual(events, ['row', 'end'])
            assert.equal(rows(), 3)
        })

        it('should not emit anything else after destroy, not even with resume', async () => {
            const { reader, events, rows, finished } = record({ path: numbers }, (reader, rows) => {
                if (rows === 3) reader.destroy()
            })
            await finished()
            await wait(QUIET)
            reader.resume()
            reader.destroy()
            await wait(QUIET)
            assert.deepEqual(events, ['row', 'end'])
            assert.equal(rows(), 3)
        })

        it('should not emit a row after destroy when it is resumed before it stops', async () => {
            for (const isDestroyedFirst of [false, true]) {
                const { events } = record({ path: numbers }, undefined, (reader) => {
                    if (!isDestroyedFirst) reader.start()
                    reader.destroy()
                    reader.resume()
                    if (isDestroyedFirst) reader.start()
                })
                await wait(QUIET)
                assert.deepEqual(events, ['end'])
            }

            // A listener that decides to stop, but always resumes. The reader is not waiting yet
            const { events, rows, finished } = record({ path: numbers }, async (reader, rows) => {
                reader.pause()
                await null
                if (rows === 3) reader.destroy()
                reader.resume()
            })
            await finished()
            await wait(QUIET)
            assert.deepEqual(events, ['row', 'end'])
            assert.equal(rows(), 3)
        })

        it('should stay on the same row while it is paused, and then read the rest', async () => {
            const { reader, events, rows, row, finished } = record({ path: numbers }, (reader, rows) => {
                if (rows === 10) reader.pause()
            })
            await row(10)
            await wait(QUIET)
            assert.equal(rows(), 10)
            assert.deepEqual(events, ['row'])
            reader.resume()
            await finished()
            assert.deepEqual(events, ['row', 'end'])
            assert.equal(rows(), NUMBERS_COUNT)
        })

        it('should be able to destroy a paused reader', async () => {
            const { reader, events, rows, row } = record({ path: numbers }, (reader, rows) => {
                if (rows === 10) reader.pause()
            })
            await row(10)
            await wait(QUIET)
            reader.destroy()
            // `end` does not wait for anything
            assert.deepEqual(events, ['row', 'end'])
            await wait(QUIET)
            assert.deepEqual(events, ['row', 'end'])
            assert.equal(rows(), 10)
        })

        for (const [event, position] of [
            ['a row', 10],
            ['end', FEW_NUMBERS_COUNT],
        ] as const) {
            it(`should not emit ${event} while it is paused, not even just after resume`, async () => {
                // How many microtasks go by between resume and the next pause
                const delays = Array.from({ length: 8 }, (_, delay) => delay)
                const emittedWhilePaused = delays.map(async (delay) => {
                    const emitted: string[] = []
                    const { reader, finished } = record({ path: fewNumbers }, async (reader, rows) => {
                        if (reader.isPaused()) emitted.push(`row ${rows}`)
                        if (rows !== position) return
                        reader.pause()
                        await wait(QUIET)
                        reader.resume()
                        for (let i = 0; i < delay; i++) await null
                        reader.pause()
                        await wait(QUIET)
                        reader.resume()
                    })
                    reader.on('end', () => {
                        if (reader.isPaused()) emitted.push('end')
                    })
                    await finished()
                    return emitted
                })
                assert.deepEqual(await Promise.all(emittedWhilePaused), delays.map(() => []))
            })
        }

        it('should process the rows one by one with pause and resume', async () => {
            let active = 0
            let most = 0
            const { events, rows, finished } = record({ path: numbers, maxRows: 50 }, async (reader) => {
                reader.pause()
                most = Math.max(most, ++active)
                await wait(1)
                active--
                reader.resume()
            })
            await finished()
            await wait(QUIET)
            assert.equal(rows(), 50)
            assert.equal(most, 1)
            assert.deepEqual(events, ['row', 'end'])
        })

        for (const [when, path, maxRows] of [
            ['the file ends', fewNumbers, undefined],
            ['it reaches maxRows', numbers, FEW_NUMBERS_COUNT],
        ] as const) {
            it(`should emit end when no row is being processed and ${when}`, async () => {
                let active = 0
                let activeAtEnd: number | undefined
                const { reader, rows, finished } = record({ path, maxRows }, async (reader) => {
                    reader.pause()
                    active++
                    await wait(1)
                    active--
                    reader.resume()
                })
                reader.on('end', () => (activeAtEnd = active))
                await finished()
                assert.equal(rows(), FEW_NUMBERS_COUNT)
                assert.equal(activeAtEnd, 0)
            })

            it(`should wait for resume to emit end when it is paused and ${when}`, async () => {
                const { reader, events, row, finished } = record({ path, maxRows }, (reader, rows) => {
                    if (rows === FEW_NUMBERS_COUNT) reader.pause()
                })
                await row(FEW_NUMBERS_COUNT)
                await wait(QUIET)
                assert.deepEqual(events, ['row'])
                reader.resume()
                await finished()
                await wait(QUIET)
                assert.deepEqual(events, ['row', 'end'])
            })

            it(`should emit end at once when it is destroyed while it is paused and ${when}`, async () => {
                const { reader, events, row } = record({ path, maxRows }, (reader, rows) => {
                    if (rows === FEW_NUMBERS_COUNT) reader.pause()
                })
                await row(FEW_NUMBERS_COUNT)
                await wait(QUIET)
                reader.destroy()
                assert.deepEqual(events, ['row', 'end'])
                reader.resume()
                await wait(QUIET)
                assert.deepEqual(events, ['row', 'end'])
            })
        }

        it('should emit each row once when start is called again while it reads', async () => {
            const { events, rows, finished } = record(
                { path: fewNumbers },
                (reader) => reader.start(),
                (reader) => reader.start().start()
            )
            await finished()
            await wait(QUIET)
            assert.deepEqual(events, ['row', 'end'])
            assert.equal(rows(), FEW_NUMBERS_COUNT)
        })

        it('should read the whole file again when start is called after end', async () => {
            const { reader, events, rows, finished } = record({ path: fewNumbers, maxRows: FEW_NUMBERS_COUNT + 1 })
            await finished()
            const endedAgain = new Promise<void>((resolve) => reader.on('end', resolve))
            reader.start()
            await inTime(endedAgain, () => 'the second end')
            assert.deepEqual(events, ['row', 'end', 'row', 'end'])
            assert.equal(rows(), 2 * FEW_NUMBERS_COUNT)
        })

        it('should not emit a row after end when a mapper destroys the reader', async () => {
            let mapped = 0
            const mapper = (row: object) => {
                if (++mapped === 3) recorded.reader.destroy()
                return row
            }
            const recorded = record({ path: fewNumbers, mappers: [mapper] })
            await recorded.finished()
            await wait(QUIET)
            assert.deepEqual(recorded.events, ['row', 'end'])
            assert.equal(recorded.rows(), 2)
        })

        it('should not emit a row after end when a filter destroys the reader', async () => {
            for (const accepted of [true, false]) {
                let filtered = 0
                const filter = () => {
                    if (++filtered < 3) return true
                    recorded.reader.destroy()
                    return accepted
                }
                const recorded = record({ path: fewNumbers, filters: [filter] })
                await recorded.finished()
                await wait(QUIET)
                assert.deepEqual(recorded.events, ['row', 'end'])
                assert.equal(recorded.rows(), 2)
                assert.equal(filtered, 3)
            }
        })

        it('should emit only end when the filter rejects every row', async () => {
            const { events, finished } = record({ path: numbers, filters: [() => false] })
            await finished()
            await wait(QUIET)
            assert.deepEqual(events, ['end'])
        })

        it('should not emit a row after it reaches maxRows, not even with start', async () => {
            const { reader, events, rows, finished } = record({ path: numbers, maxRows: 3 })
            await finished()
            reader.start()
            await wait(QUIET)
            assert.deepEqual(events, ['row', 'end'])
            assert.equal(rows(), 3)
        })
    })
}

describe('SheetReader – files', () => {
    it('should not read from the CSV after it is destroyed', async (t) => {
        const path = files.CSV.numbers
        const isClosed = closed(t, path)
        const read = t.mock.method(fs, 'read')
        const { reader, events } = record({ path })
        reader.destroy()
        await inTime(isClosed, () => 'the file to be closed')
        assert.equal(read.mock.callCount(), 0)
        assert.deepEqual(events, ['end'])
    })

    // An .xls is in memory, so its file is already closed when the rows are emitted
    for (const format of ['CSV', 'XLSX'] as const) {
        it(`should close the ${format} when it reaches maxRows, also while it is paused`, async (t) => {
            const path = files[format].numbers
            const isClosed = closed(t, path)
            const { reader, events, finished } = record({ path, maxRows: 3 }, (reader, rows) => {
                if (rows === 3) reader.pause()
            })
            await inTime(isClosed, () => 'the file to be closed')
            assert.deepEqual(events, ['row'])
            reader.resume()
            await finished()
            assert.deepEqual(events, ['row', 'end'])
        })

        it(`should close the ${format} when it is destroyed while it is paused`, async (t) => {
            const path = files[format].numbers
            const isClosed = closed(t, path)
            const { reader, row } = record({ path }, (reader, rows) => {
                if (rows === 10) reader.pause()
            })
            await row(10)
            reader.destroy()
            await inTime(isClosed, () => 'the file to be closed')
        })
    }
})

describe('SheetReader – errors', () => {
    it('should emit error, and not end, when the file is damaged', async () => {
        for (const name of ['xlsx/not-a-sheet.xlsx', 'xls/not-a-sheet.xls']) {
            const { events, finished } = record({ path: fixture(name) })
            await finished()
            await wait(QUIET)
            assert.deepEqual(events, ['error'])
        }
    })

    it('should emit an error thrown by a mapper', async () => {
        const { events, finished } = record({
            path: files.CSV.numbers,
            mappers: [
                () => {
                    throw new Error('mapper')
                },
            ],
        })
        await finished()
        await wait(QUIET)
        assert.deepEqual(events, ['error'])
    })

    it('should emit an error thrown by a filter', async () => {
        const { events, finished } = record({
            path: files.CSV.numbers,
            filters: [
                () => {
                    throw new Error('filter')
                },
            ],
        })
        await finished()
        await wait(QUIET)
        assert.deepEqual(events, ['error'])
    })
})
