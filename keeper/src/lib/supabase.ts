import { createClient, type SupabaseClient } from '@supabase/supabase-js'

const url = import.meta.env.VITE_SUPABASE_URL as string | undefined
const key = import.meta.env.VITE_SUPABASE_PUBLISHABLE_KEY as string | undefined

// Email links come back as #access_token=…&type=recovery. Read it before the
// client consumes the hash, because the router uses the hash as well.
const params = new URLSearchParams(location.hash.replace(/^#\/?/, ''))
export const authLink = {
  recovery: params.get('type') === 'recovery' && params.has('access_token'),
  error: params.get('error_description'),
}

/** Null when the build has no backend configured. The demo still works then. */
export const supabase: SupabaseClient | null = url && key ? createClient(url, key) : null

/** Where email links should land: this app, wherever it is hosted. */
export const appUrl = () => location.origin + location.pathname

/**
 * False while the project confirms accounts by itself, which is how it runs until
 * it has a mail server. Nobody can reset a password by email then, so the sign-up
 * and reset pages say so. Turning "Confirm email" back on removes the notes.
 */
export const canSendEmail: Promise<boolean> = url && key
  ? fetch(`${url}/auth/v1/settings`, { headers: { apikey: key } })
    .then(async (r) => !r.ok || !(await r.json()).mailer_autoconfirm)
    .catch(() => true)
  : Promise.resolve(true)
