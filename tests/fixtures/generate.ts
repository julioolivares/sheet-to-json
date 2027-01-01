/**
 * Writes the files of tests/fixtures/files, except the ones in `large`. The tests only read them, so this is not part of
 * the suite: run it by hand after changing this file or data.ts, and commit the files too.
 *
 *     npx tsx tests/fixtures/generate.ts
 */
import { createWriteStream } from 'node:fs'
import { mkdir, readFile, writeFile } from 'node:fs/promises'
import path from 'node:path'
import { pipeline } from 'node:stream/promises'
import { utils, write, type BookType, type WorkBook } from '@e965/xlsx'
import yazl from 'yazl'
import { FIXTURES, fixture } from '../helpers'
import { BIT_FLIPS_COUNT, FEW_NUMBERS_COUNT, NUMBERS_COUNT, chunkRows, longTexts, mixedRows } from './data'

const LIBREOFFICE_XLS = path.join(FIXTURES, 'libreoffice.xls')
const LIBREOFFICE_XLSX = path.join(FIXTURES, 'libreoffice.xlsx')
const MULTI_SHEET_XLSX = path.join(FIXTURES, 'mapper-multi-sheet.xlsx')

const numbersUpTo = (count: number) => Array.from({ length: count }, (_, i) => i)

async function save(name: string, content: string | Buffer): Promise<void> {
    const file = fixture(name)
    await mkdir(path.dirname(file), { recursive: true })
    await writeFile(file, content)
}

// ─── .csv ───────────────────────────────────────────────────
const quote = (value: string | number) => `"${String(value).replaceAll('"', '""')}"`

async function writeCsvFiles(): Promise<void> {
    const files: Record<string, string | Buffer> = {
        'quoted-fields': 'id,note\r\n1,"a, b\r\nc"\r\n2,"say ""hi""\n"\r\n3,end\r\n',
        'plain-text': 'a,b,c,d\n  x ,007,1e5,\n',
        'quotes-inside': 'size,n\n5" pipe,1\nthe "big" one,2\n',
        'mixed-line-breaks': 'a,b\r\n1,2\n3,4\r5,6',
        bom: '\ufeffid,b\n1,2\n',
        'short-rows': 'a,b,c\n1\n1,2,3\n',
        'title-above-table': 'Report 2026\n\nid,name\n1,Ana\n2,Eva\n',
        'repeated-headers': 'id,phone,phone,,,id\n1,10,20,,,3\n',
        empty: '',
        'only-headers': 'a,b\n',
        semicolon: 'id;price;note\r\n1;9,50;"a;b\nc"\r\n',
        tab: 'a\tb\n1,5\t"x\ty"\n',
        'semicolon-latin1': Buffer.from('año;b\n1;ñ\n', 'latin1'),
        'comma-and-semicolon': 'a;b,c\n1;2,3\n',
        utf16le: Buffer.from('\ufeffaño,b\n1,ñandú €\n', 'utf16le'),
        latin1: Buffer.from('año\nñandú\n', 'latin1'),
        'open-quote': 'a,b\n1,"open\n2,x\n',
        chunks: `id,text\r\n${chunkRows.map(({ id, text }) => `${id},${quote(text)}\r\n`).join('')}`,
        numbers: ['n', ...numbersUpTo(NUMBERS_COUNT), ''].join('\n'),
        'few-numbers': ['n', ...numbersUpTo(FEW_NUMBERS_COUNT), ''].join('\n'),
        mixed: [
            'text,number,long',
            ...mixedRows.map(({ text, number, long }) => [text, number, long].map(quote).join(',')),
        ].join('\n'),
    }
    for (const [name, content] of Object.entries(files)) await save(`csv/${name}.csv`, content)
    await save('csv/capital-letters.CSV', 'a\n1\n')
}

// ─── .xlsx with the XML written by hand ─────────────────────
// To have details that libraries do not write
const REL = 'http://schemas.openxmlformats.org/officeDocument/2006/relationships'
/** Always the same, so the files only change when their content does. */
const MODIFIED = new Date(2026, 0, 1)

interface Workbook {
    /** The content of `<sheetData>` for each sheet. */
    sheets: Record<string, string>
    /** The content of `<sst>`. */
    strings?: string
    /** Replaces or adds parts of the file. */
    parts?: Record<string, string>
}

const relationships = (items: [id: string, type: string, target: string][]) =>
    `<Relationships>${items
        .map(([id, type, target]) => `<Relationship Id="${id}" Type="${REL}/${type}" Target="${target}"/>`)
        .join('')}</Relationships>`

