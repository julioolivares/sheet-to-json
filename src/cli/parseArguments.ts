/* node:coverage disable */
import type { ReaderOptions } from '../readerOptions.interface'

/** The mappers and the filters are functions, so no argument can give them. */
interface ConvertOptions extends Omit<ReaderOptions, 'mappers' | 'filters'> {
  /** The file for the rows. Without it, they go to stdout. */
  output?: string
}

type Command =
  | { type: 'convert'; options: ConvertOptions }
  | { type: 'help' }
  | { type: 'version' }
  | { type: 'invalid'; message: string; showHelp: boolean }

/**
 * Turns the arguments into what the CLI has to do. --help, --version and an invalid argument decide it
 * as soon as they are reached, so the arguments after them are not read.
 */
/* node:coverage enable */
function parseArguments(argv: string[]): Command {
  const options: Partial<ConvertOptions> = {}

  for (let i = 0; i < argv.length; i++) {
    const argument = argv[i]

    switch (argument) {
      case '-p':
      case '--path':
        options.path = argv[++i]
        break
      case '-e':
      case '--encoding':
        // Not checked here, because the reader reports an unknown encoding
        options.encoding = argv[++i] as BufferEncoding
        break
      case '-d':
      case '--delimiter':
        // Most shells cannot write a tab in an argument
        options.delimiter = argv[++i]?.replace('\\t', '\t')
        break
      case '-h':
      case '--headers': {
        const names = argv[++i]
        if (names === undefined) {
          return {
            type: 'invalid',
            message: 'Error: -h, --headers needs a list of names, such as "id,name,email"',
            showHelp: false,
          }
        }
        // The reader takes a list for each sheet, and this one is for the first
        options.headers = [names.split(',').map((name) => name.trim())]
        break
      }
      case '-r':
      case '--header-row':
        // Like -n, an invalid number is the same as none
        options.headerRow = parseInt(argv[++i], 10)
        break
      case '-i':
      case '--include-first':
        options.includeFirstRow = true
        break
      case '-n':
      case '--number-rows':
        // An invalid number gives NaN, which is no limit for the reader, like 0
        options.maxRows = parseInt(argv[++i], 10)
        break
      case '-s':
      case '--sheet-name':
        options.sheetName = argv[++i]
        break
      case '-o':
      case '--output':
        options.output = argv[++i]
        break
      case '--help':
        return { type: 'help' }
      case '--version':
        return { type: 'version' }
      default:
        if (argument.startsWith('-')) {
          return { type: 'invalid', message: `Unknown option: ${argument}`, showHelp: true }
        }
        // The path does not need -p. Once there is one, any other argument is ignored
        options.path ||= argument
    }
  }

  const { path } = options
  if (!path) return { type: 'invalid', message: 'Error: -p <path> is required\n', showHelp: true }

  return { type: 'convert', options: { ...options, path } }
}

/* node:coverage disable */
export { parseArguments }
export type { ConvertOptions }
