import type { SupabaseClient } from '@supabase/supabase-js'
import { DEFAULT_PROFILE, type Archive } from './types.ts'

const PAGE = 1000 // PostgREST returns at most this many rows per request

async function all<T>(db: SupabaseClient, table: string, orderBy: string): Promise<T[]> {
  const rows: T[] = []
  for (;;) {
    const { data, error } = await db.from(table).select('*').order(orderBy).range(rows.length, rows.length + PAGE - 1)
    if (error) throw error
    rows.push(...(data as T[]))
    if (data.length < PAGE) return rows
  }
}

/** Reads one person's archive. `db` must carry their session: RLS does the filtering. */
export async function loadArchive(db: SupabaseClient): Promise<Archive> {
  const [profile, purchases, returns, warranties, subscriptions, documents, notification_reads] = await Promise.all([
    db.from('profiles').select('*').maybeSingle(),
    all<Archive['purchases'][number]>(db, 'purchases', 'id'),
    all<Archive['returns'][number]>(db, 'returns', 'purchase_id'),
    all<Archive['warranties'][number]>(db, 'warranties', 'id'),
    all<Archive['subscriptions'][number]>(db, 'subscriptions', 'id'),
    all<Archive['documents'][number]>(db, 'documents', 'id'),
    all<Archive['notification_reads'][number]>(db, 'notification_reads', 'key'),
  ])
  if (profile.error) throw profile.error
  return {
    profile: profile.data ?? DEFAULT_PROFILE,
    purchases, returns, warranties, subscriptions, documents, notification_reads,
  }
}
