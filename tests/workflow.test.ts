import { describe, expect, it } from 'vitest'
import customers from '../data/customers.json'
import { answerInvoices } from '../src/answers'
import type { Header } from '../src/fields'
import { mailLink } from '../src/mail'
import { buildWorkspace, customersCsv, draftState, drafts, withoutInvoice, type Decisions, type Item } from '../src/workflow'

const item = (id: string, change: Partial<Header> = {}, newId = id): Item => {
  const invoice = structuredClone(answerInvoices.find((a) => a.id === id)!)
  return { id: newId, name: `Sample ${newId}`, text: '', read: { ok: true, source: 'prepared', invoice: { ...invoice, id: newId, header: { ...invoice.header, ...change } } } }
}
const all = answerInvoices.map((a) => item(a.id))
const build = (items: Item[], decisions: Decisions = {}) => buildWorkspace(items, customers, decisions)
const status = (items: Item[], id: string, decisions: Decisions = {}) => build(items, decisions).rows.find((r) => r.item.id === id)!.status
const customer = (items: Item[], id: string, decisions: Decisions = {}) => build(items, decisions).customers.find((c) => c.id === id)!

describe('messages', () => {
  it('names customers with missing details that get no message', () => {
    const ws = build([item('01'), item('03')])
    const asked = drafts(ws).map((d) => d.customerId)
    const others = withoutInvoice(ws)
    expect(asked).toEqual(['C02'])
    expect(others.length).toBeGreaterThan(0)
    // Every customer with missing details is either asked or named, never both.
    expect([...asked, ...others.map((c) => c.id)].sort()).toEqual(ws.customers.filter((c) => c.missing.length).map((c) => c.id).sort())
  })

  it('puts the whole message in the email link, without a recipient', () => {
    const text = 'Dear A & B,\n\n- TIN? 100% #1\nشكرا'
    const link = new URL(mailLink(text))
    expect(link.pathname).toBe('')
    expect(link.searchParams.get('body')).toBe(text.replaceAll('\n', '\r\n'))
  })
})

describe('review', () => {
  it('asks about every unclear case in the 20 samples', () => {
    expect(build(all).review.map((r) => r.key).sort()).toEqual([
      'aside:15', 'aside:16', 'dup:01+19', 'match:02', 'match:04', 'match:06', 'match:09', 'match:10', 'match:11', 'match:17',
      'value:05:31', 'value:20:11',
    ])
  })

  it('keeps an invoice in review until its question is answered', () => {
    expect(status(all, '09')).toBe('review')
    expect(status(all, '09', { 'match:09': 'C04' })).toBe('ready')
  })

  it('puts a failed read in review and never scores it', () => {
    const failed: Item = { id: 'x', name: 'x.txt', text: '', read: { ok: false, id: 'x', reason: 'Too slow.' } }
    const ws = build([item('01'), failed])
    expect(ws.review).toMatchObject([{ kind: 'read', reason: 'Too slow.' }])
    expect(ws.score).toBe(100)
  })

  it('counts a value the person calls wrong as a gap, and a confirmed one as fine', () => {
    expect(build([item('05')], { 'value:05:31': 'ok' }).rows[0]).toMatchObject({ status: 'ready', check: { score: 100, findings: [] } })
    const wrong = build([item('05')], { 'value:05:31': 'wrong' }).rows[0]!
    expect(wrong).toMatchObject({ status: 'gaps', check: { findings: [{ no: 31, level: 'invalid' }] } })
    expect(wrong.check.score).toBeLessThan(100)
  })

  it('handles a reused number both ways', () => {
    const renumbered = build(all, { 'dup:01+19': 'renumber' })
    expect(renumbered.rows.find((r) => r.item.id === '19')).toMatchObject({ status: 'gaps', check: { findings: [{ no: 1 }] } })
    expect(renumbered.rows.find((r) => r.item.id === '01')!.status).toBe('ready')
    const left = build(all, { 'aside:19': 'yes' })
    expect(left.review.some((r) => r.kind === 'duplicate')).toBe(false)
    expect(left.rows.find((r) => r.item.id === '19')!.status).toBe('aside')
  })

  it('ignores a customer that does not exist', () => {
    expect(status([item('09')], '09', { 'match:09': 'C99' })).toBe('review')
  })

  it('leaves unread invoices out', () => {
    expect(build([{ ...item('01'), read: null }])).toMatchObject({ rows: [], score: null })
  })
})

