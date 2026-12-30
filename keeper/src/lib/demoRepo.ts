import type { Archive } from '@domain/types.ts'
import { demoArchive, sampleReceipt } from './demoData.ts'
import { AppError, fromCode } from './errors.ts'
import { keyOf, type Repo } from './repo.ts'

/** Lives in memory only. Reloading brings the original samples back. */
export function demoRepo(): Repo {
  const { archive, files } = demoArchive()
  const urls = new Map<string, string>()
  for (const [path, file] of files) urls.set(path, `data:${file.mime};charset=utf-8,${encodeURIComponent(file.body)}`)

  const forget = <K extends 'returns' | 'warranties'>(table: K, purchaseId: string) => {
    archive[table] = (archive[table] as { purchase_id: string | null }[]).filter((r) => r.purchase_id !== purchaseId) as Archive[K]
  }

  return {
    demo: true,
    load: async () => structuredClone(archive),
    save: async (table, row) => {
      const key = keyOf(table) as keyof typeof row
      const rows = archive[table] as (typeof row)[]
      const at = rows.findIndex((r) => r[key] === row[key])
      if (at < 0) rows.push(row)
      else rows[at] = row
      return row
    },
    remove: async (table, id) => {
      const rows = archive[table] as unknown as Record<string, unknown>[]
      ;(archive as unknown as Record<string, unknown>)[table] = rows.filter((r) => r[keyOf(table)] !== id)
      if (table === 'purchases') {
        forget('returns', id)
        forget('warranties', id)
        for (const d of archive.documents) if (d.purchase_id === id) d.purchase_id = null
      }
      if (table === 'documents') for (const p of archive.purchases) if (p.receipt_id === id) p.receipt_id = null
      if (table === 'warranties') for (const d of archive.documents) if (d.warranty_id === id) d.warranty_id = null
    },
    saveProfile: async (patch) => Object.assign(archive.profile, patch),
    markRead: async (keys) => {
      const read = keys.map((key) => ({ key, read_at: new Date().toISOString() }))
      archive.notification_reads.push(...read)
      return read
    },
    putFile: async (folder, file) => {
      const path = `demo/${folder}/${crypto.randomUUID()}`
      urls.set(path, URL.createObjectURL(file))
      return path
    },
    removeFiles: async (paths) => paths.forEach((p) => urls.delete(p)),
    fileUrl: async (path) => {
      const url = urls.get(path)
      if (!url) throw new AppError('This file is no longer available.')
      return url
    },
    scan: async (file) => {
      if (file.name === 'sample-receipt.svg') return sampleReceipt().result
      throw new AppError('The demo can only read the sample receipt. Your file is attached, so fill in the details yourself.', 'demo')
    },
    ask: async () => {
      throw fromCode('ai_not_configured')
    },
  }
}
