import { CONDITIONAL_FIELDS, EXCHANGE_RATE, FIELDS, LICENCE_AUTHORITY, type Field, type Invoice } from './fields'
import { digits, isTrn } from './match'

export type Level = 'missing' | 'invalid' | 'review'
export interface Finding {
  no: number // number in the official field list
  field: string
  owner: 'customer' | 'firm'
  level: Level
  message: string
  row?: number // index of the invoice line or VAT row, when one row is at fault
}
export interface CheckResult {
  invoiceId: string
  status: 'ready' | 'gaps' | 'review'
  checked: number // how many fields were checked; 0 when not checked
  score: number | null // percent of checked fields with no gap; null when not checked
  reviewReason: string | null
  findings: Finding[]
  setupFields: number[] // to confirm with the provider, not scored
}

const UAE_VAT_RATES = [0, 5]
const REG_TYPES = ['TL', 'EID', 'PAS', 'CD'] // official list, field 14
const NO_RATE_CATEGORIES = ['E', 'O'] // exempt and out of scope: the rate may not apply
const NO_VAT_CATEGORIES = ['E', 'O', 'Z', 'AE'] // AE is reverse charge: the buyer accounts for the VAT

// PINT AE rule IBR-128-AE. The provider sends a code such as DXB; invoices print the name.
const EMIRATES = new Set([
  'abudhabi', 'dubai', 'sharjah', 'ajman', 'ummalquwain', 'rasalkhaimah', 'fujairah',
  'auh', 'dxb', 'shj', 'ajm', 'uaq', 'rak', 'fuj',
  'ابوظبي', 'دبي', 'الشارقة', 'عجمان', 'امالقيوين', 'راسالخيمة', 'الفجيرة',
])
const isEmirate = (s: string) => {
  const name = s.toLowerCase().replace(/[أإآ]/g, 'ا').replace(/^\s*(emirate of|امارة)\s+/, '').replace(/[^\p{L}]/gu, '')
  return EMIRATES.has(name) || EMIRATES.has(name.replace(/^al/, ''))
}

const blank = (v: unknown) => v === null || v === undefined || (typeof v === 'string' && v.trim() === '')
// Compare in whole fils, allowing 0.02 for rounding.
const differs = (a: number, b: number) => Math.abs(Math.round(a * 100) - Math.round(b * 100)) > 2
// Whole fils. toFixed first, so that 1.005 rounds up as it does on paper.
const fils = (v: number) => Math.round(Number((v * 100).toFixed(6)))
/** An amount as text, such as 1,250.5. */
const amount = (v: number) => v.toLocaleString('en', { maximumFractionDigits: 2 })
const sum = (values: (number | null)[]) =>
  values.length > 0 && values.every((v) => v !== null) ? values.reduce<number>((t, v) => t + v!, 0) : null

export function isDate(s: string) {
  const d = new Date(`${s}T00:00:00Z`)
  return /^\d{4}-\d{2}-\d{2}$/.test(s) && !Number.isNaN(d.getTime()) && d.toISOString().startsWith(s)
}

function isMissing(f: Field, inv: Invoice): boolean {
  if (f.owner === 'setup') return false
  if (f.section === 'header') return blank(inv.header[f.key])
  const noRate = (r: { category: string | null }) => f.key === 'rate' && NO_RATE_CATEGORIES.includes(r.category ?? '')
  if (f.section === 'tax') return inv.tax.length === 0 || inv.tax.some((r) => blank(r[f.key]) && !noRate(r))
  return inv.lines.length === 0 || inv.lines.some((r) => blank(r[f.key]) && !noRate(r))
}

/** Guidelines V2.1, 18.3.1: only exempt or out-of-scope supplies make it a commercial invoice (type 480). */
function isCommercial(inv: Invoice): boolean {
  const outside = (category: string | null) => NO_RATE_CATEGORIES.includes(category ?? '')
  return inv.tax.length > 0 && inv.tax.every((t) => outside(t.category) && !t.tax) &&
    inv.lines.every((l) => l.category === null || outside(l.category)) && !inv.header.totalTax
}

/** Percent of checked fields with no gap, rounded down so that 100 always means no gap. */
export const scoreOf = (checked: number, gaps: number) => Math.floor(((checked - gaps) / checked) * 100)

