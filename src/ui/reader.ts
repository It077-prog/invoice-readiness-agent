import type { ProviderId } from '../providers'
import type { ReadResult } from '../read'

export interface OwnKey { provider: ProviderId; key: string }

const MAX_WAITS = 3

const sleep = (seconds: number, signal: AbortSignal) => new Promise<void>((resolve) => {
  const done = () => { clearTimeout(timer); signal.removeEventListener('abort', done); resolve() }
  const timer = setTimeout(done, seconds * 1000)
  signal.addEventListener('abort', done)
})

/**
 * Read one invoice through the server. Any failure comes back as a reason for "Needs review".
 * When the one-a-minute limit answers, wait and try again. Returns null when the person stopped it,
 * and 'bad-key' or 'no-credit' when the AI service turned the visitor's own key away.
 */
export async function readInvoice(
  id: string, text: string, signal: AbortSignal, onWait: (seconds: number) => void, own: OwnKey | null = null,
): Promise<ReadResult | 'bad-key' | 'no-credit' | null> {
  const fail = (reason: string): ReadResult => ({ ok: false, id, reason })
  for (let wait = 0; ; wait++) {
    if (signal.aborted) return null
    try {
      const res = await fetch('/api/extract', {
        method: 'POST', headers: { 'content-type': 'application/json', ...(own && { 'x-ai-provider': own.provider, 'x-ai-key': own.key }) }, body: JSON.stringify({ id, text }), signal,
      })
      const body = await res.json().catch(() => null)
      if (res.status === 401 && body?.badKey) return 'bad-key'
      if (res.status === 402 && body?.noCredit) return 'no-credit'
      if (res.status === 429 && body?.limit === 'day') return fail('The daily AI limit is used up. Try again later.')
      if (res.status === 429 && body?.limit === 'minute' && wait < MAX_WAITS) {
        onWait(body.retryAfter)
        await sleep(body.retryAfter, signal)
        continue
      }
      if (res.status === 429) return fail('The AI is busy: too many reads at the same time. Try again later.')
      if (!res.ok || typeof body?.ok !== 'boolean') return fail(`The server could not read this invoice (${res.status}).`)
      return body as ReadResult
    } catch {
      return signal.aborted ? null : fail('The server could not be reached.')
    }
  }
}
