import { describe, expect, it } from 'vitest'
import run from '../data/runs/combinations.json'
import run2027 from '../data/runs/fresh-2027.json'
import { combinations } from '../scripts/combinations'
import { applyGuards, clearCopiedLineRate, clearCountedLines, clearUnprinted, clearUnprintedRate, fillPrintedTin, fixDayFirst, placeTrn, titleProblem, trimCity } from '../server/guards'
import { sampleText } from '../server/prepared'
import { answerInvoices } from '../src/answers'
import type { ReadResult } from '../src/read'
import { scoreReads } from '../src/score'

const cases = combinations()
const invoices = cases.filter((c) => c.answer.docType === 'tax_invoice')

describe('title rule', () => {
  it('stops exactly the documents that are not tax invoices', () => {
    for (const c of cases) expect(titleProblem(c.text) === null, c.answer.id).toBe(c.answer.docType === 'tax_invoice')
    for (const a of answerInvoices) expect(titleProblem(sampleText(a.id)) === null, a.id).toBe(a.docType === 'tax_invoice')
  })

  it.each([
    'Tax Invoice\nPurchase order: PO-55', 'TAX INVOICE\nPurchase Order - 4417', 'Tax Invoice\nAs per quotation Q-12',
    'TAX INVOICE\nCredit note: CN-5', 'Purchase order: 5\nTAX INVOICE',
    'Simplified Tax Invoice', 'TAX  INVOICE | No 1', 'فاتورة ضريبية',
  ])('lets %j through', (text) => expect(titleProblem(text)).toBeNull())

  it.each([
    'Tax Credit Note\nAgainst tax invoice 55', 'Pro-forma\nThis is not a tax invoice', 'Invoice\nThis is not a tax invoice',
    'CREDIT NOTE No. 55\nTax invoice ref INV-1', 'Debit Note\nOriginal tax invoice: 5', 'RECEIPT\nAgainst tax invoice 5',
    'DRAFT TAX INVOICE', 'Cancelled Tax Invoice', 'Pro-forma Tax Invoice No 5', 'Tax Invoice / Credit Note',
    'INVOICE\nNo 1', 'إشعار دائن\nفاتورة ضريبية رقم 5',
  ])('stops %j', (text) => expect(titleProblem(text)).not.toBeNull())
})

describe('printed amount rule', () => {
  it('never changes a correct answer', () => {
    for (const c of invoices) expect(applyGuards(c.answer, c.text)).toEqual(c.answer)
    for (const a of answerInvoices) expect(applyGuards(a, sampleText(a.id))).toEqual(a)
  })

  it('all rules together remove invented values from the saved AI reads, and no correct ones', () => {
    const reads = run.reads as ReadResult[]
    const before = invoices.map((c) => reads.find((r) => r.ok && r.invoice.id === c.answer.id)!)
    const after = before.map((r, i): ReadResult => (r.ok ? { ...r, invoice: applyGuards(r.invoice, invoices[i]!.text) } : r))
    const answers = invoices.map((c) => c.answer)
    const a = scoreReads(answers, before).total
    const b = scoreReads(answers, after).total
    expect(b).toMatchObject({ correct: a.correct + 2, wrong: a.wrong, missed: a.missed - 2 })
    expect([a.invented, b.invented]).toEqual([25, 0])
  })

  it.each([
    ['whole numbers', (t: string) => t.replaceAll('.00', '')],
    ['Arabic digits', (t: string) => t.replace(/\d/g, (d) => String.fromCharCode(0x0660 + Number(d))).replace(/(?<=[٠-٩])\.(?=[٠-٩])/g, '٫')],
    ['an unknown number style', (t: string) => t.replace(/(\d)\.(\d\d)\b/g, '$1,$2')],
  ])('keeps correct values with %s', (_name, restyle) => {
    const a = answerInvoices[0]!
    expect(clearUnprinted(a, restyle(sampleText(a.id)))).toEqual(a)
  })
})

describe('line number and TRN rules', () => {
  const a = answerInvoices[0]!
  const withLine = (text: string) => clearCountedLines({ ...a, lines: [{ ...a.lines[0]!, lineId: '1', itemName: 'Chair' }] }, text).lines[0]!.lineId

  it.each(['1 | Chair | 5', '1 SKU-44 Chair 5', 'No: 1\nItem: Chair', '1. Chair'])('keeps a printed number: %j', (t) => expect(withLine(t)).toBe('1'))
  it.each(['Item Qty\nChair 1 5.00', 'Desk 1 5.00\nChair 2 9.00', '*\nItem: Chair'])('clears a counted number: %j', (t) => expect(withLine(t)).toBeNull())

  it('moves a TRN only when its own field is empty or the same', () => {
    const trn = a.header.sellerTaxId
    const put = (sellerTaxId: string | null) => placeTrn({ ...a, header: { ...a.header, sellerRegId: trn, sellerTaxId } }, sampleText(a.id)).header
    expect(put(null)).toMatchObject({ sellerTaxId: trn, sellerRegId: null })
    expect(put(trn)).toMatchObject({ sellerTaxId: trn, sellerRegId: null })
    expect(put('100000000000003')).toMatchObject({ sellerTaxId: '100000000000003', sellerRegId: trn })
  })
})

