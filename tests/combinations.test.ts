import { describe, expect, it } from 'vitest'
import { type Options, combinations, neededPairs, pairsOf } from '../scripts/combinations'
import { applyGuards, titleProblem } from '../server/guards'
import type { ReadResult } from '../src/read'
import { scoreReads } from '../src/score'

const all = combinations()
const invoices = all.filter((c) => c.answer.docType === 'tax_invoice')

describe('combination invoices', () => {
  it('covers every pair of options, and fits a day of the free plan', () => {
    const covered = new Set(invoices.flatMap((c) => pairsOf(c.options as Options)))
    expect([...neededPairs()].filter((p) => !covered.has(p))).toEqual([])
    expect(all.length).toBeLessThan(60)
  })

  it('is the same every time, with unique ids and texts', () => {
    expect(combinations()).toEqual(all)
    expect(new Set(all.map((c) => c.answer.id)).size).toBe(all.length)
    expect(new Set(all.map((c) => c.text)).size).toBe(all.length)
  })

  it.each(invoices)('$answer.id: every recorded value is printed', ({ answer, text }) => {
    const printed = text.replace(/(\d),(\d{3})/g, '$1$2')
    const coded = ['invoiceDate', 'dueDate', 'sellerCountry', 'buyerCountry', 'paymentMeans']
    for (const part of [answer.header, ...answer.tax, ...answer.lines]) {
      for (const [key, value] of Object.entries(part)) {
        if (value === null || coded.includes(key)) continue
        const forms = typeof value === 'number' ? [String(value), value.toFixed(2)] : [value]
        expect(forms.some((f) => printed.includes(f)), `${key}: ${value}`).toBe(true)
      }
    }
  })

  it('a perfect read scores 100 with nothing invented', () => {
    const reads = all.map((c): ReadResult =>
      ({ ok: true, source: 'ai', model: 'fake', invoice: c.answer, usage: { inputTokens: 0, outputTokens: 0 } }))
    const a = scoreReads(all.map((c) => c.answer), reads)
    expect(a).toMatchObject({ printedCorrectPercent: 100, total: { wrong: 0, missed: 0, invented: 0 } })
  })
})

it('another seed gives a new set that also covers every pair', () => {
  const fresh = combinations(2026, 'f')
  const old = new Set(all.map((c) => c.text))
  expect(fresh.filter((c) => old.has(c.text))).toEqual([])
  const covered = new Set(fresh.filter((c) => c.answer.docType === 'tax_invoice').flatMap((c) => pairsOf(c.options as Options)))
  expect([...neededPairs()].filter((p) => !covered.has(p))).toEqual([])
  for (const c of fresh) {
    expect(titleProblem(c.text) === null, c.answer.id).toBe(c.answer.docType === 'tax_invoice')
    if (c.answer.docType === 'tax_invoice') expect(applyGuards(c.answer, c.text)).toEqual(c.answer)
  }
})

it('the newer set prints what it records, with some rates missing and some authorities printed', () => {
  const set = combinations(2027, 'f', true).filter((c) => c.answer.docType === 'tax_invoice')
  for (const { answer, text } of set) {
    const { currency, exchangeRate, sellerAuthority } = answer.header
    expect(applyGuards(answer, text), answer.id).toEqual(answer)
    expect(text.includes('3.6725'), answer.id).toBe(exchangeRate !== null)
    if (currency === 'AED') expect(exchangeRate).toBeNull()
    if (sellerAuthority !== null) expect(text).toContain(sellerAuthority)
  }
  const dollars = set.filter((c) => c.answer.header.currency === 'USD')
  expect(new Set(dollars.map((c) => c.answer.header.exchangeRate))).toEqual(new Set([null, 3.6725]))
  expect(set.some((c) => c.answer.header.sellerAuthority !== null)).toBe(true)
})
