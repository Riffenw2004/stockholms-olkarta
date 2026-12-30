import { FilePlus2, FileText, Pencil, ReceiptText, RotateCcw, ShieldCheck, Trash2 } from 'lucide-react'
import { useState } from 'react'
import { Link, useNavigate, useParams } from 'react-router-dom'
import { daysBetween, formatDate, formatShortDate, isIsoDate, today } from '@domain/dates.ts'
import { formatMoney } from '@domain/money.ts'
import { RETURN_STATUS_LABEL } from '@domain/status.ts'
import { RETURN_PROGRESS, type Purchase, type ReturnProgress, type ReturnRecord, type Warranty } from '@domain/types.ts'
import { PROGRESS, PURCHASE } from '../lib/labels.ts'
import { amountText, parseAmount } from '../lib/form.ts'
import { useArchive } from '../state/archive.tsx'
import { MoneyField } from '../ui/fields.tsx'
import { DocumentRow, PurchaseImage, toneFor, useFileUrl, useReturn } from '../ui/items.tsx'
import { Button, ConfirmSheet, Empty, IconButton, LinkButton, Page, Pill, Row, Glyph, Section, SelectField, Sheet, TextArea, TextField, useBusy, useToast } from '../ui/kit.tsx'

export function PurchaseDetail() {
  const { id } = useParams()
  const { archive } = useArchive()
  const purchase = archive.purchases.find((p) => p.id === id)
  if (!purchase)
    return <Page title="Purchase" back="/purchases"><Empty icon={FileText} title="This purchase isn’t here" action={<LinkButton to="/purchases">All purchases</LinkButton>}>It may have been deleted.</Empty></Page>
  return <Detail purchase={purchase} />
}

