import { randomUUID } from 'node:crypto'
import { close, open, unlink, write } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { promisify } from 'node:util'

/** Only the user who runs the program can read it. */
const OWNER_ONLY = 0o600

async function writeAll(descriptor: number, content: AsyncIterable<Uint8Array>): Promise<void> {
  for await (const chunk of content) {
    // The system can write only a part of it each time
    for (let offset = 0; offset < chunk.length; ) {
      const { bytesWritten } = await promisify(write)(descriptor, chunk, offset)
      offset += bytesWritten
    }
  }
}

/**
 * Saves a content in a temporary file and returns its descriptor, which the caller has to close. The file is
 * deleted while it is open, so the system removes it when it is closed, also if the program is stopped halfway.
 */
async function saveTemporaryFile(content: AsyncIterable<Uint8Array>): Promise<number> {
  const path = join(tmpdir(), `sheet-to-json-${randomUUID()}`)
  const descriptor = await promisify(open)(path, 'wx+', OWNER_ONLY)
  try {
    await promisify(unlink)(path)
    await writeAll(descriptor, content)
    return descriptor
  } catch (error) {
    await promisify(close)(descriptor)
    throw error
  }
}

/* node:coverage disable */
export { saveTemporaryFile }
