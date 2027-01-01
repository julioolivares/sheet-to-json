import { closeSync } from 'node:fs'
import { pipeline, type Readable, Transform } from 'node:stream'
import { crc32 } from 'node:zlib'
import yauzl from 'yauzl'

/** The path of the file, or its descriptor if it is already open. */
type ZipFileInput = string | number

function openZipFile(file: ZipFileInput): Promise<yauzl.ZipFile> {
  const options = { lazyEntries: true, autoClose: false }
  return typeof file === 'string'
    ? yauzl.openPromise(file, options)
    : yauzl.fromFdPromise(file, options)
}

/** Passes the content of a part on, and fails at its end if it is damaged. yauzl does not check the CRC. */
function createCrcCheck({ fileName, crc32: expected }: yauzl.Entry): Transform {
  let actual = 0
  return new Transform({
    transform(chunk: Buffer, _encoding, callback) {
      actual = crc32(chunk, actual)
      callback(null, chunk)
    },
    flush(callback) {
      callback(actual === expected ? null : new Error(`Invalid .xlsx: "${fileName}" is damaged`))
    },
  })
}

/** The paths of the parts are not case sensitive. */
const toEntryKey = (partPath: string): string => partPath.toLowerCase()

/**
 * The parts of an .xlsx, which are the files inside its ZIP, opened by path. It reads the index at the end of the ZIP
 * first, so the parts can be read in the order they are needed, and a file that is cut short is an error instead of
 * fewer rows.
 */
class ZipArchive {
  private readonly zip: yauzl.ZipFile
  private readonly entries: Map<string, yauzl.Entry>

  private constructor(zip: yauzl.ZipFile, entries: Map<string, yauzl.Entry>) {
    this.zip = zip
    this.entries = entries
  }

  /** A descriptor is closed with the archive, and also if it cannot be opened. */
  static async open(file: ZipFileInput): Promise<ZipArchive> {
    const zip = await openZipFile(file).catch((error: Error) => {
      if (typeof file === 'number') closeSync(file)
      throw new Error(`Not a valid Excel file: ${error.message}`, { cause: error })
    })
    try {
      const entries = new Map<string, yauzl.Entry>()
      for await (const entry of zip.eachEntry()) entries.set(toEntryKey(entry.fileName), entry)
      return new ZipArchive(zip, entries)
    } catch (error) {
      zip.close()
      throw error
    }
  }

  hasPart(partPath: string): boolean {
    return this.entries.has(toEntryKey(partPath))
  }

  async openPart(partPath: string): Promise<Readable> {
    const entry = this.entries.get(toEntryKey(partPath))
    if (!entry) throw new Error(`Invalid .xlsx: "${partPath}" is missing`)
    const checkedContent = createCrcCheck(entry)
    // An error of the file destroys `checkedContent`, so whoever reads it gets the error
    pipeline(await this.zip.openReadStreamPromise(entry), checkedContent, () => {})
    return checkedContent
  }

  close(): void {
    this.zip.close()
  }
}

export { ZipArchive }
export type { ZipFileInput }
