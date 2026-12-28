// Joins the steps for the screens: check, match, review, chase list and clean customer list.
// Everything here is worked out again from the reads and the person's decisions, so nothing can go stale.
import { chaseList, type ChaseItem, type TieBreak } from './chase'
import { currenciesIn } from './currency'
import { duplicateNumbers, scoreOf, type CheckResult, type Finding } from './check'
import type { Header, Invoice } from './fields'
import { digits, isTrn, matchCustomer, type Customer, type MatchResult } from './match'
import { checkRead, type ReadResult } from './read'

export interface Item {
  id: string
  name: string // sample or file name, shown to the user
  text: string
  read: ReadResult | null // null = not read yet
  addedAt?: string // ISO time; work saved by an older version has none
  original?: Invoice // what was first read, when a person has corrected it
}

/**
 * What the person decided, by key:
 *   aside:<item>       'yes'                   leave the invoice out
 *   value:<item>:<no>  'ok' | 'wrong'          a value the rules could not judge
 *   match:<item>       a customer id | 'new'   who the buyer is
 *   dup:<item>+<item>  'renumber'              both are real, so the later ones need a new number
 */
export type Decisions = Record<string, string>

export interface ReviewItem {
  key: string
  kind: 'read' | 'value' | 'match' | 'duplicate'
  itemIds: string[]
  reason: string
  field?: string
  candidates?: string[]
}

export interface Row {
  item: Item
  check: CheckResult
  match: MatchResult | null // null when the invoice was not checked
  status: 'ready' | 'gaps' | 'review' | 'aside'
}

export const asideKey = (id: string) => `aside:${id}`
const label = (item: Item) => (item.read?.ok && item.read.invoice.header.invoiceNumber) || item.name

/** Apply findings again after a decision changed them. */
function withFindings(check: CheckResult, findings: Finding[]): CheckResult {
  const open = findings.some((f) => f.level === 'review')
  const gaps = findings.filter((f) => f.level !== 'review').length
  return {
    ...check,
    findings: [...findings].sort((a, b) => a.no - b.no),
    score: scoreOf(check.checked, gaps),
    status: open ? 'review' : gaps > 0 ? 'gaps' : 'ready',
    reviewReason: open ? check.reviewReason : null,
  }
}

export interface Workspace {
  rows: Row[]
  review: ReviewItem[]
  chase: ChaseItem[]
  currencies: string[] // used on the checked invoices
  currency: string // the one the chase list adds up
  score: number | null // average of the checked invoices
  customers: CleanCustomer[]
}

export function buildWorkspace(
  items: Item[], customers: Customer[], decisions: Decisions, tieBreak: TieBreak = 'money', chosen = 'AED',
): Workspace {
  const review: ReviewItem[] = []
  const readItems = items.filter((i) => i.read !== null)
  const active = readItems.filter((i) => decisions[asideKey(i.id)] !== 'yes')

  // Reused invoice numbers
  const renumber = new Set<string>()
  const checkedInvoices = active.flatMap((i) => (i.read!.ok && checkRead(i.read!).score !== null ? [i.read!.invoice] : []))
  for (const ids of duplicateNumbers(checkedInvoices)) {
    const key = `dup:${ids.join('+')}`
    if (decisions[key] === 'renumber') ids.slice(1).forEach((id) => renumber.add(id))
    else review.push({ key, kind: 'duplicate', itemIds: ids, reason: 'These invoices have the same number. Each invoice needs its own.' })
  }

  const rows: Row[] = readItems.map((item) => {
    const read = item.read!
    let check = checkRead(read)
    if (!active.includes(item)) return { item, check, match: null, status: 'aside' }
    if (!read.ok || check.score === null) {
      review.push({ key: asideKey(item.id), kind: 'read', itemIds: [item.id], reason: check.reviewReason ?? 'Not checked.' })
      return { item, check, match: null, status: 'review' }
    }

    const findings: Finding[] = []
    for (const f of check.findings) {
      const key = `value:${item.id}:${f.no}`
      if (f.level !== 'review' || !decisions[key]) findings.push(f)
      else if (decisions[key] === 'wrong') findings.push({ ...f, level: 'invalid' })
      if (f.level === 'review' && !decisions[key]) {
        review.push({ key, kind: 'value', itemIds: [item.id], reason: f.message, field: f.field })
      }
    }
    if (renumber.has(item.id)) {
      findings.push({ no: 1, field: 'Invoice number', owner: 'firm', level: 'invalid', message: 'Another invoice has this number.' })
    }
    check = withFindings(check, findings)

    const h = read.invoice.header
    let match = matchCustomer(h, customers)
    if (match.status === 'review') {
      const key = `match:${item.id}`
      const choice = decisions[key]
      if (choice === 'new') match = { status: 'matched', customerId: `new:${isTrn(h.buyerTaxId) ? digits(h.buyerTaxId) : item.id}` }
      else if (choice && customers.some((c) => c.id === choice)) match = { status: 'matched', customerId: choice }
      else review.push({ key, kind: 'match', itemIds: [item.id], reason: match.reason, candidates: match.candidates })
    }
    return { item, check, match, status: check.status }
  })

  // An open question of any kind keeps the invoice in "Needs review".
  for (const row of rows) {
    if (row.status !== 'aside' && review.some((r) => r.itemIds.includes(row.item.id))) row.status = 'review'
  }

  const checked = rows.flatMap((r) =>
    r.item.read?.ok && r.match ? [{ invoice: r.item.read.invoice, check: r.check, match: r.match }] : [])
  const currencies = currenciesIn(checked.map((r) => r.invoice))
  // The chosen currency can disappear when invoices are removed or corrected.
  const currency = currencies.includes(chosen) ? chosen : currencies[0] ?? 'AED'
  return {
    rows,
    review,
    chase: chaseList(checked, tieBreak, currency),
    currencies,
    currency,
    score: checked.length ? Math.floor(checked.reduce((t, r) => t + r.check.score!, 0) / checked.length) : null,
    customers: cleanCustomers(rows, customers),
  }
}