describe('misprinted TRN, date, city and exchange rate rules', () => {
  const a = answerInvoices[0]!
  const withHeader = (h: Partial<typeof a.header>) => ({ ...a, header: { ...a.header, ...h } })
  const short = '19999800010000'

  it.each([`TRN: ${short}`, `TRN / رقم التسجيل الضريبي: ${short}`, `رقم التسجيل الضريبي: ${short}`])('moves a 14-digit TRN printed as %j', (text) => {
    expect(placeTrn(withHeader({ sellerRegId: short, sellerTaxId: null }), text).header).toMatchObject({ sellerRegId: null, sellerTaxId: short })
    expect(placeTrn(withHeader({ sellerRegId: short, sellerTaxId: short }), text).header).toMatchObject({ sellerRegId: null, sellerTaxId: short })
  })
  it('keeps a long licence number that is not printed as a TRN', () => {
    const inv = withHeader({ sellerRegId: short, sellerTaxId: null })
    expect(placeTrn(inv, `Trade licence: ${short}`)).toEqual(inv)
    expect(placeTrn(inv, `TRN: ${short}7`)).toEqual(inv)
  })
  it("never records the buyer's TRN as the seller's", () => {
    const trn = '199997000100003'
    expect(placeTrn(withHeader({ sellerRegId: trn, sellerTaxId: null, buyerTaxId: trn }), `TRN: ${trn}`).header)
      .toMatchObject({ sellerRegId: null, sellerTaxId: null, buyerTaxId: trn })
  })

  const date = (invoiceDate: string, text: string) => fixDayFirst(withHeader({ invoiceDate }), text).header.invoiceDate
  it.each([
    ['2026-08-11', 'Date: 08/11/2026', '2026-11-08'], ['2026-08-11', 'Date: 08.11.26', '2026-11-08'],
    ['2026-08-11', 'Date: 8-11-2026', '2026-11-08'], ['2026-08-11', 'التاريخ: ٠٨/١١/٢٠٢٦', '2026-11-08'],
  ])('turns %s round for %j', (iso, text, want) => expect(date(iso, text)).toBe(want))
  it.each([
    ['2026-11-08', 'Date: 08/11/2026'], ['2026-08-11', 'Date: 2026-08-11'], ['2026-08-11', 'Date: 11 Aug 2026'],
    ['2026-08-11', 'Date: 11/08/2026 Due: 08/11/2026'], ['2026-08-11', 'Ref 108/11/2026'], ['2026-08-13', 'Date: 13/08/2026'],
  ])('leaves %s alone for %j', (iso, text) => expect(date(iso, text)).toBe(iso))

  it('takes only the city off the end of the address', () => {
    const address = (sellerAddress: string, sellerCity: string | null) => trimCity(withHeader({ sellerAddress, sellerCity })).header.sellerAddress
    expect(address('Unit 8, Ras Al Khor, Dubai', 'Dubai')).toBe('Unit 8, Ras Al Khor')
    expect(address('Dubai Mall Street 4', 'Dubai')).toBe('Dubai Mall Street 4')
    expect(address('Dubai', 'Dubai')).toBe('Dubai')
    expect(address('Unit 8, Dubai', null)).toBe('Unit 8, Dubai')
  })

  it('takes the city and country off the end of the address together (fc26)', () => {
    const address = (buyerAddress: string, buyerCity: string, buyerCountry: string | null) =>
      trimCity(withHeader({ buyerAddress, buyerCity, buyerCountry })).header.buyerAddress
    expect(address('Office 1204, Business Bay, Dubai, UAE', 'Dubai', 'AE')).toBe('Office 1204, Business Bay')
    expect(address('Office 1204, Dubai, United Arab Emirates', 'Dubai', 'AE')).toBe('Office 1204')
    expect(address('مكتب 5، دبي، الإمارات العربية المتحدة', 'دبي', 'AE')).toBe('مكتب 5')
    expect(address('King Fahd Road 12, Riyadh, Saudi Arabia', 'Riyadh', 'SA')).toBe('King Fahd Road 12')
    // Another country, no city before the country, or no country read: leave it alone.
    expect(address('Office 5, Dubai, Oman', 'Dubai', 'AE')).toBe('Office 5, Dubai, Oman')
    expect(address('Office 5, UAE', 'Dubai', 'AE')).toBe('Office 5, UAE')
    expect(address('Office 5, Dubai, UAE', 'Dubai', null)).toBe('Office 5, Dubai, UAE')
  })

  it('never changes a correct address', () => {
    for (const { answer } of [...invoices, ...combinations(2028, 'f', true)]) expect(trimCity(answer), answer.id).toEqual(answer)
  })

  it('keeps an exchange rate only when it is printed', () => {
    const rate = (text: string) => clearUnprintedRate(withHeader({ exchangeRate: 3.6725 }), text).header.exchangeRate
    expect([rate('USD (1 USD = 3.6725 AED)'), rate('Currency: USD')]).toEqual([3.6725, null])
  })
})

