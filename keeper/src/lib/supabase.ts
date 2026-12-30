import { createClient, type SupabaseClient } from '@supabase/supabase-js'

const url = import.meta.env.VITE_SUPABASE_URL as string | undefined
const key = import.meta.env.VITE_SUPABASE_PUBLISHABLE_KEY as string | undefined

// Email links and Google both come back with their result in the hash, and errors
// sometimes in the query. Read them before the client consumes the hash, because
// the router uses the hash as well.
const params = new URLSearchParams(location.hash.replace(/^#\/?/, ''))
const query = new URLSearchParams(location.search)
const returned = (name: string) => params.get(name) ?? query.get(name)

function returnedError(): 'expired' | 'cancelled' | 'failed' | null {
  if (returned('error_code') === 'otp_expired') return 'expired'
  if (returned('error') === 'access_denied') return 'cancelled'
  return returned('error') ? 'failed' : null
}

export const authLink = {
  recovery: params.get('type') === 'recovery' && params.has('access_token'),
  error: returnedError(),
}

/** Null when the build has no backend configured. The demo still works then. */
export const supabase: SupabaseClient | null = url && key ? createClient(url, key) : null

/** Where email links should land: this app, wherever it is hosted. */
export const appUrl = () => location.origin + location.pathname

interface AuthSettings {
  /**
   * False while the project confirms accounts by itself, which is how it runs until
   * it has a mail server. Nobody can reset a password by email then, so the sign-up
   * and reset pages say so. Turning "Confirm email" back on removes the notes.
   */
  canSendEmail: boolean
  /** The button only shows once Google is switched on in Supabase. */
  google: boolean
}
export const DEFAULT_AUTH: AuthSettings = { canSendEmail: true, google: false }

export const authSettings: Promise<AuthSettings> = url && key
  ? fetch(`${url}/auth/v1/settings`, { headers: { apikey: key } })
    .then((r) => r.json())
    .then((s) => ({ canSendEmail: !s.mailer_autoconfirm, google: !!s.external?.google }))
    .catch(() => DEFAULT_AUTH)
  : Promise.resolve(DEFAULT_AUTH)
