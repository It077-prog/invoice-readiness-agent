import type { CheckResult, Level } from './check'
import { currencyOf } from './currency'
import type { Invoice } from './fields'
import type { MatchResult } from './match'

/** One thing to fix, combined across every invoice that has the same problem. */
export interface ChaseItem {
  who: string // customer id, "firm", or "unmatched:<invoice id>"
  no: number // number in the official field list
  field: string
  owner: 'customer' | 'firm'
  level: Level
  invoiceIds: string[]
  total: number | null // value of the affected invoices in the chosen currency; null when none has a total in it
}

/** What the user wants first when two gaps are otherwise equal. */
export type TieBreak = 'money' | 'count'

/**
 * Higher number = chase sooner. Equal numbers keep the official field order.
 * Customer gaps come first because replies take days. Wrong values come before
 * missing ones because they are easier to overlook. The tie-break always stays
 * below 4 points, so it can never outrank those two choices.
 */
export function chasePriority(item: ChaseItem, tieBreak: TieBreak = 'money'): number {
  const ownerPoints = item.owner === 'customer' ? 10 : 0
  const levelPoints = item.level === 'invalid' ? 5 : 0
  const [size, half] = tieBreak === 'count' ? [item.invoiceIds.length, 5] : [item.total ?? 0, 5000]
  const tiePoints = size > 0 ? (4 * size) / (size + half) : 0
  return ownerPoints + levelPoints + tiePoints
}

export function chaseList(
  rows: { invoice: Invoice; check: CheckResult; match: MatchResult }[],
  tieBreak: TieBreak = 'money',
  currency = 'AED', // amounts are never converted, so only invoices in this currency are added up
): ChaseItem[] {
  const items = new Map<string, ChaseItem>()
  for (const { invoice, check, match } of rows) {
    const customer = match.status === 'matched' ? match.customerId : `unmatched:${invoice.id}`
    const value = currencyOf(invoice) === currency ? invoice.header.totalGross : null
    for (const { no, field, owner, level } of check.findings) {
      const who = owner === 'customer' ? customer : 'firm'
      const key = `${who}|${no}|${level}`
      const item = items.get(key) ?? { who, no, field, owner, level, invoiceIds: [], total: null }
      item.invoiceIds.push(invoice.id)
      if (value !== null) item.total = (item.total ?? 0) + value
      items.set(key, item)
    }
  }
  return [...items.values()].sort((a, b) => chasePriority(b, tieBreak) - chasePriority(a, tieBreak) || a.no - b.no)
}
