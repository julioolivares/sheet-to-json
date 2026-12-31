import type { Readable } from 'node:stream'
import type { RichTextRun } from '../cell.interface'
import { unescapeText } from './cell'
import { SharedStringTable } from './sharedStringTable'
import { type Attributes, readXml } from './xml'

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

export { readSharedStrings }
