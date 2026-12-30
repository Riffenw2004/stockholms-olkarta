import { addDays, daysBetween, formatDate, relativeDays } from './dates.ts'
import { formatMoney } from './money.ts'
import { isActive, nextPayment, paymentsUntil, returnStatus } from './status.ts'
import type { Archive } from './types.ts'

export type ReminderKind = 'return' | 'refund' | 'warranty' | 'payment' | 'trial' | 'document'

export interface Reminder {
  /** Stable for one deadline: moving the deadline makes a new, unread reminder. */
  key: string
  kind: ReminderKind
  title: string
  detail: string
  date: string
  daysLeft: number
  urgent: boolean
  link: string
}

const until = (days: number) => (days === 0 ? 'today' : days === 1 ? 'tomorrow' : `in ${days} days`)

/**
 * Everything that needs the owner's attention right now, most pressing first.
 * This is a pure function on purpose: a scheduled job can call it later to send
 * push or email reminders that match the in-app list exactly.
 */
export function reminders(archive: Archive, now: string): Reminder[] {
  const { profile } = archive
  const list: Omit<Reminder, 'daysLeft'>[] = []
  const returns = new Map(archive.returns.map((r) => [r.purchase_id, r]))

  for (const p of archive.purchases) {
    const status = returnStatus(p, returns.get(p.id), now)
    const link = `/purchases/${p.id}`
    if (status === 'open' && p.return_deadline) {
      const left = daysBetween(now, p.return_deadline)
      if (left <= profile.remind_return_days)
        list.push({
          key: `return:${p.id}:${p.return_deadline}`, kind: 'return', date: p.return_deadline, urgent: left <= 3, link,
          title: left === 0 ? `Last day to return ${p.product_name}`
            : `${p.product_name} can be returned for ${left} more ${left === 1 ? 'day' : 'days'}`,
          detail: [p.store, `return by ${formatDate(p.return_deadline, now)}`].filter(Boolean).join(', '),
        })
    }
    if (status === 'initiated' && p.return_deadline) {
      const left = daysBetween(now, p.return_deadline)
      if (left >= 0 && left <= profile.remind_return_days)
        list.push({
          key: `ship:${p.id}:${p.return_deadline}`, kind: 'return', date: p.return_deadline, urgent: left <= 3, link,
          title: `Send back ${p.product_name}`,
          detail: `Return started. The window closes ${until(left)}`,
        })
    }
  }

  for (const w of archive.warranties) {
    const left = daysBetween(now, w.expires_on)
    if (left >= 0 && left <= profile.remind_warranty_days)
      list.push({
        key: `warranty:${w.id}:${w.expires_on}`, kind: 'warranty', date: w.expires_on, urgent: left <= 7,
        link: `/warranties/${w.id}`,
        title: `${w.product_name} warranty expires ${until(left)}`,
        detail: `Covered through ${formatDate(w.expires_on, now)}`,
      })
  }

  for (const s of archive.subscriptions) {
    if (!isActive(s, now)) continue
    const link = `/subscriptions/${s.id}`
    if (s.trial_ends_on && s.trial_ends_on >= now) {
      const left = daysBetween(now, s.trial_ends_on)
      if (left <= Math.max(profile.remind_payment_days, 3))
        list.push({
          key: `trial:${s.id}:${s.trial_ends_on}`, kind: 'trial', date: s.trial_ends_on, urgent: left <= 2, link,
          title: `${s.name} free trial ends ${until(left)}`,
          detail: `Then ${formatMoney(s.price, s.currency)} ${s.billing_cycle}`,
        })
      continue
    }
    const date = nextPayment(s, now)
    if (s.cancelled_on && date >= s.cancelled_on) continue
    const left = daysBetween(now, date)
    if (left <= profile.remind_payment_days)
      list.push({
        key: `payment:${s.id}:${date}`, kind: 'payment', date, urgent: false, link,
        title: `${s.name} payment ${until(left)}`,
        detail: `${formatMoney(s.price, s.currency)}, billed ${s.billing_cycle}`,
      })
  }

  for (const d of archive.documents) {
    if (!d.expires_on) continue
    const left = daysBetween(now, d.expires_on)
    // Lapsed papers stay on the list for a month: that is when renewing matters most.
    if (left > profile.remind_document_days || left < -30) continue
    list.push({
      key: `document:${d.id}:${d.expires_on}`, kind: 'document', date: d.expires_on, urgent: left <= 7,
      link: `/documents/${d.id}`,
      title: left < 0 ? `${d.name} has expired` : `${d.name} needs renewal`,
      detail: left < 0 ? `Expired ${relativeDays(left)}` : `Expires ${until(left)}`,
    })
  }

  return list
    .map((r) => ({ ...r, daysLeft: daysBetween(now, r.date) }))
    .sort((a, b) => Number(b.urgent) - Number(a.urgent) || a.date.localeCompare(b.date))
}

export interface UpcomingEvent {
  id: string
  kind: ReminderKind
  date: string
  title: string
  detail: string
  link: string
}

/** The calendar view: every dated event in the next `days`, reminder settings aside. */
export function upcoming(archive: Archive, now: string, days: number): UpcomingEvent[] {
  const end = addDays(now, days)
  const inRange = (date: string | null): date is string => !!date && date >= now && date <= end
  const returns = new Map(archive.returns.map((r) => [r.purchase_id, r]))
  const events: UpcomingEvent[] = []
  for (const p of archive.purchases) {
    const status = returnStatus(p, returns.get(p.id), now)
    if (inRange(p.return_deadline) && (status === 'open' || status === 'initiated'))
      events.push({ id: `r${p.id}`, kind: 'return', date: p.return_deadline, title: p.product_name, detail: 'Return deadline', link: `/purchases/${p.id}` })
  }
  for (const w of archive.warranties)
    if (inRange(w.expires_on))
      events.push({ id: `w${w.id}`, kind: 'warranty', date: w.expires_on, title: w.product_name, detail: 'Warranty ends', link: `/warranties/${w.id}` })
  for (const s of archive.subscriptions) {
    if (!isActive(s, now)) continue
    const link = `/subscriptions/${s.id}`
    const trial = inRange(s.trial_ends_on) ? s.trial_ends_on : null
    if (trial) events.push({ id: `t${s.id}`, kind: 'trial', date: trial, title: s.name, detail: 'Free trial ends', link })
    for (const date of paymentsUntil(s, now, end))
      if (!trial || date > trial)
        events.push({ id: `s${s.id}${date}`, kind: 'payment', date, title: s.name, detail: formatMoney(s.price, s.currency), link })
  }
  for (const d of archive.documents)
    if (inRange(d.expires_on))
      events.push({ id: `d${d.id}`, kind: 'document', date: d.expires_on, title: d.name, detail: 'Expires', link: `/documents/${d.id}` })
  return events.sort((a, b) => a.date.localeCompare(b.date) || a.title.localeCompare(b.title))
}