async function saveXlsx(name: string, { sheets, strings, parts }: Workbook): Promise<void> {
    const names = Object.keys(sheets)
    const all: Record<string, string> = {
        // The sheets go first: some programs write the names and the shared strings after them
        ...Object.fromEntries(
            names.map((name, i) => [
                `xl/worksheets/sheet${i + 1}.xml`,
                `<?xml version="1.0"?><worksheet><sheetData>${sheets[name]}</sheetData></worksheet>`,
            ])
        ),
        '_rels/.rels': relationships([['rId1', 'officeDocument', 'xl/workbook.xml']]),
        'xl/workbook.xml': `<workbook xmlns:r="${REL}"><sheets>${names
            .map((name, i) => `<sheet name="${name}" sheetId="${i + 1}" r:id="rId${i + 1}"/>`)
            .join('')}</sheets></workbook>`,
        'xl/_rels/workbook.xml.rels': relationships([
            ...names.map((_, i): [string, string, string] => [
                `rId${i + 1}`,
                'worksheet',
                `worksheets/sheet${i + 1}.xml`,
            ]),
            ['rStrings', 'sharedStrings', '/xl/sharedStrings.xml'],
        ]),
        ...(strings === undefined ? {} : { 'xl/sharedStrings.xml': `<sst>${strings}</sst>` }),
        ...parts,
    }
    const zip = new yazl.ZipFile()
    for (const [part, content] of Object.entries(all)) {
        zip.addBuffer(Buffer.from(content), part, { mtime: MODIFIED })
    }
    zip.end()
    const file = fixture(`xlsx/${name}.xlsx`)
    await mkdir(path.dirname(file), { recursive: true })
    await pipeline(zip.outputStream, createWriteStream(file))
}

const text = (reference: string, value: string) => `<c r="${reference}" t="str"><v>${value}</v></c>`
const number = (reference: string, value: number) => `<c r="${reference}"><v>${value}</v></c>`
/** One column with a cell for each of the first shared strings. */
const sharedColumn = (count: number) =>
    numbersUpTo(count)
        .map((i) => `<row><c t="s"><v>${i}</v></c></row>`)
        .join('')
/** One column `n` with the numbers from 0. */
const numbersSheet = (count: number) =>
    `<row><c t="str"><v>n</v></c></row>${numbersUpTo(count)
        .map((i) => `<row><c><v>${i}</v></c></row>`)
        .join('')}`
/** One header and one value. */
const table = (header: string, value: number) =>
    `<row r="1">${text('A1', header)}</row><row r="2">${number('A2', value)}</row>`
/** One cell that uses the shared string `index`, in a file that has three. */
const sharedStringAt = (index: string): Workbook => ({
    sheets: { S: `<row><c t="s"><v>${index}</v></c></row>` },
    strings: '<si><t>a</t></si><si><t>b</t></si><si><t>c</t></si>',
})
/** Replaces the whole XML of the only sheet. */
const withSheetXml = (xml: string): Workbook => ({ sheets: { S: '' }, parts: { 'xl/worksheets/sheet1.xml': xml } })

