// Asks one AI service for one invoice. Every service gets the same instructions and the same structure,
// and gives back the same kind of reply, so the rules after it do not depend on the service.
// The SDKs are loaded only when used, which keeps the function quick to start.
import type { CallStop, Usage } from '../src/read.js'
import { PROVIDERS, type ProviderId } from '../src/providers.js'

export interface Question { system: string; user: string; schema: Record<string, unknown> }
export type Reply =
  | { ok: true; answer: string; model: string; usage: Usage }
  | { ok: false; reason: string; usage?: Usage; stop?: CallStop }
export type Ask = (question: Question) => Promise<Reply>
export interface AskOptions { fetch?: typeof fetch; timeout?: number }

// Two attempts of 120 s stay under the 300 s that vercel.json allows.
const TIMEOUT_MS = 120_000
const MAX_RETRIES = 1
const MAX_TOKENS = 16_000 // these models think first, and that counts too

export const CUT_OFF = 'The AI answer was cut off.'
export const NOT_FINISHED = 'The AI stopped before finishing.'
const DECLINED = 'The AI declined to read this document.'

type ErrorClass = abstract new (...args: never[]) => Error
/** The error types that the Groq, OpenAI and Anthropic SDKs all have. */
interface Errors {
  APIConnectionTimeoutError: ErrorClass
  APIConnectionError: ErrorClass
  APIError: abstract new (...args: never[]) => Error & { status?: number; headers?: Headers }
}

const NO_CREDIT = /insufficient_quota|credit balance is too low|credit_balance_too_low/i
const BAD_KEY = /API_KEY_INVALID|API key not valid|API key expired/i // Gemini answers 400 to a bad key

/** Fixed wording: the original error may hold request details that should not reach the browser. */
function failureOf(status: number | undefined, detail: string, headers?: Headers): Reply {
  if (status === 401 || status === 403 || (status === 400 && BAD_KEY.test(detail))) {
    return { ok: false, reason: 'The AI service refused the API key.', stop: { kind: 'key' } }
  }
  if (status === 402 || NO_CREDIT.test(detail)) {
    return { ok: false, reason: 'The account for this API key has no credit left.', stop: { kind: 'credit' } }
  }
  if (status === 429) {
    const seconds = Math.ceil(Number(headers?.get('retry-after')))
    return { ok: false, reason: OVER_LIMIT, stop: { kind: 'limit', retryAfter: seconds > 0 ? seconds : 60 } }
  }
  if (status === 413) return { ok: false, reason: 'The invoice is too long for the AI plan limit.' }
  return { ok: false, reason: `The AI service returned an error (${status ?? 'no status'}).` }
}
export const OVER_LIMIT = 'The AI service is over its usage limit.'
const TOO_SLOW: Reply = { ok: false, reason: 'The AI service took too long to answer.' }
const NOT_REACHED: Reply = { ok: false, reason: 'The AI service could not be reached.' }

export function failure(error: unknown, sdk: Errors): Reply {
  if (error instanceof sdk.APIConnectionTimeoutError) return TOO_SLOW
  if (error instanceof sdk.APIConnectionError) return NOT_REACHED
  if (error instanceof sdk.APIError) return failureOf(error.status, `${error.message} ${'code' in error ? error.code : ''}`, error.headers)
  return { ok: false, reason: 'The AI call failed.' }
}

