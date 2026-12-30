import { Readable } from 'node:stream'
import { parser as createParser } from 'sax'

export type Attributes = Record<string, string>

export interface XmlHandlers {
  /** `name` comes without its namespace prefix: `<x:row>` is `row`. */
  open?(name: string, attributes: Attributes): void
  close?(name: string): void
  text?(text: string): void
}

const localName = (name: string) => {
  const colon = name.indexOf(':')
  return colon === -1 ? name : name.slice(colon + 1)
}

/**
 * Feeds an XML stream to the handlers. It yields once per chunk, so the caller can hand over what it has collected
 * before more of the file is read. This is the only file that knows which XML parser is used.
 */
export async function* parseXml(stream: Readable, handlers: XmlHandlers): AsyncGenerator<void> {
  // Strict: a tag that is left open or closed in the wrong order is an error
  const parser = createParser(true, { position: false, strictEntities: true })
  parser.onerror = (error) => {
    throw new Error(`Invalid .xlsx: ${error.message}`, { cause: error })
  }
  if (handlers.open)
    parser.onopentag = (tag) => handlers.open!(localName(tag.name), tag.attributes as Attributes)
  if (handlers.close) parser.onclosetag = (name) => handlers.close!(localName(name))
  if (handlers.text) {
    parser.ontext = handlers.text
    parser.oncdata = handlers.text
  }

  stream.setEncoding('utf8')
  for await (const chunk of stream) {
    parser.write(chunk as string)
    yield
  }
  parser.close()
  yield
}

/** Reads a whole XML part. Only for the small ones: workbook, relationships and styles. */
export async function readXml(stream: Readable, handlers: XmlHandlers): Promise<void> {
  for await (const _ of parseXml(stream, handlers));
}