async function writeXlsxFiles(): Promise<void> {
    const files: Record<string, Workbook> = {
        // Values of the cells
        'cell-types': {
            sheets: {
                S: `<row r="1">
                    <c r="A1"><v>-1.5e3</v></c><c r="B1" t="s"><v>0</v></c>
                    <c r="C1" t="inlineStr"><is><r><t>in</t></r><r><t>line</t></r></is></c>
                    <c r="D1" t="b"><v>0</v></c><c r="E1" t="b"><v>1</v></c><c r="F1" t="e"><v>#N/A</v></c>
                    <c r="G1" t="str"><v><![CDATA[<x> & y]]></v></c><c r="H1" s="1"/><c r="I1"><v>0</v></c>
                </row>`,
            },
            strings: '<si><t>shared</t></si>',
        },
        formulas: {
            sheets: {
                S: `<row r="1">
                    <c r="A1"><f>B1-B1</f><v>0</v></c><c r="B1" t="b"><f>FALSE()</f><v>0</v></c>
                    <c r="C1" t="str"><f>"a"&amp;"b"</f><v>ab</v></c><c r="D1" t="e"><f>1/0</f><v>#DIV/0!</v></c>
                    <c r="E1"><f>NOW()</f></c>
                </row>`,
            },
        },
        'exact-texts': {
            sheets: { S: `<row>${[0, 1, 2, 3, 4].map((i) => `<c t="s"><v>${i}</v></c>`).join('')}</row>` },
            strings: `<si><t xml:space="preserve">  a\nb </t></si><si><t>&#128512; &amp;amp; &lt;b&gt; ñ</t></si>
                <si><t>x_x000D__x005F_x0041_</t></si><si><t>東京</t><rPh sb="0" eb="2"><t>トウキョウ</t></rPh></si><si><t/></si>`,
        },
        'empty-texts': {
            sheets: {
                S: `<row><c t="str"><f>""</f><v></v></c><c t="str"><v></v></c><c t="inlineStr"><is><t></t></is></c><c t="s"><v>0</v></c></row>`,
            },
            strings: '<si><t></t></si>',
        },
        'rich-text': {
            sheets: { S: sharedColumn(1) },
            strings:
                '<si><r><t xml:space="preserve">a </t></r><r><rPr><b/><sz val="12"/><color rgb="FFFF0000"/><rFont val="Arial"/></rPr><t>b</t></r></si>',
        },
        'font-properties': {
            sheets: { S: sharedColumn(1) },
            strings: `<si><r><t>10 m</t></r>
                <r><rPr><vertAlign val="superscript"/><rFont val="Calibri"/><family val="2"/><charset val="0"/></rPr><t>2</t></r>
                <r><rPr><i/><u/></rPr><t>new</t></r><r><rPr><strike/><outline/></rPr><t>old</t></r></si>`,
        },
        // Excel can also write that a format is not used
        'formats-turned-off': {
            sheets: { S: sharedColumn(1) },
            strings: `<si><r><rPr><b/><sz val="11"/></rPr><t>bold </t></r>
                <r><rPr><b val="0"/><i val="false"/><u val="none"/><sz val="11"/></rPr><t>normal </t></r>
                <r><rPr><b val="1"/><i val="true"/><u val="double"/></rPr><t>all</t></r></si>`,
        },
        // A color can also be one of the theme of the workbook
        'font-colors': {
            sheets: { S: sharedColumn(1) },
            strings: `<si><r><rPr><color rgb="FF00FF00"/></rPr><t>green </t></r>
                <r><rPr><color theme="0"/></rPr><t>first </t></r><r><rPr><color theme="4"/></rPr><t>fifth</t></r></si>`,
        },
        'phonetic-guides-in-cells': {
            sheets: {
                S: `<row>
                    <c t="inlineStr"><is><t>東京</t><rPh sb="0" eb="2"><t>トウキョウ</t></rPh><phoneticPr fontId="1"/></is></c>
                    <c t="inlineStr"><is><r><t>大</t></r><r><t>阪</t></r><rPh sb="0" eb="1"><t>オオ</t></rPh><rPh sb="1" eb="2"><t>サカ</t></rPh></is></c>
                    <c t="inlineStr"><is><t>next</t></is></c>
                </row>`,
            },
        },
        // Some programs write the tag of the value also when there is no value
        'empty-values': {
            sheets: { S: '<row><c><f>SUM(1,1)</f><v></v></c><c><v></v></c><c t="b"><v/></c><c><v>1</v></c></row>' },
        },
        'iso-dates': {
            sheets: {
                S: `<row>${['2026-01-02', '2026-01-02T12:00:00.000', '2026-01-02T12:00:00Z', '2026-01-02T12:00:00+02:00']
                    .map((date) => `<c t="d"><v>${date}</v></c>`)
                    .join('')}</row>`,
            },
        },
        dates: { sheets: { S: '<row><c s="1"><v>46024.5</v></c><c t="d"><v>2026-01-02T12:00:00</v></c></row>' } },
        'long-texts': {
            sheets: { S: sharedColumn(longTexts.length) },
            strings: longTexts.map((value) => `<si><t>${value.replaceAll('&', '&amp;')}</t></si>`).join(''),
        },
        'half-emojis': {
            sheets: { S: sharedColumn(4) },
            strings: ['left_xD83D_', '_xDE00_right', 'ñ1', 'text 2'].map((value) => `<si><t>${value}</t></si>`).join(''),
        },

        // Position of the data
        'empty-cells': {
            sheets: {
                S: `<row r="1">${text('A1', 'a')}${text('B1', 'b')}${text('C1', 'c')}</row><row r="2">${number('C2', 3)}</row>`,
            },
        },
        'column-without-header': {
            sheets: {
                S: `<row r="1">${text('A1', 'id')}${text('C1', 'price')}</row>
                    <row r="2">${number('A2', 1)}${text('B2', 'note')}${number('C2', 9.5)}</row>`,
            },
        },
        'starts-in-column-c': {
            sheets: {
                S: `<row r="1">${text('C1', 'x')}${text('D1', 'y')}</row><row r="2">${number('C2', 1)}${number('D2', 2)}</row>`,
            },
        },
        'title-above-table': {
            sheets: {
                S: `<row r="1">${text('A1', 'Report 2026')}</row><row r="3">${text('A3', 'id')}${text('B3', 'name')}</row><row r="4">${number('A4', 1)}${text('B4', 'Ana')}</row>`,
                T: `<row r="3">${text('A3', 'x')}</row><row r="4">${number('A4', 5)}</row>`,
            },
        },
        'starts-in-row-3': {
            sheets: {
                S: `<row r="3">${text('A3', 'id')}${text('B3', 'name')}</row><row r="4">${number('A4', 1)}${text('B4', 'Ana')}</row>`,
            },
        },
        'repeated-headers': {
            sheets: {
                S: `<row r="1">${text('A1', 'id')}</row><row r="2">${number('A2', 1)}</row>`,
                T: `<row r="1">${text('A1', 'a')}${text('B1', 'a')}</row><row r="2">${number('A2', 1)}${number('B2', 2)}</row><row r="3">${number('A3', 3)}</row>`,
            },
        },
        'headers-with-format': {
            sheets: {
                S: `<row r="1"><c r="A1" t="s"><v>0</v></c><c r="B1" t="str"><f>"t"</f><v>total</v></c>${number('C1', 2026)}</row>
                    <row r="2">${number('A2', 1)}${number('B2', 2)}${number('C2', 3)}</row>`,
            },
            strings: '<si><r><t>na</t></r><r><rPr><b/></rPr><t>me</t></r></si>',
        },
        'headers-without-text': {
            sheets: {
                S: `<row r="1">
                        <c r="A1" t="e"><v>#N/A</v></c><c r="B1" t="e"><f>1/0</f><v>#DIV/0!</v></c>
                        <c r="C1"><f>YEAR(NOW())</f></c><c r="D1"><f>2025+1</f><v>2026</v></c>
                    </row>
                    <row r="2">${number('A2', 1)}${number('B2', 2)}${number('C2', 3)}${number('D2', 4)}</row>`,
            },
        },
        'gaps-between-rows': {
            sheets: {
                S: `<row r="1">${text('A1', 'a')}</row><row r="5">${number('A5', 1)}</row><row><c><v>2</v></c></row>`,
            },
        },
        'columns-after-z': {
            sheets: {
                S: `<row r="1">${text('Z1', 'z')}${text('AA1', 'aa')}${text('XFD1', 'last')}</row><row r="2">${number('AA2', 1)}${number('XFD2', 2)}</row>`,
            },
        },

        // Sheets
        'sheet-names': { sheets: { Año: table('a', 1), 'B &amp; C': table('b', 2), Empty: '' } },
        'three-sheets': { sheets: { A: table('a', 1), B: table('b', 2), C: table('c', 3) } },
        'prefixes-and-bom': withSheetXml(
            '\ufeff<x:worksheet xmlns:x="m"><x:sheetData><x:row r="1"><x:c r="A1"><x:v>9</x:v></x:c></x:row></x:sheetData></x:worksheet>'
        ),
        'without-link-to-workbook': {
            sheets: { S: table('a', 1) },
            parts: { '_rels/.rels': relationships([['rId1', 'extended-properties', 'docProps/app.xml']]) },
        },
        numbers: { sheets: { S: numbersSheet(NUMBERS_COUNT) } },
        'few-numbers': { sheets: { S: numbersSheet(FEW_NUMBERS_COUNT) } },

        // Damaged files
        'xml-cut-short': withSheetXml('<worksheet><sheetData><row><c><v>1</v></c></row>'),
        'xml-wrong-order': withSheetXml('<worksheet><sheetData><row></sheetData></worksheet>'),
        'xml-is-text': withSheetXml('hello'),
        'xml-empty': withSheetXml(''),
        'missing-shared-string': {
            sheets: { S: '<row><c t="s"><v>5</v></c></row>' },
            strings: '<si><t>a</t></si>',
        },
        'shared-string-not-a-number': sharedStringAt('abc'),
        'shared-string-decimal': sharedStringAt('1.5'),
        'shared-string-negative': sharedStringAt('-1'),
        'shared-string-over-32-bits': sharedStringAt('4294967296'),
        'without-shared-strings': { sheets: { S: '<row><c t="s"><v>5</v></c></row>' } },
        'wrong-reference': { sheets: { S: '<row><c r="ZZZZ1"><v>1</v></c></row>' } },
    }
    for (const [name, workbook] of Object.entries(files)) await saveXlsx(name, workbook)

    await save('xlsx/empty.xlsx', '')
    await save('xlsx/not-a-sheet.xlsx', 'not a sheet')
    const whole = await readFile(LIBREOFFICE_XLSX)
    await save('xlsx/cut-short.xlsx', whole.subarray(0, whole.length * 0.9))
    await save('xlsx/is-really-xls.xlsx', await readFile(LIBREOFFICE_XLS))

    const content = await readFile(MULTI_SHEET_XLSX)
    for (let i = 0; i < BIT_FLIPS_COUNT; i++) {
        const damaged = Buffer.from(content)
        damaged[Math.floor((i / BIT_FLIPS_COUNT) * content.length)] ^= 1 << i % 8
        await save(`xlsx/bit-flips/${String(i).padStart(3, '0')}.xlsx`, damaged)
    }
}

