import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { createLimiter } from '../server/limit'
import { sampleText } from '../server/prepared'

const MIN = 60_000

describe('limiter', () => {
  it('allows one read a minute', () => {
    const take = createLimiter()
    expect(take(0)).toEqual({ ok: true })
    expect(take(20_000)).toEqual({ ok: false, limit: 'minute', retryAfter: 40 })
    expect(take(MIN)).toEqual({ ok: true })
  })

  it('stops at the daily number and opens again a day after the first read', () => {
    const take = createLimiter(MIN, 2)
    take(0)
    take(MIN)
    expect(take(2 * MIN)).toEqual({ ok: false, limit: 'day', retryAfter: 24 * 3600 - 120 })
    expect(take(24 * 60 * MIN)).toEqual({ ok: true })
  })

  it('does not count refused reads', () => {
    const take = createLimiter(MIN, 2)
    take(0)
    for (let t = 1; t < 50; t++) take(t)
    expect(take(MIN)).toEqual({ ok: true })
  })
})

describe('api/extract', () => {
  let api: typeof import('../api/extract')
  const network = vi.fn<typeof fetch>(async () => new Response('{}', { status: 401 }))
  const post = (text: string) =>
    api.POST(new Request('http://localhost/api/extract', { method: 'POST', body: JSON.stringify({ id: 'x', text }) }))

  beforeEach(async () => {
    vi.resetModules() // a new limiter for each test
    network.mockClear()
    vi.stubGlobal('fetch', network)
    vi.stubEnv('GROQ_API_KEY', 'test-key-not-real')
    api = await import('../api/extract')
  })
  afterEach(() => { vi.unstubAllEnvs(); vi.unstubAllGlobals() })

  it('refuses a second read in the same minute without calling the AI', async () => {
    expect((await post(sampleText('01'))).status).toBe(200)
    const calls = network.mock.calls.length
    const second = await post(sampleText('02'))
    expect(second.status).toBe(429)
    expect(Number(second.headers.get('retry-after'))).toBeGreaterThan(0)
    expect(await second.json()).toMatchObject({ limit: 'minute' })
    expect(network.mock.calls.length).toBe(calls)
  })

  it('does not use up the minute on text that is never sent', async () => {
    expect((await post('PROFORMA INVOICE')).status).toBe(200)
    expect((await post('')).status).toBe(200)
    expect(network).not.toHaveBeenCalled()
    expect((await post(sampleText('01'))).status).toBe(200)
  })

  it('does not limit prepared answers', async () => {
    vi.stubEnv('GROQ_API_KEY', '')
    for (const id of ['01', '02', '03']) expect((await post(sampleText(id))).status).toBe(200)
  })

  describe('with the visitor\'s own key', () => {
    const OWN = `gsk_${'a'.repeat(40)}`
    const own = (key: string, text = sampleText('01')) => api.POST(new Request('http://localhost/api/extract', {
      method: 'POST', body: JSON.stringify({ id: 'x', text }), headers: { 'x-ai-key': key, 'x-ai-provider': 'groq' },
    }))
    const answer = (status: number, headers: Record<string, string> = {}) =>
      network.mockImplementation(async () => new Response(JSON.stringify({ error: { message: OWN } }), { status, headers: { 'content-type': 'application/json', 'retry-after-ms': '1', ...headers } }))
    const sentKeys = () => network.mock.calls.map(([, init]) => new Headers(init?.headers).get('authorization'))
    afterEach(() => { network.mockImplementation(async () => new Response('{}', { status: 401 })) })

    it('uses that key and never the server key, without the shared limit', async () => {
      answer(400)
      for (let i = 0; i < 3; i++) expect((await own(OWN)).status).toBe(200)
      expect(new Set(sentKeys())).toEqual(new Set([`Bearer ${OWN}`]))
    })

    it('reports a refused key, does not fall back to the server key, and never repeats the key', async () => {
      answer(401)
      const res = await own(OWN)
      expect([res.status, await res.text()]).toEqual([401, '{"badKey":true}'])
      expect(sentKeys()).toEqual([`Bearer ${OWN}`])
    })

    it.each(['hello', 'gsk_short', `sk-${'a'.repeat(40)}`, `gsk_${'a'.repeat(300)}`])('refuses %j without calling anyone', async (key) => {
      expect((await own(key)).status).toBe(401)
      expect(network).not.toHaveBeenCalled()
    })

    it.each([['20', 'minute'], ['4000', 'day']])('passes on a wait of %s seconds as a %s limit', async (wait, limit) => {
      answer(429, { 'retry-after': wait })
      const res = await own(OWN)
      expect([res.status, await res.json()]).toEqual([429, { limit, retryAfter: Number(wait) }])
    })

    it('still stops other documents before the call', async () => {
      expect(await (await own(OWN, 'PROFORMA INVOICE')).json()).toMatchObject({ ok: false, notTaxInvoice: true })
      expect(network).not.toHaveBeenCalled()
    })
  })

  it('says which mode is on, and nothing about the key', async () => {
    expect(await api.GET().text()).toBe('{"mode":"ai"}')
    vi.stubEnv('GROQ_API_KEY', ' ')
    expect(await api.GET().text()).toBe('{"mode":"prepared"}')
  })
})
