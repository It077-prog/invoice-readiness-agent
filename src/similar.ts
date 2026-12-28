import type { ReviewItem, Row } from './workflow'

/**
 * Other open questions that ask exactly the same thing, so one answer can fit all of them.
 * The person still decides whether to use it. Reused numbers are always answered one by one.
 */
export function similarQuestions(item: ReviewItem, review: ReviewItem[], rows: Row[]): ReviewItem[] {
  const byId = new Map(rows.map((r) => [r.item.id, r]))
  const about = (q: ReviewItem): string | null => {
    const read = byId.get(q.itemIds[0]!)?.item.read
    if (q.kind === 'duplicate' || !read) return null
    if (q.kind === 'read') return q.reason
    if (!read.ok) return null
    const h = read.invoice.header
    if (q.kind === 'value') return JSON.stringify([q.key.split(':').at(-1), q.reason, h.sellerTaxId, h.sellerEAddress])
    const buyer = [h.buyerName, h.buyerTaxId].map((v) => v?.trim().toLowerCase() ?? '')
    return buyer.some(Boolean) ? JSON.stringify([q.reason, ...buyer]) : null // an unnamed buyer could be anyone
  }
  const wanted = about(item)
  return wanted === null ? [] : review.filter((q) => q.key !== item.key && q.kind === item.kind && about(q) === wanted)
}
