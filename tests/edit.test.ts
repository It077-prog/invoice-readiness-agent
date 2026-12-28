import { describe, expect, it } from 'vitest'
import customers from '../data/customers.json'
import { answerInvoices } from '../src/answers'
import { correct, fromForm, HEADER_COLUMNS, isChanged, LINE_COLUMNS, TAX_COLUMNS, toForm, toNumber, withoutAnswers, withoutItems } from '../src/edit'
import type { Invoice } from '../src/fields'
import { buildWorkspace, type Item } from '../src/workflow'

const item = (invoice: Invoice): Item => ({ id: invoice.id, name: 'x', text: '', read: { ok: true, source: 'prepared', invoice } })
const saved = (inv: Invoice, form = toForm(inv)) => { const r = fromForm(inv, form); if ('wrong' in r) throw new Error(r.wrong.join()); return r.invoice }
const first = answerInvoices[0]!

describe('correcting values', () => {
  it('has a box for every value', () => {
    const line = answerInvoices.find((i) => i.lines.length && i.tax.length)!
    expect(HEADER_COLUMNS.map((c) => c.key).sort()).toEqual(Object.keys(line.header).sort())
    expect(TAX_COLUMNS.map((c) => c.key).sort()).toEqual(Object.keys(line.tax[0]!).sort())
    expect(LINE_COLUMNS.map((c) => c.key).sort()).toEqual(Object.keys(line.lines[0]!).sort())
  })
  it('knows whether a form has unsaved changes', () => {
    const form = toForm(first)
    expect(isChanged(first, form)).toBe(false)
    form.lines[0]!.unit = 'BOX'
    expect(isChanged(first, form)).toBe(true)
  })
  it('changes nothing when nothing was typed', () => {
    for (const inv of answerInvoices) {
      expect(saved(inv)).toEqual(inv)
      expect(correct(item(inv), saved(inv)).original).toBeUndefined()
    }
  })
  it('checks again with the new value, and can go back', () => {
    const form = toForm(first)
    form.header.sellerTaxId = '123'
    const edited = correct(item(first), saved(first, form))
    const status = (i: Item) => buildWorkspace([i], customers, {}).rows[0]!.check
    expect(status(item(first)).findings).toEqual([])
    expect(status(edited).findings.map((f) => f.no)).toEqual([15])
    expect(edited.original).toEqual(first)
    const again = correct(edited, { ...first, header: { ...first.header, sellerCity: 'Ajman' } })
    expect(again.original).toEqual(first)
    expect(correct(again, first)).toEqual(item(first))
  })
  it('reads numbers, and names the boxes that are not numbers', () => {
    expect(['', ' 1,250.50 ', '-3', '0', '1,25', 'abc', '1e5', '5%'].map(toNumber)).toEqual([null, 1250.5, -3, 0, undefined, undefined, undefined, undefined])
    const form = toForm(first)
    form.header.totalNet = 'x'
    form.lines[1]!.quantity = 'two'
    expect(fromForm(first, form)).toEqual({ wrong: ['Invoice total amount without tax', 'Line 2: Invoiced quantity'] })
  })
  it('ignores rows left empty', () => {
    const form = toForm(first)
    form.lines.push({ itemName: ' ' })
    expect(saved(first, form).lines).toHaveLength(first.lines.length)
  })
  it('asks again only about the corrected invoice', () => {
    const d = { 'value:a:11': 'ok', 'value:ab:11': 'ok', 'match:a': 'C01', 'match:b': 'C02', 'dup:a+b': 'renumber', 'dup:c+d': 'renumber', 'aside:a': 'yes' }
    expect(Object.keys(withoutAnswers(d, 'a'))).toEqual(['value:ab:11', 'match:b', 'dup:c+d', 'aside:a'])
  })
  it('forgets every decision about removed invoices', () => {
    const d = { 'value:a:11': 'ok', 'match:b': 'C02', 'dup:a+c': 'renumber', 'aside:a': 'yes', 'aside:c': 'yes' }
    expect(withoutItems(d, ['a', 'b'])).toEqual({ 'aside:c': 'yes' })
  })
})
