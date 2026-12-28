import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { readInvoice } from '../src/ui/reader'

const json = (body: unknown, status = 200) => new Response(JSON.stringify(body), { status })
const good = { ok: false, id: 'x', reason: 'made up' }
const go = (respond: () => Response | Promise<Response>, signal = new AbortController().signal) => {
  const f = vi.fn(async () => respond())
  vi.stubGlobal('fetch', f)
  const onWait = vi.fn()
  return { f, onWait, result: readInvoice('x', 'text', signal, onWait) }
}
beforeEach(() => { vi.useFakeTimers() })
afterEach(() => { vi.useRealTimers(); vi.unstubAllGlobals() })

describe('reading from the screens', () => {
  it('waits for the one-a-minute limit, then reads', async () => {
    const answers = [json({ limit: 'minute', retryAfter: 40 }, 429), json(good)]
    const { f, onWait, result } = go(() => answers.shift()!)
    await vi.advanceTimersByTimeAsync(39_000)
    expect(f).toHaveBeenCalledTimes(1)
    await vi.advanceTimersByTimeAsync(1_000)
    expect(await result).toEqual(good)
    expect(onWait).toHaveBeenCalledWith(40)
  })

  it('gives up with a reason after three waits', async () => {
    const { f, result } = go(() => json({ limit: 'minute', retryAfter: 60 }, 429))
    await vi.advanceTimersByTimeAsync(200_000)
    expect(await result).toMatchObject({ ok: false, reason: expect.stringContaining('busy') })
    expect(f).toHaveBeenCalledTimes(4)
  })

  it.each([
    ['daily limit', () => json({ limit: 'day', retryAfter: 9999 }, 429), 'daily'],
    ['server error', () => new Response('<html>', { status: 500 }), '500'],
    ['answer that is not a read', () => json({ hello: 1 }), '200'],
    ['no connection', () => { throw new TypeError('offline') }, 'reached'],
  ])('turns a %s into a reason', async (_name, respond, reason) => {
    expect(await go(respond).result).toMatchObject({ ok: false, reason: expect.stringContaining(reason) })
  })

  it('sends the own key only when there is one, and reports a refused key', async () => {
    const f = vi.fn<typeof fetch>(async () => json({ badKey: true }, 401))
    vi.stubGlobal('fetch', f)
    const signal = new AbortController().signal
    expect(await readInvoice('x', 't', signal, vi.fn(), { provider: 'groq', key: 'gsk_test' })).toBe('bad-key')
    await readInvoice('x', 't', signal, vi.fn())
    expect(f.mock.calls.map(([, init]) => new Headers(init!.headers).get('x-ai-key'))).toEqual(['gsk_test', null])
  })

  it('reports an account without credit', async () => {
    expect(await go(() => json({ noCredit: true }, 402)).result).toBe('no-credit')
  })

  it('stops while waiting', async () => {
    const control = new AbortController()
    const { f, result } = go(() => json({ limit: 'minute', retryAfter: 60 }, 429), control.signal)
    await vi.advanceTimersByTimeAsync(5_000)
    control.abort()
    expect(await result).toBeNull()
    expect(f).toHaveBeenCalledTimes(1)
  })
})
