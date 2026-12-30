import { Camera, FileText, ImageUp, Plus, ScanLine, Trash2, TriangleAlert } from 'lucide-react'
import { useEffect, useRef, useState } from 'react'
import { Link, useNavigate } from 'react-router-dom'
import { isIsoDate, today } from '@domain/dates.ts'
import { formatMoney } from '@domain/money.ts'
import type { PurchaseCategory } from '@domain/types.ts'
import { sampleReceipt } from '../lib/demoData.ts'
import { messageOf } from '../lib/errors.ts'
import { checkFile, FILE_TYPES, IMAGE_TYPES } from '../lib/files.ts'
import { amountText, newId, parseAmount } from '../lib/form.ts'
import { optionsOf, PURCHASE } from '../lib/labels.ts'
import { newProgress, savePurchases } from '../lib/purchases.ts'
import type { ScanResult } from '../lib/repo.ts'
import { useArchive } from '../state/archive.tsx'
import { DeadlineField, MoneyField, useObjectUrl } from '../ui/fields.tsx'
import { Button, IconButton, Page, SelectField, TextField, useBusy, useToast } from '../ui/kit.tsx'

type Stage = { at: 'choose' } | { at: 'reading'; file: File } | { at: 'review'; file: File; result: ScanResult | null; problem: string }

export function Scan() {
  const { repo } = useArchive()
  const toast = useToast()
  const [stage, setStage] = useState<Stage>({ at: 'choose' })
  const abort = useRef<AbortController>(undefined)
  useEffect(() => () => abort.current?.abort(), [])

  const read = async (file: File) => {
    setStage({ at: 'reading', file })
    const controller = (abort.current = new AbortController())
    try {
      const result = await repo.scan(file, controller.signal)
      if (!controller.signal.aborted) setStage({ at: 'review', file, result, problem: '' })
    } catch (e) {
      if (!controller.signal.aborted) setStage({ at: 'review', file, result: null, problem: messageOf(e) })
    }
  }
  const pick = (file: File | undefined) => {
    if (!file) return
    const problem = checkFile(file)
    if (problem) toast(problem, 'error')
    else void read(file)
  }

  if (stage.at === 'review') return <Review {...stage} onRestart={() => setStage({ at: 'choose' })} />
  return (
    <Page title="Scan receipt" back="/" narrow>
      {stage.at === 'reading' ? (
        <div className="reading" role="status">
          <Preview file={stage.file} />
          <b>Reading your receipt</b>
          <p className="dim">You’ll check every detail before it’s saved.</p>
          <Button onClick={() => { abort.current?.abort(); setStage({ at: 'review', file: stage.file, result: null, problem: '' }) }}>Fill in by hand instead</Button>
        </div>
      ) : (
        <div className="scan-choose" onDragOver={(e) => e.preventDefault()} onDrop={(e) => { e.preventDefault(); pick(e.dataTransfer.files[0]) }}>
          <div className="viewfinder"><ScanLine size={40} /><p>Lay the receipt flat, in good light, with all four corners in the photo.</p></div>
          <label className="btn primary"><Camera size={18} />Take a photo<input type="file" accept={IMAGE_TYPES.join(',')} capture="environment" onChange={(e) => { pick(e.target.files?.[0]); e.target.value = '' }} /></label>
          <label className="btn quiet"><ImageUp size={18} />Upload image or PDF<input type="file" accept={FILE_TYPES.join(',')} onChange={(e) => { pick(e.target.files?.[0]); e.target.value = '' }} /></label>
          {repo.demo && <Button icon={FileText} onClick={() => read(sampleReceipt().file)}>Try the sample receipt</Button>}
          <Link to="/purchases/new" className="link">Add without a receipt</Link>
        </div>
      )}
    </Page>
  )
}

function Preview({ file }: { file: File }) {
  const url = useObjectUrl(file.type.startsWith('image/') ? file : null)
  return <div className="paper">{url ? <img src={url} alt="Your receipt" /> : <><FileText size={34} /><span>{file.name}</span></>}</div>
}

interface Item { id: string; name: string; price: string; category: PurchaseCategory }

