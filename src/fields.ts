// The 51 mandatory fields of an electronic Tax Invoice.
// Source: UAE Ministry of Finance, "UAE Electronic Invoice Mandatory Fields",
// V1.1, 28 October 2026, section 4.1. `no` and `name` match that list.
// `owner` is our own judgement, not part of the official list:
//   customer = ask the buyer
//   firm     = the seller fixes it on the invoice or template
//   setup    = a code configured once with the provider, never printed on paper

export type Owner = 'customer' | 'firm' | 'setup'
export type Section = 'header' | 'tax' | 'line'

export interface Header {
  invoiceNumber: string | null
  invoiceDate: string | null // YYYY-MM-DD
  currency: string | null
  exchangeRate: number | null // AED for one unit of the invoice currency
  dueDate: string | null // YYYY-MM-DD
  paymentMeans: string | null
  sellerName: string | null
  sellerEAddress: string | null
  sellerRegId: string | null
  sellerRegType: string | null
  sellerAuthority: string | null // who issued the trade licence
  sellerTaxId: string | null
  sellerAddress: string | null
  sellerCity: string | null
  sellerSubdivision: string | null
  sellerCountry: string | null
  buyerName: string | null
  buyerEAddress: string | null
  buyerTaxId: string | null
  buyerAddress: string | null
  buyerCity: string | null
  buyerSubdivision: string | null
  buyerCountry: string | null
  sumLines: number | null
  totalNet: number | null
  totalTax: number | null
  totalGross: number | null
  amountDue: number | null
}

export interface TaxRow {
  taxable: number | null
  tax: number | null
  category: string | null
  rate: number | null
}

export interface Line {
  lineId: string | null
  itemName: string | null
  itemDescription: string | null
  quantity: number | null
  unit: string | null
  grossPrice: number | null
  netPrice: number | null
  baseQuantity: number | null
  category: string | null
  rate: number | null
  netAmount: number | null
  vatAed: number | null
  totalAed: number | null
}

export interface Invoice {
  id: string
  docType: 'tax_invoice' | 'other' | 'unknown'
  header: Header
  tax: TaxRow[]
  lines: Line[]
}

interface Base { no: number; name: string }
export type Field = Base &
  (
    | { owner: 'customer' | 'firm'; section: 'header'; key: keyof Header }
    | { owner: 'firm'; section: 'tax'; key: keyof TaxRow }
    | { owner: 'firm'; section: 'line'; key: keyof Line }
    | { owner: 'setup' }
  )

const head = (no: number, name: string, key: keyof Header, owner: 'customer' | 'firm' = 'firm'): Field =>
  ({ no, name, owner, section: 'header', key })
const buyer = (no: number, name: string, key: keyof Header) => head(no, name, key, 'customer')
const tax = (no: number, name: string, key: keyof TaxRow): Field => ({ no, name, owner: 'firm', section: 'tax', key })
const line = (no: number, name: string, key: keyof Line): Field => ({ no, name, owner: 'firm', section: 'line', key })
const setup = (no: number, name: string): Field => ({ no, name, owner: 'setup' })

export const FIELDS: readonly Field[] = [
  head(1, 'Invoice number', 'invoiceNumber'),
  head(2, 'Invoice date', 'invoiceDate'),
  setup(3, 'Invoice type code'),
  head(4, 'Invoice currency code', 'currency'),
  setup(5, 'Invoice transaction type code'),
  head(6, 'Payment due date', 'dueDate'),
  setup(7, 'Business process type'),
  setup(8, 'Specification identifier'),
  head(9, 'Payment means type code', 'paymentMeans'),
  head(10, 'Seller name', 'sellerName'),
  head(11, 'Seller electronic address', 'sellerEAddress'),
  setup(12, 'Seller electronic identifier'),
  head(13, 'Seller legal registration identifier', 'sellerRegId'),
  head(14, 'Seller legal registration identifier type', 'sellerRegType'),
  head(15, 'Seller tax identifier', 'sellerTaxId'),
  setup(16, 'Seller tax scheme code'),
  head(17, 'Seller address line 1', 'sellerAddress'),
  head(18, 'Seller city', 'sellerCity'),
  head(19, 'Seller country subdivision', 'sellerSubdivision'),
  head(20, 'Seller country code', 'sellerCountry'),
  buyer(21, 'Buyer name', 'buyerName'),
  buyer(22, 'Buyer electronic address', 'buyerEAddress'),
  setup(23, 'Buyer electronic identifier'),
  buyer(24, 'Buyer tax identifier', 'buyerTaxId'),
  setup(25, 'Buyer tax scheme code'),
  buyer(26, 'Buyer address line 1', 'buyerAddress'),
  buyer(27, 'Buyer city', 'buyerCity'),
  buyer(28, 'Buyer country subdivision', 'buyerSubdivision'),
  buyer(29, 'Buyer country code', 'buyerCountry'),
  head(30, 'Sum of invoice line net amount', 'sumLines'),
  head(31, 'Invoice total amount without tax', 'totalNet'),
  head(32, 'Invoice total tax amount', 'totalTax'),
  head(33, 'Invoice total amount with tax', 'totalGross'),
  head(34, 'Amount due for payment', 'amountDue'),
  tax(35, 'Tax category taxable amount', 'taxable'),
  tax(36, 'Tax category tax amount', 'tax'),
  tax(37, 'Tax category code', 'category'),
  tax(38, 'Tax category rate', 'rate'),
  line(39, 'Invoice line identifier', 'lineId'),
  line(40, 'Invoiced quantity', 'quantity'),
  line(41, 'Unit of measure code', 'unit'),
  line(42, 'Invoice line net amount', 'netAmount'),
  line(43, 'Item net price', 'netPrice'),
  line(44, 'Item gross price', 'grossPrice'),
  line(45, 'Item price base quantity', 'baseQuantity'),
  line(46, 'Invoiced item tax category code', 'category'),
  line(47, 'Invoiced item tax rate', 'rate'),
  line(48, 'VAT line amount in AED', 'vatAed'),
  line(49, 'Invoice line amount in AED', 'totalAed'),
  line(50, 'Item name', 'itemName'),
  line(51, 'Item description', 'itemDescription'),
]

// Needed only in some cases, so they are not in the list of 51. The numbers 52 and 53 are ours.
export const EXCHANGE_RATE = 52 // when the currency is not AED (PINT AE rule IBR-159-AE)
export const LICENCE_AUTHORITY = 53 // when the registration is a trade licence (PINT AE rule IBR-172-AE)
export const CONDITIONAL_FIELDS: readonly Field[] = [
  head(EXCHANGE_RATE, 'Currency exchange rate', 'exchangeRate'),
  head(LICENCE_AUTHORITY, 'Seller licence authority name', 'sellerAuthority'),
]
