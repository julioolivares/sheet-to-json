import { pipeline, Readable } from 'node:stream'
import { parse } from 'csv-parse'

/**
 * Yields each record of a CSV as an array of fields. A quoted field can have commas, quotes and line breaks.
 * @param {Readable} stream - The content of the file, already decoded to text.
 * @param {string} delimiter - The character between the fields.
 */
export async function* readCsvRecords(
  stream: Readable,
  delimiter: string
): AsyncGenerator<string[]> {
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
  for await (const record of parser) yield record
}
