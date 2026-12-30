export interface Money {
  currency: string
  amount: number
}

export function formatMoney(amount: number, currency: string): string {
  const whole = Math.abs(amount - Math.round(amount)) < 0.005
  const digits = whole ? 0 : 2
  return `${new Intl.NumberFormat('en-US', { minimumFractionDigits: digits, maximumFractionDigits: digits }).format(amount)} ${currency}`
}

/**
 * Adds up money without ever mixing currencies. KEEPER has no exchange rates,
 * so 100 EUR and 100 SEK stay two separate totals. `first` leads the list.
 */
export function sumByCurrency(rows: Money[], first?: string): Money[] {
  const cents = new Map<string, number>()
  for (const { currency, amount } of rows) cents.set(currency, (cents.get(currency) ?? 0) + Math.round(amount * 100))
  return [...cents]
    .map(([currency, c]) => ({ currency, amount: c / 100 }))
    .sort((a, b) => Number(b.currency === first) - Number(a.currency === first) || b.amount - a.amount)
}

export const formatTotals = (totals: Money[], fallbackCurrency: string) =>
  totals.length ? totals.map((t) => formatMoney(t.amount, t.currency)).join(' + ') : formatMoney(0, fallbackCurrency)
