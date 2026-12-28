import { describe, expect, it } from 'vitest'
import customers from '../data/customers.json'
import { answerInvoices } from '../src/answers'
import type { Header } from '../src/fields'
import { similarQuestions } from '../src/similar'
import { buildWorkspace, type Item } from '../src/workflow'

const item = (id: string, newId: string, change: Partial<Header> = {}): Item => {
  const invoice = structuredClone(answerInvoices.find((a) => a.id === id)!)
  return { id: newId, name: newId, text: '', read: { ok: true, source: 'prepared', invoice: { ...invoice, id: newId, header: { ...invoice.header, invoiceNumber: newId, ...change } } } }
}
const similar = (items: Item[], key: string) => {
  const ws = buildWorkspace(items, customers, {})
  return similarQuestions(ws.review.find((q) => q.key === key)!, ws.review, ws.rows).map((q) => q.key)
}

describe('similar questions', () => {
  it('finds the same buyer, but not another one', () => {
    expect(similar([item('02', 'a'), item('02', 'b'), item('06', 'c')], 'match:a')).toEqual(['match:b'])
  })
  it('never joins buyers without a name and tax number', () => {
    const none = { buyerName: null, buyerTaxId: null }
    expect(similar([item('02', 'a', none), item('02', 'b', none)], 'match:a')).toEqual([])
  })
  it('joins a value question only for the same seller', () => {
    expect(similar([item('20', 'a'), item('20', 'b')], 'value:a:11')).toEqual(['value:b:11'])
    expect(similar([item('20', 'a'), item('20', 'b', { sellerEAddress: '1999990778' })], 'value:a:11')).toEqual([])
  })
  it('never joins reused invoice numbers', () => {
    const items = ['a', 'b', 'c', 'd'].map((id, i) => item('01', id, { invoiceNumber: i < 2 ? 'X' : 'Y' }))
    expect(similar(items, 'dup:a+b')).toEqual([])
  })
})
