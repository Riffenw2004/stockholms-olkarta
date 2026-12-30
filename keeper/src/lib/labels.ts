import {
  Bike, Car, CreditCard, Dumbbell, FileCheck2, FileText, Film, Gamepad2, House, LaptopMinimal, Music, Newspaper, Package, Plane,
  ReceiptText, RotateCcw, ShieldCheck, Shirt, AppWindow, BookOpen, Cloud, Hourglass, Umbrella, Banknote, type LucideIcon,
} from 'lucide-react'
import type { ReminderKind } from '@domain/reminders.ts'
import type { DocumentCategory, PurchaseCategory, ReturnProgress, SubscriptionCategory } from '@domain/types.ts'

type Labels<K extends string> = Record<K, { label: string; icon: LucideIcon }>

export const PURCHASE: Labels<PurchaseCategory> = {
  clothing: { label: 'Clothing', icon: Shirt },
  electronics: { label: 'Electronics', icon: LaptopMinimal },
  home: { label: 'Home', icon: House },
  travel: { label: 'Travel', icon: Plane },
  fitness: { label: 'Fitness', icon: Bike },
  vehicles: { label: 'Vehicles', icon: Car },
  other: { label: 'Other', icon: Package },
}
export const DOCUMENT: Labels<DocumentCategory> = {
  receipt: { label: 'Receipts', icon: ReceiptText },
  invoice: { label: 'Invoices', icon: Banknote },
  warranty: { label: 'Warranties', icon: ShieldCheck },
  travel: { label: 'Travel', icon: Plane },
  insurance: { label: 'Insurance', icon: Umbrella },
  manual: { label: 'Manuals', icon: BookOpen },
  other: { label: 'Other', icon: FileText },
}
export const SUBSCRIPTION: Labels<SubscriptionCategory> = {
  streaming: { label: 'Streaming', icon: Film },
  music: { label: 'Music', icon: Music },
  software: { label: 'Software', icon: AppWindow },
  storage: { label: 'Storage', icon: Cloud },
  fitness: { label: 'Fitness', icon: Dumbbell },
  news: { label: 'News', icon: Newspaper },
  gaming: { label: 'Gaming', icon: Gamepad2 },
  insurance: { label: 'Insurance', icon: Umbrella },
  other: { label: 'Other', icon: CreditCard },
}
export const REMINDER_ICON: Record<ReminderKind, LucideIcon> = {
  return: RotateCcw, refund: Banknote, warranty: ShieldCheck, payment: CreditCard, trial: Hourglass, document: FileCheck2,
}
export const PROGRESS: Record<ReturnProgress, string> = {
  not_started: 'Not started', initiated: 'Return initiated', shipped: 'Shipped back', refund_pending: 'Refund pending', refunded: 'Refunded',
}
export const CYCLE = { weekly: 'week', monthly: 'month', yearly: 'year' } as const
export const optionsOf = <K extends string>(labels: Labels<K>) =>
  (Object.keys(labels) as K[]).map((value) => ({ value, label: labels[value].label }))
