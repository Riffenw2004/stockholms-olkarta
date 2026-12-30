import { FilePlus2, Pencil, ReceiptText, ShieldCheck, Trash2 } from 'lucide-react'
import { useRef, useState } from 'react'
import { useNavigate, useParams, useSearchParams } from 'react-router-dom'
import { daysBetween, formatDate, isIsoDate, today } from '@domain/dates.ts'
import type { Warranty } from '@domain/types.ts'
import { newId } from '../lib/form.ts'
import { useArchive } from '../state/archive.tsx'
import { FilePicker, readWarranty, WarrantyFields, type WarrantyForm } from '../ui/fields.tsx'
import { DocumentRow, PurchaseImage, WindowBar } from '../ui/items.tsx'
import { Button, ConfirmSheet, Empty, IconButton, LinkButton, Page, Row, Section, SelectField, TextArea, TextField, useBusy, useToast } from '../ui/kit.tsx'

export function WarrantyDetail() {
  const { id } = useParams()
  const { archive, now, remove } = useArchive()
  const navigate = useNavigate()
  const toast = useToast()
  const [deleting, setDeleting] = useState(false)
  const w = archive.warranties.find((x) => x.id === id)
  if (!w) return <Page title="Warranty" back="/warranties"><Empty icon={ShieldCheck} title="This warranty isn’t here" action={<LinkButton to="/warranties">All warranties</LinkButton>}>It may have been deleted.</Empty></Page>
  const purchase = archive.purchases.find((p) => p.id === w.purchase_id)
  const receipt = archive.documents.find((d) => d.id === purchase?.receipt_id)
  const documents = archive.documents.filter((d) => d.warranty_id === w.id)
  const left = daysBetween(now, w.expires_on)
  const tone = left < 0 ? 'muted' : left <= archive.profile.remind_warranty_days ? 'warn' : 'calm'
  return (
    <Page title={w.product_name} back="/warranties" actions={<>
      <IconButton icon={Trash2} label="Delete warranty" onClick={() => setDeleting(true)} />
      <LinkButton to={`/warranties/${w.id}/edit`} icon={Pencil}>Edit</LinkButton>
    </>}>
      <div className="detail">
        <div>
          <div className="card return-card">
            <div className={`big-count ${tone}`}>
              {left < 0 ? <><b>Expired</b><span>{formatDate(w.expires_on, now)}</span></>
                : <><b>{left > 90 ? Math.round(left / 30.44) : left}</b><span>{left > 90 ? 'months' : left === 1 ? 'day' : 'days'} of cover left, through {formatDate(w.expires_on, now)}</span></>}
            </div>
            <WindowBar from={w.starts_on} to={w.expires_on} now={now} tone={tone} />
            <dl className="facts">
              {w.manufacturer && <div><dt>Manufacturer</dt><dd>{w.manufacturer}</dd></div>}
              <div><dt>Starts</dt><dd>{formatDate(w.starts_on, now)}</dd></div>
              {w.duration_months && <div><dt>Length</dt><dd>{w.duration_months % 12 ? `${w.duration_months} months` : `${w.duration_months / 12} ${w.duration_months === 12 ? 'year' : 'years'}`}</dd></div>}
            </dl>
            {w.notes && <p className="notes">{w.notes}</p>}
          </div>
        </div>
        <div>
          <Section title="Proof of purchase">
            {receipt || purchase ? (
              <div className="card list">
                {receipt && <DocumentRow document={receipt} />}
                {purchase && <Row to={`/purchases/${purchase.id}`} glyph={<PurchaseImage purchase={purchase} />} title={purchase.product_name} detail={receipt ? 'Purchase' : 'No receipt attached yet'} />}
              </div>
            ) : <div className="card note"><span><b>Not linked to a purchase</b><small>Link one to keep its receipt here.</small></span><LinkButton to={`/warranties/${w.id}/edit`} icon={ReceiptText}>Link</LinkButton></div>}
          </Section>
          <Section title="Warranty documents">
            {documents.length > 0 && <div className="card list">{documents.map((d) => <DocumentRow key={d.id} document={d} />)}</div>}
            <LinkButton to={`/documents/new?warranty=${w.id}&category=warranty${w.purchase_id ? `&purchase=${w.purchase_id}` : ''}`} icon={FilePlus2}>Add document</LinkButton>
          </Section>
        </div>
      </div>
      {deleting && <ConfirmSheet title="Delete this warranty?" action="Delete warranty" onClose={() => setDeleting(false)}
        onConfirm={async () => { await remove('warranties', w.id); toast('Warranty deleted'); navigate('/warranties', { replace: true }) }}>
        The purchase and any documents are kept.</ConfirmSheet>}
    </Page>
  )
}

