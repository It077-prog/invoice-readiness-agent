import { expect, test } from 'vitest'
import { CONDITIONAL_FIELDS, FIELDS } from '../src/fields'
import { fullName, officialName, partOf, plainLabel, plainName } from '../src/plain'

const checked = [...FIELDS, ...CONDITIONAL_FIELDS].filter((f) => f.owner !== 'setup')

test('every checked field has a short name', () => {
  // Item name and Item description are already plain, so only those may match the official name.
  expect(checked.filter((f) => plainName(f.no) === f.name).map((f) => f.no)).toEqual([50, 51])
})

test('no two fields share a short name inside one part, or a full name', () => {
  const part = checked.map((f) => `${partOf(f.no)}|${plainName(f.no)}`)
  expect(part.filter((n, i) => part.indexOf(n) !== i)).toEqual([])
  const full = checked.map((f) => fullName(f.no))
  expect(full.filter((n, i) => full.indexOf(n) !== i)).toEqual([])
})

test('names read well', () => {
  expect(fullName(27)).toBe('Buyer city')
  expect(fullName(24)).toBe('Buyer tax number (TRN)')
  expect(fullName(47)).toBe('Line: VAT rate')
  expect(fullName(32)).toBe('Total VAT')
  expect(partOf(2)).toBe('Invoice')
  expect(partOf(53)).toBe('Seller')
  expect(officialName(27)).toBe('Buyer city')
})

test('a label keeps its row', () => {
  expect(plainLabel('Line 2: Invoiced quantity')).toBe('Line 2: Quantity')
  expect(plainLabel('Invoice total tax amount')).toBe('Total VAT')
  expect(plainLabel('Something else')).toBe('Something else')
})
