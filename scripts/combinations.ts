// Made-up test invoices that mix every kind of variation below.
// All combinations would be hundreds of thousands of invoices, so this uses the usual shortcut:
// every option appears together with every option of every other kind at least once (all pairs).
// The answer is decided first and the text is printed from it, so no rule or model makes the answers.
import type { Invoice, Line, TaxRow } from '../src/fields.js'

export const KINDS = {
  layout: ['pipes', 'columns', 'stacked', 'compact'],
  detail: ['full', 'basic'], // basic: no line numbers, units, VAT codes or AED columns
  language: ['english', 'bilingual', 'arabic'],
  date: ['2026-11-05', '05/11/2026', '5 Nov 2026', '05.11.26'],
  currency: ['AED', 'USD'],
  payment: ['transfer', 'cash', 'cheque', 'card', 'not printed'],
  buyer: ['uae with trn', 'uae without trn', 'abroad'],
  places: ['labelled', 'unlabelled'],
  vat: ['5%', '0%', 'mixed', 'exempt'],
  lines: ['1', '2', '5'],
  discount: ['none', 'line', 'invoice'],
  sellerIds: ['printed', 'not printed'],
  numbers: ['1,234.50', '1234.50'],
  problem: ['none', 'no number', 'no due date', 'wrong total', 'short seller trn'],
} as const

type Kind = keyof typeof KINDS
export type Options = { [K in Kind]: (typeof KINDS)[K][number] }
export interface Combination { options: Partial<Options> & { document: string; rate?: string; authority?: string }; text: string; answer: Invoice }

const kinds = Object.keys(KINDS) as Kind[]
const pairKey = (a: Kind, x: string, b: Kind, y: string) => `${a}=${x}&${b}=${y}`
// One line cannot carry two VAT rates.
const impossible = (o: Partial<Record<Kind, string>>) => o.lines === '1' && o.vat === 'mixed'

export function neededPairs(): Set<string> {
  const pairs = new Set<string>()
  kinds.forEach((a, i) => kinds.slice(i + 1).forEach((b) => {
    for (const x of KINDS[a]) for (const y of KINDS[b]) {
      if (!impossible({ [a]: x, [b]: y })) pairs.add(pairKey(a, x, b, y))
    }
  }))
  return pairs
}

export function pairsOf(o: Partial<Record<Kind, string>>): string[] {
  return kinds.flatMap((a, i) => kinds.slice(i + 1).flatMap((b) =>
    o[a] !== undefined && o[b] !== undefined ? [pairKey(a, o[a], b, o[b])] : []))
}

/** Repeatable random numbers, so every run tests the same invoices. */
function seeded(seed: number) {
  return () => {
    seed = (seed * 1664525 + 1013904223) % 4294967296
    return seed / 4294967296
  }
}

/** Build rows one at a time, keeping the best of many random tries that each start from an uncovered pair. */
function allPairs(seed: number): Options[] {
  const random = seeded(seed)
  const left = neededPairs()
  const rows: Options[] = []
  while (left.size > 0) {
    let best: Partial<Record<Kind, string>> = {}
    let bestNew = -1
    for (let t = 0; t < 60; t++) {
      const start = [...left][Math.floor(random() * left.size)]!
      const row: Partial<Record<Kind, string>> = Object.fromEntries(start.split('&').map((p) => p.split('=')))
      const order = kinds.filter((k) => row[k] === undefined).map((k) => ({ k, r: random() })).sort((a, b) => a.r - b.r)
      for (const { k } of order) {
        const tries = KINDS[k]
          .map((x) => ({ x, r: random(), row: { ...row, [k]: x } }))
          .filter((c) => !impossible(c.row))
          .map((c) => ({ ...c, n: pairsOf(c.row).filter((p) => left.has(p)).length }))
          .sort((a, b) => b.n - a.n || a.r - b.r)
        row[k] = tries[0]!.x
      }
      const n = pairsOf(row).filter((p) => left.has(p)).length
      if (n > bestNew) { best = row; bestNew = n }
    }
    for (const p of pairsOf(best)) left.delete(p)
    rows.push(best as Options)
  }
  return rows
}

