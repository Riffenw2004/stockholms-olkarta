// Row shapes as they come out of Postgres. Dates are 'YYYY-MM-DD' strings.

export const PURCHASE_CATEGORIES = ['clothing', 'electronics', 'home', 'travel', 'fitness', 'vehicles', 'other'] as const
export const DOCUMENT_CATEGORIES = ['receipt', 'invoice', 'warranty', 'travel', 'insurance', 'manual', 'other'] as const
export const SUBSCRIPTION_CATEGORIES = ['streaming', 'music', 'software', 'storage', 'fitness', 'news', 'gaming', 'insurance', 'other'] as const
export const BILLING_CYCLES = ['weekly', 'monthly', 'yearly'] as const
export const RETURN_PROGRESS = ['not_started', 'initiated', 'shipped', 'refund_pending', 'refunded'] as const

export type PurchaseCategory = (typeof PURCHASE_CATEGORIES)[number]
export type DocumentCategory = (typeof DOCUMENT_CATEGORIES)[number]
export type SubscriptionCategory = (typeof SUBSCRIPTION_CATEGORIES)[number]
export type BillingCycle = (typeof BILLING_CYCLES)[number]
export type ReturnProgress = (typeof RETURN_PROGRESS)[number]

export interface Profile {
  display_name: string
  currency: string
  remind_return_days: number
  remind_warranty_days: number
  remind_payment_days: number
  remind_document_days: number
  onboarded_at: string | null
}

export interface Purchase {
  id: string
  product_name: string
  category: PurchaseCategory
  store: string
  price: number
  currency: string
  purchase_date: string
  return_deadline: string | null
  vat_amount: number | null
  receipt_reference: string
  receipt_id: string | null
  image_path: string | null
  notes: string
  source: 'manual' | 'scan'
  created_at: string
}

export interface ReturnRecord {
  purchase_id: string
  progress: ReturnProgress
  instructions: string
  carrier: string
  tracking_number: string
  refund_amount: number | null
  refunded_on: string | null
}

export interface Warranty {
  id: string
  purchase_id: string | null
  product_name: string
  manufacturer: string
  starts_on: string
  duration_months: number | null
  expires_on: string
  notes: string
}

export interface Subscription {
  id: string
  name: string
  category: SubscriptionCategory
  price: number
  currency: string
  billing_cycle: BillingCycle
  next_payment_date: string
  trial_ends_on: string | null
  cancelled_on: string | null
  notes: string
}

export interface VaultDocument {
  id: string
  name: string
  category: DocumentCategory
  storage_path: string
  mime_type: string
  size_bytes: number
  expires_on: string | null
  notes: string
  purchase_id: string | null
  warranty_id: string | null
  created_at: string
}

export interface NotificationRead {
  key: string
  read_at: string
}

export interface Archive {
  profile: Profile
  purchases: Purchase[]
  returns: ReturnRecord[]
  warranties: Warranty[]
  subscriptions: Subscription[]
  documents: VaultDocument[]
  notification_reads: NotificationRead[]
}

export const DEFAULT_PROFILE: Profile = {
  display_name: '',
  currency: 'SEK',
  remind_return_days: 7,
  remind_warranty_days: 30,
  remind_payment_days: 3,
  remind_document_days: 30,
  onboarded_at: null,
}
