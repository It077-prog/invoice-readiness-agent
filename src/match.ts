import type { Header } from './fields'

export interface Customer {
  id: string
  name: string
  trn: string | null
  tin?: string | null // the demo list has none
  address: string | null
  city: string | null
  subdivision: string | null
  country: string | null
}

export type MatchResult =
  | { status: 'matched'; customerId: string }
  | { status: 'review'; reason: string; candidates: string[] }

/** Removes spaces and dashes only, so letters typed by mistake still fail the format check. */
export const digits = (s: string | null) => (s ?? '').replace(/[\s-]/g, '')

/** PINT AE rule IBR-132-AE: 15 digits, starting with 1 and ending with 03. */
export const isTrn = (s: string | null) => /^1\d{12}03$/.test(digits(s))

const LEGAL_FORMS = new Set(['llc', 'fze', 'fzco', 'fzllc', 'spc', 'ltd', 'est', 'pjsc'])
const words = (name: string) =>
  (name.toLowerCase().replace(/\./g, '').match(/[\p{L}\p{N}]+/gu) ?? []).filter((w) => !LEGAL_FORMS.has(w))

function similarName(a: string, b: string) {
  const [short, long] = [words(a), words(b)].sort((x, y) => x.length - y.length) as [string[], string[]]
  return short.length > 0 && short.every((w) => long.includes(w))
}

/** Matches on TRN only. A name never makes a match: it can suggest candidates or raise a doubt. */
export function matchCustomer(
  h: Pick<Header, 'buyerName' | 'buyerTaxId' | 'sellerTaxId'>,
  customers: Customer[],
): MatchResult {
  const byName = h.buyerName ? customers.filter((c) => similarName(c.name, h.buyerName!)) : []
  const review = (reason: string, candidates: Customer[] = byName): MatchResult =>
    ({ status: 'review', reason, candidates: candidates.map((c) => c.id) })

  const trn = digits(h.buyerTaxId)
  if (!trn) return review('No buyer TRN on the invoice.')
  if (!isTrn(trn)) return review('Buyer TRN is not valid: it needs 15 digits, starting with 1 and ending with 03.')
  if (trn === digits(h.sellerTaxId)) return review('Buyer TRN is the same as the seller TRN.')

  const byTrn = customers.filter((c) => digits(c.trn) === trn)
  const [only] = byTrn
  if (!only) return review('No customer has this TRN. It may be a new customer.')
  if (byTrn.length > 1) return review('More than one customer has this TRN.', byTrn)
  if (!h.buyerName || !similarName(only.name, h.buyerName)) {
    return review('TRN matches, but the name is missing or different.', [only, ...byName.filter((c) => c !== only)])
  }
  return { status: 'matched', customerId: only.id }
}
