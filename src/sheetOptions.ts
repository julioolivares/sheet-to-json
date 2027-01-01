import type { RowFilter } from './filter.interface'
import type { RowMapper } from './mapper.interface'
import type { ReaderOptions } from './readerOptions.interface'

/** What the array of each option has for a sheet. */
const SHEET_ELEMENTS = {
  headers: 'list of names',
  mappers: 'function',
  filters: 'function',
}

type SheetOptionName = keyof typeof SHEET_ELEMENTS

interface SheetOptions {
  headers?: string[][]
  mappers?: RowMapper[]
  filters?: RowFilter[]
  /** The options that were given without an array of sheets, so they are only for a file with one sheet. */
  singleSheetOptions: SheetOptionName[]
}

const isHeaderList = (headers: ReaderOptions['headers']): headers is string[] =>
  typeof headers?.[0] === 'string'

/** The names for a message, such as `"Users", "Orders"`. */
const toQuotedList = (names: string[]): string => names.map((name) => `"${name}"`).join(', ')

/**
 * The sheets of an Excel file that are read: all of them, or only the one called `sheetName`.
 * @param sheets - The sheets of the file, in order.
 * @param sheetName - The name as it is in the file, also the capital letters.
 * @throws {Error} If no sheet has that name. It says the ones of the file, because it is usually a typing mistake.
 */
function selectSheets<Sheet extends { name: string }>(
  sheets: Sheet[],
  sheetName?: string
): Sheet[] {
  if (!sheetName) return sheets

  const selectedSheets = sheets.filter(({ name }) => name === sheetName)
  if (selectedSheets.length === 0) {
    const names = toQuotedList(sheets.map(({ name }) => name))
    throw new Error(
      `The Excel file has no sheet "${sheetName}". Its sheets are: ${names || 'none'}.`
    )
  }
  return selectedSheets
}

/** Gives the same form to the options of the sheets: an array with one element for each sheet, in order. */
function toSheetOptions({
  headers,
  mappers,
  filters,
}: Pick<ReaderOptions, SheetOptionName>): SheetOptions {
  const singleSheetOptions: SheetOptionName[] = []
  if (isHeaderList(headers)) singleSheetOptions.push('headers')
  if (typeof mappers === 'function') singleSheetOptions.push('mappers')
  if (typeof filters === 'function') singleSheetOptions.push('filters')

  return {
    headers: isHeaderList(headers) ? [headers] : headers,
    mappers: typeof mappers === 'function' ? [mappers] : mappers,
    filters: typeof filters === 'function' ? [filters] : filters,
    singleSheetOptions,
  }
}

/**
 * Checks that the options for only one sheet are not used with several, because it is not clear which sheet they are for.
 * @param singleSheetOptions - The names of those options.
 * @param sheetNames - The names of the sheets that are read.
 * @throws {Error} Says the sheets of the file, and how to write each option.
 */
function checkSingleSheetOptions(
  singleSheetOptions: SheetOptionName[],
  sheetNames: string[]
): void {
  if (singleSheetOptions.length === 0 || sheetNames.length <= 1) return

  const solutions = singleSheetOptions.map(
    (option) =>
      `The option "${option}" must be an array with one ${SHEET_ELEMENTS[option]} for each sheet, in order.`
  )
  throw new Error(
    `The Excel file has ${sheetNames.length} sheets: ${toQuotedList(sheetNames)}. ${solutions.join(' ')} To read only one sheet, use the option "sheetName".`
  )
}

export { checkSingleSheetOptions, selectSheets, toSheetOptions }
export type { SheetOptionName }