function Detail({ purchase: p }: { purchase: Purchase }) {
  const { archive, now, repo, remove } = useArchive()
  const navigate = useNavigate()
  const toast = useToast()
  const [sheet, setSheet] = useState<'return' | 'delete' | null>(null)
  const { record, status, left } = useReturn(p)
  const warranties = archive.warranties.filter((w) => w.purchase_id === p.id)
  const receipt = archive.documents.find((d) => d.id === p.receipt_id)
  const documents = archive.documents.filter((d) => d.id !== p.receipt_id && (d.purchase_id === p.id || warranties.some((w) => w.id === d.warranty_id)))
  const facts: [string, string][] = [
    ['Category', PURCHASE[p.category].label],
    ['VAT', p.vat_amount === null ? '' : formatMoney(p.vat_amount, p.currency)],
    ['Receipt number', p.receipt_reference],
  ]

  return (
    <Page title={p.product_name} back="/purchases" stacked actions={<>
      <IconButton icon={Trash2} label="Delete purchase" onClick={() => setSheet('delete')} />
      <LinkButton to={`/purchases/${p.id}/edit`} icon={Pencil}>Edit</LinkButton>
    </>}>
      <div className="detail">
        <div>
          <div className="card hero ticket">
            <PurchaseImage purchase={p} large />
            <div className="hero-price"><b>{formatMoney(p.price, p.currency)}</b><span>{[p.store, formatDate(p.purchase_date, now)].filter(Boolean).join(', ')}</span></div>
            <Lifeline purchase={p} warranties={warranties} />
          </div>

          <Section title="Return" more={status !== 'no_deadline' && <button type="button" className="link" onClick={() => setSheet('return')}>{record && record.progress !== 'not_started' ? 'Update' : 'Manage'}</button>}>
            {status === 'no_deadline' ? (
              <div className="card note"><span><b>No return deadline set</b><small>Check the store’s terms, then add the date.</small></span><LinkButton to={`/purchases/${p.id}/edit`}>Set date</LinkButton></div>
            ) : (
              <div className="card return-card">
                {status === 'open' ? (
                  <div className={`big-count ${toneFor(left!)}`}><b>{left === 0 ? 'Today' : left}</b><span>{left === 0 ? 'is the last day to return this' : `${left === 1 ? 'day' : 'days'} left, return by ${formatDate(p.return_deadline!, now)}`}</span></div>
                ) : (
                  <div className="return-state"><Pill tone={status === 'expired' ? 'muted' : status === 'refunded' ? 'calm' : 'warn'}>{RETURN_STATUS_LABEL[status]}</Pill>
                    {status === 'expired' && <span className="dim">Closed {formatDate(p.return_deadline!, now)}</span>}</div>
                )}
                {record && record.progress !== 'not_started' && <Steps progress={record.progress} />}
                <ReturnFacts purchase={p} record={record} />
                {status === 'open' && <Button look="primary" icon={RotateCcw} onClick={() => setSheet('return')}>Start a return</Button>}
              </div>
            )}
          </Section>
        </div>

        <div>
          <Section title="Proof of purchase">
            {receipt ? <ReceiptPreview id={receipt.id} path={receipt.storage_path} mime={receipt.mime_type} name={receipt.name} />
              : <div className="card note"><span><b>No receipt attached</b><small>You’ll want it for a return or a warranty claim.</small></span><LinkButton to={`/purchases/${p.id}/edit`} icon={ReceiptText}>Attach</LinkButton></div>}
          </Section>
          <Section title="Warranty" more={warranties.length > 0 && <Link to={`/warranties/new?purchase=${p.id}`}>Add another</Link>}>
            {warranties.length ? <div className="card list">{warranties.map((w) => {
              const days = daysBetween(now, w.expires_on)
              return <Row key={w.id} to={`/warranties/${w.id}`} glyph={<Glyph icon={ShieldCheck} />} title={days < 0 ? 'Expired' : 'Covered'} detail={`${days < 0 ? 'Ended' : 'Until'} ${formatDate(w.expires_on, now)}`} end={w.manufacturer} />
            })}</div>
              : <div className="card note"><span><b>No warranty saved</b><small>Add it if this product has one.</small></span><LinkButton to={`/warranties/new?purchase=${p.id}`} icon={ShieldCheck}>Add</LinkButton></div>}
          </Section>
          <Section title="Documents" more={<Link to={`/documents/new?purchase=${p.id}&category=manual`}>Add</Link>}>
            {documents.length ? <div className="card list">{documents.map((d) => <DocumentRow key={d.id} document={d} />)}</div>
              : <div className="card note"><span><b>Nothing else attached</b><small>Manuals and invoices can live here too.</small></span><LinkButton to={`/documents/new?purchase=${p.id}&category=manual`} icon={FilePlus2}>Add</LinkButton></div>}
          </Section>
          <Section title="Details">
            <dl className="card facts">{facts.filter(([, v]) => v).map(([k, v]) => <div key={k}><dt>{k}</dt><dd>{v}</dd></div>)}</dl>
            {p.notes && <p className="card notes">{p.notes}</p>}
          </Section>
        </div>
      </div>

      {sheet === 'return' && <ReturnSheet purchase={p} record={record} onClose={() => setSheet(null)} />}
      {sheet === 'delete' && (
        <ConfirmSheet title={`Delete ${p.product_name}?`} action="Delete purchase" onClose={() => setSheet(null)}
          onConfirm={async () => {
            await remove('purchases', p.id)
            if (p.image_path) await repo.removeFiles([p.image_path]).catch(() => {})
            toast('Purchase deleted')
            navigate('/purchases', { replace: true })
          }}>
          This also deletes its return and warranty details. The receipt and other files stay in Documents.
        </ConfirmSheet>
      )}
    </Page>
  )
}

/** The product's life on one line: bought, return window, warranty, and where today falls. */
function Lifeline({ purchase: p, warranties }: { purchase: Purchase; warranties: Warranty[] }) {
  const { now } = useArchive()
  const marks = [
    { date: p.purchase_date, label: 'Bought' },
    ...(p.return_deadline ? [{ date: p.return_deadline, label: 'Return by' }] : []),
    ...warranties.slice(0, 1).map((w) => ({ date: w.expires_on, label: 'Warranty ends' })),
  ].sort((a, b) => a.date.localeCompare(b.date))
  if (marks.length < 2) return null
  // Stops are evenly spaced so a 30-day window stays readable next to a 3-year
  // warranty. Today sits in proportion between its two neighbours.
  const step = 100 / (marks.length - 1)
  const next = marks.findIndex((m) => m.date > now)
  const at = next < 0 ? 100 : next === 0 ? 0
    : (next - 1 + daysBetween(marks[next - 1].date, now) / daysBetween(marks[next - 1].date, marks[next].date)) * step
  return (
    <div className="lifeline">
      <div className="track"><i style={{ width: `${at}%` }} /><em style={{ left: `${at}%` }} title="Today" /></div>
      <ol>{marks.map((m) => <li key={m.label} className={m.date < now ? 'past' : ''}><small>{m.label}</small><b>{formatDate(m.date, now).replace(/^(\w{3})\w*/, '$1')}</b></li>)}</ol>
    </div>
  )
}