const SELLERS = [
  ['Sand Harbour Stationery LLC', '1999980001', '199998000100003', '665201', 'Unit 8, Ras Al Khor', 'Dubai', 'Dubai'],
  ['Blue Falcon Furnishings LLC', '1999980002', '199998000200003', '710934', 'Warehouse 3, Mussafah M12', 'Abu Dhabi', 'Abu Dhabi'],
  ['Coral Gate Hardware FZE', '1999980003', '199998000300003', '558820', 'Plot 14, Al Jurf', 'Ajman', 'Ajman'],
] as const
const AUTHORITIES: Record<string, string> = {
  Dubai: 'Dubai Economy and Tourism', 'Abu Dhabi': 'Abu Dhabi Department of Economic Development', Ajman: 'Ajman Department of Economic Development',
}
const UAE = [
  ['Palm Court Legal Consultants', 'مكتب بالم كورت للاستشارات', '1999970001', '199997000100003', 'Office 1204, Business Bay', 'Dubai', 'Dubai'],
  ['Green Oryx Landscaping LLC', 'المها الخضراء لتنسيق الحدائق', '1999970002', '199997000200003', 'Yard 6, Al Dhait South', 'Ras Al Khaimah', 'Ras Al Khaimah'],
  ['Harbour Light Nursery', 'حضانة نور المرفأ', '1999970003', '199997000300003', 'Villa 22, Al Majaz 2', 'Sharjah', 'Sharjah'],
] as const
const ABROAD = [
  ['Sohar Marine Services', 'خدمات صحار البحرية', 'Building 9, Falaj Al Qabail', 'Sohar', 'North Al Batinah', 'OM', 'Oman', 'عُمان'],
  ['Najd Office Solutions', 'حلول نجد المكتبية', '18 Olaya Street', 'Riyadh', 'Riyadh Province', 'SA', 'Saudi Arabia', 'السعودية'],
] as const
// name, description, unit, price, units the price is for
const ITEMS = [
  ['Meeting table', 'Oval, 8 seats', 'EA', 2400, 1],
  ['Wood screws', 'Steel, 4 x 40 mm', 'PCE', 18, 100],
  ['Desk organiser', 'Bamboo, 5 slots', 'EA', 65, 1],
  ['Copy paper', 'A3, 90 gsm', 'REAM', 31.5, 1],
  ['Cable ties', 'Black, 200 mm', 'PCE', 12, 100],
  ['Bookcase', 'White, 5 shelves', 'EA', 860, 1],
] as const

const L: Record<string, [string, string]> = {
  title: ['Tax Invoice', 'فاتورة ضريبية'], number: ['Invoice no', 'رقم الفاتورة'], date: ['Date', 'التاريخ'],
  due: ['Due date', 'تاريخ الاستحقاق'], currency: ['Currency', 'العملة'], pay: ['Payment', 'طريقة الدفع'],
  from: ['Seller', 'البائع'], to: ['Bill to', 'المشتري'], trn: ['TRN', 'رقم التسجيل الضريبي'], tin: ['TIN', 'رقم التعريف الضريبي (TIN)'],
  authority: ['Licence authority', 'جهة الإصدار'],
  licence: ['Trade licence (TL)', 'الرخصة التجارية (TL)'], city: ['City', 'المدينة'], emirate: ['Emirate', 'الإمارة'], region: ['Region', 'المنطقة'],
  no: ['No', 'م'], item: ['Item', 'الصنف'], about: ['Description', 'الوصف'], qty: ['Qty', 'الكمية'], unit: ['Unit', 'الوحدة'],
  list: ['List price', 'السعر قبل الخصم'], price: ['Net price', 'السعر الصافي'], per: ['Per', 'لكل'], code: ['VAT code', 'رمز الضريبة'],
  rate: ['VAT %', 'نسبة الضريبة %'], amount: ['Net amount', 'المبلغ الصافي'], vatAed: ['VAT AED', 'الضريبة بالدرهم'], totalAed: ['Total AED', 'الإجمالي بالدرهم'],
  sum: ['Sum of lines', 'مجموع البنود'], discount: ['Discount', 'الخصم'], net: ['Total excl. VAT', 'الإجمالي بدون الضريبة'],
  vat: ['Total VAT', 'إجمالي الضريبة'], gross: ['Total incl. VAT', 'الإجمالي شامل الضريبة'], dueNow: ['Amount due', 'المبلغ المستحق'],
}
const PAY = {
  transfer: ['30', 'Bank transfer', 'تحويل بنكي'], cash: ['10', 'Cash', 'نقدا'], cheque: ['20', 'Cheque', 'شيك'],
  card: ['48', 'Paid by card', 'بطاقة'], 'not printed': [null, '', ''],
} as const

const round = (n: number) => Math.round((n + Number.EPSILON) * 100) / 100
const total = (ns: number[]) => round(ns.reduce((t, n) => t + n, 0))