describe('clean customer list', () => {
  it('fills blanks and marks them', () => {
    expect(customer([item('01')], 'C01')).toMatchObject({ values: { tin: '1999990010' }, filled: ['tin'], missing: [] })
  })

  it('never replaces a listed value, and notes the difference', () => {
    const c = customer([item('01', { buyerAddress: 'Office 999, Deira' })], 'C01')
    expect(c.values.address).toBe('Office 210, Deira')
    expect(c.notes.join()).toContain('Office 999, Deira')
  })

  it('leaves a blank when invoices disagree', () => {
    const c = customer([item('03', { buyerAddress: 'Shop 1' }), item('03', { buyerAddress: 'Shop 2', invoiceNumber: 'INV-2' }, '03b')], 'C02')
    expect(c.values.address).toBeNull()
    expect(c.missing).toContain('address')
    expect(c.notes.join()).toContain('disagree')
  })

  it('does not take a value with an open problem', () => {
    const items = [item('01', { buyerEAddress: '12345' })]
    expect(customer(items, 'C01').filled).toEqual([])
  })

  it('takes nothing from an invoice with no confirmed customer', () => {
    expect(customer([item('09')], 'C04').filled).toEqual([])
    expect(customer([item('09')], 'C04', { 'match:09': 'C04' }).filled).toEqual(['tin'])
  })

  it('makes one new customer from two invoices with the same TRN', () => {
    const ws = build([item('11'), item('11', { invoiceNumber: 'INV-2' }, '11b')], { 'match:11': 'new', 'match:11b': 'new' })
    expect(ws.customers.filter((c) => c.id.startsWith('new:'))).toHaveLength(1)
  })

  it('writes a CSV that is safe to open in a spreadsheet', () => {
    const [first] = build([]).customers
    const csv = customersCsv([{ ...first!, values: { ...first!.values, name: '=HYPERLINK("x")', address: 'A, "B"' } }])
    expect(csv).toContain(`"'=HYPERLINK(""x"")"`)
    expect(csv).toContain('"A, ""B"""')
    // A space in front, wide signs, and the separator that Excel uses in some countries.
    for (const [bad, safe] of [[' =1+1', "' =1+1"], ['＝1+1', "'＝1+1"], ['A;=1+1', '"A;=1+1"']]) {
      expect(customersCsv([{ ...first!, values: { ...first!.values, name: bad! } }])).toContain(`,${safe},`)
    }
    expect(csv.split('\r\n')).toHaveLength(3)
  })
})

describe('messages', () => {
  it('asks only for what is not known', () => {
    const [draft] = drafts(build([item('03')])).filter((d) => d.customerId === 'C02')
    expect(draft!.items.map((i) => i.no).sort()).toEqual([22, 26, 28]) // city and country are in the list
  })

  it('writes nothing for an unconfirmed customer', () => {
    expect(drafts(build([item('06')]))).toEqual([])
    expect(drafts(build([item('06')], { 'match:06': 'C06' }))).toHaveLength(1)
  })

  it('does not ask a customer whose correct TRN is already in the list', () => {
    expect(drafts(build([item('04')], { 'match:04': 'C03' }))).toEqual([])
  })

  it('drops an approval when the needed details change', () => {
    const [before] = drafts(build([item('03')]))
    const approved = { status: 'approved', text: 'My edit', basis: before!.text } as const
    expect(draftState(before!, approved)).toMatchObject({ status: 'approved', text: 'My edit', outdated: false })
    const [after] = drafts(build([item('03', { buyerAddress: 'Shop 1' })]))
    expect(draftState(after!, approved)).toMatchObject({ status: 'open', text: after!.text, outdated: true })
  })
})
