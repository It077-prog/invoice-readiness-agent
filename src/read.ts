// The outcome of reading one invoice. Shared by the server and the screens: no API code here.
import { checkInvoice, type CheckResult } from './check'
import { FIELDS, type Invoice } from './fields'

export interface Usage { inputTokens: number; outputTokens: number }

/** Why the AI service turned the call away, when trying again or changing the key can help. */
export type CallStop = { kind: 'key' } | { kind: 'credit' } | { kind: 'limit'; retryAfter: number } // seconds

export type ReadResult =
  // 'prepared' is a hand-written answer shown when there is no API key. Label it, and never score it.
  | { ok: true; source: 'ai'; model: string; invoice: Invoice; usage: Usage }
  | { ok: true; source: 'prepared'; invoice: Invoice }
  // notTaxInvoice: stopped by the title before any AI call, not a failure to read.
  | { ok: false; id: string; reason: string; usage?: Usage; notTaxInvoice?: true; stop?: CallStop }

/** Check a read invoice, or put a failed read in "Needs review" with its reason. */
export function checkRead(read: ReadResult): CheckResult {
  if (read.ok) return checkInvoice(read.invoice)
  return {
    invoiceId: read.id,
    status: 'review',
    checked: 0,
    score: null,
    reviewReason: read.reason,
    findings: [],
    setupFields: FIELDS.filter((f) => f.owner === 'setup').map((f) => f.no),
  }
}
