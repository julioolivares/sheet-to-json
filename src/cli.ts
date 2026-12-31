import { readFile, writeFile } from 'node:fs/promises'
import { resolve } from 'node:path'
import { HELP } from './cli/help'
import { type ConvertOptions, parseArguments } from './cli/parseArguments'
import { isUrl } from './fileLocation'
import { sheetToJson } from './readerStream'

/** Reports an error in one line and exits. */
function fail(error: Error): never {
  console.error('Error:', error.message)
  process.exit(1)
}

async function readVersion(): Promise<string> {
  // Relative to dist/cli.mjs, the file that runs
  const packageUrl = new URL('../package.json', import.meta.url)
  return JSON.parse(await readFile(packageUrl, 'utf-8')).version
}

async function writeRows(output: string, rows: object[]): Promise<void> {
  const outputPath = resolve(output)
  await writeFile(outputPath, JSON.stringify(rows, null, 2), 'utf-8')
  console.log(`Written ${rows.length} rows to ${outputPath}`)
}

/** Prints each row as soon as it is read or, with `output`, writes all of them to that file at the end. */
function convert({ path, output, ...readerOptions }: ConvertOptions): void {
  const reader = sheetToJson({ ...readerOptions, path: isUrl(path) ? path : resolve(path) })
  const rows: object[] = []
  let writing: Promise<void> | undefined

  reader.on('row', ({ row }) => {
    if (output) {
      rows.push(row)
    } else {
      process.stdout.write(JSON.stringify(row) + '\n')
    }
  })

  reader.on('error', fail)

  // In stderr, so it does not mix with the rows
  reader.on('warning', ({ message }) => console.error('Warning:', message))

  reader.on('end', () => {
    if (output) writing = writeRows(output, rows).catch(fail)
  })

  // npx repeats the signal, so a second one also waits for the output file
  process.on('SIGINT', async () => {
    // Emits `end`, which starts to write the rows read so far
    reader.destroy()
    await writing
    process.exit(0)
  })

  process.stdout.on('error', (error: NodeJS.ErrnoException) => {
    // The program that reads the output, such as `head`, does not need more rows
    if (error.code === 'EPIPE') process.exit(0)
    fail(error)
  })

  reader.start()
}

async function main(): Promise<void> {
  const command = parseArguments(process.argv.slice(2))

  switch (command.type) {
    case 'convert':
      return convert(command.options)
    case 'help':
      console.log(HELP)
      return process.exit(0)
    case 'version':
      console.log(await readVersion())
      return process.exit(0)
    case 'invalid':
      console.error(command.message)
      if (command.showHelp) console.log(HELP)
      return process.exit(1)
  }
}

main().catch(fail)
