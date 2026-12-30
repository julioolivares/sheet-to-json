export interface RichTextRun {
  font: Record<string, unknown> | null
  text: string
}

export interface FormulaValue {
  formula: string
  /** Missing when the file does not have the calculated value. */
  result?: string | number | boolean | ErrorValue
}

export interface ErrorValue {
  /** The error as Excel shows it, such as `#N/A`. */
  error: string
}

export type CellValue =
  | string
  | number
  | boolean
  | FormulaValue
  | ErrorValue
  | { richText: RichTextRun[] }
