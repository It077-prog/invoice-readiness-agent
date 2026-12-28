import { describe, expect, it } from 'vitest'
import customers from '../data/customers.json'
import { answerInvoices } from '../src/answers'
import { chaseList, chasePriority, type ChaseItem, type TieBreak } from '../src/chase'
import { checkInvoice } from '../src/check'
import { FIELDS, type Invoice } from '../src/fields'
import { isTrn, matchCustomer } from '../src/match'

/** A copy of complete invoice 01 with changes applied. */
function changed(edit: (inv: Invoice) => void) {
  const inv = structuredClone(answerInvoices[0]!)
  edit(inv)
  return checkInvoice(inv)
}
const levels = (r: ReturnType<typeof checkInvoice>) => r.findings.map((f) => `${f.no}:${f.level}`)

describe('field list', () => {
  it('covers official fields 1 to 51 once each', () => {
    expect(FIELDS.map((f) => f.no)).toEqual(Array.from({ length: 51 }, (_, i) => i + 1))
  })
})

describe('a total that differs from the lines', () => {
  const message = (total: number) => changed((i) => { i.header.totalNet = total }).findings.find((f) => f.no === 31)?.message
  it('shows both amounts and asks about a discount or a charge', () => {
    expect(message(650.5)).toBe('The sum of lines is 700, so this total is 49.5 lower. Confirm whether a discount applies to the whole invoice.')
    expect(message(1950)).toBe('The sum of lines is 700, so this total is 1,250 higher. Confirm whether a charge applies to the whole invoice.')
  })
})

