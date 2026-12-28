import type { Item } from './workflow'

/** Why a text cannot be added as an invoice, or null when it can. Two real invoices never have exactly the same text. */
export function addProblem(text: string, items: Pick<Item, 'name' | 'text'>[]): string | null {
  const plain = (t: string) => t.replace(/\s+/g, ' ').trim()
  const wanted = plain(text)
  if (wanted === '') return 'it is empty'
  const same = items.find((i) => plain(i.text) === wanted)
  return same ? `same text as ${same.name}` : null
}
