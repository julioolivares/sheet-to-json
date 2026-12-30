import { pipeline, Readable, Transform } from 'node:stream'
import { crc32 } from 'node:zlib'
import yauzl from 'yauzl'

/** Fails at the end of the part if its content is not the one that was saved. yauzl does not check it. */
function checkCrc({ fileName, crc32: expected }: yauzl.Entry): Transform {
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

/**
 * The parts of an .xlsx, opened by name. It reads the index at the end of the ZIP first, so the parts can be read in
 * the order they are needed, and a file that is cut short is an error instead of fewer rows.
 */
export class ZipArchive {
  private constructor(
    private readonly zip: yauzl.ZipFile,
    private readonly entries: Map<string, yauzl.Entry>
  ) {}

  static async open(path: string): Promise<ZipArchive> {
    const zip = await yauzl
      .openPromise(path, { lazyEntries: true, autoClose: false })
      .catch((error: Error) => {
        throw new Error(`Not a valid Excel file: ${error.message}`, { cause: error })
      })
    try {
      const entries = new Map<string, yauzl.Entry>()
      for await (const entry of zip.eachEntry()) entries.set(entry.fileName.toLowerCase(), entry)
      return new ZipArchive(zip, entries)
    } catch (error) {
      zip.close()
      throw error
    }
  }

  has(name: string): boolean {
    return this.entries.has(name.toLowerCase())
  }

  async read(name: string): Promise<Readable> {
    const entry = this.entries.get(name.toLowerCase())
    if (!entry) throw new Error(`Invalid .xlsx: "${name}" is missing`)
    const check = checkCrc(entry)
    // An error of the file destroys `check`, so who reads it gets the error
    pipeline(await this.zip.openReadStreamPromise(entry), check, () => {})
    return check
  }

  close(): void {
    this.zip.close()
  }
}