// Clean customer list

export const CUSTOMER_FIELDS = ['name', 'trn', 'tin', 'address', 'city', 'subdivision', 'country'] as const
export type CustomerField = (typeof CUSTOMER_FIELDS)[number]
const SOURCE: Record<CustomerField, { no: number; key: keyof Header }> = {
  name: { no: 21, key: 'buyerName' },
  tin: { no: 22, key: 'buyerEAddress' },
  trn: { no: 24, key: 'buyerTaxId' },
  address: { no: 26, key: 'buyerAddress' },
  city: { no: 27, key: 'buyerCity' },
  subdivision: { no: 28, key: 'buyerSubdivision' },
  country: { no: 29, key: 'buyerCountry' },
}

export interface CleanCustomer {
  id: string
  values: Record<CustomerField, string | null>
  filled: CustomerField[] // taken from an invoice, so a person should look at them
  missing: CustomerField[]
  notes: string[]
}

const same = (a: string, b: string) => {
  const plain = (s: string) => s.toLowerCase().replace(/[^\p{L}\p{N}]/gu, '')
  return plain(a) === plain(b)
}

/** Fills blanks from matched invoices. A value already in the list is never replaced. */
function cleanCustomers(rows: Row[], customers: Customer[]): CleanCustomer[] {
  const matched = new Map<string, Row[]>()
  for (const row of rows) {
    if (row.match?.status === 'matched') {
      matched.set(row.match.customerId, [...(matched.get(row.match.customerId) ?? []), row])
    }
  }
  const known: (Partial<Customer> & { id: string })[] = [
    ...customers,
    ...[...matched.keys()].filter((id) => id.startsWith('new:')).map((id) => ({ id })),
  ]
  return known.map((customer) => {
    const values = {} as CleanCustomer['values']
    const filled: CustomerField[] = []
    const notes: string[] = []
    for (const field of CUSTOMER_FIELDS) {
      const { no, key } = SOURCE[field]
      const listed = customer[field] ?? null
      // Only values the rules had no problem with.
      const offers = (matched.get(customer.id) ?? []).flatMap((row) => {
        const value = row.item.read?.ok ? row.item.read.invoice.header[key] : null
        if (!value || row.check.findings.some((f) => f.no === no)) return []
        const clean = field === 'trn' || field === 'tin' ? digits(String(value)) : String(value).trim()
        return [{ value: clean, from: label(row.item) }]
      })
      const first = offers[0]
      values[field] = listed
      if (listed !== null) {
        const other = field === 'name' ? undefined : offers.find((o) => !same(o.value, listed))
        if (other) notes.push(`${other.from} shows a different ${FIELD_LABEL[field]}: ${other.value}`)
      } else if (first && offers.every((o) => same(o.value, first.value))) {
        values[field] = first.value
        filled.push(field)
      } else if (first) {
        notes.push(`Invoices disagree on the ${FIELD_LABEL[field]}`)
      }
    }
    if (values.trn) {
      const sharing = customers.filter((c) => c.id !== customer.id && digits(c.trn) === digits(values.trn))
      if (sharing.length) notes.push(`Same TRN as ${sharing.map((c) => c.id).join(', ')}`)
    }
    // A buyer abroad needs no UAE tax number, and the provider sets the electronic address.
    const abroad = values.country !== null && values.country !== 'AE'
    const missing = CUSTOMER_FIELDS.filter((f) => values[f] === null && !(abroad && (f === 'trn' || f === 'tin')))
    return { id: customer.id, values, filled, missing, notes }
  })
}

