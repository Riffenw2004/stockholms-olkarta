import { Download, ExternalLink, FileText, Files, Pencil, Plus, Search, Trash2 } from 'lucide-react'
import { useState } from 'react'
import { useNavigate, useParams, useSearchParams } from 'react-router-dom'
import { formatDate, isIsoDate } from '@domain/dates.ts'
import { DOCUMENT_CATEGORIES, type DocumentCategory, type VaultDocument } from '@domain/types.ts'
import { baseName, extensionFor, formatSize } from '../lib/files.ts'
import { DOCUMENT, optionsOf } from '../lib/labels.ts'
import { useArchive } from '../state/archive.tsx'
import { FilePicker } from '../ui/fields.tsx'
import { DocumentRow, PurchaseImage, useFileUrl } from '../ui/items.tsx'
import { Button, Chips, ConfirmSheet, Empty, IconButton, LinkButton, Page, Row, Section, SelectField, Sheet, TextArea, TextField, useBusy, useToast } from '../ui/kit.tsx'

const asCategory = (v: string | null): DocumentCategory | null => DOCUMENT_CATEGORIES.find((c) => c === v) ?? null

export function Documents() {
  const { archive } = useArchive()
  const [params, setParams] = useSearchParams()
  const [text, setText] = useState('')
  const [limit, setLimit] = useState(60)
  const category = asCategory(params.get('category'))
  const words = text.toLowerCase().split(/\s+/).filter(Boolean)
  const rows = archive.documents
    .filter((d) => (!category || d.category === category) && words.every((w) => `${d.name} ${DOCUMENT[d.category].label} ${d.notes}`.toLowerCase().includes(w)))
    .sort((a, b) => b.created_at.localeCompare(a.created_at))
  const count = (c: DocumentCategory) => archive.documents.filter((d) => d.category === c).length
  return (
    <Page title="Documents" actions={<LinkButton to="/documents/new" look="primary" icon={Plus}>Add</LinkButton>}>
      {!archive.documents.length ? (
        <Empty icon={Files} title="Your vault is empty" action={<LinkButton to="/documents/new" look="primary" icon={Plus}>Add a document</LinkButton>}>
          Insurance, bookings, manuals, receipts. Only you can open what you store here.
        </Empty>
      ) : (
        <>
          <div className="filters"><label className="search"><Search size={18} /><input type="search" aria-label="Search documents" placeholder="Name or category" value={text} onChange={(e) => setText(e.target.value)} /></label></div>
          <Chips label="Category" value={category ?? 'all'} onChange={(c) => setParams(c === 'all' ? {} : { category: c }, { replace: true })}
            options={[{ value: 'all' as const, label: 'All', count: archive.documents.length }, ...optionsOf(DOCUMENT).map((o) => ({ ...o, count: count(o.value) })).filter((o) => o.count || o.value === category)]} />
          {rows.length ? <><div className="card list spaced">{rows.slice(0, limit).map((d) => <DocumentRow key={d.id} document={d} />)}</div>
            {rows.length > limit && <Button className="center" onClick={() => setLimit(limit + 60)}>Show more</Button>}</>
            : <Empty icon={Search} title="No matches">Try another word or category.</Empty>}
        </>
      )}
    </Page>
  )
}

export function DocumentNew() {
  const { archive, addDocument } = useArchive()
  const [params] = useSearchParams()
  const navigate = useNavigate()
  const toast = useToast()
  const { busy, run } = useBusy()
  const purchase = archive.purchases.find((p) => p.id === params.get('purchase'))
  const warranty = archive.warranties.find((w) => w.id === params.get('warranty'))
  const [file, setFile] = useState<File | null>(null)
  const [form, setForm] = useState({ name: '', category: asCategory(params.get('category')) ?? ('other' as DocumentCategory), expires_on: '', notes: '' })
  const [errors, setErrors] = useState<Record<string, string>>({})
  const set = (patch: Partial<typeof form>) => setForm({ ...form, ...patch })
  const linked = warranty ? `${warranty.product_name} warranty` : purchase?.product_name
  return (
    <Page title="Add document" back="/documents" narrow>
      <form className="form" noValidate onSubmit={(e) => {
        e.preventDefault()
        const found: Record<string, string> = {}
        if (!file) found.file = 'Choose a file.'
        if (!form.name.trim()) found.name = 'Give the document a name.'
        setErrors(found)
        if (!file || Object.keys(found).length) return
        void run(async () => {
          await addDocument(file, { ...form, name: form.name.trim(), expires_on: isIsoDate(form.expires_on) ? form.expires_on : null, purchase_id: purchase?.id ?? null, warranty_id: warranty?.id ?? null })
          toast('Document saved')
          if (linked) navigate(-1)
          else navigate('/documents', { replace: true })
        })
      }}>
        {linked && <p className="dim">Will be linked to {linked}.</p>}
        <div className="field"><span className="label">File</span><FilePicker label="Choose photo or PDF, up to 20 MB" file={file} onFile={(f) => { setFile(f); if (f && !form.name) set({ name: baseName(f.name).slice(0, 200) }) }} />{errors.file && !file && <p className="error">{errors.file}</p>}</div>
        <TextField label="Name" value={form.name} maxLength={200} onValue={(name) => set({ name })} error={errors.name} placeholder="Home insurance 2027" />
        <div className="field"><span className="label">Category</span><Chips label="Category" options={optionsOf(DOCUMENT)} value={form.category} onChange={(category) => set({ category })} /></div>
        <TextField label="Expires on" type="date" value={form.expires_on} onValue={(expires_on) => set({ expires_on })} hint="Optional. KEEPER reminds you before this date." />
        <TextArea label="Notes" value={form.notes} onValue={(notes) => set({ notes })} />
        <div className="actions sticky"><Button onClick={() => navigate(-1)}>Cancel</Button><Button type="submit" look="primary" busy={busy}>Save document</Button></div>
      </form>
    </Page>
  )
}

