import { Readable } from 'node:stream'
import { buffer as readAll } from 'node:stream/consumers'
import { readCsvRows } from './csv'
import { isCompoundFile, isZipFile } from './excel'
import { download, fileNameOf } from './remoteFile'
import { saveTemporaryFile } from './temporaryFile'
import type { Worksheet } from './worksheet.interface'
import { readXls } from './xls'
import { readXlsx } from './xlsx'

interface RemoteFileOptions {
  encoding: BufferEncoding
  delimiter: string
  sheetName?: string
  /** Stops the download, also while it waits for the server. */
  signal: AbortSignal
}

type Format = 'csv' | 'xls' | 'xlsx'

/** Enough to tell the format, also with spaces before the first tag of a web page. */
const START_LENGTH = 512

const EXCEL_EXTENSION = /\.xls[xm]?$/i
/** The first bytes can be a byte order mark. */
const WEB_PAGE_START = /^(?:\xef\xbb\xbf)?\s*<(?:!doctype html|html)/i

/** The content tells the format, because many URLs have no extension. */
function formatOf(start: Buffer, name: string): Format {
  if (WEB_PAGE_START.test(start.toString('latin1'))) {
    // Such as the login page of a file that is not public
    throw new Error(`"${name}" is a web page, not a CSV or Excel file`)
  }
  if (isCompoundFile(start)) return 'xls'
  return isZipFile(start) || EXCEL_EXTENSION.test(name) ? 'xlsx' : 'csv'
}

/** Reads the start of a content, and returns it together with the whole content. */
async function peek(content: AsyncGenerator<Uint8Array>) {
  const chunks: Uint8Array[] = []
  let length = 0
  while (length < START_LENGTH) {
    const { done, value } = await content.next()
    if (done) break
    chunks.push(value)
    length += value.length
  }

  async function* wholeContent(): AsyncGenerator<Uint8Array> {
    yield* chunks
    yield* content
  }
  return { start: Buffer.concat(chunks), content: wholeContent() }
}

/** Yields the worksheets of the file of a public URL, or only the one called `sheetName` if it is an Excel. */
async function* readRemoteFile(
  url: URL,
  { encoding, delimiter, sheetName, signal }: RemoteFileOptions
): AsyncGenerator<Worksheet> {
  const name = fileNameOf(url)
  // The rest of the file is not downloaded when the reading ends before, such as with `maxRows`
  const ending = new AbortController()
  try {
    const { start, content } = await peek(download(url, AbortSignal.any([signal, ending.signal])))
    const format = formatOf(start, name)
    if (format === 'csv') {
      const stream = Readable.from(content, { objectMode: false }).setEncoding(encoding)
      yield { name, sheetNames: [name], rows: readCsvRows(stream, delimiter) }
    } else if (format === 'xls') {
      // This format needs the whole file in memory
      yield* readXls(await readAll(content), sheetName)
    } else {
      // The index of a ZIP is at its end, so it has to be saved before it is read
      yield* readXlsx(await saveTemporaryFile(content), sheetName)
    }
  } finally {
    ending.abort()
  }
}

/* node:coverage disable */
export { readRemoteFile }
