interface RichTextRun {
  font: Record<string, unknown> | null
  text: string
}

/** A text with several formats. */
interface RichTextValue {
  richText: RichTextRun[]
}

interface ErrorValue {
  /** The error as Excel shows it, such as `#N/A`. */
  error: string
}

interface FormulaValue {
  formula: string
  /** Missing when the file does not have the calculated value. */
  result?: string | number | boolean | ErrorValue
}

type CellValue = string | number | boolean | FormulaValue | ErrorValue | RichTextValue

export type { CellValue, FormulaValue, RichTextRun, RichTextValue }
