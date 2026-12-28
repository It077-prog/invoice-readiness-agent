// Which invoices the report lists, and in what order. It never changes the score.
import { isDate } from '../check'
import type { Row } from '../workflow'

export interface Filter {
  search: string
  status: Row['status'] | ''
  from: string // YYYY-MM-DD, by invoice date
  to: string
  sort: 'added' | 'date' | 'score'
}
export const NO_FILTER: Filter = { search: '', status: '', from: '', to: '', sort: 'added' }

/** The printed invoice date, or null when it is missing or not a real date. */
export const dateOf = (row: Row) => {
  const date = row.item.read?.ok ? row.item.read.invoice.header.invoiceDate : null
  return date && isDate(date) ? date : null
}

export const isFiltered = (f: Filter) => !!(f.search.trim() || f.status || f.from || f.to)

/** The first date is after the last one, so no invoice can match. */
export const isBackwards = (f: Filter) => !!f.from && !!f.to && f.from > f.to

/** `undated` counts invoices hidden only because a date range is set and they have no usable date. */
export function filterRows(rows: Row[], f: Filter): { rows: Row[]; undated: number } {
  const words = f.search.trim().toLowerCase()
  const found = rows.filter((row) => {
    if (f.status && row.status !== f.status) return false
    const header = row.item.read?.ok ? row.item.read.invoice.header : null
    return [row.item.name, header?.invoiceNumber, header?.buyerName].some((t) => (t ?? '').toLowerCase().includes(words))
  })
  const ranged = f.from || f.to
  const shown = !ranged ? found : found.filter((row) => {
    const date = dateOf(row)
    return date !== null && (!f.from || date >= f.from) && (!f.to || date <= f.to)
  })
  const by: Record<Filter['sort'], (a: Row, b: Row) => number> = {
    // Rows without a time or date go last. Equal ones keep the order they were added in.
    added: (a, b) => (b.item.addedAt ?? '').localeCompare(a.item.addedAt ?? ''),
    date: (a, b) => (dateOf(b) ?? '').localeCompare(dateOf(a) ?? ''),
    score: (a, b) => (a.check.score ?? 101) - (b.check.score ?? 101),
  }
  return { rows: [...shown].sort(by[f.sort]), undated: ranged ? found.filter((r) => dateOf(r) === null).length : 0 }
}

/** An invoice date has no time zone, so it is shown as printed. */
export const showDate = (date: string) =>
  new Date(`${date}T00:00:00Z`).toLocaleDateString('en-GB', { day: 'numeric', month: 'short', year: 'numeric', timeZone: 'UTC' })
/** Date and time on the visitor's own clock. */
export const showTime = (iso: string) =>
  new Date(iso).toLocaleString('en-GB', { day: 'numeric', month: 'short', year: 'numeric', hour: '2-digit', minute: '2-digit' })