const Steps = ({ progress }: { progress: ReturnProgress }) => {
  const at = RETURN_PROGRESS.indexOf(progress)
  return <ol className="steps">{RETURN_PROGRESS.slice(1).map((s, i) => <li key={s} className={i < at ? 'done' : ''} aria-current={i === at - 1 ? 'step' : undefined}>{PROGRESS[s]}</li>)}</ol>
}

function ReturnFacts({ purchase: p, record: r }: { purchase: Purchase; record?: ReturnRecord }) {
  if (!r) return null
  const facts = [
    ['Shipping', [r.carrier, r.tracking_number].filter(Boolean).join(', ')],
    [r.progress === 'refunded' ? 'Refunded' : 'Expected refund', r.refund_amount == null ? '' : formatMoney(r.refund_amount, p.currency) + (r.refunded_on ? `, ${formatShortDate(r.refunded_on)}` : '')],
  ].filter(([, v]) => v)
  return (
    <>
      {facts.length > 0 && <dl className="facts">{facts.map(([k, v]) => <div key={k}><dt>{k}</dt><dd>{v}</dd></div>)}</dl>}
      {r.instructions && <p className="notes"><small>Return instructions</small>{r.instructions}</p>}
    </>
  )
}

function ReceiptPreview({ id, path, mime, name }: { id: string; path: string; mime: string; name: string }) {
  const { url } = useFileUrl(mime.startsWith('image/') ? path : null)
  return (
    <Link to={`/documents/${id}`} className="card receipt-preview">
      {url ? <img src={url} alt="" /> : <span className="glyph"><ReceiptText size={20} /></span>}
      <span className="row-main"><b>{name}</b><small>Open to view or download</small></span>
    </Link>
  )
}

function ReturnSheet({ purchase: p, record, onClose }: { purchase: Purchase; record?: ReturnRecord; onClose(): void }) {
  const { save } = useArchive()
  const toast = useToast()
  const { busy, run } = useBusy()
  const [form, setForm] = useState({
    progress: record && record.progress !== 'not_started' ? record.progress : ('initiated' as ReturnProgress),
    instructions: record?.instructions ?? '', carrier: record?.carrier ?? '', tracking_number: record?.tracking_number ?? '',
    refund: amountText(record?.refund_amount ?? p.price), refunded_on: record?.refunded_on ?? '',
  })
  const [error, setError] = useState('')
  const set = (patch: Partial<typeof form>) => setForm({ ...form, ...patch })
  const submit = () => {
    const refund = form.refund.trim() ? parseAmount(form.refund) : null
    if (form.refund.trim() && refund === null) return setError('Enter an amount, like 499 or 499.50.')
    void run(async () => {
      const { refund: _, ...rest } = form
      const refunded = form.progress === 'refunded'
      await save('returns', { ...record, ...rest, purchase_id: p.id, refund_amount: refund, refunded_on: refunded ? (isIsoDate(form.refunded_on) ? form.refunded_on : today()) : null })
      toast('Return updated')
      onClose()
    })
  }
  return (
    <Sheet title="Return" onClose={onClose}>
      <form className="form" noValidate onSubmit={(e) => { e.preventDefault(); submit() }}>
        <SelectField label="Status" value={form.progress} onValue={(progress) => set({ progress })} options={RETURN_PROGRESS.map((v) => ({ value: v, label: PROGRESS[v] }))} />
        <TextArea label="Store’s return instructions" value={form.instructions} onValue={(instructions) => set({ instructions })} placeholder="How and where to send it back" />
        <div className="cols">
          <TextField label="Carrier" value={form.carrier} maxLength={120} onValue={(carrier) => set({ carrier })} />
          <TextField label="Tracking number" value={form.tracking_number} maxLength={120} autoComplete="off" onValue={(tracking_number) => set({ tracking_number })} />
        </div>
        <MoneyField label={form.progress === 'refunded' ? 'Amount refunded' : 'Expected refund'} amount={form.refund} currency={p.currency} onAmount={(refund) => { set({ refund }); setError('') }} error={error} />
        {form.progress === 'refunded' && <TextField label="Refunded on" type="date" value={form.refunded_on || today()} onValue={(refunded_on) => set({ refunded_on })} />}
        <div className="actions"><Button onClick={onClose}>Cancel</Button><Button type="submit" look="primary" busy={busy}>Save return</Button></div>
      </form>
    </Sheet>
  )
}