async function openai(key: string, { system, user, schema }: Question, options: AskOptions): Promise<Reply> {
  const { default: OpenAI } = await import('openai')
  // Set to null so that nothing from the server's own settings is used with a visitor's key.
  const client = new OpenAI({ apiKey: key, organization: null, project: null, timeout: TIMEOUT_MS, maxRetries: MAX_RETRIES, ...options })
  try {
    const r = await client.responses.create({
      model: PROVIDERS.openai.model,
      instructions: system,
      input: user,
      reasoning: { effort: 'low' },
      max_output_tokens: MAX_TOKENS,
      text: { format: { type: 'json_schema', name: 'invoice', strict: true, schema } },
      store: false,
    })
    const usage = { inputTokens: r.usage?.input_tokens ?? 0, outputTokens: r.usage?.output_tokens ?? 0 }
    if (r.status !== 'completed') {
      return { ok: false, reason: r.incomplete_details?.reason === 'max_output_tokens' ? CUT_OFF : NOT_FINISHED, usage }
    }
    const refused = r.output.some((o) => o.type === 'message' && o.content.some((c) => c.type === 'refusal'))
    return refused ? { ok: false, reason: DECLINED, usage } : { ok: true, answer: r.output_text, model: r.model, usage }
  } catch (error) {
    return failure(error, OpenAI)
  }
}

const CLAUDE_STOPS: Record<string, string> = {
  max_tokens: CUT_OFF, refusal: DECLINED, schema_enforcement_failed: 'The AI answer did not match the invoice structure.',
}

async function claude(key: string, { system, user, schema }: Question, options: AskOptions): Promise<Reply> {
  const { default: Anthropic } = await import('@anthropic-ai/sdk')
  const client = new Anthropic({ apiKey: key, authToken: null, timeout: TIMEOUT_MS, maxRetries: MAX_RETRIES, ...options })
  try {
    // No fallback model for a declined read: older models allow far fewer "or null" fields than this structure has.
    const r = await client.messages.create({
      model: PROVIDERS.claude.model,
      max_tokens: MAX_TOKENS,
      system,
      output_config: { effort: 'medium', format: { type: 'json_schema', schema } },
      messages: [{ role: 'user', content: user }],
    })
    const usage = { inputTokens: r.usage.input_tokens, outputTokens: r.usage.output_tokens }
    if (r.stop_reason !== 'end_turn') return { ok: false, reason: CLAUDE_STOPS[r.stop_reason ?? ''] ?? NOT_FINISHED, usage }
    return { ok: true, answer: r.content.findLast((b) => b.type === 'text')?.text ?? '', model: r.model, usage }
  } catch (error) {
    return failure(error, Anthropic)
  }
}

async function gemini(key: string, { system, user, schema }: Question, options: AskOptions): Promise<Reply> {
  const { GoogleGenAI } = await import('@google/genai')
  const timeout = options.timeout ?? TIMEOUT_MS
  const client = new GoogleGenAI({ apiKey: key, enterprise: false, httpOptions: { timeout, ...(options.fetch && { fetch: options.fetch }) } })
  try {
    const r = await client.interactions.create({
      model: PROVIDERS.gemini.model,
      system_instruction: system,
      input: user,
      generation_config: { max_output_tokens: MAX_TOKENS, thinking_level: 'low' },
      response_format: { type: 'text', mime_type: 'application/json', schema },
      store: false,
    }, { maxRetries: MAX_RETRIES, timeout })
    const usage = { inputTokens: r.usage?.total_input_tokens ?? 0, outputTokens: r.usage?.total_output_tokens ?? 0 }
    if (r.status !== 'completed') return { ok: false, reason: r.status === 'incomplete' ? CUT_OFF : NOT_FINISHED, usage }
    return { ok: true, answer: r.output_text ?? '', model: r.model ?? PROVIDERS.gemini.model, usage }
  } catch (error) {
    // This SDK does not export the error types this call throws, so read their fields.
    const { status, headers, name = '', message = '' } = error as { status?: number; headers?: Headers; name?: string; message?: string }
    if (typeof status === 'number') return failureOf(status, message, headers)
    return /timeout|abort/i.test(name) ? TOO_SLOW : NOT_REACHED
  }
}

const SERVICES = { openai, claude, gemini }
export const askOther = (provider: Exclude<ProviderId, 'groq'>, key: string, options: AskOptions = {}): Ask =>
  (question) => SERVICES[provider](key, question, options)
