import { describe, expect, it } from 'vitest'
import { answerInvoices } from '../src/answers'
import type { Invoice } from '../src/fields'
import type { ReadResult } from '../src/read'
import { scoreReads } from '../src/score'

const asRead = (invoice: Invoice): ReadResult =>
  ({ ok: true, source: 'ai', model: 'fake', invoice, usage: { inputTokens: 0, outputTokens: 0 } })
const get = (id: string) => structuredClone(answerInvoices.find((i) => i.id === id)!)
const field = (a: ReturnType<typeof scoreReads>, no: number) => a.fields.find((f) => f.no === no)!

describe('accuracy', () => {
  it('gives full marks only for a perfect read, over 43 listed fields and 2 conditional ones', () => {
    const a = scoreReads(answerInvoices, answerInvoices.map(asRead))
    expect(a.fields).toHaveLength(45)
    expect(a.total).toMatchObject({ wrong: 0, missed: 0, invented: 0 })
    expect(a).toMatchObject({ printedCorrectPercent: 100, docType: { correct: 20, of: 20 }, failedReads: [] })
  })

  it('counts wrong, missed and invented values apart, and blanks do not help', () => {
    const inv = get('03')
    inv.header.invoiceNumber = 'INV-X'
    inv.header.dueDate = null
    inv.header.sellerEAddress = '1999990001'
    const a = scoreReads([get('03')], [asRead(inv)])
    expect(field(a, 1)).toMatchObject({ wrong: 1, correct: 0 })
    expect(field(a, 6)).toMatchObject({ missed: 1, correct: 0 })
    expect(field(a, 11)).toMatchObject({ invented: 1, blank: 0 })
    const { correct, blank } = a.total
    expect(blank).toBeGreaterThan(0)
    expect(a.printedCorrectPercent).toBe(Math.floor((correct / (correct + 2)) * 1000) / 10)
  })

  it('a skipped first line does not make the second line wrong', () => {
    const inv = get('18')
    inv.lines.shift()
    const a = scoreReads([get('18')], [asRead(inv)])
    expect(field(a, 50)).toMatchObject({ correct: 1, missed: 1, wrong: 0 })
  })

  it('an extra line counts as invented', () => {
    const inv = get('01')
    inv.lines.push({ ...inv.lines[0]!, itemName: 'Ghost' })
    expect(field(scoreReads([get('01')], [asRead(inv)]), 50)).toMatchObject({ correct: 2, invented: 1 })
  })

  it('scores only the document type for invoices 15 and 16', () => {
    const inv = get('15')
    inv.header.invoiceNumber = 'PF-2026-031'
    const a = scoreReads([get('15')], [asRead(inv)])
    expect(a.docType).toEqual({ correct: 1, of: 1 })
    expect(a.total).toEqual({ correct: 0, wrong: 0, missed: 0, invented: 0, blank: 0 })
  })

  it('counts every printed value of a failed read as missed', () => {
    const a = scoreReads([get('01')], [{ ok: false, id: '01', reason: 'Timeout' }])
    expect(a).toMatchObject({ printedCorrectPercent: 0, docType: { correct: 0, of: 1 }, failedReads: [{ id: '01', reason: 'Timeout' }] })
    expect(a.total.missed).toBeGreaterThan(40)
  })

  it('refuses to score prepared answers', () => {
    expect(() => scoreReads([get('01')], [{ ok: true, source: 'prepared', invoice: get('01') }])).toThrow('never be scored')
  })
})

describe('documents stopped by their title', () => {
  const stopped = (id: string): ReadResult => ({ ok: false, id, reason: 'Proforma', notTaxInvoice: true })
  it('count as recognised only when they are not tax invoices', () => {
    expect(scoreReads([get('15')], [stopped('15')])).toMatchObject({ docType: { correct: 1, of: 1 }, failedReads: [] })
    expect(scoreReads([get('01')], [stopped('01')])).toMatchObject({ docType: { correct: 0, of: 1 }, failedReads: [{ id: '01' }] })
  })
})
