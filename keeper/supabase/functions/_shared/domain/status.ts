import { addDays, addMonths, daysBetween } from './dates.ts'
import type { Purchase, ReturnRecord, Subscription, Warranty } from './types.ts'

export type ReturnStatus =
  | 'no_deadline' | 'open' | 'expired' | 'initiated' | 'shipped' | 'refund_pending' | 'refunded'

export const RETURN_STATUS_LABEL: Record<ReturnStatus, string> = {
  no_deadline: 'No return deadline set',
  open: 'Within return window',
  expired: 'Return period expired',
  initiated: 'Return initiated',
  shipped: 'Shipped back',
  refund_pending: 'Refund pending',
  refunded: 'Refunded',
}

/** What the owner has done wins over what the calendar says. */
export function returnStatus(purchase: Purchase, record: ReturnRecord | undefined, now: string): ReturnStatus {
  if (record && record.progress !== 'not_started') return record.progress
  if (!purchase.return_deadline) return 'no_deadline'
  return purchase.return_deadline < now ? 'expired' : 'open'
}

export type WarrantyStatus = 'active' | 'expiring' | 'expired'
export function warrantyStatus(warranty: Warranty, now: string, soonDays: number): WarrantyStatus {
  const left = daysBetween(now, warranty.expires_on)
  return left < 0 ? 'expired' : left <= soonDays ? 'expiring' : 'active'
}

/** The date is the last covered day, so a 12 month warranty from 5 March runs through 4 March. */
export const warrantyEnd = (start: string, months: number) => addDays(addMonths(start, months), -1)

export const isActive = (sub: Subscription, now: string) => !sub.cancelled_on || sub.cancelled_on > now

/** First payment on or after `now`, counted from the date the owner entered. */
export function nextPayment(sub: Subscription, now: string): string {
  const anchor = sub.next_payment_date
  if (anchor >= now) return anchor
  if (sub.billing_cycle === 'weekly') return addDays(anchor, Math.ceil(daysBetween(anchor, now) / 7) * 7)
  const step = sub.billing_cycle === 'monthly' ? 1 : 12
  // Always step from the anchor: 31 Jan, 28 Feb, 31 Mar, not 28 Mar.
  for (let n = step; ; n += step) {
    const date = addMonths(anchor, n)
    if (date >= now) return date
  }
}

export function paymentsUntil(sub: Subscription, now: string, end: string): string[] {
  const dates: string[] = []
  for (let from = now; ; ) {
    const date = nextPayment(sub, from)
    if (date > end || (sub.cancelled_on && date >= sub.cancelled_on)) return dates
    dates.push(date)
    from = addDays(date, 1)
  }
}

const PER_YEAR = { weekly: 52, monthly: 12, yearly: 1 }
export const yearlyCost = (sub: Subscription) => sub.price * PER_YEAR[sub.billing_cycle]
export const monthlyCost = (sub: Subscription) => yearlyCost(sub) / 12