describe('skipped TIN and copied line rate rules', () => {
  const all = [
    ...answerInvoices.map((answer) => ({ answer, text: sampleText(answer.id) })), ...cases, ...combinations(2027, 'f', true),
  ].filter((c) => c.answer.docType === 'tax_invoice')

  it('never changes a correct answer', () => {
    for (const { answer, text } of all) {
      expect(fillPrintedTin(answer, text), answer.id).toEqual(answer)
      expect(clearCopiedLineRate(answer, text), answer.id).toEqual(answer)
    }
  })

  it('fixes invoices fc07 and fc21 and breaks nothing else in that run', () => {
    const set = combinations(2027, 'f', true).filter((c) => c.answer.docType === 'tax_invoice')
    const reads = run2027.reads as ReadResult[]
    const after = reads.map((r) => (r.ok ? { ...r, invoice: applyGuards(r.invoice, set.find((c) => c.answer.id === r.invoice.id)!.text) } : r))
    expect(scoreReads(set.map((c) => c.answer), after).total).toMatchObject({ correct: 1536, wrong: 0, missed: 1, invented: 0 })
  })

  const base = answerInvoices[0]!
  const tins = (text: string, h: Partial<typeof base.header> = {}) => {
    const { sellerEAddress, buyerEAddress } = fillPrintedTin({
      ...base, header: { ...base.header, sellerName: 'Alpha LLC', buyerName: 'Beta LLC', sellerEAddress: null, buyerEAddress: null, sellerTaxId: null, buyerTaxId: null, ...h },
    }, text).header
    return [sellerEAddress, buyerEAddress]
  }
  const [A, B] = ['1999980002', '1999970002']
  it.each([
    [`Alpha LLC\nTIN: ${A}\nBeta LLC\nTIN: ${B}`, [A, B]],
    [`Bill to: Beta LLC | TIN ${B}\nFrom: Alpha LLC | TIN ${A}`, [A, B]],
    [`Alpha LLC\nTIN / رقم التعريف الضريبي (TIN): ${A}\nBeta LLC`, [A, null]],
    [`Alpha LLC\nBeta LLC\nرقم التعريف الضريبي (TIN): ${B}`, [null, B]],
  ])('fills the TIN under the right name in %j', (text, want) => expect(tins(text)).toEqual(want))
  it.each([
    ['names in two columns', `Alpha LLC   Beta LLC\nTIN: ${A}`],
    ['another label in between', `Alpha LLC\nTIN:   Trade licence: ${A}\nBeta LLC`],
    ['a TRN', `Alpha LLC\nTIN: ${A}00003\nBeta LLC`],
    ['two different TINs', `Alpha LLC\nTIN: ${A}\nTIN: ${B}\nBeta LLC`],
    ['the same TIN under both names', `Alpha LLC\nTIN: ${A}\nBeta LLC\nTIN: ${A}`],
    ['no names', `TIN: ${A}`],
  ])('fills nothing for %s', (_name, text) => expect(tins(text)).toEqual([null, null]))
  it("never gives the seller's TIN to the buyer", () => {
    const text = `Alpha LLC\nBeta LLC\nTotal 5.00\nTIN: ${A}`
    expect(tins(text, { sellerTaxId: `${A}00003` })).toEqual([null, null])
    expect(tins(text, { sellerEAddress: A })).toEqual([A, null])
  })

  const rates = (text: string, rate: number, quantity = 2) => clearCopiedLineRate({
    ...base, lines: ['Chair', 'Desk'].map((itemName) => ({ ...base.lines[0]!, itemName, rate, quantity, vatAed: null, totalAed: null })),
  }, text).lines.map((l) => l.rate)
  it.each([
    ['a rate column', 'Item | Qty | VAT %\nChair | 2 | 5\nDesk | 2 | 5', 5],
    ['a rate on each row', 'Chair 2 VAT 5%\nDesk 2 VAT 5%\nVAT 5%: 9.00', 5],
    ['a rate below each item', 'Chair 2\n  VAT 5%\nDesk 2\n  VAT 5%\nTotal 9.00', 5],
    ['an unlabelled rate', 'Chair 2 5 40.00\nDesk 2 5 40.00', 5],
  ])('keeps %s', (_name, text, rate) => expect(rates(text, rate)).toEqual([rate, rate]))
  it.each([
    ['only the summary has it', 'Chair 2 40.00\nDesk 2 40.00\nVAT 0%: 0.00', 0, 2],
    ['the same number is the quantity', 'Chair 5 40.00\nDesk 5 40.00\nVAT 5%: 9.00', 5, 5],
  ])('clears the rate when %s', (_name, text, rate, quantity) => expect(rates(text, rate, quantity)).toEqual([null, null]))
})
