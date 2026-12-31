/* node:coverage disable */
import type { Readable } from 'node:stream'
import type { CellValue, FormulaValue } from '../cell.interface'
import type { WorksheetRow } from '../worksheet.interface'
/* node:coverage enable */
import { columnIndexOf, parseCellValue } from './cell'
import type { SharedStringTable } from './sharedStringTable'
import { parseXml } from './xml'

/** The type of the cells that do not say it: a number. */
const DEFAULT_CELL_TYPE = 'n'

/** Yields the rows in groups: the ones completed by each chunk of the file. */
async function* readWorksheet(
  stream: Readable,
  sharedStrings?: SharedStringTable
): AsyncGenerator<WorksheetRow[]> {
  let completedRows: WorksheetRow[] = []

  // The current row
  let rowNumber = 0
  let values: CellValue[] = []

  // The current cell. The texts are `null` when it does not have the tag
  let columnIndex = -1
  let cellType = DEFAULT_CELL_TYPE
  let valueText: string | null = null
  let formula: string | null = null

  let inValue = false
  let inFormula = false
  // In a guide to the pronunciation of the text, whose `<t>` is not part of the value
  let inPhonetic = false

  const parsing = parseXml(stream, {
    onOpenTag(name, attributes) {
      switch (name) {
        case 'c':
          columnIndex = attributes.r ? columnIndexOf(attributes.r) : columnIndex + 1
          cellType = attributes.t ?? DEFAULT_CELL_TYPE
          valueText = null
          formula = null
          break
        case 'v':
        case 't':
          inValue = !inPhonetic
          valueText ??= ''
          break
        case 'f':
          inFormula = true
          formula = ''
          break
        case 'row':
          rowNumber = attributes.r ? Number(attributes.r) : rowNumber + 1
          columnIndex = -1
          values = []
          break
        case 'rPh':
          inPhonetic = true
          break
      }
    },
    onText(chunk) {
      if (inValue) valueText += chunk
      else if (inFormula) formula += chunk
    },
    onCloseTag(name) {
      switch (name) {
        case 'v':
        case 't':
          inValue = false
          break
        case 'c': {
          const value =
            valueText === null ? undefined : parseCellValue(cellType, valueText, sharedStrings)
          if (formula !== null) {
            // The cast leaves out the rich texts: the result of a formula has only one format
            const result = value as FormulaValue['result']
            values[columnIndex] = result === undefined ? { formula } : { formula, result }
          } else if (value !== undefined) {
            values[columnIndex] = value
          }
          break
        }
        case 'row':
          completedRows.push({ rowNumber, values })
          break
        case 'f':
          inFormula = false
          break
        case 'rPh':
          inPhonetic = false
          break
      }
    },
  })

  for await (const _ of parsing) {
    if (completedRows.length === 0) continue
    yield completedRows
    completedRows = []
  }
}

/* node:coverage disable */
export { readWorksheet }
