import { FunctionsHttpError, type SupabaseClient } from '@supabase/supabase-js'
import { loadArchive } from '@domain/load.ts'
import { fromCode } from './errors.ts'
import { extensionFor, prepareScan } from './files.ts'
import { keyOf, type Repo, type ScanResult } from './repo.ts'

export async function callFunction<T>(db: SupabaseClient, name: string, body: object, signal?: AbortSignal): Promise<T> {
  const { data, error } = await db.functions.invoke(name, { body, signal })
  if (error instanceof FunctionsHttpError) {
    const reply = await (error.context as Response).json().catch(() => null)
    // 404: the functions haven't been deployed to this project.
    throw fromCode(error.context.status === 404 ? 'ai_not_configured' : reply?.error)
  }
  if (error) throw error
  return data as T
}

export function liveRepo(db: SupabaseClient, userId: string): Repo {
  const vault = db.storage.from('vault')
  const check = <T>({ data, error }: { data: T; error: unknown }) => {
    if (error) throw error
    return data as NonNullable<T>
  }
  return {
    demo: false,
    load: () => loadArchive(db),
    // Ids are made on the client, so trying again after a lost reply never creates a duplicate.
    save: async (table, row) => check(await db.from(table).upsert(row as never, { onConflict: keyOf(table) }).select().single()),
    remove: async (table, id) => {
      check(await db.from(table).delete().eq(keyOf(table), id))
    },
    saveProfile: async (patch) => check(await db.from('profiles').upsert({ user_id: userId, ...patch }).select().single()),
    markRead: async (keys) => check(await db.from('notification_reads').upsert(keys.map((key) => ({ key })), { onConflict: 'user_id,key' }).select()),
    putFile: async (folder, file) => {
      const path = `${userId}/${folder}/${crypto.randomUUID()}.${extensionFor(file.type)}`
      check(await vault.upload(path, file, { contentType: file.type, cacheControl: '3600' }))
      return path
    },
    removeFiles: async (paths) => {
      if (paths.length) check(await vault.remove(paths))
    },
    fileUrl: async (path, downloadAs) =>
      check(await vault.createSignedUrl(path, 3600, downloadAs ? { download: downloadAs } : undefined)).signedUrl,
    scan: async (file, signal) => callFunction<ScanResult>(db, 'scan-receipt', await prepareScan(file), signal),
    ask: async (messages) =>
      (await callFunction<{ answer: string }>(db, 'ask-keeper', {
        messages,
        time_zone: Intl.DateTimeFormat().resolvedOptions().timeZone,
      })).answer,
  }
}
