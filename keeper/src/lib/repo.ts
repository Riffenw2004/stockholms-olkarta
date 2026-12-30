import type { Archive, NotificationRead, Profile, Purchase, PurchaseCategory, ReturnRecord, Subscription, VaultDocument, Warranty } from '@domain/types.ts'

export interface Tables {
  purchases: Purchase
  returns: ReturnRecord
  warranties: Warranty
  subscriptions: Subscription
  documents: VaultDocument
}
export type Table = keyof Tables

export interface ScanResult {
  store: string | null
  purchase_date: string | null
  currency: string | null
  total: number | null
  vat: number | null
  reference: string | null
  items: { name: string; price: number | null; category: PurchaseCategory }[]
  return_days: number | null
  return_text: string | null
}

export interface ChatMessage {
  role: 'user' | 'assistant'
  content: string
}

/** Everything the app needs from storage. Live accounts and the demo each implement it. */
export interface Repo {
  readonly demo: boolean
  load(): Promise<Archive>
  save<T extends Table>(table: T, row: Tables[T]): Promise<Tables[T]>
  remove(table: Table, id: string): Promise<void>
  saveProfile(patch: Partial<Profile>): Promise<Profile>
  markRead(keys: string[]): Promise<NotificationRead[]>
  putFile(folder: 'files' | 'images', file: File): Promise<string>
  removeFiles(paths: string[]): Promise<void>
  fileUrl(path: string, downloadAs?: string): Promise<string>
  scan(file: File, signal: AbortSignal): Promise<ScanResult>
  ask(messages: ChatMessage[]): Promise<string>
}

export const keyOf = (table: Table) => (table === 'returns' ? 'purchase_id' : 'id')
