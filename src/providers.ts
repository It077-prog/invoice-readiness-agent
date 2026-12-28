// The AI services a visitor can use with their own key. Shared by the screens and the server: no API code here.
export const PROVIDER_IDS = ['groq', 'openai', 'claude', 'gemini'] as const
export type ProviderId = (typeof PROVIDER_IDS)[number]

export interface Provider {
  name: string
  model: string
  keysUrl: string
  prefix: string // how a key starts; empty when the provider does not say
  measured: boolean // is there a score for this model on the accuracy screen?
}

export const PROVIDERS: Record<ProviderId, Provider> = {
  groq: { name: 'Groq', model: 'openai/gpt-oss-120b', keysUrl: 'https://console.groq.com/keys', prefix: 'gsk_', measured: true },
  openai: { name: 'OpenAI', model: 'gpt-6.2-sol', keysUrl: 'https://platform.openai.com/api-keys', prefix: 'sk-', measured: false },
  claude: { name: 'Claude', model: 'claude-opus-5-6', keysUrl: 'https://platform.claude.com/settings/keys', prefix: 'sk-ant-', measured: false },
  gemini: { name: 'Gemini', model: 'gemini-helium', keysUrl: 'https://aistudio.google.com/apikey', prefix: '', measured: false },
}

export const isProvider = (id: unknown): id is ProviderId => PROVIDER_IDS.includes(id as ProviderId)

/** Which other provider the key clearly belongs to. The longest prefix wins: Claude keys also start with "sk-". */
function ownerOf(key: string): ProviderId | undefined {
  return PROVIDER_IDS.filter((id) => PROVIDERS[id].prefix && key.startsWith(PROVIDERS[id].prefix))
    .sort((a, b) => PROVIDERS[b].prefix.length - PROVIDERS[a].prefix.length)[0]
}

/** Why the key cannot be for this provider, or null. It stops a key from being sent to the wrong company. */
export function keyProblem(provider: ProviderId, key: string): string | null {
  const { name, prefix } = PROVIDERS[provider]
  const owner = ownerOf(key)
  if (owner && owner !== provider) return `That looks like a key for ${PROVIDERS[owner].name}, not for ${name}.`
  if (prefix && owner !== provider) return `That does not look like a key for ${name}: those start with ${prefix}`
  return /^[\w.-]{20,300}$/.test(key) ? null : `That does not look like a key for ${name}.`
}
