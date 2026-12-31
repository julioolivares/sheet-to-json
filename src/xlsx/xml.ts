/* node:coverage disable */
import type { Readable } from 'node:stream'
/* node:coverage enable */
import { parser as createParser } from 'sax'

type Attributes = Record<string, string>

/** The names of the tags come without their namespace prefix: `<x:row>` is `row`. */
interface XmlHandlers {
  onOpenTag?(name: string, attributes: Attributes): void
  onCloseTag?(name: string): void
  /** A text can come in several chunks. */
  onText?(chunk: string): void
}

function withoutPrefix(name: string): string {
  const colon = name.indexOf(':')
  return colon === -1 ? name : name.slice(colon + 1)
}

/**
 * Feeds an XML stream to the handlers. It yields once per chunk, so the caller can hand over what it has collected
 * before more of the file is read. This is the only file that knows which XML parser is used.
 */
async function* parseXml(
  stream: Readable,
  { onOpenTag, onCloseTag, onText }: XmlHandlers
): AsyncGenerator<void> {
  // Strict: a tag that is left open or closed in the wrong order is an error
  const parser = createParser(true, { position: false, strictEntities: true })
  parser.onerror = (error) => {
    throw new Error(`Invalid .xlsx: ${error.message}`, { cause: error })
  }
  if (onOpenTag) parser.onopentag = (tag) => onOpenTag(withoutPrefix(tag.name), tag.attributes)
  if (onCloseTag) parser.onclosetag = (name) => onCloseTag(withoutPrefix(name))
  if (onText) {
    parser.ontext = onText
    parser.oncdata = onText
  }

  stream.setEncoding('utf8')
  for await (const chunk of stream) {
    parser.write(chunk as string)
    yield
  }
  parser.close()
  yield
}

/** Reads a whole XML part, for the callers that need all of it before they continue. */
async function readXml(stream: Readable, handlers: XmlHandlers): Promise<void> {
  for await (const _ of parseXml(stream, handlers));
}

/* node:coverage disable */
export { parseXml, readXml }
export type { Attributes }
