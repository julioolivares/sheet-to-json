import { pipeline, type Readable } from 'node:stream'
import { parse } from 'csv-parse'
import type { WorksheetRow } from './worksheet.interface'

/**
 * Yields the rows of a CSV. A quoted field can have delimiters, quotes and line breaks.
 * @param {Readable} stream - The content of the file, already decoded to text.
 * @param {string} delimiter - The character between the fields.
 */
async function* readCsvRows(stream: Readable, delimiter: string): AsyncGenerator<WorksheetRow[]> {
  const parser = parse({
    bom: true,
    delimiter,
    // The same file can mix them
    record_delimiter: ['\r\n', '\n', '\r'],
    relax_column_count: true,
    relax_quotes: true,
  })
  // An error of the file destroys the parser, so the loop below throws it
  pipeline(stream, parser, () => {})

  let rowNumber = 0
  for await (const values of parser) {
    rowNumber++
    // One row in each group, so an async listener can stop the reader before the next one
    yield [{ rowNumber, values }]
  }
}

/* node:coverage disable */
export { readCsvRows }