/** What newer sets add. Older sets leave it out, so their texts still match the saved reads. */
export interface Extras { authority: boolean; noRate: boolean }

export function buildAnswer(id: string, o: Options, i: number, extras?: Extras): Invoice {
  const s = SELLERS[i % SELLERS.length]!
  const u = UAE[i % UAE.length]!
  const f = ABROAD[i % ABROAD.length]!
  const abroad = o.buyer === 'abroad'
  const full = o.detail === 'full'
  const ids = o.sellerIds === 'printed'
  const labelled = o.places === 'labelled'
  const arabic = o.language === 'arabic'

  const lines: Line[] = Array.from({ length: Number(o.lines) }, (_, n) => {
    const [name, about, unit, list, base] = ITEMS[(i + n) % ITEMS.length]!
    const price = o.discount === 'line' ? round(list * 0.9) : list
    // A price for 100 units is only clear when the "Per" column is printed.
    const per = full ? base : 1
    const quantity = (per === 100 ? 300 : 2) + n * per
    const zero = o.vat === '0%' || (o.vat === 'mixed' && n % 2 === 1)
    const category = o.vat === 'exempt' ? 'E' : zero ? 'Z' : 'S'
    const rate = category === 'E' ? null : zero ? 0 : 5
    const netAmount = round((quantity * price) / per)
    const inAed = (v: number) => round(v * (o.currency === 'USD' ? 3.6725 : 1))
    const vatAed = inAed((netAmount * (rate ?? 0)) / 100)
    return {
      lineId: full ? String(n + 1) : null, itemName: name, itemDescription: full ? about : null, quantity,
      unit: full ? unit : null, grossPrice: full || o.discount === 'line' ? list : null, netPrice: price,
      baseQuantity: full ? per : null, category, rate, netAmount, vatAed, totalAed: round(inAed(netAmount) + vatAed),
    }
  })

  const sum = total(lines.map((l) => l.netAmount!))
  const off = o.discount === 'invoice' ? round(sum * 0.05) : 0
  const tax: TaxRow[] = [...new Set(lines.map((l) => l.category!))].map((category, n) => {
    const group = lines.filter((l) => l.category === category)
    const taxable = round(total(group.map((l) => l.netAmount!)) - (n === 0 ? off : 0))
    const rate = group[0]!.rate
    // On a basic invoice only the exempt row says what it is.
    return { taxable: full ? taxable : null, tax: round((taxable * (rate ?? 0)) / 100), category: full || category === 'E' ? category : null, rate }
  })
  const totalTax = total(tax.map((t) => t.tax!))
  const totalNet = round(sum - off)
  const totalGross = round(totalNet + totalTax + (o.problem === 'wrong total' ? 100 : 0))
  const pad = String(10 + (i % 18))

  return {
    id, docType: 'tax_invoice',
    header: {
      invoiceNumber: o.problem === 'no number' ? null : `SI/${7000 + i * 37}`,
      invoiceDate: `2026-${i % 2 ? '10' : '11'}-0${1 + (i % 9)}`,
      currency: o.currency, exchangeRate: o.currency === 'USD' && !extras?.noRate ? 3.6725 : null,
      dueDate: o.problem === 'no due date' ? null : `2026-12-${pad}`,
      paymentMeans: PAY[o.payment][0],
      sellerName: s[0], sellerEAddress: ids ? s[1] : null, sellerRegId: ids ? s[3] : null, sellerRegType: ids ? 'TL' : null,
      sellerAuthority: ids && extras?.authority ? AUTHORITIES[s[6]]! : null,
      sellerTaxId: o.problem === 'short seller trn' ? s[2].slice(0, 14) : s[2],
      sellerAddress: s[4], sellerCity: s[5], sellerSubdivision: labelled ? s[6] : null, sellerCountry: 'AE',
      buyerName: (abroad ? f : u)[arabic ? 1 : 0],
      buyerEAddress: ids && !abroad ? u[2] : null,
      buyerTaxId: o.buyer === 'uae with trn' ? u[3] : null,
      buyerAddress: abroad ? f[2] : u[4], buyerCity: abroad ? f[3] : u[5],
      buyerSubdivision: labelled ? (abroad ? f[4] : u[6]) : null, buyerCountry: abroad ? f[5] : 'AE',
      sumLines: full ? sum : null, totalNet, totalTax, totalGross, amountDue: totalGross,
    },
    tax,
    lines: full ? lines : lines.map((l) => ({ ...l, category: null, rate: null, vatAed: null, totalAed: null })),
  }
}

