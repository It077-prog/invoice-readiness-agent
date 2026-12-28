// Contact details to have at hand when asking the e-invoicing provider about an invoice.
import type { Finding } from './check'
import type { Header } from './fields'
import type { CustomerField, Row, Workspace } from './workflow'

/** Emails and phone numbers printed on an invoice, found by pattern. Whose they are is not known. */
export function printedContacts(text: string): { emails: string[]; phones: string[] } {
  const unique = (list: string[]) => [...new Set(list)]
  // Every repeat has a limit, so a file made to be slow cannot freeze the page.
  const emails = text.match(/(?<![\w.+-])[\w.+-]{1,64}@(?:[\w-]{1,63}\.){1,8}[a-z]{2,24}/gi) ?? []
  // A number counts only after a phone word or with a leading +, so a TRN or an amount is never taken for one.
  // A fax number is matched too, so that it can be left out.
  const found = text.matchAll(
    /(?:(?<![\p{L}])(fax|فاكس|tel(?:ephone)?|phone|mobile|mob|whatsapp|هاتف|جوال)(?:\s{0,5}(?:no|number))?[\s.:]{0,20})?(\+?\(?\d(?:[ ()-]{0,2}\d){6,14})(?!\d)/giu)
  const phones = [...found]
    .filter(([, word, number]) => (word ? !/^(fax|فاكس)$/i.test(word) : number!.startsWith('+')))
    .map(([, , number]) => number!.trim())
  return { emails: unique(emails), phones: unique(phones) }
}

export interface Detail { label: string; value: string | null; level?: Finding['level']; fromList?: boolean }

const PARTS: { label: string; no: [seller: number, buyer: number]; seller: keyof Header; buyer: keyof Header; list: CustomerField }[] = [
  { label: 'Name', no: [10, 21], seller: 'sellerName', buyer: 'buyerName', list: 'name' },
  { label: 'TRN', no: [15, 24], seller: 'sellerTaxId', buyer: 'buyerTaxId', list: 'trn' },
  { label: 'TIN', no: [11, 22], seller: 'sellerEAddress', buyer: 'buyerEAddress', list: 'tin' },
  { label: 'Address', no: [17, 26], seller: 'sellerAddress', buyer: 'buyerAddress', list: 'address' },
  { label: 'City', no: [18, 27], seller: 'sellerCity', buyer: 'buyerCity', list: 'city' },
  { label: 'Emirate or region', no: [19, 28], seller: 'sellerSubdivision', buyer: 'buyerSubdivision', list: 'subdivision' },
  { label: 'Country', no: [20, 29], seller: 'sellerCountry', buyer: 'buyerCountry', list: 'country' },
]

/** Both parties of an invoice. A buyer detail that is not printed comes from the customer list when the buyer is confirmed. */
export function parties(ws: Workspace, row: Row): { seller: Detail[]; buyer: Detail[] } | null {
  if (!row.item.read?.ok) return null
  const header = row.item.read.invoice.header
  const id = row.match?.status === 'matched' ? row.match.customerId : null
  const listed = ws.customers.find((c) => c.id === id)?.values
  const detail = (label: string, no: number, key: keyof Header, other: string | null = null): Detail => {
    const printed = header[key] === null ? null : String(header[key])
    if (!printed && other) return { label, value: other, fromList: true }
    return { label, value: printed || null, level: row.check.findings.find((f) => f.no === no)?.level }
  }
  return {
    seller: PARTS.map((p) => detail(p.label, p.no[0], p.seller)),
    buyer: PARTS.map((p) => detail(p.label, p.no[1], p.buyer, listed?.[p.list])),
  }
}
