import type { RowFilter } from './filter.interface'
import type { RowMapper } from './mapper.interface'

/**
 * The options of `sheetToJson`, where each one is documented. It is not an `interface` because consumers could not assign
 * it to a `Record<string, unknown>`.
 */
type ReaderOptions = {
  path: string
  encoding?: BufferEncoding
  delimiter?: string
  headers?: string[] | string[][]
  headerRow?: number
  includeFirstRow?: boolean
  maxRows?: number
  sheetName?: string
  mappers?: RowMapper | RowMapper[]
  filters?: RowFilter | RowFilter[]
}

export type { ReaderOptions }