export const FIELD_LABEL: Record<CustomerField, string> = {
  name: 'name', trn: 'TRN', tin: 'TIN', address: 'address', city: 'city', subdivision: 'emirate or region', country: 'country',
}

/** Text a spreadsheet will not run as a formula. */
const cell = (value: string) => {
  const safe = /^\s*[=+\-@＝＋－＠]|^[\t\r\n]/.test(value) ? `'${value}` : value
  return /[",;\t\n\r]/.test(safe) ? `"${safe.replaceAll('"', '""')}"` : safe
}

export function customersCsv(customers: CleanCustomer[]): string {
  const head = ['customer_id', ...CUSTOMER_FIELDS, 'status', 'missing', 'filled_from_invoice', 'notes']
  const lines = customers.map((c) => [
    c.id,
    ...CUSTOMER_FIELDS.map((f) => c.values[f] ?? ''),
    c.missing.length ? 'incomplete' : c.notes.length ? 'check' : 'complete',
    c.missing.map((f) => FIELD_LABEL[f]).join('; '),
    c.filled.map((f) => FIELD_LABEL[f]).join('; '),
    c.notes.join('; '),
  ])
  return [head, ...lines].map((l) => l.map(cell).join(',')).join('\r\n') + '\r\n'
}

// Messages

export interface Draft { customerId: string; name: string; text: string; items: ChaseItem[] }
/** `basis` is the draft the person was looking at. If the draft changes later, the decision no longer counts. */
export interface DraftDecision { status: 'open' | 'approved' | 'rejected'; text: string; basis: string }

const ASK: Record<number, string> = {
  21: 'Full legal name of your company',
  22: 'Your 10-digit tax identification number (TIN), used as the electronic address',
  24: 'Your 15-digit VAT registration number (TRN), or confirmation that you are not registered for VAT',
  26: 'Address (building, street, area)',
  27: 'City',
  28: 'Emirate',
  29: 'Country',
}

/** The clean list already has this detail, so nobody needs to ask the customer for it. */
export function isKnown(ws: Workspace, item: ChaseItem): boolean {
  const field = CUSTOMER_FIELDS.find((f) => SOURCE[f].no === item.no)
  return item.owner === 'customer' && !!field && !!ws.customers.find((c) => c.id === item.who)?.values[field]
}

/** One message for each customer, asking only for what neither the list nor another invoice has. */
export function drafts(ws: Workspace): Draft[] {
  const byCustomer = new Map<string, ChaseItem[]>()
  for (const item of ws.chase) {
    if (item.owner !== 'customer' || item.who.startsWith('unmatched:') || item.level === 'review') continue
    if (isKnown(ws, item)) continue
    const items = byCustomer.get(item.who) ?? []
    // The same field can be missing on one invoice and wrong on another: ask once.
    if (!items.some((i) => i.no === item.no)) byCustomer.set(item.who, [...items, item])
  }
  return [...byCustomer].map(([customerId, items]) => {
    const theirs = ws.rows.filter((r) => r.match?.status === 'matched' && r.match.customerId === customerId)
    const sellers = [...new Set(theirs.flatMap((r) => (r.item.read?.ok ? [r.item.read.invoice.header.sellerName ?? ''] : [])))]
    // One seller can be printed in different capitals.
    const seller = sellers[0] && sellers.every((s) => same(s, sellers[0]!)) ? sellers[0] : '[your company name]'
    const name = ws.customers.find((c) => c.id === customerId)?.values.name ?? 'customer'
    const lines = [...items].sort((a, b) => a.no - b.no).map((i) =>
      `- ${ASK[i.no]}${i.level === 'invalid' ? ' (the one we have does not look right)' : ''}`)
    const text = [
      `Dear ${name},`,
      'We are preparing our invoices for UAE e-invoicing. To complete your details, please send us:',
      lines.join('\n'),
      `Thank you,\n${seller}`,
    ].join('\n\n')
    return { customerId, name, text, items }
  })
}

/** Customers with missing details but no checked invoice. They get no message, because messages come from invoices. */
export function withoutInvoice(ws: Workspace): CleanCustomer[] {
  const seen = new Set(ws.rows.flatMap((r) => (r.status !== 'aside' && r.match?.status === 'matched' ? [r.match.customerId] : [])))
  return ws.customers.filter((c) => c.missing.length > 0 && !seen.has(c.id))
}

export function draftState(draft: Draft, decision: DraftDecision | undefined): DraftDecision & { outdated: boolean } {
  if (!decision) return { status: 'open', text: draft.text, basis: draft.text, outdated: false }
  if (decision.basis !== draft.text) return { status: 'open', text: draft.text, basis: draft.text, outdated: true }
  return { ...decision, outdated: false }
}
