import type { Invoice } from './fields'

const COMMON = ['AED', 'USD', 'EUR', 'GBP', 'SAR', 'QAR', 'KWD', 'BHD', 'OMR', 'INR']

/** Currencies to choose from: the usual ones in the UAE first, then all others by code. */
export const CURRENCIES = { common: COMMON, other: Intl.supportedValuesOf('currency').filter((c) => !COMMON.includes(c)) }

const names = new Intl.DisplayNames('en', { type: 'currency' })
export const currencyLabel = (code: string) => `${code} - ${names.of(code)}`

/** The three-letter code of an invoice, or null when it has none that can be used. */
export function currencyOf({ header }: Invoice): string | null {
  const code = header.currency?.trim().toUpperCase() ?? ''
  return /^[A-Z]{3}$/.test(code) ? code : null
}

/** The currencies used on these invoices, AED first. */
export function currenciesIn(invoices: Invoice[]): string[] {
  const codes = new Set(invoices.flatMap((i) => currencyOf(i) ?? []))
  return [...codes].sort((a, b) => Number(b === 'AED') - Number(a === 'AED') || a.localeCompare(b))
}
