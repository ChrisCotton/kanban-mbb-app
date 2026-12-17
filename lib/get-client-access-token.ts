import { supabase } from './supabase'
import { isAbortLikeError } from './is-abort-error'

/** Shared in-flight getSession so Calendar / Goals / Categories do not stampede the auth lock. */
let inFlight: Promise<string | null> | null = null

/** getSession() can wait forever when an auth callback still holds the process lock. */
const GET_SESSION_TIMEOUT_MS = 8_000

function withTimeout<T>(promise: Promise<T>, ms: number): Promise<T> {
  return new Promise<T>((resolve, reject) => {
    const id = setTimeout(() => {
      reject(Object.assign(new Error('getSession timed out'), { name: 'AbortError' }))
    }, ms)
    promise.then(
      (value) => {
        clearTimeout(id)
        resolve(value)
      },
      (error) => {
        clearTimeout(id)
        reject(error)
      }
    )
  })
}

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
      const { data, error } = await withTimeout(supabase.auth.getSession(), GET_SESSION_TIMEOUT_MS)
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
