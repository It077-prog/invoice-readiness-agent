// Fixed rules around the AI: the title rule runs before the call, the others after it.
import type { Invoice, Line, TaxRow } from '../src/fields.js'

const TAX_TITLE = /(?<!not an? )tax\s+invoice|فاتورة\s+ضريبية/i
// Only as a title: "Purchase order: PO-55" on a real tax invoice is a reference, not a title.
const OTHER_TITLE = new RegExp(
  '^(?:tax\\s+)?(?:pro[\\s-]?forma(?:\\s+invoice)?|quotation|purchase\\s+order|delivery\\s+note|(?:credit|debit)\\s+note|statement\\s+of\\s+account' +
  '|فاتورة\\s+(?:مبدئية|أولية)|عرض\\s+سعر|أمر\\s+شراء|إشعار\\s+(?:دائن|مدين)|سند\\s+تسليم|كشف\\s+حساب)\\s*(?:$|[-–/(])(?!.*\\d)', 'i')

// Printed above the words "tax invoice", these are the title even with a number after them.
const TITLE_ABOVE = /^(?:tax\s+)?(?:(?:credit|debit)\s+note|pro[\s-]?forma|quote|receipt)\b/i
// The words "tax invoice" are there, but not for a valid one, or for two documents at once.
const NOT_FINAL = /^(?:pro[\s-]?forma|draft|cancell?ed|void)\s+tax\s+invoice|tax\s+invoice\s*\/\s*(?:tax\s+)?(?:credit|debit)\s+note/i

/** Why the text is not clearly a tax invoice, or null when its title says it is one. */
export function titleProblem(text: string): string | null {
  const parts = text.split(/[\n|;]|\s{3,}/).map((p) => p.trim())
  const firstTax = parts.findIndex((p) => TAX_TITLE.test(p))
  const other = parts.find((p, i) => OTHER_TITLE.test(p) || NOT_FINAL.test(p) || (i < firstTax && TITLE_ABOVE.test(p)))
  if (other) return `The title says "${other.slice(0, 60)}", so this is not a tax invoice.`
  return TAX_TITLE.test(text) ? null : 'No "Tax Invoice" title was found.'
}

function printedNumbers(text: string): number[] {
  const latin = text
    .replace(/[٠-٩]/g, (d) => String(d.charCodeAt(0) - 0x0660))
    .replace(/٬/g, ',').replace(/٫/g, '.')
  // Percentages are rates, not amounts.
  return [...latin.matchAll(/\d[\d,]*(?:\.\d+)?(?![\d.]*\s*%)/g)].map((m) => Number(m[0].replaceAll(',', '')))
}

/**
 * Clear amounts the AI copied from a total or worked out itself. An amount can fill only as many
 * fields as the number of times it is printed. The fields most often invented give way first.
 */
export function clearUnprinted(invoice: Invoice, text: string): Invoice {
  const inv = structuredClone(invoice)
  const h = inv.header
  const printed = printedNumbers(text)
  const times = (n: number) => printed.filter((p) => p === n).length
  // If the total cannot be found, the number style is unknown, so nothing can be judged.
  if (h.totalGross === null || times(h.totalGross) === 0) return inv

  const claims = (n: number) => [
    h.sumLines, h.totalNet, h.totalTax, h.totalGross, h.amountDue,
    ...inv.tax.flatMap((t) => [t.taxable, t.tax]),
    ...inv.lines.flatMap((l) => [l.grossPrice, l.netPrice, l.netAmount, l.vatAed, l.totalAed]),
  ].filter((v) => v === n).length
  const tooMany = (n: number | null) => n !== null && claims(n) > times(n)

  for (const l of inv.lines) {
    for (const key of ['totalAed', 'vatAed'] satisfies (keyof Line)[]) if (tooMany(l[key])) l[key] = null
  }
  for (const t of inv.tax) if (tooMany(t.taxable)) t.taxable = null satisfies TaxRow['taxable']
  return inv
}

/** Is this line number printed just before the item, on the same line or alone on the line above? */
function lineIdPrinted(lineId: string, item: string, text: string): boolean {
  const rows = text.split('\n').filter((r) => r.trim() !== '')
  const numbers = (s: string): string[] => s.match(/\d+(?:[.,]\d+)*/g) ?? []
  return rows.some((row, i) => {
    const at = row.indexOf(item)
    if (at < 0) return false
    const above = numbers(rows[i - 1] ?? '')
    return numbers(row.slice(0, at)).includes(lineId) || (above.length === 1 && above[0] === lineId)
  })
}

