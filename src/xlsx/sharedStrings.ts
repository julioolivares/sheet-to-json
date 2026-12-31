/* node:coverage disable */
import type { Readable } from 'node:stream'
import type { RichTextRun } from '../cell.interface'
/* node:coverage enable */
import { unescapeText } from './cell'
import { SharedStringTable } from './sharedStringTable'
import { type Attributes, readXml } from './xml'

/** What the tag of a format says when the text does not have it. An underline uses `none`. */
const OFF_VALUES = ['0', 'false', 'none']

const format =
  (name: string) =>
  ({ val }: Attributes): Record<string, boolean> =>
    OFF_VALUES.includes(val) ? {} : { [name]: true }

/** The tags of a font, and the properties that each one sets. */
const FONT_PROPERTIES: Record<string, (attributes: Attributes) => Record<string, unknown>> = {
  b: format('bold'),
  i: format('italic'),
  u: format('underline'),
  strike: format('strike'),
  outline: format('outline'),
  rFont: ({ val }) => ({ name: val }),
  sz: ({ val }) => ({ size: Number(val) }),
  family: ({ val }) => ({ family: Number(val) }),
  charset: ({ val }) => ({ charset: Number(val) }),
  vertAlign: ({ val }) => ({ vertAlign: val }),
  color: ({ rgb, theme }) => ({
    color: theme === undefined ? { argb: rgb } : { theme: Number(theme) },
  }),
}

/** Reads the part with the texts of the workbook. Each `<si>` has one text, or several runs with their own font. */
async function readSharedStrings(stream: Readable): Promise<SharedStringTable> {
  const table = new SharedStringTable()
  let text = ''
  let runs: RichTextRun[] = []
  let currentRun: RichTextRun | null = null
  let inText = false
  // In a guide to the pronunciation of the text, whose `<t>` is not part of it
  let inPhonetic = false

  await readXml(stream, {
    onOpenTag(name, attributes) {
      switch (name) {
        case 'si':
          text = ''
          runs = []
          break
        case 't':
          inText = !inPhonetic
          break
        case 'r':
          currentRun = { font: null, text: '' }
          break
        case 'rPh':
          inPhonetic = true
          break
        default:
          if (currentRun && FONT_PROPERTIES[name]) {
            currentRun.font = { ...currentRun.font, ...FONT_PROPERTIES[name](attributes) }
          }
      }
    },
    onText(chunk) {
      if (!inText) return
      if (currentRun) currentRun.text += chunk
      else text += chunk
    },
    onCloseTag(name) {
      switch (name) {
        case 'si':
          table.add(runs.length > 0 ? { richText: runs } : unescapeText(text))
          break
        case 't':
          inText = false
          break
        case 'r':
          if (currentRun) {
            runs.push({ font: currentRun.font, text: unescapeText(currentRun.text) })
            currentRun = null
          }
          break
        case 'rPh':
          inPhonetic = false
          break
      }
    },
  })
  table.flush()
  return table
}

/* node:coverage disable */
export { readSharedStrings }
