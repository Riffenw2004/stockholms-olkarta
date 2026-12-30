import { FileText } from 'lucide-react'
import { useRef, useState } from 'react'
import { useNavigate, useParams } from 'react-router-dom'
import { isIsoDate, today } from '@domain/dates.ts'
import type { Purchase, PurchaseCategory } from '@domain/types.ts'
import { IMAGE_TYPES, prepareProductImage } from '../lib/files.ts'
import { amountText, newId, parseAmount } from '../lib/form.ts'
import { optionsOf, PURCHASE } from '../lib/labels.ts'
import { newProgress, savePurchases } from '../lib/purchases.ts'
import { useArchive } from '../state/archive.tsx'
import { DeadlineField, emptyWarranty, FilePicker, MoneyField, readWarranty, Toggle, WarrantyFields } from '../ui/fields.tsx'
import { Button, Chips, Empty, LinkButton, Page, TextArea, TextField, useBusy, useToast } from '../ui/kit.tsx'

export function PurchaseForm() {
  const { id } = useParams()
  const { archive } = useArchive()
  const existing = archive.purchases.find((p) => p.id === id)
  if (id && !existing)
    return <Page title="Edit purchase" back="/purchases"><Empty icon={FileText} title="This purchase isn’t here" action={<LinkButton to="/purchases">All purchases</LinkButton>} /></Page>
  return <Form key={id ?? 'new'} existing={existing} />
}