// ─── .xls, and .xlsx written by a library ───────────────────
function workbookOf(sheets: Record<string, unknown[][]>): WorkBook {
    const book = utils.book_new()
    for (const [name, rows] of Object.entries(sheets)) utils.book_append_sheet(book, utils.aoa_to_sheet(rows), name)
    return book
}

const encode = (book: WorkBook, bookType: BookType): Buffer => write(book, { bookType, type: 'buffer', bookSST: true })

async function writeXlsFiles(): Promise<void> {
    const numbers = (count: number) => workbookOf({ S: [['n'], ...numbersUpTo(count).map((i) => [i])] })
    await save('xls/numbers.xls', encode(numbers(NUMBERS_COUNT), 'biff8'))
    await save('xls/few-numbers.xls', encode(numbers(FEW_NUMBERS_COUNT), 'biff8'))
    const twoSheets = workbookOf({ One: [['a', 'b'], [1, null], [2, 'x']], Two: [['c'], [3], [4]] })
    await save('xls/two-sheets.xls', encode(twoSheets, 'biff8'))

    const mixed = utils.book_new()
    utils.book_append_sheet(mixed, utils.json_to_sheet(mixedRows), 'Data')
    await save('xls/mixed.xls', encode(mixed, 'biff8'))
    await save('xlsx/mixed.xlsx', encode(mixed, 'xlsx'))

    await save('xls/not-a-sheet.xls', 'not a sheet')
    await save('xls/is-really-html.xls', '<table></table>')
    await save('xls/is-really-xlsx.xls', await readFile(MULTI_SHEET_XLSX))
    const shortNumber = encode(numbers(1), 'biff8')
    // The type of the record of a number, and its length: 14 bytes
    shortNumber[shortNumber.indexOf(Buffer.from([0x03, 0x02, 14, 0])) + 2] = 10
    await save('xls/short-number.xls', shortNumber)
    // The formula `TRUE`, after its length, with a type of result that does not exist, and an unknown error code
    const formula = { t: 's', bf: Buffer.from([2, 0, 0x1d, 1]) }
    const unknownValues = encode(workbookOf({ S: [['formula', 'error'], [formula, { t: 'e', v: 99 }]] }), 'biff8')
    unknownValues[unknownValues.indexOf(Buffer.from([3, 0, 0, 0, 0, 0, 0xff, 0xff]))] = 4
    await save('xls/unknown-values.xls', unknownValues)
    // The position of the content of `Two`, 8 bytes before its name, is outside of the file
    const sheetWithoutContent = encode(twoSheets, 'biff8')
    sheetWithoutContent.writeUInt32LE(0xffffff, sheetWithoutContent.indexOf(Buffer.from('Two', 'utf16le')) - 8)
    await save('xls/sheet-without-content.xls', sheetWithoutContent)
    const whole = await readFile(LIBREOFFICE_XLS)
    for (const percent of [10, 50, 90]) {
        await save(`xls/cut-at-${percent}-percent.xls`, whole.subarray(0, (whole.length * percent) / 100))
    }
}

async function main(): Promise<void> {
    await writeCsvFiles()
    await writeXlsxFiles()
    await writeXlsFiles()
}

main()
