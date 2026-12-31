import { fileURLToPath } from 'node:url'

/** At least two letters, because one is a disk of Windows, such as `C:`. */
const PROTOCOL = /^([a-z][a-z\d+.-]+):\/\//i

const DOWNLOAD_PROTOCOLS = ['https:', 'http:', 'ftp:']

const S3_ORIGIN = 'https://s3.amazonaws.com'

/** The address where each storage has its public files, by the protocol of its URLs. */
const STORAGE_ORIGINS = new Map([
  ['s3', S3_ORIGIN],
  ['gs', 'https://storage.googleapis.com'],
])

/** Reads the name of a file of a URL. A `%` that is not an escape is part of the name. */
function decodeName(name: string): string {
  try {
    return decodeURIComponent(name)
  } catch {
    return name
  }
}

const isUrl = (path: string): boolean => PROTOCOL.test(path)

/** The web address of `s3://bucket/key`. The key is a plain text, so its `%`, `?` and `#` are part of the name. */
function toWebAddress(path: string, origin: string): string {
  const [bucket, ...key] = path.replace(PROTOCOL, '').split('/')
  // Not a valid URL when there is no bucket or no file
  return bucket && key.join('') ? [origin, bucket, ...key.map(encodeURIComponent)].join('/') : ''
}

/** The public servers of FTP can be written with the name of the user that they share. */
const needsSession = ({ protocol, username, password }: URL): boolean =>
  Boolean(username || password) && !(protocol === 'ftp:' && username === 'anonymous')

/** Tells where a file is: the path if it is in this computer, or the URL from which it has to be downloaded. */
function locate(path: string): string | URL {
  const protocol = PROTOCOL.exec(path)?.[1].toLowerCase()
  if (!protocol) return path

  const storageOrigin = STORAGE_ORIGINS.get(protocol)
  const address = storageOrigin ? toWebAddress(path, storageOrigin) : path
  if (!URL.canParse(address)) throw new Error(`The URL is not valid: ${path}`)

  const url = new URL(address)
  if (url.protocol === 'file:') return fileURLToPath(url)
  if (!DOWNLOAD_PROTOCOLS.includes(url.protocol)) {
    throw new Error(
      `${protocol}:// is not supported. Use the path of a file, or a public URL that starts with https://, http://, ftp://, s3:// or gs://`
    )
  }
  if (needsSession(url)) {
    throw new Error(
      'The URL cannot have a user or a password, because only public files are supported'
    )
  }
  return url
}

/* node:coverage disable */
export { decodeName, isUrl, locate, S3_ORIGIN }