export function checkInvoice(inv: Invoice): CheckResult {
  const setupFields = FIELDS.filter((f) => f.owner === 'setup').map((f) => f.no)
  const notChecked = (reviewReason: string): CheckResult =>
    ({ invoiceId: inv.id, status: 'review', checked: 0, score: null, findings: [], setupFields, reviewReason })
  if (inv.docType !== 'tax_invoice') return notChecked('Not clearly a tax invoice. Only the tax invoice field list is checked.')
  if (isCommercial(inv)) {
    return notChecked('Only exempt or out-of-scope items, so it is a commercial invoice in e-invoicing. That field list is not checked here.')
  }

  const h = inv.header
  const buyerAbroad = !blank(h.buyerCountry) && h.buyerCountry !== 'AE'
  const notNeeded = new Set<number>()
  // The official list asks for a buyer TRN only for tax-registered buyers in the UAE. A buyer abroad
  // who is not on Peppol gets a fixed electronic address from the provider (Guidelines 18.3.3).
  if (buyerAbroad) notNeeded.add(24).add(22)
  if (buyerAbroad && blank(h.buyerEAddress)) setupFields.push(22)
  // PINT AE rule IBR-127-AE: a due date is needed only while an amount is due.
  if (blank(h.dueDate) && h.amountDue !== null && h.amountDue <= 0) notNeeded.add(6)
  const foreign = !blank(h.currency) && h.currency!.toUpperCase() !== 'AED'
  if (!foreign) notNeeded.add(EXCHANGE_RATE)
  // The seller's own licence authority is always the same, so it is set once with the provider.
  notNeeded.add(LICENCE_AUTHORITY)
  if (h.sellerRegType === 'TL' && blank(h.sellerAuthority)) setupFields.push(LICENCE_AUTHORITY)
  const applicable = [...FIELDS, ...CONDITIONAL_FIELDS].filter((f) => f.owner !== 'setup' && !notNeeded.has(f.no))

  const found = new Map<number, Finding>()
  // One finding per field: the first problem recorded wins.
  const add = (no: number, level: Level, message: string, row?: number) => {
    const f = applicable.find((x) => x.no === no)
    if (f && f.owner !== 'setup' && !found.has(no)) found.set(no, { no, field: f.name, owner: f.owner, level, message, ...(row !== undefined && { row }) })
  }

  for (const f of applicable) {
    if (isMissing(f, inv)) {
      add(f.no, 'missing', f.no === 24
        ? 'No buyer TRN. Ask for it, or for confirmation that the buyer is not registered.'
        : `${f.name} is missing.`)
    }
  }

  // Formats
  if (h.invoiceDate && !isDate(h.invoiceDate)) add(2, 'invalid', 'Invoice date is not a real date.')
  if (h.dueDate && !isDate(h.dueDate)) add(6, 'invalid', 'Due date is not a real date.')
  if (h.dueDate && h.invoiceDate && h.dueDate < h.invoiceDate) add(6, 'invalid', 'Due date is before the invoice date.')
  if (h.currency && !/^[A-Z]{3}$/.test(h.currency)) add(4, 'invalid', 'Currency must be a three-letter code.')
  if (foreign && h.exchangeRate !== null && h.exchangeRate <= 0) add(EXCHANGE_RATE, 'invalid', 'The exchange rate must be more than zero.')
  if (h.sellerRegType && !REG_TYPES.includes(h.sellerRegType)) add(14, 'invalid', `Type must be one of ${REG_TYPES.join(', ')}.`)
  if (h.sellerCountry && !/^[A-Z]{2}$/.test(h.sellerCountry)) add(20, 'invalid', 'Country must be a two-letter code.')
  if (h.buyerCountry && !/^[A-Z]{2}$/.test(h.buyerCountry)) add(29, 'invalid', 'Country must be a two-letter code.')

  if (h.sellerCountry === 'AE' && !blank(h.sellerSubdivision) && !isEmirate(h.sellerSubdivision!)) add(19, 'invalid', 'Not one of the seven emirates.')
  if (h.buyerCountry === 'AE' && !blank(h.buyerSubdivision) && !isEmirate(h.buyerSubdivision!)) add(28, 'invalid', 'Not one of the seven emirates.')

  // Tax numbers. A mismatch between TIN and TRN is a question, not an error: the TIN comes from
  // the Corporate Tax TRN, which can differ from the VAT TRN printed by a Tax Group member.
  const taxIds = (idNo: number, id: string | null, addressNo: number, address: string | null) => {
    const trnOk = isTrn(id)
    const tinOk = address !== null && /^\d{10}$/.test(digits(address))
    if (id && !trnOk) add(idNo, 'invalid', 'A TRN has 15 digits, starts with 1 and ends with 03.')
    if (address && !tinOk) add(addressNo, 'invalid', 'The electronic address is the 10-digit TIN.')
    if (trnOk && tinOk && !digits(id).startsWith(digits(address))) {
      add(addressNo, 'review', 'TIN does not match the start of the TRN. Confirm whether a Tax Group applies.')
    }
  }
  taxIds(15, h.sellerTaxId, 11, h.sellerEAddress)
  if (!buyerAbroad) taxIds(24, h.buyerTaxId, 22, h.buyerEAddress)

  /** VAT expected on an amount. Reverse charge can print a rate, but charges no VAT. */
  const vatOn = (amount: number, r: { category: string | null; rate: number | null }) =>
    NO_VAT_CATEGORIES.includes(r.category ?? '') ? 0 : r.rate === null ? null : (amount * r.rate) / 100

  // Lines
  inv.lines.forEach((l, i) => {
    const at = `Line ${i + 1}: `
    if (l.quantity !== null && l.netPrice !== null && l.netAmount !== null &&
      // PINT AE rule IBR-147-AE: exact after rounding to 2 decimals, with no tolerance.
      fils((l.quantity * l.netPrice) / (l.baseQuantity || 1)) !== fils(l.netAmount)) {
      add(42, 'invalid', `${at}quantity times price does not equal the line amount.`, i)
    }
    if (l.grossPrice !== null && l.netPrice !== null && l.grossPrice < l.netPrice) add(44, 'invalid', `${at}price before discount is below the net price.`, i)
    if (l.rate !== null && !UAE_VAT_RATES.includes(l.rate)) add(47, 'invalid', `${at}VAT rate ${l.rate}% is not a UAE rate.`, i)
    // Without an exchange rate, AED amounts on an invoice in another currency cannot be checked.
    const toAed = h.currency === 'AED' ? 1 : foreign && h.exchangeRate ? h.exchangeRate : null
    if (toAed !== null && l.netAmount !== null && l.vatAed !== null) {
      const netAed = l.netAmount * toAed
      const vat = vatOn(netAed, l)
      if (vat !== null && differs(vat, l.vatAed)) {
        add(48, 'invalid', vat === 0 ? `${at}no VAT can be charged on this item.` : `${at}VAT does not equal amount times rate.`, i)
      }
      if (l.totalAed !== null && differs(netAed + l.vatAed, l.totalAed)) add(49, 'invalid', `${at}total does not equal amount plus VAT.`, i)
    }
  })

  // Tax breakdown
  inv.tax.forEach((t, i) => {
    if (t.rate !== null && !UAE_VAT_RATES.includes(t.rate)) add(38, 'invalid', `VAT rate ${t.rate}% is not a UAE rate.`, i)
    if (t.category === 'S' && t.rate === 0) add(38, 'invalid', 'Standard-rated supplies cannot have a 0% rate.', i)
    const vat = t.taxable === null ? null : vatOn(t.taxable, t)
    if (vat !== null && t.tax !== null && differs(vat, t.tax)) {
      add(36, 'invalid', vat === 0 ? 'No VAT can be charged in this category.' : 'Tax does not equal taxable amount times rate.', i)
    }
  })

  // Totals
  const lineSum = sum(inv.lines.map((l) => l.netAmount))
  const taxSum = sum(inv.tax.map((t) => t.tax))
  const taxableSum = sum(inv.tax.map((t) => t.taxable))
  if (lineSum !== null && h.sumLines !== null && differs(lineSum, h.sumLines)) add(30, 'invalid', 'Does not equal the sum of the lines.')
  const linesBeforeDiscount = h.sumLines ?? lineSum
  if (linesBeforeDiscount !== null && h.totalNet !== null && differs(linesBeforeDiscount, h.totalNet)) {
    const gap = h.totalNet - linesBeforeDiscount
    add(31, 'review', `The sum of lines is ${amount(linesBeforeDiscount)}, so this total is ${amount(Math.abs(gap))} ${gap < 0 ? 'lower' : 'higher'}. Confirm whether a ${gap < 0 ? 'discount' : 'charge'} applies to the whole invoice.`)
  }
  if (taxableSum !== null && h.totalNet !== null && differs(taxableSum, h.totalNet)) add(35, 'invalid', 'Taxable amounts do not add up to the total without tax.')
  if (taxSum !== null && h.totalTax !== null && differs(taxSum, h.totalTax)) add(32, 'invalid', 'Does not equal the tax breakdown.')
  if (h.totalNet !== null && h.totalTax !== null && h.totalGross !== null && differs(h.totalNet + h.totalTax, h.totalGross)) {
    add(33, 'invalid', 'Does not equal total without tax plus tax.')
  }
  if (h.amountDue !== null && h.totalGross !== null && h.amountDue > h.totalGross && differs(h.amountDue, h.totalGross)) {
    add(34, 'invalid', 'Amount due is more than the invoice total.')
  }

  const findings = [...found.values()].sort((a, b) => a.no - b.no)
  const gaps = findings.filter((f) => f.level !== 'review').length
  const review = findings.some((f) => f.level === 'review')
  return {
    invoiceId: inv.id,
    status: review ? 'review' : gaps > 0 ? 'gaps' : 'ready',
    checked: applicable.length,
    score: scoreOf(applicable.length, gaps),
    reviewReason: review ? 'Some values need a person to confirm them.' : null,
    findings,
    setupFields,
  }
}

/** Groups of invoice ids that share an invoice number (field 1 must be unique). */
export function duplicateNumbers(invoices: Invoice[]): string[][] {
  const groups = new Map<string, string[]>()
  for (const inv of invoices) {
    const key = inv.header.invoiceNumber?.trim().toUpperCase()
    if (key) groups.set(key, [...(groups.get(key) ?? []), inv.id])
  }
  return [...groups.values()].filter((ids) => ids.length > 1)
}
