import { supabase } from './supabase'
import { isAbortLikeError } from './is-abort-error'

/** Shared in-flight getSession so Calendar / Goals / Categories do not stampede the auth lock. */
let inFlight: Promise<string | null> | null = null

/**
 * Read the Supabase access token from localStorage.
 * Avoids auth.getSession(), which waits on a process lock that can stall the tab.
 */
export function readStoredAccessToken(): string | null {
  if (typeof window === 'undefined') return null
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL
  if (!url) return null
  try {
    const ref = new URL(url).hostname.split('.')[0]
    const raw = window.localStorage.getItem(`sb-${ref}-auth-token`)
    if (!raw) return null
    const parsed = JSON.parse(raw)
    const token = parsed?.access_token || parsed?.currentSession?.access_token
    return typeof token === 'string' && token.length > 0 ? token : null
  } catch {
    return null
  }
}

/**
 * Returns the current access token from the local session, or null.
 * Safe against lock timeouts and undefined `data` shapes from supabase-js.
 */
export async function getClientAccessToken(): Promise<string | null> {
  const stored = readStoredAccessToken()
  if (stored) return stored
  if (inFlight) return inFlight

  inFlight = (async () => {
    try {
      const { data, error } = await supabase.auth.getSession()
      if (error && !isAbortLikeError(error)) {
        console.warn('[auth] getSession error:', error.message)
      }
      return data?.session?.access_token ?? null
    } catch (e) {
      if (!isAbortLikeError(e)) {
        console.warn('[auth] getSession failed:', e)
      }
      return null
    } finally {
      inFlight = null
    }
  })()

  return inFlight
}
