/* node:coverage disable */
import type { CellValue } from './cell.interface'

type RowObject = Record<string, CellValue>

/** A header can also be a formula or a text with several formats. */
/* node:coverage enable */
function toHeader(value: CellValue): string {
  if (typeof value !== 'object') return String(value)
  if ('richText' in value) return value.richText.map(({ text }) => text).join('')
  if ('formula' in value) return toHeader(value.result ?? '')
  return value.error
}

/** The headers of a sheet, from the values of its first row. */
function toHeaders(values: CellValue[]): string[] {
  // `map` keeps the holes, so each header stays in its column
  return values.map(toHeader)
}

/** The names that several headers have. The columns without a name do not count. */
function findRepeatedHeaders(headers: string[]): string[] {
  const names = new Set<string>()
  const repeatedNames = new Set<string>()
  headers.forEach((header) => {
    if (header && names.has(header)) repeatedNames.add(header)
    names.add(header)
  })
  return [...repeatedNames]
}

/** An object with the value of each column under its header, which is an empty text if the column has none. */
function toRowObject(values: CellValue[], headers: string[]): RowObject {
  const row: RowObject = {}
  for (let columnIndex = 0; columnIndex < values.length; columnIndex++) {
    // An empty cell is a hole, and its key is not in the row
    if (columnIndex in values) row[headers[columnIndex] ?? ''] = values[columnIndex]
  }
  return row
}

/* node:coverage disable */
export { findRepeatedHeaders, toHeaders, toRowObject }
