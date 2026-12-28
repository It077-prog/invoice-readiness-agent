// Short everyday names for the official fields. The official name stays in `fields.ts` and is shown on hover.
import { CONDITIONAL_FIELDS, FIELDS } from './fields'

export const PARTS = ['Invoice', 'Seller', 'Buyer', 'Totals and VAT', 'Invoice lines'] as const
export type Part = (typeof PARTS)[number]

const PLAIN: Record<number, string> = {
  1: 'Number', 2: 'Date', 4: 'Currency', 6: 'Due date', 9: 'Payment method', 52: 'Exchange rate',
  10: 'Name', 11: 'E-invoicing address', 13: 'Registration number', 14: 'Registration type', 15: 'Tax number (TRN)',
  17: 'Address', 18: 'City', 19: 'Emirate or region', 20: 'Country', 53: 'Licence authority',
  21: 'Name', 22: 'E-invoicing address', 24: 'Tax number (TRN)', 26: 'Address', 27: 'City', 28: 'Emirate or region', 29: 'Country',
  30: 'Sum of lines', 31: 'Total before VAT', 32: 'Total VAT', 33: 'Total with VAT', 34: 'Amount due',
  35: 'Taxable amount', 36: 'VAT amount', 37: 'VAT category', 38: 'VAT rate',
  39: 'Line number', 40: 'Quantity', 41: 'Unit', 42: 'Net amount', 43: 'Net price', 44: 'Price before discount',
  45: 'Price quantity', 46: 'VAT category', 47: 'VAT rate', 48: 'VAT in AED', 49: 'Total in AED', 50: 'Item name', 51: 'Item description',
}

const field = (no: number) => [...FIELDS, ...CONDITIONAL_FIELDS].find((f) => f.no === no)
export const officialName = (no: number) => field(no)?.name ?? ''
export const plainName = (no: number) => PLAIN[no] ?? officialName(no)

export function partOf(no: number): Part {
  const f = field(no)
  if (!f || f.owner === 'setup') return 'Invoice'
  if (f.section === 'line') return 'Invoice lines'
  if (f.section === 'tax' || (no >= 30 && no <= 34)) return 'Totals and VAT'
  if (f.key.startsWith('seller')) return 'Seller'
  return f.key.startsWith('buyer') ? 'Buyer' : 'Invoice'
}

/** Clear without a heading above it: "Buyer city", "Line: VAT rate". */
export function fullName(no: number): string {
  const part = partOf(no)
  if (part === 'Invoice lines') return `Line: ${plainName(no)}`
  if (part === 'Totals and VAT') return plainName(no)
  const name = plainName(no)
  return `${part} ${/^[A-Z][a-z-]/.test(name) ? name.charAt(0).toLowerCase() + name.slice(1) : name}`
}

/** Puts the short name in a label such as "Line 2: Invoiced quantity". */
export function plainLabel(label: string): string {
  const [name, where] = label.split(': ').reverse()
  const f = [...FIELDS, ...CONDITIONAL_FIELDS].find((x) => x.name === name)
  if (!f) return label
  return where ? `${where}: ${plainName(f.no)}` : fullName(f.no)
}
