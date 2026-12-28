import { readdirSync, readFileSync } from 'node:fs'
import { describe, expect, it } from 'vitest'
import { printedContacts } from '../src/contacts'

describe('contact details printed on an invoice', () => {
  it('finds emails and labelled or international phone numbers once each', () => {
    expect(printedContacts('Email: accounts@example.ae | Tel: 04 123 4567\nMobile +971 50 123 4567, accounts@example.ae'))
      .toEqual({ emails: ['accounts@example.ae'], phones: ['04 123 4567', '+971 50 123 4567'] })
    expect(printedContacts('هاتف: 04-1234567').phones).toEqual(['04-1234567'])
    expect(printedContacts('Phone No. (04) 1234567').phones).toEqual(['(04) 1234567'])
  })
  it('never takes a TRN, date, amount, account, fax or word ending in "tel" for a phone', () => {
    const text = 'TRN 199999000100003 Date 05/11/2026 2026-11-05 Total 1,680.00\nIBAN AE070331234567890123456\nFax: +971 4 123 4567\nPearl Hotel 1234567'
    expect(printedContacts(text)).toEqual({ emails: [], phones: [] })
  })
  it('stays fast on text made to be slow', () => {
    const start = performance.now()
    for (const s of ['a', '1', '1.', 'a@', 'a@a.', '(1 ', 'tel ', '\t', 'tel no .:']) printedContacts(s.repeat(200_000 / s.length))
    printedContacts(`tel${' '.repeat(200_000)}`)
    expect(performance.now() - start).toBeLessThan(2000) // took minutes before every repeat had a limit
  })
  it('finds none on the samples, which print none', () => {
    for (const file of readdirSync('data/invoices')) {
      expect(printedContacts(readFileSync(`data/invoices/${file}`, 'utf8')), file).toEqual({ emails: [], phones: [] })
    }
  })
})