function Form({ existing }: { existing?: Purchase }) {
  const { archive, repo, save, addDocument } = useArchive()
  const navigate = useNavigate()
  const toast = useToast()
  const { busy, run } = useBusy()
  const purchaseId = useRef(existing?.id ?? newId())
  const progress = useRef(newProgress())
  const [form, setForm] = useState({
    product_name: existing?.product_name ?? '', store: existing?.store ?? '', category: existing?.category ?? ('other' as PurchaseCategory),
    price: amountText(existing?.price), currency: existing?.currency ?? archive.profile.currency, purchase_date: existing?.purchase_date ?? today(),
    return_deadline: existing?.return_deadline ?? '', vat: amountText(existing?.vat_amount), receipt_reference: existing?.receipt_reference ?? '', notes: existing?.notes ?? '',
  })
  const [receipt, setReceipt] = useState<File | null>(null)
  const [image, setImage] = useState<File | null>(null)
  const [warranty, setWarranty] = useState(emptyWarranty)
  const [errors, setErrors] = useState<Record<string, string>>({})
  const set = (patch: Partial<typeof form>) => {
    setForm({ ...form, ...patch })
    setErrors(Object.fromEntries(Object.entries(errors).filter(([k]) => !(k in patch))))
  }
  const hasWarranty = archive.warranties.some((w) => w.purchase_id === existing?.id)
  const stores = [...new Set(archive.purchases.map((p) => p.store).filter(Boolean))]

  const submit = () => {
    const price = parseAmount(form.price)
    const vat = form.vat.trim() ? parseAmount(form.vat) : null
    const found: Record<string, string> = {}
    if (!form.product_name.trim()) found.product_name = 'Give the product a name.'
    if (price === null) found.price = form.price.trim() ? 'Enter an amount, like 499 or 499.50.' : 'Enter what you paid.'
    if (form.vat.trim() && vat === null) found.vat = 'Enter an amount, like 99.80.'
    if (!isIsoDate(form.purchase_date)) found.purchase_date = 'Enter the purchase date.'
    else if (form.purchase_date > today()) found.purchase_date = 'This date is in the future.'
    if (form.return_deadline && form.return_deadline < form.purchase_date) found.return_deadline = 'The deadline can’t be before the purchase.'
    const cover = readWarranty(warranty, form.purchase_date)
    if (cover.error) found.warranty = cover.error
    setErrors(found)
    if (Object.keys(found).length) {
      requestAnimationFrame(() => document.querySelector<HTMLElement>('[aria-invalid]')?.focus())
      return
    }
    void run(async () => {
      const { price: _p, vat: _v, ...text } = form
      const [saved] = await savePurchases({ repo, save, addDocument }, [{
        purchase: {
          source: 'manual', ...existing, ...text, id: purchaseId.current, product_name: form.product_name.trim(), store: form.store.trim(),
          price: price!, vat_amount: vat, return_deadline: form.return_deadline || null,
        },
        warranty: cover.draft, image: image && (await prepareProductImage(image)),
      }], receipt, progress.current)
      if (image && existing?.image_path) await repo.removeFiles([existing.image_path]).catch(() => {})
      toast(existing ? 'Changes saved' : 'Purchase saved')
      if (existing) navigate(-1)
      else navigate(`/purchases/${saved.id}`, { replace: true })
    })
  }

  return (
    <Page title={existing ? 'Edit purchase' : 'New purchase'} back="/purchases" narrow>
      <form className="form" noValidate onSubmit={(e) => { e.preventDefault(); submit() }}>
        <TextField label="Product" value={form.product_name} maxLength={200} autoFocus={!existing} onValue={(product_name) => set({ product_name })} error={errors.product_name} placeholder="Stone Island Jacket" />
        <div className="field"><span className="label">Category</span><Chips label="Category" options={optionsOf(PURCHASE)} value={form.category} onChange={(category) => set({ category })} /></div>
        <div className="cols">
          <MoneyField label="Price" amount={form.price} currency={form.currency} onAmount={(price) => set({ price })} onCurrency={(currency) => set({ currency })} error={errors.price} />
          <TextField label="Store" value={form.store} maxLength={120} list="stores" onValue={(store) => set({ store })} placeholder="Farfetch" />
          <datalist id="stores">{stores.map((s) => <option key={s} value={s} />)}</datalist>
        </div>
        <div className="cols">
          <TextField label="Purchase date" type="date" max={today()} value={form.purchase_date} onValue={(purchase_date) => set({ purchase_date })} error={errors.purchase_date} />
          <DeadlineField purchaseDate={form.purchase_date} value={form.return_deadline} onValue={(return_deadline) => set({ return_deadline })} error={errors.return_deadline} />
        </div>
        <div className="cols">
          <div className="field"><span className="label">Receipt</span><FilePicker label="Attach photo or PDF" existing={existing?.receipt_id ? 'Replace receipt' : undefined} file={receipt} onFile={(f) => { setReceipt(f); progress.current.receiptId = undefined }} /></div>
          <div className="field"><span className="label">Product image</span><FilePicker label="Add image" existing={existing?.image_path ? 'Replace image' : undefined} types={IMAGE_TYPES} file={image} onFile={(f) => { setImage(f); progress.current.images = {} }} /></div>
        </div>
        {!hasWarranty && (
          <fieldset className="card group">
            <Toggle label="This has a warranty" hint="KEEPER reminds you before it ends." on={warranty.on} onChange={(on) => setWarranty({ ...warranty, on })} />
            {warranty.on && <WarrantyFields form={warranty} onForm={setWarranty} start={form.purchase_date} error={errors.warranty} />}
          </fieldset>
        )}
        <details className="more" open={!!(form.vat || form.receipt_reference) || undefined}>
          <summary>VAT and receipt number</summary>
          <div className="cols">
            <MoneyField label="VAT" amount={form.vat} currency={form.currency} onAmount={(vat) => set({ vat })} error={errors.vat} />
            <TextField label="Receipt number" value={form.receipt_reference} maxLength={120} autoComplete="off" onValue={(receipt_reference) => set({ receipt_reference })} />
          </div>
        </details>
        <TextArea label="Notes" value={form.notes} onValue={(notes) => set({ notes })} placeholder="Size, serial number, where you keep the box" />
        <div className="actions sticky"><Button onClick={() => navigate(-1)}>Cancel</Button><Button type="submit" look="primary" busy={busy}>{existing ? 'Save changes' : 'Save purchase'}</Button></div>
      </form>
    </Page>
  )
}
