/* node:coverage disable */
import type { RichTextRun, RichTextValue } from '../cell.interface'

type SharedString = string | RichTextValue

/** Several texts one after another, as UTF-8. The text `i` is between `offsets[i]` and `offsets[i + 1]`. */
interface TextBlock {
  data: Buffer
  offsets: Uint32Array
}

/** How many texts a block has. The last one can have fewer. */
/* node:coverage enable */
const BLOCK_SIZE = 1024

/**
 * The texts of the workbook, which cells refer to by index. They all have to be in memory, because any cell can use
 * any of them, so they are kept as UTF-8 in blocks: far less memory than one JavaScript string for each.
 */
class SharedStringTable {
  private readonly blocks: TextBlock[] = []
  private readonly richTexts = new Map<number, RichTextRun[]>()
  /** The last texts, until there are enough for a block. */
  private pendingTexts: string[] = []

  add(sharedString: SharedString): void {
    let text = ''
    if (typeof sharedString === 'string') {
      text = sharedString
    } else {
      // The blocks have an empty text in its place, so the next ones keep their index
      const index = this.blocks.length * BLOCK_SIZE + this.pendingTexts.length
      this.richTexts.set(index, sharedString.richText)
    }
    // If a text ends in half an emoji and the next one starts with the other half, `join` makes one of them and the
    // offsets are wrong. `toWellFormed` replaces each half, as the conversion to UTF-8 does
    this.pendingTexts.push(text.toWellFormed())
    if (this.pendingTexts.length === BLOCK_SIZE) this.flush()
  }

  /** Makes a block of the pending texts. It has to be called after the last `add`, because `get` only reads blocks. */
  flush(): void {
    const offsets = new Uint32Array(this.pendingTexts.length + 1)
    this.pendingTexts.forEach((text, i) => {
      offsets[i + 1] = offsets[i] + Buffer.byteLength(text)
    })
    this.blocks.push({ data: Buffer.from(this.pendingTexts.join('')), offsets })
    this.pendingTexts = []
  }

  get(index: number): SharedString {
    const richText = this.richTexts.get(index)
    if (richText) return { richText }

    const block = this.blocks[Math.floor(index / BLOCK_SIZE)]
    const position = index % BLOCK_SIZE
    const end = block?.offsets[position + 1]
    if (end === undefined) throw new Error(`Invalid .xlsx: shared string ${index} does not exist`)
    return block.data.toString('utf8', block.offsets[position], end)
  }
}

/* node:coverage disable */
export { SharedStringTable }