/** Clear line numbers the AI counted itself. */
export function clearCountedLines(invoice: Invoice, text: string): Invoice {
  const inv = structuredClone(invoice)
  for (const l of inv.lines) {
    // Without the item in the text there is nothing to judge by.
    if (l.lineId === null || l.itemName === null || !text.includes(l.itemName)) continue
    if (!lineIdPrinted(l.lineId, l.itemName, text)) l.lineId = null
  }
  return inv
}

/** An exempt (E) or out-of-scope (O) row has no rate unless "0%" is printed. */
export function clearExemptRate(invoice: Invoice, text: string): Invoice {
  const inv = structuredClone(invoice)
  if (/(?<![\d.])0(?:\.0+)?\s*%/.test(text)) return inv
  for (const t of inv.tax) if (t.rate === 0 && (t.category === 'E' || t.category === 'O')) t.rate = null
  return inv
}

const escape = (s: string) => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')
const TRN_LABEL = '(?:\\bTRN\\b|tax\\s+registration\\s+(?:number|no)|رقم\\s+التسجيل\\s+الضريبي)'

/** Printed as a TRN: 15 digits, or right after a TRN label, which also finds misprinted ones. */
const isPrintedTrn = (v: string | null, text: string): v is string =>
  v !== null && (/^\d{15}$/.test(v) || (/^\d[\d\s-]{8,}$/.test(v) && new RegExp(`${TRN_LABEL}[^\\d\\n]{0,40}${escape(v)}(?!\\d)`, 'i').test(text)))

/** Move a TRN out of the licence or TIN field, or clear it there if it is a copy. */
export function placeTrn(invoice: Invoice, text: string): Invoice {
  const inv = structuredClone(invoice)
  const h = inv.header
  const move = (from: 'sellerRegId' | 'sellerEAddress' | 'buyerEAddress', to: 'sellerTaxId' | 'buyerTaxId') => {
    const trn = h[from]
    if (!isPrintedTrn(trn, text) || (h[to] !== null && h[to] !== trn)) return
    h[from] = null
    // The other party's TRN does not belong here at all.
    if (trn !== h[to === 'sellerTaxId' ? 'buyerTaxId' : 'sellerTaxId']) h[to] = trn
  }
  move('sellerRegId', 'sellerTaxId')
  move('sellerEAddress', 'sellerTaxId')
  move('buyerEAddress', 'buyerTaxId')
  return inv
}

/** Printed dates are day first. Turn a date round when the text shows only the other order. */
export function fixDayFirst(invoice: Invoice, text: string): Invoice {
  const inv = structuredClone(invoice)
  const latin = text.replace(/[٠-٩]/g, (d) => String(d.charCodeAt(0) - 0x0660))
  for (const key of ['invoiceDate', 'dueDate'] as const) {
    const iso = inv.header[key]
    const [, y, m, d] = iso?.match(/^\d\d(\d\d)-(\d\d)-(\d\d)$/) ?? []
    if (!iso || !y || !m || !d || Number(d) > 12 || latin.includes(iso)) continue
    const printed = (day: string, month: string) =>
      new RegExp(`(?<![\\d/.-])0?${Number(day)}([/.-])0?${Number(month)}\\1(?:20)?${y}(?!\\d)`).test(latin)
    if (!printed(d, m) && printed(m, d)) inv.header[key] = `${iso.slice(0, 4)}-${d}-${m}`
  }
  return inv
}

const COUNTRY_NAMES = ['en', 'ar'].map((language) => new Intl.DisplayNames([language], { type: 'region' }))
const SHORT_NAMES: Record<string, string[]> = { AE: ['UAE', 'U.A.E.', 'الإمارات'], GB: ['UK', 'U.K.'], US: ['USA', 'U.S.A.'] }
function countryNames(code: string | null): string[] {
  if (!code || !/^[A-Z]{2}$/.test(code)) return []
  return [code, ...COUNTRY_NAMES.map((names) => names.of(code) ?? code), ...(SHORT_NAMES[code] ?? [])]
}

/** The city and country have their own fields, so take ", city" or ", city, country" off the end of the street address. */
export function trimCity(invoice: Invoice): Invoice {
  const inv = structuredClone(invoice)
  const h = inv.header
  const trim = (address: string | null, city: string | null, country: string | null) => {
    if (!address || !city?.trim()) return address
    const names = countryNames(country).map(escape).join('|')
    const ending = names && `(?:\\s*[,،]\\s*(?:${names}))?`
    return address.replace(new RegExp(`(?<=\\S)\\s*[,،]\\s*${escape(city.trim())}${ending}\\s*$`, 'i'), '')
  }
  h.sellerAddress = trim(h.sellerAddress, h.sellerCity, h.sellerCountry)
  h.buyerAddress = trim(h.buyerAddress, h.buyerCity, h.buyerCountry)
  return inv
}

