import { addDays, addMonths, formatDate, formatMonth } from '@domain/dates.ts'
import { formatMoney, formatTotals } from '@domain/money.ts'
import { queryPurchases, querySubscriptions, queryWarranties, type PurchaseQuery } from '@domain/query.ts'
import { upcoming } from '@domain/reminders.ts'
import { PURCHASE_CATEGORIES, type Archive } from '@domain/types.ts'

// Answers the common questions straight from the archive when AI isn't available.
// Returns null for anything it doesn't recognise, so it never answers the wrong question.

type Found = ReturnType<typeof queryPurchases>
const list = (found: Found, line: (p: Found['purchases'][number]) => string) => found.purchases.map((p) => `- ${line(p)}`).join('\n')
const plural = (n: number, word: string, many = `${word}s`) => `${n} ${n === 1 ? word : many}`

function period(q: string, now: string): { from: string; to: string; label: string } | null {
  const month = `${now.slice(0, 7)}-01`
  const year = now.slice(0, 4)
  if (/\blast month\b/.test(q)) {
    const from = addMonths(month, -1)
    return { from, to: addDays(month, -1), label: `in ${formatMonth(from)}` }
  }
  if (/\bthis month\b/.test(q)) return { from: month, to: now, label: 'this month' }
  if (/\blast year\b/.test(q)) return { from: `${+year - 1}-01-01`, to: `${+year - 1}-12-31`, label: `in ${+year - 1}` }
  if (/\bthis year\b/.test(q)) return { from: `${year}-01-01`, to: now, label: 'this year' }
  return null
}

export function answerLocally(archive: Archive, question: string, now: string): string | null {
  const q = question.toLowerCase().replace(/[?!.,"“”]/g, ' ').replace(/\s+/g, ' ').trim()
  const currency = archive.profile.currency

  if (/subscription|recurring/.test(q)) {
    const s = querySubscriptions(archive, 'active', now)
    if (!s.active_count) return 'You have no active subscriptions in KEEPER.'
    return `You spend **${formatTotals(s.monthly_totals, currency)}** a month on ${plural(s.active_count, 'subscription')}, or **${formatTotals(s.yearly_totals, currency)}** a year.\n` +
      s.subscriptions.map((x) => `- ${x.name}: ${formatMoney(x.price, x.currency)} ${x.billing_cycle}`).join('\n')
  }
  if (/warrant/.test(q)) {
    const soon = /soon|expir/.test(q)
    const w = queryWarranties(archive, { expires_within_days: soon ? 90 : null }, now)
    if (!w.count) return soon ? 'No warranties expire in the next 90 days.' : 'You have no active warranties in KEEPER.'
    return `${soon ? `${plural(w.count, 'warranty', 'warranties')} ${w.count === 1 ? 'expires' : 'expire'} in the next 90 days` : 'Your active warranties'}:\n` +
      w.warranties.map((x) => `- **${x.product_name}**: ${formatDate(x.expires_on, now)}, ${plural(x.days_left, 'day')} left`).join('\n')
  }
  if (/\breturn(ed|s|able)?\b/.test(q)) {
    const open = queryPurchases(archive, { return_status: 'open', sort: 'return_deadline' }, now)
    const unknown = queryPurchases(archive, { return_status: 'no_deadline' }, now).count
    const note = unknown ? `\n${plural(unknown, 'purchase')} ${unknown === 1 ? 'has' : 'have'} no return deadline saved.` : ''
    if (!open.count) return `Nothing in your archive has an open return window.${note}`
    return `${plural(open.count, 'purchase')} can still be returned:\n${list(open, (p) => `**${p.product_name}** (${p.store}): by ${formatDate(p.return_deadline!, now)}, ${plural(p.days_left_to_return!, 'day')} left`)}${note}`
  }
  if (/most expensive|priciest|biggest purchase/.test(q)) {
    const top = queryPurchases(archive, { sort: 'price_high', limit: 1 }, now)
    if (!top.count) return 'You have no purchases in KEEPER yet.'
    const p = top.purchases[0]
    const mixed = top.totals.length > 1 ? ' That compares the numbers only, because your purchases are in several currencies.' : ''
    return `**${p.product_name}** from ${p.store || 'an unnamed store'}, ${formatMoney(p.price, p.currency)}, bought ${formatDate(p.purchase_date, now)}.${mixed}`
  }
  if (/coming up|upcoming|due/.test(q)) {
    const events = upcoming(archive, now, 30)
    if (!events.length) return 'Nothing is due in the next 30 days.'
    return `In the next 30 days:\n${events.map((e) => `- ${formatDate(e.date, now)}: **${e.title}**, ${e.detail.toLowerCase()}`).join('\n')}`
  }

  const when = period(q, now)
  const category = PURCHASE_CATEGORIES.find((c) => c !== 'other' && new RegExp(`\\b${c}\\b`).test(q)) ?? null
  const store = [...new Set(archive.purchases.map((p) => p.store).filter(Boolean))].find((s) => q.includes(s.toLowerCase())) ?? null
  const wantsPurchases = /\b(buy|bought|purchases?|spent|spend|spending)\b/.test(q)
  if (wantsPurchases && (when || category || store || /^(show|list)( me)? (all )?(my )?purchases$/.test(q))) {
    const filter: PurchaseQuery = { from: when?.from, to: when?.to, category, store }
    const found = queryPurchases(archive, filter, now)
    const scope = [category && `on ${category}`, store && `at ${store}`, when?.label].filter(Boolean).join(' ')
    if (!found.count) return `Your archive has no purchases ${scope}.`
    return `**${formatTotals(found.totals, currency)}** ${scope} across ${plural(found.count, 'purchase')}:\n${list(found, (p) => `**${p.product_name}**: ${formatMoney(p.price, p.currency)}, ${formatDate(p.purchase_date, now)}`)}`
  }
  return null
}