export function DocumentDetail() {
  const { id } = useParams()
  const { archive } = useArchive()
  const document = archive.documents.find((d) => d.id === id)
  if (!document) return <Page title="Document" back="/documents"><Empty icon={FileText} title="This document isn’t here" action={<LinkButton to="/documents">All documents</LinkButton>}>It may have been deleted.</Empty></Page>
  return <Detail document={document} />
}

function Detail({ document: d }: { document: VaultDocument }) {
  const { archive, now, repo, removeDocument } = useArchive()
  const navigate = useNavigate()
  const toast = useToast()
  const { busy, run } = useBusy()
  const [sheet, setSheet] = useState<'edit' | 'delete' | null>(null)
  const { url, failed } = useFileUrl(d.storage_path)
  const purchases = archive.purchases.filter((p) => p.receipt_id === d.id || p.id === d.purchase_id)
  const download = () => run(async () => {
    const name = `${d.name.replace(/[\\/:*?"<>|]/g, '-')}.${d.mime_type === 'image/svg+xml' ? 'svg' : extensionFor(d.mime_type)}`
    const link = window.document.createElement('a')
    link.href = await repo.fileUrl(d.storage_path, name)
    link.download = name
    link.click()
  })
  return (
    <Page title={d.name} back="/documents" actions={<>
      <IconButton icon={Trash2} label="Delete document" onClick={() => setSheet('delete')} />
      <Button icon={Pencil} onClick={() => setSheet('edit')}>Edit</Button>
    </>}>
      <div className="document">
        <div className="card viewer">
          {failed ? <Empty icon={FileText} title="The preview couldn’t load">Check your connection and open the document again.</Empty>
            : !url ? <span className="skeleton" role="status" aria-label="Loading preview" />
              : d.mime_type === 'application/pdf' ? <iframe src={url} title={d.name} /> : <img src={url} alt={d.name} />}
        </div>
        <div>
          <div className="actions left">
            {import.meta.env.MODE !== 'preview' && <Button look="primary" icon={Download} busy={busy} onClick={download}>Download</Button>}
            {url && !repo.demo && <a className="btn quiet" href={url} target="_blank" rel="noreferrer"><ExternalLink size={18} />Open</a>}
          </div>
          <dl className="card facts">
            <div><dt>Category</dt><dd>{DOCUMENT[d.category].label}</dd></div>
            <div><dt>Added</dt><dd>{formatDate(d.created_at.slice(0, 10), now)}</dd></div>
            {d.expires_on && <div><dt>Expires</dt><dd>{formatDate(d.expires_on, now)}</dd></div>}
            <div><dt>Size</dt><dd>{formatSize(d.size_bytes)}</dd></div>
          </dl>
          {d.notes && <p className="card notes">{d.notes}</p>}
          {purchases.length > 0 && <Section title={purchases.length === 1 ? 'Linked purchase' : 'Linked purchases'}><div className="card list">{purchases.map((p) => <Row key={p.id} to={`/purchases/${p.id}`} glyph={<PurchaseImage purchase={p} />} title={p.product_name} detail={p.store} />)}</div></Section>}
        </div>
      </div>
      {sheet === 'edit' && <EditSheet document={d} onClose={() => setSheet(null)} />}
      {sheet === 'delete' && <ConfirmSheet title={`Delete ${d.name}?`} action="Delete document" onClose={() => setSheet(null)}
        onConfirm={async () => { await removeDocument(d); toast('Document deleted'); navigate('/documents', { replace: true }) }}>
        The file is deleted for good.{purchases.some((p) => p.receipt_id === d.id) && ' It’s the receipt for a purchase, which will be left without one.'}</ConfirmSheet>}
    </Page>
  )
}

function EditSheet({ document: d, onClose }: { document: VaultDocument; onClose(): void }) {
  const { save } = useArchive()
  const toast = useToast()
  const { busy, run } = useBusy()
  const [form, setForm] = useState({ name: d.name, category: d.category, expires_on: d.expires_on ?? '', notes: d.notes })
  const [error, setError] = useState('')
  const set = (patch: Partial<typeof form>) => setForm({ ...form, ...patch })
  return (
    <Sheet title="Edit document" onClose={onClose}>
      <form className="form" noValidate onSubmit={(e) => {
        e.preventDefault()
        if (!form.name.trim()) return setError('Give the document a name.')
        void run(async () => { await save('documents', { ...d, ...form, name: form.name.trim(), expires_on: form.expires_on || null }); toast('Changes saved'); onClose() })
      }}>
        <TextField label="Name" value={form.name} maxLength={200} onValue={(name) => set({ name })} error={error} />
        <SelectField label="Category" value={form.category} options={optionsOf(DOCUMENT)} onValue={(category) => set({ category })} />
        <TextField label="Expires on" type="date" value={form.expires_on} onValue={(expires_on) => set({ expires_on })} />
        <TextArea label="Notes" value={form.notes} onValue={(notes) => set({ notes })} />
        <div className="actions"><Button onClick={onClose}>Cancel</Button><Button type="submit" look="primary" busy={busy}>Save changes</Button></div>
      </form>
    </Sheet>
  )
}
