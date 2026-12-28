// Lets a person correct the values that were read. The first read is kept, so a correction can be undone.
import { CONDITIONAL_FIELDS, FIELDS, type Header, type Invoice, type Line, type TaxRow } from './fields'
import type { Decisions, Item } from './workflow'

const NUMBERS = new Set<string>([
  'exchangeRate', 'sumLines', 'totalNet', 'totalTax', 'totalGross', 'amountDue', // header
  'taxable', 'tax', 'rate', // VAT rows; rate is also on lines
  'quantity', 'grossPrice', 'netPrice', 'baseQuantity', 'netAmount', 'vatAed', 'totalAed', // lines
])

export interface Column { no: number; key: string; name: string }
const columns = (section: 'header' | 'tax' | 'line') => [...FIELDS, ...CONDITIONAL_FIELDS]
  .flatMap((f): Column[] => (f.owner !== 'setup' && f.section === section ? [{ no: f.no, key: f.key, name: f.name }] : []))
export const HEADER_COLUMNS = columns('header')
export const TAX_COLUMNS = columns('tax')
export const LINE_COLUMNS = columns('line')

type Cells = Record<string, string>
export interface Form { header: Cells; tax: Cells[]; lines: Cells[] }

const cells = (values: object): Cells =>
  Object.fromEntries(Object.entries(values).map(([k, v]) => [k, v === null ? '' : String(v)]))
export const blankRow = (list: Column[]): Cells => Object.fromEntries(list.map((c) => [c.key, '']))
export const toForm = (inv: Invoice): Form =>
  ({ header: cells(inv.header), tax: inv.tax.map(cells), lines: inv.lines.map(cells) })

/** A correction that is not saved yet. It is kept outside the form, so changing screens does not lose it. */
export interface Unsaved { form: Form; all: boolean }
export const isChanged = (inv: Invoice, form: Form) => JSON.stringify(toForm(inv)) !== JSON.stringify(form)

/** A typed number, null when blank, or undefined when it is not a number. */
export function toNumber(text: string): number | null | undefined {
  const t = text.trim()
  if (t === '') return null
  return /^-?(\d+|\d{1,3}(,\d{3})+)(\.\d+)?$/.test(t) ? Number(t.replaceAll(',', '')) : undefined
}

/** The corrected invoice, or the names of the fields that need a number. */
export function fromForm(before: Invoice, form: Form): { invoice: Invoice } | { wrong: string[] } {
  const wrong: string[] = []
  const values = (row: Cells, list: Column[], where: string) => Object.fromEntries(list.map(({ key, name }) => {
    const text = (row[key] ?? '').trim()
    if (!NUMBERS.has(key)) return [key, text === '' ? null : text]
    const n = toNumber(text)
    if (n === undefined) wrong.push(`${where}${name}`)
    return [key, n ?? null]
  }))
  const filled = (row: Cells) => Object.values(row).some((v) => v.trim() !== '')
  const invoice: Invoice = {
    ...before,
    header: values(form.header, HEADER_COLUMNS, '') as unknown as Header,
    tax: form.tax.filter(filled).map((r, i) => values(r, TAX_COLUMNS, `VAT row ${i + 1}: `) as unknown as TaxRow),
    lines: form.lines.filter(filled).map((r, i) => values(r, LINE_COLUMNS, `Line ${i + 1}: `) as unknown as Line),
  }
  return wrong.length ? { wrong } : { invoice }
}

const sorted = (inv: Invoice) => {
  const order = (o: object) => Object.entries(o).sort(([a], [b]) => a.localeCompare(b))
  return JSON.stringify([order(inv.header), inv.tax.map(order), inv.lines.map(order)])
}

/** Puts the corrected values in the item. Values equal to the first read count as no correction. */
export function correct(item: Item, invoice: Invoice): Item {
  if (!item.read?.ok) return item
  const first = item.original ?? item.read.invoice
  const { original: _, ...rest } = item
  return sorted(first) === sorted(invoice)
    ? { ...rest, read: { ...item.read, invoice: first } }
    : { ...rest, read: { ...item.read, invoice }, original: first }
}

/** Decisions about an invoice were made about its old values, so a correction asks those questions again. */
export function withoutAnswers(decisions: Decisions, id: string): Decisions {
  return Object.fromEntries(Object.entries(decisions).filter(([key]) => {
    const [kind, ...rest] = key.split(':')
    if (kind === 'value' || kind === 'match') return rest[0] !== id
    if (kind === 'dup') return !rest.join(':').split('+').includes(id)
    return true
  }))
}

/** Decisions left after removing invoices. */
export const withoutItems = (decisions: Decisions, ids: string[]): Decisions =>
  ids.reduce((left, id) => {
    const { [`aside:${id}`]: _, ...rest } = withoutAnswers(left, id)
    return rest
  }, decisions)
