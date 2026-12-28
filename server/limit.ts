// Limits how often the AI is called. The count is shared by all visitors, because they share one Groq plan.
// It is kept in memory, so each running copy of the function has its own count and a restart clears it.
// It slows normal use down; a public site with a key also needs a limit outside the function (see README.md).

const DAY_MS = 24 * 60 * 60 * 1000
export const GAP_MS = 60_000 // the free plan's 8,000 tokens a minute is about one read
export const MAX_PER_DAY = 50 // about 3,300 tokens a read, against 200,000 tokens a day

export type Slot =
  | { ok: true }
  | { ok: false; limit: 'minute' | 'day'; retryAfter: number } // seconds

export function createLimiter(gapMs = GAP_MS, maxPerDay = MAX_PER_DAY) {
  let calls: number[] = []
  /** Take a slot. A read that later fails still counts, because it may have used tokens. */
  return function take(now = Date.now()): Slot {
    calls = calls.filter((t) => now - t < DAY_MS)
    const seconds = (from: number, wait: number) => Math.ceil((from + wait - now) / 1000)
    if (calls.length >= maxPerDay) return { ok: false, limit: 'day', retryAfter: seconds(calls[0]!, DAY_MS) }
    const last = calls.at(-1)
    if (last !== undefined && now - last < gapMs) return { ok: false, limit: 'minute', retryAfter: seconds(last, gapMs) }
    calls.push(now)
    return { ok: true }
  }
}
