// The one Vercel Function. POST { id, text } and get a ReadResult. GET says which mode is on.
import { z } from 'zod'
import { createClient, extractInvoice, extractWithKey, stopBeforeCall } from '../server/extract.js'
import { createLimiter } from '../server/limit.js'
import { preparedAnswer } from '../server/prepared.js'
import { isProvider, keyProblem } from '../src/providers.js'

const Body = z.object({ id: z.string().min(1).max(100), text: z.string() })
const takeSlot = createLimiter()
/** A visitor's own key, and which AI service it is for. Used for this one call only: never saved, logged or sent back. */
const KEY_HEADER = 'x-ai-key'
const PROVIDER_HEADER = 'x-ai-provider'
const MAX_BODY = 1_500_000 // characters; the screens send at most 200 KB of text, which JSON can make longer
const LONG_WAIT = 300 // seconds; a longer wait means a daily limit, not the one a minute
const groqKey = () => process.env.GROQ_API_KEY?.trim()

export function GET(): Response {
  return Response.json({ mode: groqKey() ? 'ai' : 'prepared' }, { headers: { 'cache-control': 'no-store' } })
}

export async function POST(request: Request): Promise<Response> {
  // Browsers say where a request comes from. Another website must not use a visitor's browser to call this.
  const site = request.headers.get('sec-fetch-site')
  if (site && site !== 'same-origin') return Response.json({ error: 'Open the app to use this.' }, { status: 403 })
  const tooLong = () => Response.json({ error: 'The request is too long.' }, { status: 413 })
  if (Number(request.headers.get('content-length')) > MAX_BODY) return tooLong()
  const raw = await request.text().catch(() => '')
  if (raw.length > MAX_BODY) return tooLong()
  const body = Body.safeParse(json(raw))
  if (!body.success) return Response.json({ error: 'Send an id and the invoice text.' }, { status: 400 })

  const { id, text } = body.data
  const ownKey = request.headers.get(KEY_HEADER)?.trim()
  if (ownKey) return readWithOwnKey(request.headers.get(PROVIDER_HEADER), ownKey, id, text)
  const apiKey = groqKey()
  if (!apiKey) return Response.json(preparedAnswer(id, text))

  // Text that never reaches the AI does not use up a slot.
  const stopped = stopBeforeCall(id, text)
  if (stopped) return Response.json(stopped)
  const slot = takeSlot()
  if (!slot.ok) {
    return Response.json(
      { limit: slot.limit, retryAfter: slot.retryAfter },
      { status: 429, headers: { 'retry-after': String(slot.retryAfter) } },
    )
  }
  // A failed read is a normal result with a reason, so it is also a 200.
  return Response.json(await extractInvoice(createClient(apiKey), id, text))
}

function json(raw: string): unknown {
  try { return JSON.parse(raw) } catch { return null }
}

/** The visitor's own account sets the limits here, so the shared limit does not apply. */
async function readWithOwnKey(provider: string | null, key: string, id: string, text: string): Promise<Response> {
  if (!isProvider(provider)) return Response.json({ error: 'Unknown AI service.' }, { status: 400 })
  if (keyProblem(provider, key)) return Response.json({ badKey: true }, { status: 401 })
  const read = await extractWithKey(provider, key, id, text)
  if (read.ok || !read.stop) return Response.json(read)
  if (read.stop.kind === 'key') return Response.json({ badKey: true }, { status: 401 })
  if (read.stop.kind === 'credit') return Response.json({ noCredit: true }, { status: 402 })
  const { retryAfter } = read.stop
  return Response.json(
    { limit: retryAfter > LONG_WAIT ? 'day' : 'minute', retryAfter },
    { status: 429, headers: { 'retry-after': String(retryAfter) } },
  )
}