describe('checks', () => {
  it.each<[string, (i: Invoice) => void, string[]]>([
    ['impossible date', (i) => { i.header.invoiceDate = '2026-02-30' }, ['2:invalid']],
    ['lower-case currency', (i) => { i.header.currency = 'aed' }, ['4:invalid']],
    ['blank text counts as missing', (i) => { i.header.buyerCity = '  ' }, ['27:missing']],
    ['letters in a TRN', (i) => { i.header.buyerTaxId = '19999900100000O' }, ['24:invalid']],
    ['unknown registration type', (i) => { i.header.sellerRegType = 'XX' }, ['14:invalid']],
    ['due more than total', (i) => { i.header.amountDue = 800 }, ['34:invalid']],
    ['line sum wrong', (i) => { i.header.sumLines = 710 }, ['30:invalid', '31:review']],
    ['price before discount too low', (i) => { i.lines[0]!.grossPrice = 1 }, ['44:invalid']],
    ['line VAT wrong', (i) => { i.lines[0]!.vatAed = 20 }, ['48:invalid', '49:invalid']],
    ['one bad line is reported once', (i) => { i.lines.forEach((l) => { l.unit = null }) }, ['41:missing']],
    ['no lines', (i) => { i.lines = [] }, [39, 40, 41, 42, 43, 44, 45, 46, 47, 48, 49, 50, 51].map((n) => `${n}:missing`)],
    ['price per 10 units', (i) => { Object.assign(i.lines[0]!, { netPrice: 125, grossPrice: 140, baseQuantity: 10 }) }, []],
    ['rounding of 0.02 is accepted', (i) => { i.header.totalGross = 735.02 }, []],
    ['a difference of 0.03 is not', (i) => { i.header.totalGross = 735.03 }, ['33:invalid']],
  ])('%s', (_name, edit, want) => {
    expect(levels(changed(edit))).toEqual(want)
  })

  /** One line of AED 500 in one category, with matching totals. */
  const single = (category: string, rate: number | null, vat = 0) => (i: Invoice) => {
    i.lines = [{ ...i.lines[0]!, category, rate, vatAed: vat, totalAed: 500 + vat }]
    i.tax = [{ taxable: 500, tax: vat, category, rate }]
    Object.assign(i.header, { sumLines: 500, totalNet: 500, totalTax: vat, totalGross: 500 + vat, amountDue: 500 + vat })
  }

  it.each(['E', 'O'])('sends an invoice with only %s items to review as a commercial invoice', (category) => {
    const r = changed(single(category, null))
    expect(r).toMatchObject({ status: 'review', score: null, findings: [] })
    expect(r.reviewReason).toContain('commercial invoice')
  })
  it('still checks an invoice that mixes exempt and taxed items', () => {
    const r = changed((i) => {
      i.lines.push({ ...i.lines[0]!, lineId: '99', category: 'E', rate: null, vatAed: 0, totalAed: 500 })
      i.tax.push({ taxable: 500, tax: 0, category: 'E', rate: null })
      const h = i.header
      Object.assign(h, { sumLines: h.sumLines! + 500, totalNet: h.totalNet! + 500, totalGross: h.totalGross! + 500, amountDue: h.amountDue! + 500 })
    })
    expect(r.status).toBe('ready')
  })
  it('does not call an exempt invoice commercial when it charges VAT', () => {
    expect(levels(changed(single('E', null, 25)))).toEqual(['36:invalid', '48:invalid'])
  })

  it.each([0, 5])('accepts reverse charge with a printed rate of %d%% and no VAT', (rate) => {
    expect(levels(changed(single('AE', rate)))).toEqual([])
  })
  it('rejects VAT charged under reverse charge', () => {
    expect(levels(changed(single('AE', 5, 25)))).toEqual(['36:invalid', '48:invalid'])
  })

  it('asks for a due date only while an amount is due', () => {
    const due = (amountDue: number | null) => levels(changed((i) => Object.assign(i.header, { dueDate: null, amountDue })))
    expect(due(0)).toEqual([])
    expect(due(0.01)).toEqual(['6:missing'])
    expect(due(null)).toEqual(['6:missing', '34:missing'])
    expect(levels(changed((i) => Object.assign(i.header, { dueDate: '2020-01-01', amountDue: 0 })))).toEqual(['6:invalid'])
  })

  it('leaves the electronic address of a buyer abroad to the provider', () => {
    const edit = (buyerCountry: string | null) => changed((i) => Object.assign(i.header, { buyerCountry, buyerEAddress: null }))
    expect(levels(edit('SA'))).toEqual([])
    expect(edit('SA').setupFields).toContain(22)
    expect(levels(edit('AE'))).toEqual(['22:missing'])
    expect(levels(edit(null))).toEqual(['22:missing', '29:missing'])
  })

  it.each(['299999000100003', '199999000100004', '19999900010003', '1999990001000003', '19999900010O003'])('rejects the TRN %s', (trn) => {
    expect(isTrn(trn)).toBe(false)
    expect(levels(changed((i) => { i.header.sellerTaxId = trn }))).toEqual(['15:invalid'])
  })
  it('accepts a TRN printed with spaces or dashes', () => {
    expect([isTrn('199 9990 0010 0003'), isTrn('199-999000100003'), isTrn(null), isTrn('')]).toEqual([true, true, false, false])
  })

  it.each(['Dubai', 'DXB', 'Ras Al-Khaimah', 'RAS AL KHAIMAH', 'Umm Al Quwain', 'Al Fujairah', 'Emirate of Sharjah', 'أبو ظبي', 'إمارة دبي', 'رأس الخيمة'])('accepts the emirate %s', (name) => {
    expect(levels(changed((i) => { i.header.sellerSubdivision = name; i.header.buyerSubdivision = name }))).toEqual([])
  })
  it('rejects other places in the UAE, but not regions abroad', () => {
    expect(levels(changed((i) => { i.header.sellerSubdivision = 'Deira'; i.header.buyerSubdivision = 'Riyadh' }))).toEqual(['19:invalid', '28:invalid'])
    expect(levels(changed((i) => Object.assign(i.header, { buyerCountry: 'SA', buyerSubdivision: 'Riyadh Province' })))).toEqual([])
  })

  it('needs an exchange rate only when the currency is not AED', () => {
    const usd = (exchangeRate: number | null, currency = 'USD') => {
      const inv = answerInvoices.find((a) => a.id === '12')!
      return levels(checkInvoice({ ...inv, header: { ...inv.header, currency, exchangeRate } }))
    }
    expect(usd(3.6725)).toEqual([])
    expect(usd(null)).toEqual(['52:missing'])
    expect(usd(0)).toEqual(['52:invalid'])
    expect(usd(4)).toEqual(['48:invalid', '49:invalid']) // AED amounts do not match this rate
    expect(levels(changed((i) => { i.header.exchangeRate = null }))).toEqual([])
  })
  it('lists a missing licence authority as set-up, never as a gap', () => {
    const setup = (sellerAuthority: string | null, sellerRegType: string | null = 'TL') => {
      const r = changed((i) => Object.assign(i.header, { sellerAuthority, sellerRegType }))
      expect(r.findings.some((f) => f.no === 53)).toBe(false)
      return r.setupFields.includes(53)
    }
    expect([setup(null), setup('Dubai Economy and Tourism'), setup(null, 'EID')]).toEqual([true, false, false])
  })

  it('needs line amounts to match exactly after rounding', () => {
    const line = (quantity: number, netPrice: number, netAmount: number) =>
      levels(changed((i) => {
        i.header.currency = 'USD' // leaves the AED checks out
        i.lines = [{ ...i.lines[0]!, quantity, netPrice, grossPrice: netPrice, baseQuantity: 1, netAmount }]
      })).filter((x) => x.startsWith('42'))
    expect(line(3, 0.335, 1.01)).toEqual([]) // 1.005 rounds up
    expect(line(3, 33.33, 99.99)).toEqual([])
    expect(line(3, 33.33, 100)).toEqual(['42:invalid'])
    expect(line(1, 100, 100.01)).toEqual(['42:invalid'])
  })

  it('scores only checked fields and never rounds a gap up to 100', () => {
    expect(changed(() => {}).score).toBe(100)
    expect(changed((i) => { i.header.buyerCity = null }).score).toBe(97) // 42 of 43
    expect(changed((i) => { i.docType = 'other' }).score).toBeNull()
  })
})

