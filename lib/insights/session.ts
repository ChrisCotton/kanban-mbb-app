import type { NextApiRequest, NextApiResponse } from 'next'
import { getApiSupabaseClient } from '../supabase-api'
import { readBearerAuthorization } from '../supabase-route-user'

export async function requireSessionUser(
  req: NextApiRequest,
  res: NextApiResponse
): Promise<string | null> {
  const header = readBearerAuthorization(req.headers)
  if (!header?.startsWith('Bearer ')) {
    res.status(401).json({ error: 'Authentication required' })
    return null
  }

  const token = header.slice('Bearer '.length).trim()
  if (!token) {
    res.status(401).json({ error: 'Authentication required' })
    return null
  }

  const { data, error } = await getApiSupabaseClient().auth.getUser(token)
  if (error || !data.user) {
    res.status(401).json({ error: 'Invalid authentication token' })
    return null
  }

  return data.user.id
}

export function parseWindowDays(value: unknown, fallback?: 7 | 30 | 90): 7 | 30 | 90 | null {
  if (value === undefined || value === null || value === '') {
    return fallback ?? null
  }
  const parsed = Number(Array.isArray(value) ? value[0] : value)
  if (parsed === 7 || parsed === 30 || parsed === 90) return parsed
  return null
}
