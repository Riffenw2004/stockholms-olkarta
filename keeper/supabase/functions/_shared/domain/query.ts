import { addDays, daysBetween } from './dates.ts'
import { sumByCurrency, type Money } from './money.ts'
import { isActive, monthlyCost, nextPayment, returnStatus, warrantyStatus, yearlyCost, type ReturnStatus } from './status.ts'
import type { Archive, DocumentCategory, Purchase, PurchaseCategory } from './types.ts'

// Read-only questions about an archive. Ask KEEPER's tools and the built-in
// answers both go through here, so sums come from code and never from a model.

const matches = (needle: string | null | undefined, ...hay: (string | null | undefined)[]) => {
  const words = (needle ?? '').toLowerCase().split(/\s+/).filter(Boolean)
  const text = hay.filter(Boolean).join(' ').toLowerCase()
  return words.every((w) => text.includes(w))
}

export interface PurchaseQuery {
  text?: string | null
  store?: string | null
  category?: PurchaseCategory | null
  from?: string | null
  to?: string | null
  return_status?: ReturnStatus | null
  sort?: 'newest' | 'oldest' | 'price_high' | 'price_low' | 'return_deadline' | null
  limit?: number | null
}

export function filterPurchases(archive: Archive, q: PurchaseQuery, now: string): Purchase[] {
  const returns = new Map(archive.returns.map((r) => [r.purchase_id, r]))
  const by: Record<string, (a: Purchase, b: Purchase) => number> = {
    newest: (a, b) => b.purchase_date.localeCompare(a.purchase_date),
    oldest: (a, b) => a.purchase_date.localeCompare(b.purchase_date),
    price_high: (a, b) => b.price - a.price,
    price_low: (a, b) => a.price - b.price,
    return_deadline: (a, b) => (a.return_deadline ?? '9999').localeCompare(b.return_deadline ?? '9999'),
  }
  return archive.purchases
    .filter((p) =>
      matches(q.text, p.product_name, p.store, p.notes, p.category, p.receipt_reference) &&
      matches(q.store, p.store) &&
      (!q.category || p.category === q.category) &&
      (!q.from || p.purchase_date >= q.from) &&
      (!q.to || p.purchase_date <= q.to) &&
      (!q.return_status || returnStatus(p, returns.get(p.id), now) === q.return_status))
    .sort(by[q.sort ?? 'newest'])
}

export function queryPurchases(archive: Archive, q: PurchaseQuery, now: string) {
  const returns = new Map(archive.returns.map((r) => [r.purchase_id, r]))
  const rows = filterPurchases(archive, q, now)
  return {
    count: rows.length,
    totals: sumByCurrency(rows.map((p) => ({ currency: p.currency, amount: p.price })), archive.profile.currency),
    purchases: rows.slice(0, Math.min(q.limit ?? 50, 100)).map((p) => {
      const status = returnStatus(p, returns.get(p.id), now)
      return {
        id: p.id, product_name: p.product_name, store: p.store, category: p.category, price: p.price, currency: p.currency,
        purchase_date: p.purchase_date, return_deadline: p.return_deadline, return_status: status,
        days_left_to_return: status === 'open' && p.return_deadline ? daysBetween(now, p.return_deadline) : null,
        refund_amount: returns.get(p.id)?.refund_amount ?? null,
        has_receipt: !!p.receipt_id, notes: p.notes.slice(0, 300),
      }
    }),
  }
}

export function querySubscriptions(archive: Archive, status: 'active' | 'cancelled' | 'all', now: string) {
  const rows = archive.subscriptions.filter((s) => status === 'all' || isActive(s, now) === (status === 'active'))
  const active = rows.filter((s) => isActive(s, now))
  const total = (cost: typeof monthlyCost): Money[] =>
    sumByCurrency(active.map((s) => ({ currency: s.currency, amount: cost(s) })), archive.profile.currency)
  return {
    active_count: active.length,
    monthly_totals: total(monthlyCost),
    yearly_totals: total(yearlyCost),
    subscriptions: rows.map((s) => ({
      id: s.id, name: s.name, category: s.category, price: s.price, currency: s.currency, billing_cycle: s.billing_cycle,
      active: isActive(s, now), cancelled_on: s.cancelled_on, trial_ends_on: s.trial_ends_on,
      next_payment: isActive(s, now) ? nextPayment(s, now) : null, notes: s.notes.slice(0, 300),
    })),
  }
}

export function queryWarranties(archive: Archive, q: { text?: string | null; expires_within_days?: number | null; include_expired?: boolean | null }, now: string) {
  const rows = archive.warranties
    .filter((w) => matches(q.text, w.product_name, w.manufacturer, w.notes))
    .filter((w) => q.include_expired || w.expires_on >= now)
    .filter((w) => q.expires_within_days == null || w.expires_on <= addDays(now, q.expires_within_days))
    .sort((a, b) => a.expires_on.localeCompare(b.expires_on))
  return {
    count: rows.length,
    warranties: rows.slice(0, 100).map((w) => ({
      id: w.id, product_name: w.product_name, manufacturer: w.manufacturer, starts_on: w.starts_on, expires_on: w.expires_on,
      days_left: daysBetween(now, w.expires_on), status: warrantyStatus(w, now, archive.profile.remind_warranty_days),
    })),
  }
}

export function queryDocuments(archive: Archive, q: { text?: string | null; category?: DocumentCategory | null }) {
  const rows = archive.documents.filter((d) => matches(q.text, d.name, d.category, d.notes) && (!q.category || d.category === q.category))
  return {
    count: rows.length,
    documents: rows.slice(0, 100).map((d) => ({
      id: d.id, name: d.name, category: d.category, expires_on: d.expires_on, added: d.created_at.slice(0, 10), notes: d.notes.slice(0, 300),
    })),
  }
}

export type SearchHit = { id: string; kind: 'purchase' | 'subscription' | 'document' | 'warranty'; title: string; detail: string; link: string }

/** Global search. Receipts are documents, so they turn up here too. */
export function searchAll(archive: Archive, text: string): SearchHit[] {
  if (!text.trim()) return []
  return [
    ...archive.purchases.filter((p) => matches(text, p.product_name, p.store, p.category, p.notes, p.receipt_reference))
      .map((p) => ({ id: p.id, kind: 'purchase' as const, title: p.product_name, detail: p.store, link: `/purchases/${p.id}` })),
    ...archive.subscriptions.filter((s) => matches(text, s.name, s.category, s.notes))
      .map((s) => ({ id: s.id, kind: 'subscription' as const, title: s.name, detail: s.cancelled_on ? 'Cancelled' : s.billing_cycle, link: `/subscriptions/${s.id}` })),
    ...archive.documents.filter((d) => matches(text, d.name, d.category, d.notes))
      .map((d) => ({ id: d.id, kind: 'document' as const, title: d.name, detail: d.category, link: `/documents/${d.id}` })),
    ...archive.warranties.filter((w) => matches(text, w.product_name, w.manufacturer, w.notes, 'warranty'))
      .map((w) => ({ id: w.id, kind: 'warranty' as const, title: `${w.product_name} warranty`, detail: w.manufacturer, link: `/warranties/${w.id}` })),
  ]
}
