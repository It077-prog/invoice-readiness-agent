// Expands the compact hand-written answers into full invoices.
import raw from '../data/answers/extraction.json' with { type: 'json' }
import type { Header, Invoice, Line, TaxRow } from './fields'

type Cell = string | number | null
interface Entry {
  id: string
  docType: Invoice['docType']
  exchangeRate?: number
  seller?: string
  doc?: Cell[]
  buyer?: Cell[]
  totals?: Cell[]
  tax?: Cell[][]
  lines?: Cell[][]
}

function zip(keys: string[], values: Cell[] | undefined): Record<string, Cell> {
  if (values && values.length !== keys.length) throw new Error(`Expected ${keys.length} values, got ${values.length}`)
  return Object.fromEntries(keys.map((k, i) => [k, values?.[i] ?? null]))
}

const c = raw.columns
const sellers = raw.sellers as Record<string, Cell[]>

export const answerInvoices: Invoice[] = (raw.invoices as Entry[]).map((e) => ({
  id: e.id,
  docType: e.docType,
  header: {
    ...zip(c.seller, e.seller ? sellers[e.seller] : undefined),
    ...zip(c.doc, e.doc),
    ...zip(c.buyer, e.buyer),
    ...zip(c.totals, e.totals),
    exchangeRate: e.exchangeRate ?? null,
    sellerAuthority: null, // not printed on any of these invoices
  } as unknown as Header,
  tax: (e.tax ?? []).map((r) => zip(c.tax, r) as unknown as TaxRow),
  lines: (e.lines ?? []).map((r) => zip(c.lines, r) as unknown as Line),
}))
