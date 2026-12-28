import { readFileSync, readdirSync } from 'node:fs'
import { describe, expect, it } from 'vitest'
import customers from '../data/customers.json'
import expected from '../data/answers/findings.json'
import { answerInvoices } from '../src/answers'
import { checkInvoice, duplicateNumbers } from '../src/check'
import { matchCustomer } from '../src/match'

const byId = new Map(answerInvoices.map((i) => [i.id, i]))
const text = (id: string) => readFileSync(new URL(`../data/invoices/${id}.txt`, import.meta.url), 'utf8')

describe('answers agree with the invoice text', () => {
  it('has one text and one set of answers per invoice', () => {
    const files = readdirSync(new URL('../data/invoices', import.meta.url)).map((f) => f.replace('.txt', '')).sort()
    expect(files).toHaveLength(20)
    expect([...byId.keys()]).toEqual(files)
    expect(expected.invoices.map((e) => e.id)).toEqual(files)
  })

  it.each(answerInvoices)('$id: every recorded value is printed', (inv) => {
    const printed = text(inv.id).replace(/(\d),(\d{3})/g, '$1$2')
    // These are recorded as codes or in a standard format, so they can differ from the print.
    const normalised = ['invoiceDate', 'dueDate', 'sellerCountry', 'buyerCountry', 'paymentMeans']
    for (const part of [inv.header, ...inv.tax, ...inv.lines]) {
      for (const [key, value] of Object.entries(part)) {
        if (value === null || normalised.includes(key)) continue
        const forms = typeof value === 'number' ? [String(value), value.toFixed(2)] : [value]
        expect(forms.some((f) => printed.includes(f)), `${key}: ${value}`).toBe(true)
      }
    }
  })
})

describe('rules find what a person found', () => {
  it.each(expected.invoices)('$id: $why', (e) => {
    const result = checkInvoice(byId.get(e.id)!)
    const at = (level: string) => result.findings.filter((f) => f.level === level).map((f) => f.no)
    expect({ status: result.status, missing: at('missing'), invalid: at('invalid'), review: at('review') })
      .toEqual({ status: e.status, missing: e.missing, invalid: e.invalid, review: e.review })
  })

  it.each(expected.invoices)('$id: customer $customer', (e) => {
    const m = matchCustomer(byId.get(e.id)!.header, customers)
    expect(m.status === 'matched' ? m.customerId : null).toBe(e.customer)
  })

  it('finds reused invoice numbers', () => {
    expect(duplicateNumbers(answerInvoices)).toEqual(expected.duplicateNumbers)
  })
})
