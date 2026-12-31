import { PassThrough } from 'node:stream'
import { decodeName } from './fileLocation'

const DEFAULT_PORT = 21

/** Yields the content of a file of a public FTP server while it is downloaded. */
async function* downloadFromFtp(url: URL, signal: AbortSignal): AsyncGenerator<Uint8Array> {
  // Loaded only when it is used
  /* node:coverage ignore next */
  const { Client } = await import('basic-ftp')
  const client = new Client()
  const stop = () => client.close()
  try {
    signal.throwIfAborted()
    signal.addEventListener('abort', stop)
    await client.access({
      // An IPv6 address has brackets in a URL
      host: url.hostname.replace(/^\[|\]$/g, ''),
      port: Number(url.port) || DEFAULT_PORT,
    })

    const content = new PassThrough()
    const transfer = client.downloadTo(content, decodeName(url.pathname))
    // Such as a file that does not exist, which gives no content
    transfer.catch((error: Error) => content.destroy(error))
    yield* content
    // The server tells at the end whether it sent the whole file
    await transfer
  } finally {
    signal.removeEventListener('abort', stop)
    client.close()
  }
}

/* node:coverage disable */
export { downloadFromFtp }
