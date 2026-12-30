import { Readable } from 'node:stream'
import { CellValue, FormulaValue } from '../cell.interface'
import { WorksheetRow } from '../worksheet.interface'
import { SharedStrings, unescapeText } from './sharedStrings'
import { parseXml } from './xml'

const MAX_COLUMNS = 16_384
const MS_PER_DAY = 86_400_000
const UNIX_EPOCH_SERIAL = 25_569

/** `"C7"` is 2. */
function columnOf(reference: string): number {
  let column = 0
  for (let i = 0; i < reference.length; i++) {
    const letter = reference.charCodeAt(i) & ~32
    if (letter < 65 || letter > 90) break
    column = column * 26 + letter - 64
  }
  if (column < 1 || column > MAX_COLUMNS) {
    throw new Error(`Invalid .xlsx: wrong cell reference "${reference}"`)
  }
  return column - 1
}

/** Few programs write dates as text. They become a serial number, like the rest of the dates. */
function isoToSerial(text: string): number {
  const hasZone = !text.includes('T') || /(z|[+-]\d\d:\d\d)$/i.test(text)
  return Date.parse(hasZone ? text : `${text}Z`) / MS_PER_DAY + UNIX_EPOCH_SERIAL
}

/** Yields the rows in groups: the ones completed by each chunk of the file. */
export async function* readWorksheet(
  stream: Readable,
  sharedStrings?: SharedStrings
): AsyncGenerator<WorksheetRow[]> {
  let rows: WorksheetRow[] = []
  let values: CellValue[] = []
  let rowNumber = 0
  let column = -1
  let type = 'n'
  let text = ''
  let formula: string | null = null
  let hasValue = false
  let inValue = false
  let inFormula = false
  let inPhonetic = false

  const readValue = (): Exclude<CellValue, FormulaValue> | undefined => {
    if (!hasValue) return undefined
    if (type === 'str' || type === 'inlineStr') return unescapeText(text)
    if (text === '') return undefined
    if (type === 's') {
      if (!sharedStrings) throw new Error('Invalid .xlsx: the shared strings are missing')
      return sharedStrings.get(Number(text)) || undefined
    }
    if (type === 'b') return text === '1' || text === 'true'
    if (type === 'e') return { error: text }
    if (type === 'd') return isoToSerial(text)
    return Number(text)
  }

  const parsing = parseXml(stream, {
    open(name, attributes) {
      if (name === 'c') {
        column = attributes.r ? columnOf(attributes.r) : column + 1
        type = attributes.t ?? 'n'
        text = ''
        formula = null
        hasValue = false
      } else if (name === 'v' || name === 't') {
        inValue = !inPhonetic
        hasValue = true
      } else if (name === 'f') {
        inFormula = true
        formula = ''
      } else if (name === 'row') {
        rowNumber = attributes.r ? Number(attributes.r) : rowNumber + 1
        column = -1
        values = []
      } else if (name === 'rPh') {
        inPhonetic = true
      }
    },
    text(chunk) {
      if (inValue) text += chunk
      else if (inFormula) formula += chunk
    },
    close(name) {
      if (name === 'v' || name === 't') {
        inValue = false
      } else if (name === 'c') {
        const value = readValue()
        if (formula !== null) {
          values[column] = (
            value === undefined ? { formula } : { formula, result: value }
          ) as FormulaValue
        } else if (value !== undefined) {
          values[column] = value
        }
      } else if (name === 'row') {
        rows.push({ rowNumber, values })
      } else if (name === 'f') {
        inFormula = false
      } else if (name === 'rPh') {
        inPhonetic = false
      }
    },
  })

  for await (const _ of parsing) {
    if (rows.length === 0) continue
    yield rows
    rows = []
  }
}
