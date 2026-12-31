/* node:coverage disable */
import type { CellValue, FormulaValue } from '../cell.interface'
import type { SharedStringTable } from './sharedStringTable'
/* node:coverage enable */

const MAX_COLUMNS = 16_384
const LETTER_A = 65
const LETTER_Z = 90
const ALPHABET_SIZE = 26
/** The bit that makes the code of a letter lowercase. */
const LOWERCASE_BIT = 32

const MS_PER_DAY = 86_400_000
/** The serial number of 1970-01-01. */
const UNIX_EPOCH_SERIAL = 25_569

/** The column of a reference, from 0: `"C7"` is 2. */
function columnIndexOf(cellReference: string): number {
  let columnNumber = 0
  for (let i = 0; i < cellReference.length; i++) {
    const letter = cellReference.charCodeAt(i) & ~LOWERCASE_BIT
    if (letter < LETTER_A || letter > LETTER_Z) break
    columnNumber = columnNumber * ALPHABET_SIZE + (letter - LETTER_A + 1)
  }
  if (columnNumber < 1 || columnNumber > MAX_COLUMNS) {
    throw new Error(`Invalid .xlsx: wrong cell reference "${cellReference}"`)
  }
  return columnNumber - 1
}

/** Excel writes control characters as `_x000D_`. */
function unescapeText(text: string): string {
  if (!text.includes('_x')) return text
  return text.replace(/_x([0-9a-f]{4})_/gi, (_, hex: string) =>
    String.fromCharCode(parseInt(hex, 16))
  )
}

/** Few programs write dates as text. They become a serial number, like the rest of the dates. */
function isoDateToSerial(isoDate: string): number {
  // JavaScript reads a date with time and without zone as local time
  const isUtcOrHasZone = !isoDate.includes('T') || /(z|[+-]\d\d:\d\d)$/i.test(isoDate)
  return Date.parse(isUtcOrHasZone ? isoDate : `${isoDate}Z`) / MS_PER_DAY + UNIX_EPOCH_SERIAL
}

/**
 * Converts the text of a cell into its value, or `undefined` if the cell is empty.
 * @param type - The attribute `t` of the cell.
 */
function parseCellValue(
  type: string,
  text: string,
  sharedStrings?: SharedStringTable
): Exclude<CellValue, FormulaValue> | undefined {
  // Before the check for empty cells: here an empty text is a value, like the result of `=""`
  if (type === 'str' || type === 'inlineStr') return unescapeText(text)
  if (text === '') return undefined
  switch (type) {
    case 's':
      if (!sharedStrings) throw new Error('Invalid .xlsx: the shared strings are missing')
      return sharedStrings.get(Number(text)) || undefined
    case 'b':
      return text === '1' || text === 'true'
    case 'e':
      return { error: text }
    case 'd':
      return isoDateToSerial(text)
    default:
      return Number(text)
  }
}

/* node:coverage disable */
export { columnIndexOf, parseCellValue, unescapeText }
