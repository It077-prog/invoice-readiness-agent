// Used only when there is no API key: hand-written answers for the 20 sample invoices.
import { readFileSync } from 'node:fs'
import { join } from 'node:path'
import { answerInvoices } from '../src/answers.js'
import type { ReadResult } from '../src/read.js'

export const sampleText = (id: string) => readFileSync(join(process.cwd(), 'data/invoices', `${id}.txt`), 'utf8')

const normal = (text: string) => text.replace(/\r\n/g, '\n').trim()

export function preparedAnswer(id: string, invoiceText: string): ReadResult {
  // Matched by the full text, never by id: an edited sample must not get the old answer.
  const sample = answerInvoices.find((a) => normal(sampleText(a.id)) === normal(invoiceText))
  if (!sample) return { ok: false, id, reason: 'No API key is set, so only the 20 sample invoices can be read.' }
  return { ok: true, source: 'prepared', invoice: { ...sample, id } }
}
