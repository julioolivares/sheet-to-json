import { Readable } from 'node:stream'
import { RichTextRun } from '../cell.interface'
import { Attributes, parseXml } from './xml'

const BLOCK_BITS = 10
const BLOCK_SIZE = 1 << BLOCK_BITS

/** The tags of a font, and the properties that each one sets. */
const FONT_PROPERTIES: Record<string, (attributes: Attributes) => Record<string, unknown>> = {
  b: () => ({ bold: true }),
  i: () => ({ italic: true }),
  u: () => ({ underline: true }),
  strike: () => ({ strike: true }),
  outline: () => ({ outline: true }),
  rFont: ({ val }) => ({ name: val }),
  sz: ({ val }) => ({ size: Number(val) }),
  family: ({ val }) => ({ family: Number(val) }),
  charset: ({ val }) => ({ charset: Number(val) }),
  vertAlign: ({ val }) => ({ vertAlign: val }),
  color: ({ rgb, theme }) => ({ color: theme === undefined ? { argb: rgb } : { theme } }),
}

/** Excel writes control characters as `_x000D_`. */
export const unescapeText = (text: string): string =>
  text.includes('_x')
    ? text.replace(/_x([0-9a-f]{4})_/gi, (_, hex: string) => String.fromCharCode(parseInt(hex, 16)))
    : text

/**
 * The texts of the workbook, which cells refer to by index. They all have to be in memory, because any cell can use
 * any of them, so they are kept as UTF-8 in blocks: far less memory than one JavaScript string for each.
 */
export class SharedStrings {
  private readonly blocks: { data: Buffer; offsets: Uint32Array }[] = []
  private readonly richTexts = new Map<number, RichTextRun[]>()
  private pending: string[] = []

  static async read(stream: Readable): Promise<SharedStrings> {
    const table = new SharedStrings()
    let text = ''
    let runs: RichTextRun[] = []
    let run: RichTextRun | null = null
    let inText = false
    let inPhonetic = false

    const parsing = parseXml(stream, {
      open(name, attributes) {
        if (name === 'si') {
          text = ''
          runs = []
        } else if (name === 't') inText = !inPhonetic
        else if (name === 'r') run = { font: null, text: '' }
        else if (name === 'rPh') inPhonetic = true
        else if (run && FONT_PROPERTIES[name]) {
          run.font = { ...run.font, ...FONT_PROPERTIES[name](attributes) }
        }
      },
      text(chunk) {
        if (!inText) return
        if (run) run.text += chunk
        else text += chunk
      },
      close(name) {
        if (name === 'si') table.add(unescapeText(text), runs)
        else if (name === 't') inText = false
        else if (name === 'rPh') inPhonetic = false
        else if (name === 'r' && run) {
          runs.push({ ...run, text: unescapeText(run.text) })
          run = null
        }
      },
    })
    for await (const _ of parsing);
    table.flush()
    return table
  }

  get(index: number): string | { richText: RichTextRun[] } {
    const richText = this.richTexts.get(index)
    if (richText) return { richText }

    const block = this.blocks[index >> BLOCK_BITS]
    const position = index & (BLOCK_SIZE - 1)
    const end = block?.offsets[position + 1]
    if (end === undefined) throw new Error(`Invalid .xlsx: shared string ${index} does not exist`)
    return block.data.toString('utf8', block.offsets[position], end)
  }

  private add(text: string, runs: RichTextRun[]): void {
    if (runs.length > 0) {
      this.richTexts.set(this.blocks.length * BLOCK_SIZE + this.pending.length, runs)
    }
    // If a text ends in half an emoji and the next one starts with the other half, `join` makes one of them and the
    // offsets are wrong. `toWellFormed` replaces each half, as the conversion to UTF-8 does
    if (this.pending.push(text.toWellFormed()) === BLOCK_SIZE) this.flush()
  }

  private flush(): void {
    const offsets = new Uint32Array(this.pending.length + 1)
    this.pending.forEach((text, i) => {
      offsets[i + 1] = offsets[i] + Buffer.byteLength(text)
    })
    this.blocks.push({ data: Buffer.from(this.pending.join('')), offsets })
    this.pending = []
  }
}
