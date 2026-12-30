import { createContext, useCallback, useContext, useEffect, useMemo, useState, type ReactNode } from 'react'
import { today } from '@domain/dates.ts'
import { reminders, type Reminder } from '@domain/reminders.ts'
import type { Archive, Profile, VaultDocument } from '@domain/types.ts'
import { messageOf } from '../lib/errors.ts'
import { newId } from '../lib/form.ts'
import { keyOf, type Repo, type Table, type Tables } from '../lib/repo.ts'
import { Splash, LoadError } from '../ui/Splash.tsx'

type NewDocument = Pick<VaultDocument, 'name' | 'category'> & Partial<Pick<VaultDocument, 'expires_on' | 'notes' | 'purchase_id' | 'warranty_id'>>

interface ArchiveState {
  repo: Repo
  archive: Archive
  now: string
  reminders: Reminder[]
  unread: Reminder[]
  reload(): Promise<void>
  save<T extends Table>(table: T, row: Tables[T]): Promise<Tables[T]>
  remove(table: Table, id: string): Promise<void>
  saveProfile(patch: Partial<Profile>): Promise<void>
  markRead(keys: string[]): Promise<void>
  addDocument(file: File, details: NewDocument): Promise<VaultDocument>
  removeDocument(document: VaultDocument): Promise<void>
}

const Context = createContext<ArchiveState>(null!)
export const useArchive = () => useContext(Context)

/** The current calendar day, kept right when the app stays open past midnight. */
function useToday() {
  const [now, setNow] = useState(() => today())
  useEffect(() => {
    const update = () => setNow(today())
    const timer = setInterval(update, 60_000)
    document.addEventListener('visibilitychange', update)
    return () => { clearInterval(timer); document.removeEventListener('visibilitychange', update) }
  }, [])
  return now
}

export function ArchiveProvider({ repo, children }: { repo: Repo; children: ReactNode }) {
  const [archive, setArchive] = useState<Archive | null>(null)
  const [error, setError] = useState('')
  const now = useToday()

  const reload = useCallback(async () => {
    setError('')
    try {
      setArchive(await repo.load())
    } catch (e) {
      setError(messageOf(e))
    }
  }, [repo])
  useEffect(() => { void reload() }, [reload])

  const actions = useMemo(() => {
    const change = (update: (a: Archive) => Archive) => setArchive((a) => (a ? update(a) : a))
    const save: ArchiveState['save'] = async (table, row) => {
      const saved = await repo.save(table, row)
      const key = keyOf(table) as keyof typeof saved
      change((a) => {
        const rows = a[table] as (typeof saved)[]
        const exists = rows.some((r) => r[key] === saved[key])
        return { ...a, [table]: exists ? rows.map((r) => (r[key] === saved[key] ? saved : r)) : [...rows, saved] }
      })
      return saved
    }
    // Mirrors what the database cascades, so screens are right without a reload.
    const remove = async (table: Table, id: string) => {
      await repo.remove(table, id)
      change((a) => {
        const next = { ...a, [table]: (a[table] as object[]).filter((r) => (r as Record<string, unknown>)[keyOf(table)] !== id) } as Archive
        if (table === 'purchases') {
          const gone = new Set(a.warranties.filter((w) => w.purchase_id === id).map((w) => w.id))
          next.returns = a.returns.filter((r) => r.purchase_id !== id)
          next.warranties = a.warranties.filter((w) => !gone.has(w.id))
          next.documents = a.documents.map((d) => d.purchase_id === id || (d.warranty_id && gone.has(d.warranty_id))
            ? { ...d, purchase_id: d.purchase_id === id ? null : d.purchase_id, warranty_id: d.warranty_id && gone.has(d.warranty_id) ? null : d.warranty_id } : d)
        }
        if (table === 'documents') next.purchases = a.purchases.map((p) => (p.receipt_id === id ? { ...p, receipt_id: null } : p))
        if (table === 'warranties') next.documents = a.documents.map((d) => (d.warranty_id === id ? { ...d, warranty_id: null } : d))
        return next
      })
    }
    return {
      save, remove,
      saveProfile: async (patch: Partial<Profile>) => {
        const profile = await repo.saveProfile(patch)
        change((a) => ({ ...a, profile: { ...a.profile, ...profile } }))
      },
      markRead: async (keys: string[]) => {
        if (!keys.length) return
        const read = await repo.markRead(keys)
        change((a) => ({ ...a, notification_reads: [...a.notification_reads, ...read] }))
      },
      addDocument: async (file: File, details: NewDocument) => {
        const storage_path = await repo.putFile('files', file)
        try {
          return await save('documents', {
            expires_on: null, notes: '', purchase_id: null, warranty_id: null, ...details,
            id: newId(), storage_path, mime_type: file.type, size_bytes: file.size, created_at: new Date().toISOString(),
          })
        } catch (e) {
          await repo.removeFiles([storage_path]).catch(() => {}) // don't leave a file nobody can see
          throw e
        }
      },
      removeDocument: async (document: VaultDocument) => {
        await repo.removeFiles([document.storage_path])
        await remove('documents', document.id)
      },
    }
  }, [repo])

  const value = useMemo<ArchiveState | null>(() => {
    if (!archive) return null
    const due = reminders(archive, now)
    const read = new Set(archive.notification_reads.map((r) => r.key))
    return { repo, archive, now, reload, ...actions, reminders: due, unread: due.filter((r) => !read.has(r.key)) }
  }, [repo, archive, now, reload, actions])

  if (!value) return error ? <LoadError message={error} retry={reload} /> : <Splash />
  return <Context value={value}>{children}</Context>
}