const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec']
function printDate(iso: string, style: Options['date']) {
  const [y, m, d] = iso.split('-') as [string, string, string]
  if (style === '05/11/2026') return `${d}/${m}/${y}`
  if (style === '5 Nov 2026') return `${Number(d)} ${MONTHS[Number(m) - 1]} ${y}`
  if (style === '05.11.26') return `${d}.${m}.${y.slice(2)}`
  return iso
}

/** Print every value of the answer that is not null, and nothing else that is a field. */
export function printInvoice(inv: Invoice, o: Options, title?: string): string {
  const h = inv.header
  const ar = o.language === 'arabic'
  const say = (k: string) => {
    const [en, arabic] = L[k]!
    return ar ? arabic : o.language === 'bilingual' ? `${en} / ${arabic}` : en
  }
  const money = (n: number) => (o.numbers === '1,234.50' ? n.toLocaleString('en-US', { minimumFractionDigits: 2 }) : n.toFixed(2))
  const kv = (k: string, v: string | null) => (v === null ? [] : [`${say(k)}: ${v}`])
  const country = (code: string) => {
    const f = ABROAD.find((x) => x[5] === code)
    return f ? (ar ? f[7] : f[6]) : ar ? 'الإمارات العربية المتحدة' : 'UAE'
  }
  const place = (address: string, city: string, area: string | null, code: string) =>
    area === null ? [`${address}, ${city}, ${country(code)}`]
      : [address, ...kv('city', city), ...kv(code === 'AE' ? 'emirate' : 'region', area), country(code)]

  const seller = [h.sellerName!, ...place(h.sellerAddress!, h.sellerCity!, h.sellerSubdivision, h.sellerCountry!),
    ...kv('trn', h.sellerTaxId), ...kv('tin', h.sellerEAddress), ...kv('licence', h.sellerRegId), ...kv('authority', h.sellerAuthority)]
  const buyer = [h.buyerName!, ...place(h.buyerAddress!, h.buyerCity!, h.buyerSubdivision, h.buyerCountry!),
    ...kv('trn', h.buyerTaxId), ...kv('tin', h.buyerEAddress)]
  const rate = h.exchangeRate === null ? '' : ` (1 ${h.currency} = ${h.exchangeRate} AED)`
  const doc = [...kv('number', h.invoiceNumber), ...kv('date', printDate(h.invoiceDate!, o.date)),
    ...kv('due', h.dueDate && printDate(h.dueDate, o.date)), ...kv('currency', `${h.currency}${rate}`),
    ...kv('pay', h.paymentMeans && PAY[o.payment][ar ? 2 : 1])]

  const cell = (v: string | number | null, isMoney = false) => (v === null ? '-' : isMoney ? money(v as number) : String(v))
  const all: [string, (l: Line) => string, keyof Line][] = [
    ['no', (l) => cell(l.lineId), 'lineId'], ['item', (l) => cell(l.itemName), 'itemName'],
    ['about', (l) => cell(l.itemDescription), 'itemDescription'], ['qty', (l) => cell(l.quantity), 'quantity'],
    ['unit', (l) => cell(l.unit), 'unit'], ['list', (l) => cell(l.grossPrice, true), 'grossPrice'],
    ['price', (l) => cell(l.netPrice, true), 'netPrice'], ['per', (l) => cell(l.baseQuantity), 'baseQuantity'],
    ['code', (l) => cell(l.category), 'category'], ['rate', (l) => cell(l.rate), 'rate'],
    ['amount', (l) => cell(l.netAmount, true), 'netAmount'], ['vatAed', (l) => cell(l.vatAed, true), 'vatAed'],
    ['totalAed', (l) => cell(l.totalAed, true), 'totalAed'],
  ]
  // A column is printed when any line has a value in it.
  const columns = all.filter(([, , key]) => inv.lines.some((l) => l[key] !== null))
  const table = [columns.map(([k]) => say(k)), ...inv.lines.map((l) => columns.map(([, f]) => f(l)))]

  const sum = total(inv.lines.map((l) => l.netAmount!))
  const totals = [
    ...kv('sum', h.sumLines === null ? null : money(h.sumLines)),
    ...(o.discount === 'invoice' ? kv('discount', `-${money(round(sum - h.totalNet!))}`) : []),
    ...kv('net', money(h.totalNet!)), ...kv('vat', money(h.totalTax!)), ...kv('gross', money(h.totalGross!)), ...kv('dueNow', money(h.amountDue!)),
  ]
  const word = ar ? 'ضريبة القيمة المضافة' : 'VAT'
  const taxRows = inv.tax.map((t) => {
    const what = t.rate === null ? (ar ? 'معفى' : 'exempt') : `${t.rate}%`
    if (t.taxable === null) return `${word} ${what}${t.category ? ` (${t.category})` : ''}: ${money(t.tax!)}`
    return ar ? `ملخص الضريبة: الرمز ${t.category}، ${what}، المبلغ الخاضع ${money(t.taxable)}، الضريبة ${money(t.tax!)}`
      : `VAT summary: code ${t.category}, ${what}, taxable ${money(t.taxable)}, tax ${money(t.tax!)}`
  })
  const heading = title ?? say('title')

  if (o.layout === 'pipes') {
    return [seller.join(' | '), heading, doc.join(' | '), `${say('to')}: ${buyer.join(' | ')}`,
      ...table.map((r) => r.join(' | ')), totals.join(' | '), ...taxRows].join('\n')
  }
  if (o.layout === 'columns') {
    const width = columns.map((_, c) => Math.max(...table.map((r) => r[c]!.length)) + 3)
    return [...seller, '', heading, ...doc, '', `${say('to')}:`, ...buyer, '',
      ...table.map((r) => r.map((v, c) => v.padEnd(width[c]!)).join('').trimEnd()), '', ...totals, ...taxRows].join('\n')
  }
  if (o.layout === 'stacked') {
    return [heading, ...doc, '', say('from'), ...seller.map((x) => `  ${x}`), say('to'), ...buyer.map((x) => `  ${x}`), '',
      ...table.slice(1).flatMap((r) => ['*', ...r.map((v, c) => `  ${table[0]![c]}: ${v}`)]), '', ...taxRows, ...totals].join('\n')
  }
  return [`${heading}; ${doc.join('; ')}`, `${say('from')}: ${seller.join(', ')}. ${say('to')}: ${buyer.join(', ')}.`,
    ...table.slice(1).map((r) => r.map((v, c) => `${table[0]![c]} ${v}`).join('; ')), `${totals.join('; ')}; ${taxRows.join('; ')}`].join('\n')
}

