export const INSIGHT_PROVIDERS = ['openai_gpt4', 'anthropic_claude', 'google_gemini'] as const

export type SupportedInsightProvider = (typeof INSIGHT_PROVIDERS)[number]

const KEY_SOURCES: Record<SupportedInsightProvider, { column: string; env: string }> = {
  openai_gpt4: { column: 'openai_api_key', env: 'OPENAI_API_KEY' },
  anthropic_claude: { column: 'anthropic_claude_api_key', env: 'ANTHROPIC_API_KEY' },
  google_gemini: { column: 'google_gemini_api_key', env: 'GEMINI_API_KEY' },
}

export function isSupportedProvider(provider: string): provider is SupportedInsightProvider {
  return (INSIGHT_PROVIDERS as readonly string[]).includes(provider)
}

export function resolveInsightApiKey(
  provider: SupportedInsightProvider,
  profile: Record<string, string | null | undefined>
): string | null {
  const source = KEY_SOURCES[provider]
  const fromProfile = profile[source.column]
  if (typeof fromProfile === 'string' && fromProfile.trim()) return fromProfile.trim()
  const fromEnv = process.env[source.env]
  if (typeof fromEnv === 'string' && fromEnv.trim()) return fromEnv.trim()
  return null
}
