import type { Purchase, Warranty } from '@domain/types.ts'
import type { useArchive } from '../state/archive.tsx'
import { newId } from './form.ts'

type Actions = Pick<ReturnType<typeof useArchive>, 'repo' | 'save' | 'addDocument'>
export type WarrantyDraft = Pick<Warranty, 'manufacturer' | 'duration_months' | 'expires_on'>
export interface PurchaseDraft {
  purchase: Omit<Purchase, 'receipt_id' | 'image_path' | 'created_at'> & Partial<Pick<Purchase, 'receipt_id' | 'image_path' | 'created_at'>>
  warranty?: WarrantyDraft | null
  image?: File | null
}

/**
 * Saves purchases that share a receipt. The caller keeps `progress` between
 * attempts, so trying again after a failure carries on where it stopped
 * instead of storing the receipt or a warranty twice.
 */
export interface SaveProgress { receiptId?: string; images: Record<string, string>; warrantyIds: Record<string, string> }
export const newProgress = (): SaveProgress => ({ images: {}, warrantyIds: {} })

export async function savePurchases(actions: Actions, drafts: PurchaseDraft[], receipt: File | null, progress: SaveProgress): Promise<Purchase[]> {
  if (receipt && !progress.receiptId) {
    const { store, purchase_date } = drafts[0].purchase
    progress.receiptId = (await actions.addDocument(receipt, { name: `${store || 'Receipt'} ${store ? 'receipt ' : ''}${purchase_date}`, category: 'receipt' })).id
  }
  const saved: Purchase[] = []
  for (const { purchase, warranty, image } of drafts) {
    if (image) progress.images[purchase.id] ??= await actions.repo.putFile('images', image)
    const row = await actions.save('purchases', {
      created_at: new Date().toISOString(),
      ...purchase,
      receipt_id: progress.receiptId ?? purchase.receipt_id ?? null,
      image_path: progress.images[purchase.id] ?? purchase.image_path ?? null,
    })
    saved.push(row)
    if (warranty)
      await actions.save('warranties', {
        ...warranty, id: (progress.warrantyIds[purchase.id] ??= newId()), purchase_id: row.id, product_name: row.product_name, starts_on: row.purchase_date, notes: '',
      })
  }
  return saved
}
