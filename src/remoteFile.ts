import { posix } from 'node:path'
import { decodeName, S3_ORIGIN } from './fileLocation'
import { downloadFromFtp } from './ftp'

/** What S3 answers for a bucket of another region. */
const OTHER_REGION_STATUS = [301, 400]

/** The name of the file of a URL, or its host if it has none. */
const fileNameOf = (url: URL): string => decodeName(posix.basename(url.pathname)) || url.host

/** `fetch` gives the reason of a failed connection in the cause of its error. */
function reasonOf(error: unknown): string {
  if (!(error instanceof Error)) return String(error)
  return error.cause instanceof Error ? error.cause.message || error.message : error.message
}

/** The general address of S3 does not have the files of every region, but it tells the region of the bucket. */
async function request(url: URL, signal: AbortSignal): Promise<Response> {
  const response = await fetch(url, { signal })
  const region = response.headers.get('x-amz-bucket-region')
  if (!region || url.origin !== S3_ORIGIN || !OTHER_REGION_STATUS.includes(response.status)) {
    return response
  }
  await response.body?.cancel()
  return fetch(`https://s3.${region}.amazonaws.com${url.pathname}${url.search}`, { signal })
}

async function* downloadFromWeb(url: URL, signal: AbortSignal): AsyncGenerator<Uint8Array> {
  const response = await request(url, signal)
  if (!response.ok) {
    await response.body?.cancel()
    throw new Error(`the server answered ${response.status} ${response.statusText}`.trim())
  }
  if (response.body) yield* response.body
}

/** Yields the content of a public URL while it is downloaded. */
async function* download(url: URL, signal: AbortSignal): AsyncGenerator<Uint8Array> {
  try {
    yield* url.protocol === 'ftp:' ? downloadFromFtp(url, signal) : downloadFromWeb(url, signal)
  } catch (error) {
    // Without the query, which can have the signature of a private link
    const address = `${url.origin}${url.pathname}`
    throw new Error(`Could not download ${address}: ${reasonOf(error)}`, { cause: error })
  }
}

/* node:coverage disable */
export { download, fileNameOf }
