const HELP = `
  sheet-to-json - Convert Excel/CSV files to JSON

  Usage:
    sheet-to-json -p <file> [options]

  Options:
    -p, --path             Path to the Excel or CSV file (required)
    -e, --encoding         File encoding (default: utf-8)
    -d, --delimiter        Character between the fields, such as ";" or "\\t" (CSV only, default: ,)
    -h, --headers          Comma-separated list of header names
    -i, --include-first    Include first row as data (default: false)
    -n, --number-rows      Maximum number of rows to read
    -s, --sheet-name       Read only the sheet with this name (Excel only)
    -o, --output           Output file path (.json). If omitted, prints to stdout
    --help                 Show this help message
    --version              Show version

  Examples:
    sheet-to-json -p data.csv
    sheet-to-json -p data.xlsx -o result.json
    sheet-to-json -p data.csv -h "id,name,email" -i
    sheet-to-json -p data.csv -n 100 -o out.json
    sheet-to-json -p data.csv -d ";"
`

export { HELP }
