import { createClient, type SupabaseClient, type User } from '@supabase/supabase-js'

const cors = {
  'Access-Control-Allow-Origin': '*', // Safe: requests carry a bearer token, never cookies.
  'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type',
  'Access-Control-Allow-Methods': 'POST, OPTIONS',
}

/** An error whose code the app knows how to explain. */
export class HttpError extends Error {
  constructor(readonly status: number, readonly code: string) {
    super(code)
  }
}

export interface Caller {
  user: User
  /** Acts as the signed-in person, so row level security applies. */
  db: SupabaseClient
  /** Bypasses row level security. Only for allowances and account deletion. */
  admin: SupabaseClient
}

// Newer Supabase projects provide a JSON map of keys, older ones a single key.
function projectKey(current: string, legacy: string): string {
  const keys = Deno.env.get(current)
  const key = keys ? (JSON.parse(keys) as Record<string, string>).default : Deno.env.get(legacy)
  if (!key) throw new Error(`Missing ${current} or ${legacy}`)
  return key
}

export function serve(handler: (body: unknown, caller: Caller) => Promise<unknown>) {
  Deno.serve(async (req) => {
    if (req.method === 'OPTIONS') return new Response(null, { headers: cors })
    const reply = (status: number, body: unknown) => Response.json(body, { status, headers: cors })
    try {
      if (req.method !== 'POST') throw new HttpError(405, 'method_not_allowed')
      const token = req.headers.get('Authorization')?.replace(/^Bearer /i, '')
      if (!token) throw new HttpError(401, 'not_signed_in')
      const url = Deno.env.get('SUPABASE_URL')!
      const options = { auth: { persistSession: false, autoRefreshToken: false } }
      const db = createClient(url, projectKey('SUPABASE_PUBLISHABLE_KEYS', 'SUPABASE_ANON_KEY'), {
        ...options,
        global: { headers: { Authorization: `Bearer ${token}` } },
      })
      const { data, error } = await db.auth.getUser(token)
      if (error || !data.user) throw new HttpError(401, 'not_signed_in')
      const admin = createClient(url, projectKey('SUPABASE_SECRET_KEYS', 'SUPABASE_SERVICE_ROLE_KEY'), options)
      const body = await req.json().catch(() => {
        throw new HttpError(400, 'bad_request')
      })
      return reply(200, await handler(body, { user: data.user, db, admin }))
    } catch (error) {
      if (error instanceof HttpError) return reply(error.status, { error: error.code })
      console.error(error)
      return reply(500, { error: 'internal' })
    }
  })
}
