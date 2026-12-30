// Calendar-day arithmetic. Everything runs in UTC internally so daylight
// saving never moves a deadline by a day.

const DAY = 86_400_000
const toUtc = (iso: string) => {
  const [y, m, d] = iso.split('-').map(Number)
  return Date.UTC(y, m - 1, d)
}
const fromUtc = (ms: number) => new Date(ms).toISOString().slice(0, 10)

export function isIsoDate(value: unknown): value is string {
  return typeof value === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(value) && fromUtc(toUtc(value)) === value
}

/** Today in the device's own time zone, or in `timeZone` when given. */
export function today(timeZone?: string): string {
  return new Intl.DateTimeFormat('en-CA', { timeZone, year: 'numeric', month: '2-digit', day: '2-digit' }).format(new Date())
}

export const daysBetween = (from: string, to: string) => Math.round((toUtc(to) - toUtc(from)) / DAY)
export const addDays = (iso: string, days: number) => fromUtc(toUtc(iso) + days * DAY)

/** 31 January + 1 month is 28/29 February, not 3 March. */
export function addMonths(iso: string, months: number): string {
  const [y, m, d] = iso.split('-').map(Number)
  const lastDay = new Date(Date.UTC(y, m - 1 + months + 1, 0)).getUTCDate()
  return fromUtc(Date.UTC(y, m - 1 + months, Math.min(d, lastDay)))
}

/** Leaves the year out when it's obvious: this year, or close by. */
export function formatDate(iso: string, now = today()): string {
  return new Intl.DateTimeFormat('en-US', {
    timeZone: 'UTC',
    month: 'long',
    day: 'numeric',
    year: iso.slice(0, 4) === now.slice(0, 4) || Math.abs(daysBetween(now, iso)) <= 120 ? undefined : 'numeric',
  }).format(toUtc(iso))
}

export const formatShortDate = (iso: string) =>
  new Intl.DateTimeFormat('en-US', { timeZone: 'UTC', month: 'short', day: 'numeric' }).format(toUtc(iso))
export const formatMonth = (iso: string) =>
  new Intl.DateTimeFormat('en-US', { timeZone: 'UTC', month: 'long', year: 'numeric' }).format(toUtc(iso))

export function relativeDays(days: number): string {
  if (days === 0) return 'today'
  if (days === 1) return 'tomorrow'
  if (days === -1) return 'yesterday'
  const n = Math.abs(days)
  const text = n < 60 ? `${n} days` : n < 730 ? `${Math.round(n / 30.44)} months` : `${Math.round(n / 365.25)} years`
  return days > 0 ? `in ${text}` : `${text} ago`
}