describe('customer matching', () => {
  const seller = { sellerTaxId: '199999000100003' }
  it('never matches on name alone, but suggests candidates', () => {
    expect(matchCustomer({ ...seller, buyerName: 'Blue Dune Interiors', buyerTaxId: null }, customers))
      .toMatchObject({ status: 'review', candidates: ['C06'] })
  })
  it('lists every customer that shares a TRN', () => {
    expect(matchCustomer({ ...seller, buyerName: 'Falcon Logistics FZE', buyerTaxId: '199999001300003' }, customers))
      .toMatchObject({ status: 'review', candidates: ['C04', 'C05'] })
  })
  it('rejects the seller TRN in the buyer box', () => {
    expect(matchCustomer({ ...seller, buyerName: 'Gulf Palm Trading', buyerTaxId: seller.sellerTaxId }, customers).status).toBe('review')
  })
})

describe('chase list', () => {
  const rows = answerInvoices.map((invoice) => ({
    invoice, check: checkInvoice(invoice), match: matchCustomer(invoice.header, customers),
  }))
  const list = chaseList(rows)

  it('combines the same gap across invoices', () => {
    // Seller licence number is missing on the seven simple-template invoices.
    const item = list.find((i) => i.who === 'firm' && i.no === 13)!
    expect(item.invoiceIds).toEqual(['03', '06', '10', '11', '13', '14', '17'])
    expect(item.total).toBeCloseTo(262.5 + 945 + 126 + 210 + 422.1 + 690 + 472.5)
  })
  it('adds up only the chosen currency, without converting', () => {
    const aed = rows.find((r) => r.invoice.id === '03')!
    const usd = structuredClone(aed)
    usd.invoice.header.currency = 'USD'
    usd.invoice.header.totalGross = 1000
    const total = (currency: string, of = [aed, usd]) => chaseList(of, 'money', currency).find((i) => i.no === 13)!.total
    expect(total('AED')).toBeCloseTo(262.5)
    expect(total('USD')).toBe(1000)
    expect(total('AED', [usd])).toBeNull()
  })
  it('gives no value, not zero, when the invoice total is not printed', () => {
    const row = structuredClone(rows.find((r) => r.invoice.id === '03')!)
    row.invoice.header.totalGross = null
    expect(chaseList([row]).every((i) => i.total === null)).toBe(true)
  })
  it.each<TieBreak>(['money', 'count'])('is sorted by chasePriority, highest first: %s', (tieBreak) => {
    const scores = chaseList(rows, tieBreak).map((i) => chasePriority(i, tieBreak))
    expect(scores.every(Number.isFinite)).toBe(true)
    expect(scores).toEqual([...scores].sort((a, b) => b - a))
  })

  const item = (over: Partial<ChaseItem>): ChaseItem =>
    ({ who: 'firm', no: 1, field: 'x', owner: 'firm', level: 'missing', invoiceIds: ['a'], total: 0, ...over })
  const many = (n: number) => Array.from({ length: n }, (_, i) => String(i))
  const oneBig = item({ total: 50_000 })
  const tenSmall = item({ invoiceIds: many(10), total: 2_000 })

  it('puts one big invoice first by money, and ten small ones first by count', () => {
    expect(chasePriority(oneBig, 'money')).toBeGreaterThan(chasePriority(tenSmall, 'money'))
    expect(chasePriority(tenSmall, 'count')).toBeGreaterThan(chasePriority(oneBig, 'count'))
  })
  it('still separates large values and large counts', () => {
    expect(chasePriority(oneBig)).toBeGreaterThan(chasePriority(item({ total: 10_000 })))
    expect(chasePriority(item({ invoiceIds: many(7) }), 'count')).toBeGreaterThan(chasePriority(item({ invoiceIds: many(5) }), 'count'))
  })
  it.each<TieBreak>(['money', 'count'])('keeps customer first, then wrong before missing: %s', (tieBreak) => {
    const huge = { invoiceIds: many(1000), total: 10_000_000 }
    const score = (over: Partial<ChaseItem>) => chasePriority(item(over), tieBreak)
    expect(score({ owner: 'customer' })).toBeGreaterThan(score({ level: 'invalid', ...huge }))
    expect(score({ level: 'invalid' })).toBeGreaterThan(score({ level: 'missing', ...huge }))
  })
})