function Review({ file, result, problem, onRestart }: { file: File; result: ScanResult | null; problem: string; onRestart(): void }) {
  const { archive, repo, save, addDocument } = useArchive()
  const navigate = useNavigate()
  const toast = useToast()
  const { busy, run } = useBusy()
  const progress = useRef(newProgress())
  const [form, setForm] = useState({
    store: result?.store ?? '', purchase_date: result?.purchase_date ?? '', currency: result?.currency ?? archive.profile.currency,
    vat: amountText(result?.vat), reference: result?.reference ?? '', return_deadline: '',
  })
  const [items, setItems] = useState<Item[]>(() =>
    result?.items.length
      ? result.items.map((i) => ({ id: newId(), name: i.name, price: amountText(i.price ?? (result.items.length === 1 ? result.total : null)), category: i.category }))
      : [{ id: newId(), name: '', price: amountText(result?.total), category: 'other' }])
  const [errors, setErrors] = useState<Record<string, string>>({})
  const set = (patch: Partial<typeof form>) => setForm({ ...form, ...patch })
  const setItem = (id: string, patch: Partial<Item>) => setItems(items.map((i) => (i.id === id ? { ...i, ...patch } : i)))
  const missing = (value: unknown) => (result && value === null ? 'Not found on the receipt.' : undefined)
  const sum = items.reduce((total, i) => total + (parseAmount(i.price) ?? 0), 0)
  const differs = result?.total != null && Math.abs(sum - result.total) > 0.01

  const submit = () => {
    const found: Record<string, string> = {}
    if (!isIsoDate(form.purchase_date)) found.date = 'Enter the purchase date.'
    else if (form.purchase_date > today()) found.date = 'This date is in the future.'
    if (form.return_deadline && form.return_deadline < form.purchase_date) found.deadline = 'The deadline can’t be before the purchase.'
    const vat = form.vat.trim() ? parseAmount(form.vat) : null
    if (form.vat.trim() && vat === null) found.vat = 'Enter an amount, like 99.80.'
    for (const i of items) {
      if (!i.name.trim()) found[`name-${i.id}`] = 'Name this item.'
      if (parseAmount(i.price) === null) found[`price-${i.id}`] = 'Enter a price.'
    }
    setErrors(found)
    if (Object.keys(found).length) {
      requestAnimationFrame(() => document.querySelector<HTMLElement>('[aria-invalid]')?.focus())
      return
    }
    void run(async () => {
      const saved = await savePurchases({ repo, save, addDocument }, items.map((i) => ({
        purchase: {
          id: i.id, product_name: i.name.trim(), category: i.category, store: form.store.trim(), price: parseAmount(i.price)!, currency: form.currency,
          purchase_date: form.purchase_date, return_deadline: form.return_deadline || null, receipt_reference: form.reference.trim(), notes: '',
          // VAT is printed for the whole receipt, so it only belongs on a single purchase.
          vat_amount: items.length === 1 ? vat : null, source: result ? 'scan' as const : 'manual' as const,
        },
      })), file, progress.current)
      toast(saved.length === 1 ? 'Purchase saved' : `${saved.length} purchases saved`)
      navigate(saved.length === 1 ? `/purchases/${saved[0].id}` : '/purchases', { replace: true })
    })
  }

  return (
    <Page title={result ? 'Check the details' : 'Add the details'} back="/" narrow>
      {problem && <div className="card callout" role="alert"><TriangleAlert size={20} /><span><b>{problem}</b><small>Your file is attached. Fill in the rest below.</small></span></div>}
      <div className="review">
        <aside><Preview file={file} /><button type="button" className="link" onClick={onRestart}>Use another receipt</button></aside>
        <form className="form" noValidate onSubmit={(e) => { e.preventDefault(); submit() }}>
          {result && <p className="dim">KEEPER read this from your receipt. Correct anything that’s wrong before you save.</p>}
          <TextField label="Store" value={form.store} maxLength={120} onValue={(store) => set({ store })} hint={missing(result?.store)} />
          <div className="cols">
            <TextField label="Purchase date" type="date" max={today()} value={form.purchase_date} onValue={(purchase_date) => set({ purchase_date })} error={errors.date} hint={missing(result?.purchase_date)} />
            <DeadlineField purchaseDate={form.purchase_date} value={form.return_deadline} onValue={(return_deadline) => set({ return_deadline })} error={errors.deadline}
              printed={result?.return_days ? { days: result.return_days, text: result.return_text } : null} />
          </div>
          <fieldset className="items">
            <legend>{items.length === 1 ? 'Item' : `${items.length} items, saved as separate purchases`}</legend>
            {items.map((i, n) => (
              <div key={i.id} className="card group">
                <div className="item-head">
                  <TextField label="Product" value={i.name} maxLength={200} onValue={(name) => setItem(i.id, { name })} error={errors[`name-${i.id}`]} />
                  {items.length > 1 && <IconButton icon={Trash2} label={`Remove item ${n + 1}`} onClick={() => setItems(items.filter((x) => x.id !== i.id))} />}
                </div>
                <div className="cols">
                  <MoneyField label="Price" amount={i.price} currency={form.currency} onAmount={(price) => setItem(i.id, { price })} onCurrency={(currency) => set({ currency })} error={errors[`price-${i.id}`]} />
                  <SelectField label="Category" value={i.category} options={optionsOf(PURCHASE)} onValue={(category) => setItem(i.id, { category })} />
                </div>
              </div>
            ))}
            <Button icon={Plus} onClick={() => setItems([...items, { id: newId(), name: '', price: '', category: 'other' }])}>Add another item</Button>
            {result?.total != null && <p className={differs ? 'total warn' : 'total'}>Receipt total <b>{formatMoney(result.total, form.currency)}</b>{differs && <small>Your items add up to {formatMoney(sum, form.currency)}</small>}</p>}
          </fieldset>
          <details className="more" open={!!(form.vat || form.reference) || undefined}>
            <summary>VAT and receipt number</summary>
            <div className="cols">
              {items.length === 1 && <MoneyField label="VAT" amount={form.vat} currency={form.currency} onAmount={(vat) => set({ vat })} error={errors.vat} hint={missing(result?.vat)} />}
              <TextField label="Receipt number" value={form.reference} maxLength={120} autoComplete="off" onValue={(reference) => set({ reference })} hint={missing(result?.reference)} />
            </div>
          </details>
          <div className="actions sticky"><Button onClick={() => navigate(-1)}>Cancel</Button><Button type="submit" look="primary" busy={busy}>{items.length === 1 ? 'Save purchase' : `Save ${items.length} purchases`}</Button></div>
        </form>
      </div>
    </Page>
  )
}
