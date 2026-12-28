// Reads the visitor's own customer list from a CSV file.
import { digits, type Customer } from './match'

export const MAX_CUSTOMERS = 1000

/** Splits CSV text into rows. Quoted cells can hold separators, quotes and line breaks. */
export function parseCsv(text: string, separator: string): string[][] {
  const rows: string[][] = []
  let row: string[] = []
  let cell = ''
  let quoted = false
  for (let i = 0; i < text.length; i++) {
    const c = text[i]!
    if (quoted) {
      if (c !== '"') cell += c
      else if (text[i + 1] === '"') { cell += '"'; i++ } else quoted = false
    } else if (c === '"' && cell.trim() === '') { quoted = true; cell = '' }
    else if (c === separator) { row.push(cell); cell = '' }
    else if (c === '\n' || c === '\r') {
      if (c === '\r' && text[i + 1] === '\n') i++
      rows.push([...row, cell]); row = []; cell = ''
    } else cell += c
  }
  if (cell !== '' || row.length) rows.push([...row, cell])
  return rows.filter((r) => r.some((c) => c.trim() !== ''))
}

type Column = keyof Customer
const COLUMNS: Record<Column, string[]> = {
  id: ['id', 'customerid', 'customerno', 'customernumber', 'customercode', 'code'],
  name: ['name', 'customername', 'customer', 'company', 'companyname', 'buyername', 'legalname'],
  trn: ['trn', 'vatnumber', 'vatno', 'vattrn', 'taxregistrationnumber', 'customertrn', 'buyertrn'],
  tin: ['tin', 'taxidentificationnumber', 'electronicaddress'],
  address: ['address', 'addressline1', 'street', 'streetaddress'],
  city: ['city', 'town'],
  subdivision: ['subdivision', 'emirate', 'emirateorregion', 'region', 'state'],
  country: ['country', 'countrycode'],
}
const plain = (s: string) => s.toLowerCase().replace(/[^\p{L}\p{N}]/gu, '')
const UAE = new Set(['uae', 'unitedarabemirates', 'emirates', 'الامارات', 'الإمارات', 'الإماراتالعربيةالمتحدة', 'الاماراتالعربيةالمتحدة'])

export interface CustomerFile { customers: Customer[]; notes: string[] }

export function readCustomers(file: string): CustomerFile | { problem: string } {
  const text = file.replace(/^\uFEFF/, '')
  const firstLine = text.split(/\r|\n/, 1)[0] ?? ''
  const separator = [',', ';', '\t'].sort((a, b) => firstLine.split(b).length - firstLine.split(a).length)[0]!
  const [head, ...rows] = parseCsv(text, separator)
  if (!head) return { problem: 'The file is empty.' }
  const heads = head.map(plain)
  const at = Object.fromEntries(Object.entries(COLUMNS).map(([column, names]) =>
    [column, heads.findIndex((h) => names.includes(h))])) as Record<Column, number>
  if (at.name < 0) return { problem: 'No "name" column was found in the first row.' }
  if (rows.length === 0) return { problem: 'The file has column names but no customers.' }
  if (rows.length > MAX_CUSTOMERS) return { problem: `The file has more than ${MAX_CUSTOMERS} customers.` }

  const notes: string[] = []
  const used = new Set<string>()
  const customers: Customer[] = []
  let noName = 0
  let broken = 0
  rows.forEach((row, i) => {
    const value = (column: Column) => {
      // Our own export puts ' before text that a spreadsheet could run as a formula.
      const v = (row[at[column]] ?? '').trim().replace(/^'(?=\s*[=+\-@＝＋－＠])/, '')
      return v === '' ? null : v
    }
    const number = (column: 'trn' | 'tin') => {
      const v = value(column)
      // Excel turns long numbers into 1.99999E+14 and loses the last digits.
      if (v && /^\d+([.,]\d+)?e\+?\d+$/i.test(v)) { broken++; return null }
      return v && digits(v)
    }
    const name = value('name')
    if (!name) { noName++; return }
    // An id made by an earlier export starts with "new:", which has its own meaning in the decisions.
    const wanted = value('id')?.replace(/^new(?=:|$)/i, 'customer') ?? `row-${i + 2}`
    let id = wanted
    for (let n = 2; used.has(id); n++) id = `${wanted} (${n})`
    used.add(id)
    const country = value('country')
    customers.push({
      id, name, trn: number('trn'), tin: number('tin'), address: value('address'), city: value('city'), subdivision: value('subdivision'),
      country: country && (UAE.has(plain(country)) ? 'AE' : /^[a-z]{2}$/i.test(country) ? country.toUpperCase() : country),
    })
  })
  if (customers.length === 0) return { problem: 'No row has a customer name.' }
  if (at.trn < 0) notes.push('There is no TRN column, so every customer has to be chosen by hand in Review.')
  if (noName) notes.push(`${noName} row(s) without a name were skipped.`)
  if (broken) notes.push(`${broken} tax number(s) were shortened by Excel (like 1.99999E+14) and left blank. Format the column as text and save again.`)
  return { customers, notes }
}