/** The AI may know a usual exchange rate. Keep it only when it is printed. */
export function clearUnprintedRate(invoice: Invoice, text: string): Invoice {
  const inv = structuredClone(invoice)
  const rate = inv.header.exchangeRate
  if (rate !== null && !printedNumbers(text).includes(rate)) inv.header.exchangeRate = null
  return inv
}

const TIN_LABEL = '(?:\\bTIN\\b|tax\\s+identification\\s+(?:number|no)|رقم\\s+التعريف\\s+الضريبي)'
// Only label parts and punctuation may stand between the label and the number, never another label.
const PRINTED_TIN = new RegExp(`${TIN_LABEL}(?:[^\\S\\n]|[/():.#-]|${TIN_LABEL})*(\\d{10})(?!\\d)`, 'gi')

/**
 * Fill an electronic address the AI skipped, when a 10-digit TIN is printed under that party's name.
 * Does nothing when it is unclear whose TIN it is.
 */
export function fillPrintedTin(invoice: Invoice, text: string): Invoice {
  const inv = structuredClone(invoice)
  const h = inv.header
  const seller = h.sellerName?.trim()
  const buyer = h.buyerName?.trim()
  if (!seller || !buyer || seller.includes(buyer) || buyer.includes(seller)) return inv
  // Names side by side mean two columns, so the order of the text does not show the owner.
  if (text.split('\n').some((row) => row.includes(seller) && row.includes(buyer))) return inv

  const found = { seller: new Set<string>(), buyer: new Set<string>() }
  for (const m of text.matchAll(PRINTED_TIN)) {
    const before = text.slice(0, m.index)
    const [s, b] = [before.lastIndexOf(seller), before.lastIndexOf(buyer)]
    if (s !== b) found[s > b ? 'seller' : 'buyer'].add(m[1]!)
  }
  const only = (tins: Set<string>, otherAddress: string | null, otherTrn: string | null) => {
    const [tin] = tins
    // A TIN is the first 10 digits of its owner's TRN.
    return tins.size !== 1 || !tin || tin === otherAddress || otherTrn?.startsWith(tin) ? null : tin
  }
  const sellerTin = only(found.seller, h.buyerEAddress, h.buyerTaxId)
  const buyerTin = only(found.buyer, h.sellerEAddress, h.sellerTaxId)
  if (sellerTin !== null && sellerTin === buyerTin) return inv
  h.sellerEAddress ??= sellerTin
  h.buyerEAddress ??= buyerTin
  return inv
}

const LINE_RATE_LABEL = /(?:vat|tax)\s*(?:rate|%)|نسبة\s+الضريبة/i

/** Clear a line's VAT rate the AI copied from the VAT summary. A rate column or a rate beside the item keeps it. */
export function clearCopiedLineRate(invoice: Invoice, text: string): Invoice {
  const inv = structuredClone(invoice)
  if (LINE_RATE_LABEL.test(text)) return inv
  const rows = text.split('\n')
  const isItemRow = (row: string) => inv.lines.some((l) => l.itemName && row.includes(l.itemName))
  const percent = (row: string, rate: number) => [...row.matchAll(/(\d+(?:\.\d+)?)\s*%/g)].some((m) => Number(m[1]) === rate)

  const beside = (l: Line, rate: number) => rows.some((row) => {
    if (!row.includes(l.itemName!)) return false
    // Numbers on the row that already fill another field of this line do not count as a rate.
    const used = [l.quantity, l.grossPrice, l.netPrice, l.baseQuantity, l.netAmount, l.vatAed, l.totalAed].filter((v) => v === rate).length
    const free = printedNumbers(row.replace(l.itemName!, ' ')).filter((n) => n === rate).length > used
    return percent(row, rate) || free
  })
  // Rows between two items belong to the first one. After the last item the summary starts, so nothing there counts.
  const below = (l: Line, rate: number) => rows.some((row, i) => {
    if (!row.includes(l.itemName!)) return false
    const next = rows.findIndex((r, j) => j > i && isItemRow(r))
    return next > 0 && rows.slice(i + 1, next).some((r) => percent(r, rate))
  })
  const judged = inv.lines.filter((l) => l.rate !== null && l.itemName && text.includes(l.itemName))
  if (judged.some((l) => below(l, l.rate!))) return inv
  for (const l of judged) if (!beside(l, l.rate!)) l.rate = null
  return inv
}

const GUARDS = [clearUnprinted, clearCountedLines, clearExemptRate, placeTrn, fixDayFirst, trimCity, clearUnprintedRate, fillPrintedTin, clearCopiedLineRate]
export const applyGuards = (invoice: Invoice, text: string): Invoice =>
  GUARDS.reduce((inv, guard) => guard(inv, text), invoice)
