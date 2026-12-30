import { addDays, addMonths, formatDate, today } from '@domain/dates.ts'
import { formatMoney } from '@domain/money.ts'
import { warrantyEnd } from '@domain/status.ts'
import { DEFAULT_PROFILE, type Archive, type Purchase, type Subscription, type VaultDocument, type Warranty } from '@domain/types.ts'
import type { ScanResult } from './repo.ts'

// Sample archive. Dates are relative to today so there is always something due.

export interface DemoFile { mime: string; body: string }

const escape = (s: string) => s.replace(/[&<>]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;' })[c]!)

function paper(title: string, rows: [string, string][], footer: string): DemoFile {
  const height = 250 + rows.length * 44
  const lines = rows.map(([a, b], i) =>
    `<text x="40" y="${170 + i * 44}">${escape(a)}</text><text x="440" y="${170 + i * 44}" text-anchor="end">${escape(b)}</text>`).join('')
  return {
    mime: 'image/svg+xml',
    body: `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 480 ${height}" width="960" height="${height * 2}" font-family="ui-monospace,Menlo,monospace" font-size="16" fill="#26282b"><rect width="480" height="${height}" fill="#fbfaf7"/><text x="240" y="70" text-anchor="middle" font-size="26" font-weight="700">${escape(title)}</text><text x="240" y="100" text-anchor="middle" font-size="13" fill="#8a4a3a">SAMPLE, not a real document</text><path d="M40 128H440" stroke="#bbb" stroke-dasharray="5 5"/>${lines}<path d="M40 ${height - 70}H440" stroke="#bbb" stroke-dasharray="5 5"/><text x="240" y="${height - 36}" text-anchor="middle" font-size="13">${escape(footer)}</text></svg>`,
  }
}

const receipt = (store: string, item: string, price: number, date: string, ref: string, footer = 'Thank you') =>
  paper(store, [['Date', date], ['Receipt', ref], [item, ''], ['Total', formatMoney(price, 'SEK')], ['VAT 25%', formatMoney(Math.round(price * 20) / 100, 'SEK')]], footer)

export function demoArchive(): { archive: Archive; files: Map<string, DemoFile> } {
  const now = today()
  const files = new Map<string, DemoFile>()
  const documents: VaultDocument[] = []
  const stamp = (date: string) => `${date}T12:00:00.000Z`

  const addDocument = (d: Partial<VaultDocument> & Pick<VaultDocument, 'id' | 'name' | 'category'>, file: DemoFile, added: string) => {
    const storage_path = `demo/files/${d.id}.svg`
    files.set(storage_path, file)
    documents.push({
      storage_path, mime_type: file.mime, size_bytes: file.body.length, expires_on: null, notes: '',
      purchase_id: null, warranty_id: null, created_at: stamp(added), ...d,
    })
  }

  const purchase = (id: string, daysAgo: number, p: Partial<Purchase> & Pick<Purchase, 'product_name' | 'category' | 'store' | 'price'>): Purchase => {
    const date = addDays(now, -daysAgo)
    const reference = `S-${id.toUpperCase()}-${1000 + daysAgo}`
    addDocument({ id: `doc-${id}`, name: `${p.store} receipt`, category: 'receipt' }, receipt(p.store, p.product_name, p.price, date, reference), date)
    return {
      id, currency: 'SEK', purchase_date: date, return_deadline: null, vat_amount: Math.round(p.price * 20) / 100,
      receipt_reference: reference, receipt_id: `doc-${id}`, image_path: null, notes: '', source: 'manual',
      created_at: stamp(date), ...p,
    }
  }

  const laptopBought = addDays(addMonths(now, -24), 25)
  const laptopDays = Math.round((Date.parse(now) - Date.parse(laptopBought)) / 86_400_000)
  const purchases = [
    purchase('jacket', 27, { product_name: 'Stone Island Jacket', category: 'clothing', store: 'Farfetch', price: 3300, return_deadline: addDays(now, 3), notes: 'Size L. Tags still on.' }),
    purchase('headphones', 9, { product_name: 'Sony WH-1000XM5 Headphones', category: 'electronics', store: 'Elgiganten', price: 3490, return_deadline: addDays(now, 21) }),
    purchase('sneakers', 34, { product_name: 'Running Shoes', category: 'fitness', store: 'Löplabbet', price: 1599, return_deadline: addDays(now, -4) }),
    purchase('lamp', 18, { product_name: 'Desk Lamp', category: 'home', store: 'IKEA', price: 499 }),
    purchase('sweater', 41, { product_name: 'Merino Sweater', category: 'clothing', store: 'Arket', price: 890, return_deadline: addDays(now, -11) }),
    purchase('laptop', laptopDays, { product_name: 'MacBook Air', category: 'electronics', store: 'Apple', price: 16495, notes: 'Serial number is on the receipt.' }),
  ]

  const warranty = (w: Pick<Warranty, 'id' | 'purchase_id' | 'product_name' | 'manufacturer' | 'starts_on'> & { duration_months: number }): Warranty =>
    ({ notes: '', expires_on: warrantyEnd(w.starts_on, w.duration_months), ...w })
  const warranties = [
    warranty({ id: 'w-laptop', purchase_id: 'laptop', product_name: 'MacBook Air', manufacturer: 'Apple', starts_on: laptopBought, duration_months: 24 }),
    warranty({ id: 'w-headphones', purchase_id: 'headphones', product_name: 'Sony WH-1000XM5 Headphones', manufacturer: 'Sony', starts_on: addDays(now, -9), duration_months: 24 }),
    warranty({ id: 'w-kettle', purchase_id: null, product_name: 'Electric Kettle', manufacturer: 'Smeg', starts_on: addDays(addMonths(now, -26), 0), duration_months: 24 }),
  ]

  const sub = (s: Pick<Subscription, 'id' | 'name' | 'category' | 'price'> & Partial<Subscription>, inDays: number): Subscription =>
    ({ currency: 'SEK', billing_cycle: 'monthly', next_payment_date: addDays(now, inDays), trial_ends_on: null, cancelled_on: null, notes: '', ...s })
  const subscriptions = [
    sub({ id: 'gym', name: 'Gym Membership', category: 'fitness', price: 449, notes: 'Two months’ notice to cancel.' }, 2),
    sub({ id: 'netflix', name: 'Netflix', category: 'streaming', price: 149 }, 12),
    sub({ id: 'spotify', name: 'Spotify', category: 'music', price: 129 }, 17),
    sub({ id: 'icloud', name: 'iCloud+', category: 'storage', price: 39 }, 8),
    sub({ id: 'editor', name: 'Photo Editor Pro', category: 'software', price: 1190, billing_cycle: 'yearly', trial_ends_on: addDays(now, 1) }, 1),
    sub({ id: 'news', name: 'Morning Paper', category: 'news', price: 99, cancelled_on: addDays(now, -20) }, -5),
  ]

  addDocument({ id: 'insurance', name: 'Home Insurance', category: 'insurance', expires_on: addDays(now, 14) },
    paper('Home insurance', [['Valid through', formatDate(addDays(now, 14))], ['Deductible', '1,500 SEK']], 'Renew before the end date'), addDays(now, -351))
  addDocument({ id: 'trip', name: 'Train to Copenhagen', category: 'travel' },
    paper('Travel booking', [['From', 'Stockholm C'], ['To', 'Copenhagen H'], ['Date', formatDate(addDays(now, 30))]], 'Bring photo ID'), addDays(now, -6))
  addDocument({ id: 'applecare', name: 'MacBook warranty terms', category: 'warranty', warranty_id: 'w-laptop', purchase_id: 'laptop' },
    paper('Warranty terms', [['Product', 'MacBook Air'], ['Length', '24 months']], 'Keep with your receipt'), laptopBought)

  return {
    files,
    archive: {
      profile: { ...DEFAULT_PROFILE, onboarded_at: stamp(now) },
      purchases, warranties, subscriptions, documents,
      returns: [
        { purchase_id: 'jacket', progress: 'not_started', instructions: 'Use the prepaid label in the box. Book a pickup online or drop it off.', carrier: '', tracking_number: '', refund_amount: null, refunded_on: null },
        { purchase_id: 'sweater', progress: 'refund_pending', instructions: '', carrier: 'PostNord', tracking_number: 'SAMPLE-0042', refund_amount: 890, refunded_on: null },
      ],
      notification_reads: [],
    },
  }
}

/** The one receipt the demo can "read". It is labelled as a sample wherever it shows up. */
export function sampleReceipt(): { file: File; result: ScanResult } {
  const date = addDays(today(), -1)
  const drawn = paper('Kjell & Company', [
    ['Date', date], ['Receipt', 'S-20417'], ['USB-C Charger 65W', '399 SEK'], ['Phone Case', '249 SEK'], ['Total', '648 SEK'], ['VAT 25%', '129.60 SEK'],
  ], '30 days open purchase with receipt')
  return {
    file: new File([drawn.body], 'sample-receipt.svg', { type: drawn.mime }),
    result: {
      store: 'Kjell & Company', purchase_date: date, currency: 'SEK', total: 648, vat: 129.6, reference: 'S-20417',
      items: [{ name: 'USB-C Charger 65W', price: 399, category: 'electronics' }, { name: 'Phone Case', price: 249, category: 'electronics' }],
      return_days: 30, return_text: '30 days open purchase with receipt',
    },
  }
}
