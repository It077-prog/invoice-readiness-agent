import { describe, expect, it } from 'vitest'
import { dateOf, filterRows, isBackwards, isFiltered, NO_FILTER, type Filter } from '../src/ui/filter'
import type { Row } from '../src/workflow'

const row = (id: string, invoiceDate: string | null, status: Row['status'], score: number | null, addedAt?: string, buyerName = 'Gulf Palm') => ({
  item: { id, name: `${id}.pdf`, text: '', addedAt, read: { ok: true, source: 'ai', invoice: { header: { invoiceNumber: `INV-${id}`, invoiceDate, buyerName }, lines: [] } } },
  check: { score }, match: null, status,
}) as unknown as Row

const rows = [
  row('a', '2026-12-01', 'ready', 100, '2026-12-27T08:00:00.000Z'),
  row('b', '2026-12-15', 'gaps', 51, '2026-12-27T10:00:00.000Z', 'Desert Rose'),
  row('c', null, 'gaps', 70),
  row('d', '2026-02-31', 'aside', null, '2026-12-27T09:00:00.000Z'),
]
const ids = (change: Partial<Filter>) => filterRows(rows, { ...NO_FILTER, ...change }).rows.map((r) => r.item.id).join('')

describe('invoice filters', () => {
  it('shows everything, latest added first, when nothing is set', () => {
    expect(ids({})).toBe('bdac')
    expect(isFiltered(NO_FILTER)).toBe(false)
    expect(isFiltered({ ...NO_FILTER, sort: 'date' })).toBe(false)
  })
  it('searches number, file and customer, ignoring case and outer spaces', () => {
    expect(ids({ search: ' inv-A ' })).toBe('a')
    expect(ids({ search: 'd.pdf' })).toBe('d')
    expect(ids({ search: 'desert' })).toBe('b')
    expect(ids({ search: 'nobody' })).toBe('')
  })
  it('filters by status', () => expect(ids({ status: 'gaps' })).toBe('bc'))
  it('includes both ends of a date range', () => {
    expect(ids({ from: '2026-12-01', to: '2026-12-15' })).toBe('ba')
    expect(ids({ from: '2026-12-02' })).toBe('b')
    expect(ids({ to: '2026-12-14' })).toBe('a')
    expect(ids({ from: '2026-12-15', to: '2026-12-01' })).toBe('')
  })
  it('notices a first date after the last date', () => {
    const range = (from: string, to: string) => isBackwards({ ...NO_FILTER, from, to })
    expect([range('2026-12-15', '2026-12-01'), range('2026-12-01', '2026-12-01'), range('2026-12-15', ''), range('', '')]).toEqual([true, false, false, false])
  })
  it('counts invoices a date range hides for having no real date', () => {
    expect(dateOf(rows[3]!)).toBeNull()
    expect(filterRows(rows, { ...NO_FILTER, from: '2026-01-01' }).undated).toBe(2)
    expect(filterRows(rows, { ...NO_FILTER, from: '2026-01-01', status: 'ready' }).undated).toBe(0)
    expect(filterRows(rows, NO_FILTER).undated).toBe(0)
  })
  it('sorts by invoice date and by score, with unknown ones last', () => {
    expect(ids({ sort: 'date' })).toBe('bacd')
    expect(ids({ sort: 'score' })).toBe('bcad')
    expect(rows.map((r) => r.item.id).join('')).toBe('abcd')
  })
})