export function WarrantyEdit() {
  const { id } = useParams()
  const { archive } = useArchive()
  const existing = archive.warranties.find((w) => w.id === id)
  if (id && !existing) return <Page title="Edit warranty" back="/warranties"><Empty icon={ShieldCheck} title="This warranty isn’t here" /></Page>
  return <Form key={id ?? 'new'} existing={existing} />
}

function Form({ existing }: { existing?: Warranty }) {
  const { archive, save, addDocument } = useArchive()
  const [params] = useSearchParams()
  const navigate = useNavigate()
  const toast = useToast()
  const { busy, run } = useBusy()
  const rowId = useRef(existing?.id ?? newId())
  const linked = archive.purchases.find((p) => p.id === (existing ? existing.purchase_id : params.get('purchase')))
  const [form, setForm] = useState({
    purchase_id: linked?.id ?? '', product_name: existing?.product_name ?? linked?.product_name ?? '',
    starts_on: existing?.starts_on ?? linked?.purchase_date ?? today(), notes: existing?.notes ?? '',
  })
  const months = existing?.duration_months ? String(existing.duration_months) : ''
  const [cover, setCover] = useState<WarrantyForm>({
    on: true, manufacturer: existing?.manufacturer ?? '', expires: existing?.expires_on ?? '',
    months: existing ? (['12', '24', '36', '60'].includes(months) ? months : 'date') : '24',
  })
  const [file, setFile] = useState<File | null>(null)
  const [errors, setErrors] = useState<Record<string, string>>({})
  const set = (patch: Partial<typeof form>) => setForm({ ...form, ...patch })
  const submit = () => {
    const found: Record<string, string> = {}
    if (!form.product_name.trim()) found.product_name = 'Give the product a name.'
    if (!isIsoDate(form.starts_on)) found.starts_on = 'Enter the start date.'
    const { draft, error } = readWarranty(cover, form.starts_on)
    if (error) found.cover = error
    setErrors(found)
    if (Object.keys(found).length || !draft) return
    void run(async () => {
      const saved = await save('warranties', { ...existing, ...form, ...draft, id: rowId.current, product_name: form.product_name.trim(), purchase_id: form.purchase_id || null })
      if (file) await addDocument(file, { name: `${saved.product_name} warranty`, category: 'warranty', warranty_id: saved.id, purchase_id: saved.purchase_id })
      setFile(null)
      toast('Warranty saved')
      if (existing) navigate(-1)
      else navigate(`/warranties/${saved.id}`, { replace: true })
    })
  }
  const purchases = [...archive.purchases].sort((a, b) => b.purchase_date.localeCompare(a.purchase_date))
  return (
    <Page title={existing ? 'Edit warranty' : 'New warranty'} back="/warranties" narrow>
      <form className="form" noValidate onSubmit={(e) => { e.preventDefault(); submit() }}>
        {purchases.length > 0 && (
          <SelectField label="Purchase" value={form.purchase_id} hint="Linking keeps the receipt within reach."
            options={[{ value: '', label: 'Not linked' }, ...purchases.map((p) => ({ value: p.id, label: [p.product_name, p.store].filter(Boolean).join(', ') }))]}
            onValue={(purchase_id) => {
              const p = archive.purchases.find((x) => x.id === purchase_id)
              set(p ? { purchase_id, product_name: p.product_name, starts_on: p.purchase_date } : { purchase_id })
            }} />
        )}
        <TextField label="Product" value={form.product_name} maxLength={200} onValue={(product_name) => set({ product_name })} error={errors.product_name} />
        <TextField label="Starts on" type="date" value={form.starts_on} onValue={(starts_on) => set({ starts_on })} error={errors.starts_on} />
        <WarrantyFields form={cover} onForm={setCover} start={form.starts_on} error={errors.cover} />
        <div className="field"><span className="label">Warranty document</span><FilePicker label="Attach photo or PDF" file={file} onFile={setFile} /></div>
        <TextArea label="Notes" value={form.notes} onValue={(notes) => set({ notes })} placeholder="Support number, serial number, what’s covered" />
        <div className="actions sticky"><Button onClick={() => navigate(-1)}>Cancel</Button><Button type="submit" look="primary" busy={busy}>Save warranty</Button></div>
      </form>
    </Page>
  )
}