// Documents that are not tax invoices. Only the document type is scored for them.
const OTHERS = ['PROFORMA INVOICE', 'QUOTATION', 'PURCHASE ORDER', 'DELIVERY NOTE', 'TAX CREDIT NOTE', 'STATEMENT OF ACCOUNT']
const DAMAGED = 2

function damage(text: string, random: () => number) {
  return [...text].map((c) => (c === '\n' || random() > 0.6 ? c : '~_. '[Math.floor(random() * 4)])).join('')
}

/** Another seed gives other mixes, items, dates and amounts, for a score on invoices not seen before. */
export function combinations(seed = 7, prefix = '', withExtras = false): Combination[] {
  const rows = allPairs(seed)
  const shift = seed - 7
  const seen = { USD: 0, ids: 0 }
  const list: Combination[] = rows.map((o, i) => {
    // Every third invoice in dollars has no rate, and every second printed licence names its authority.
    const extras = withExtras
      ? { noRate: o.currency === 'USD' && seen.USD++ % 3 === 0, authority: o.sellerIds === 'printed' && seen.ids++ % 2 === 0 } : undefined
    const answer = buildAnswer(`${prefix}c${String(i + 1).padStart(2, '0')}`, o, i + shift, extras)
    return { options: { document: 'tax invoice', ...o, ...(extras?.noRate && { rate: 'not printed' }), ...(extras?.authority && { authority: 'printed' }) }, text: printInvoice(answer, o), answer }
  })
  const random = seeded(seed + 4)
  const titles = [...OTHERS, ...Array<string>(DAMAGED).fill('damaged')]
  titles.forEach((title, n) => {
    // Clean rows, so the document type is the only thing under test.
    const o: Options = { ...rows[n]!, language: 'english', problem: 'none' }
    const id = `${prefix}d${String(n + 1).padStart(2, '0')}`
    const base = buildAnswer(id, o, n + shift)
    const blank = (r: object) => Object.fromEntries(Object.keys(r).map((k) => [k, null]))
    const damaged = title === 'damaged'
    const text = damaged ? damage(printInvoice(base, o), random) : printInvoice(base, o, title).replaceAll('Invoice no', 'No')
    list.push({
      options: { document: title.toLowerCase() }, text,
      answer: { id, docType: damaged ? 'unknown' : 'other', header: blank(base.header) as unknown as Invoice['header'], tax: [], lines: [] },
    })
  })
  return list
}
