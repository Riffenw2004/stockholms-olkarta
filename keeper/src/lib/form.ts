/** Reads "3 300,50", "3,300.50" and "3300". Null when it isn't an amount. */
export function parseAmount(text: string): number | null {
  let s = text.replace(/[\s\u00a0']/g, '')
  if (!s) return null
  const comma = s.lastIndexOf(',')
  const dot = s.lastIndexOf('.')
  if (comma >= 0 && dot >= 0) s = comma > dot ? s.replaceAll('.', '').replace(',', '.') : s.replaceAll(',', '')
  // A single separator with exactly three digits after it groups thousands.
  else if (/^\d{1,3}([,.]\d{3})+$/.test(s)) s = s.replace(/[,.]/g, '')
  else s = s.replace(',', '.')
  if (!/^\d+(\.\d{1,2})?$/.test(s)) return null
  const n = Number(s)
  return n < 1e10 ? n : null
}

export const amountText = (n: number | null | undefined) => (n == null ? '' : String(n))
export const newId = () => crypto.randomUUID()
export const CURRENCIES = ['SEK', 'EUR', 'USD', 'GBP', 'NOK', 'DKK', 'CHF', 'PLN', 'JPY', 'CAD', 'AUD']
