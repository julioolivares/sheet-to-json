/** The content of the big files. The generator writes it and the tests compare it with what the library reads. */

/** Rows of the `numbers` files, and of the short ones. */
const NUMBERS_COUNT = 5000
const FEW_NUMBERS_COUNT = 20

/** More texts than the 1024 that the library keeps in each block, and some much longer than a chunk of the file. */
const longTexts = Array.from({ length: 5000 }, (_, i) => (i % 1000 ? `ñ${i}` : 'ñ&'.repeat(20_000 + i)))

/** Fields of many lengths, so quotes, line breaks and characters of several bytes fall on every kind of cut. */
const chunkRows = Array.from({ length: 20_000 }, (_, i) => ({
    id: String(i),
    text: `${'ñ€😀'.repeat(i % 7)}"${i}",\r\n${'x'.repeat(i % 13)}`,
}))

const TEXTS = ['ñandú €', '漢字 😀', ' spaces ', '007', '1e5', 'a "b", c;d', 'line 1\nline 2', '<b>&amp;</b>', '=1+1', "'"]
const NUMBERS = [0, -1, 0.1, 1 / 3, 123456789012345, 1.5e-10, -536870913, 1e20]

/** The same table for every format. Some of the `long` texts are empty. */
const mixedRows = Array.from({ length: 500 }, (_, i) => ({
    text: TEXTS[i % TEXTS.length] + i,
    number: NUMBERS[i % NUMBERS.length] * (i + 1),
    long: TEXTS[i % TEXTS.length].repeat(i % 20),
}))

/** Copies of one .xlsx, each one with a different bit changed. */
const BIT_FLIPS_COUNT = 300

export { BIT_FLIPS_COUNT, FEW_NUMBERS_COUNT, NUMBERS_COUNT, chunkRows, longTexts, mixedRows }
