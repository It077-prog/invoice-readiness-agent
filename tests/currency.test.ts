import { describe, expect, it } from 'vitest'
import { answerInvoices } from '../src/answers'
import { CURRENCIES, currenciesIn, currencyLabel, currencyOf } from '../src/currency'
import { buildWorkspace, type Item } from '../src/workflow'

const inv = (currency: string | null, id = 'x') => {
  const i = structuredClone(answerInvoices[0]!)
  return { ...i, id, header: { ...i.header, currency, invoiceNumber: id } }
}

describe('currency', () => {
  it('reads a usable code and refuses anything else', () => {
    expect([' usd ', 'AED', 'Dhs.', '$', '', null].map((c) => currencyOf(inv(c)))).toEqual(['USD', 'AED', null, null, null, null])
  })
  it('lists the currencies in use once each, AED first', () => {
    expect(currenciesIn(['USD', 'EUR', 'AED', 'usd', null].map((c) => inv(c)))).toEqual(['AED', 'EUR', 'USD'])
  })
  it('offers every currency once, with its name', () => {
    const all = [...CURRENCIES.common, ...CURRENCIES.other]
    expect(new Set(all).size).toBe(all.length)
    expect(currencyLabel('USD')).toBe('USD - US Dollar')
  })
  it('uses another currency when the chosen one is not on any invoice', () => {
    const items = [inv('USD', 'a'), inv('EUR', 'b')].map((invoice): Item => ({ id: invoice.id, name: invoice.id, text: '', read: { ok: true, invoice } } as Item))
    expect(buildWorkspace(items, [], {}, 'money', 'USD').currency).toBe('USD')
    expect(buildWorkspace(items, [], {}, 'money', 'AED').currency).toBe('EUR')
    expect(buildWorkspace([], [], {}).currency).toBe('AED')
  })
})
