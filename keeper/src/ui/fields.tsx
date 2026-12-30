import { FileText, ImageUp, Paperclip, X } from 'lucide-react'
import { useEffect, useId, useState, type ReactNode } from 'react'
import { addDays, formatDate, isIsoDate } from '@domain/dates.ts'
import { warrantyEnd } from '@domain/status.ts'
import { checkFile, FILE_TYPES, formatSize } from '../lib/files.ts'
import { CURRENCIES } from '../lib/form.ts'
import type { WarrantyDraft } from '../lib/purchases.ts'
import { Chips, Field, IconButton, TextField, useToast } from './kit.tsx'

export function MoneyField({ label, amount, currency, onAmount, onCurrency, error, hint }: {
  label: string; amount: string; currency: string; onAmount(v: string): void; onCurrency?(v: string): void; error?: string; hint?: ReactNode
}) {
  const known = CURRENCIES.includes(currency) ? CURRENCIES : [currency, ...CURRENCIES]
  return (
    <Field label={label} error={error} hint={hint}>{(p) => (
      <div className="joined">
        <input {...p} inputMode="decimal" autoComplete="off" placeholder="0" value={amount} onChange={(e) => onAmount(e.target.value)} />
        {onCurrency
          ? <select aria-label="Currency" value={currency} onChange={(e) => onCurrency(e.target.value)}>{known.map((c) => <option key={c}>{c}</option>)}</select>
          : <span>{currency}</span>}
      </div>
    )}</Field>
  )
}

/** Picks a file, checks it and shows a small preview. */
export function FilePicker({ label, file, onFile, types = FILE_TYPES, existing }: { label: string; file: File | null; onFile(f: File | null): void; types?: string[]; existing?: string }) {
  const toast = useToast()
  const id = useId()
  const preview = useObjectUrl(file && file.type.startsWith('image/') ? file : null)
  const pick = (f: File | undefined) => {
    if (!f) return
    const problem = checkFile(f, types)
    if (problem) toast(problem, 'error')
    else onFile(f)
  }
  if (file)
    return (
      <div className="file-chip">
        {preview ? <img src={preview} alt="" /> : <span className="glyph"><FileText size={20} /></span>}
        <span className="row-main"><b>{file.name}</b><small>{formatSize(file.size)}</small></span>
        <IconButton icon={X} label={`Remove ${file.name}`} onClick={() => onFile(null)} />
      </div>
    )
  const Icon = types === FILE_TYPES ? Paperclip : ImageUp
  return (
    <div className="drop" onDragOver={(e) => e.preventDefault()} onDrop={(e) => { e.preventDefault(); pick(e.dataTransfer.files[0]) }}>
      <input id={id} type="file" accept={types.join(',')} onChange={(e) => { pick(e.target.files?.[0]); e.target.value = '' }} />
      <label htmlFor={id}><Icon size={18} />{existing ?? label}</label>
    </div>
  )
}

export function useObjectUrl(file: Blob | null) {
  const [url, setUrl] = useState<string | null>(null)
  useEffect(() => {
    if (!file) return setUrl(null)
    const next = URL.createObjectURL(file)
    setUrl(next)
    return () => URL.revokeObjectURL(next)
  }, [file])
  return url
}

/**
 * Return deadline. Stays empty until a person types a date or taps a suggestion,
 * and says plainly that a suggestion is not the store's policy.
 */
export function DeadlineField({ purchaseDate, value, onValue, error, printed }: { purchaseDate: string; value: string; onValue(v: string): void; error?: string; printed?: { days: number; text: string | null } | null }) {
  const valid = isIsoDate(purchaseDate)
  return (
    <div className="stack-s">
      <TextField label="Return deadline" type="date" value={value} min={valid ? purchaseDate : undefined} onValue={onValue} error={error}
        hint={value ? undefined : 'Left empty until you set it. Return terms differ between stores.'} />
      {valid && !value && printed && (
        <button type="button" className="suggest" onClick={() => onValue(addDays(purchaseDate, printed.days))}>
          <span>{printed.text ? `The receipt says “${printed.text}”` : `The receipt says ${printed.days} days`}</span>
          <b>Use {formatDate(addDays(purchaseDate, printed.days))}</b>
        </button>
      )}
      {valid && !value && !printed && (
        <div className="quick" aria-label="Set the deadline from a number of days">
          {[14, 30, 60, 100].map((d) => <button type="button" key={d} onClick={() => onValue(addDays(purchaseDate, d))}>{d} days</button>)}
        </div>
      )}
    </div>
  )
}

export type WarrantyForm = { on: boolean; manufacturer: string; months: string; expires: string }
export const emptyWarranty: WarrantyForm = { on: false, manufacturer: '', months: '24', expires: '' }

/** Turns the form into a warranty, or explains what is missing. */
export function readWarranty(f: WarrantyForm, start: string): { draft: WarrantyDraft | null; error?: string } {
  if (!f.on) return { draft: null }
  if (f.months !== 'date') {
    const months = Number(f.months)
    if (!isIsoDate(start)) return { draft: null, error: 'Set the purchase date first.' }
    return { draft: { manufacturer: f.manufacturer.trim(), duration_months: months, expires_on: warrantyEnd(start, months) } }
  }
  if (!isIsoDate(f.expires)) return { draft: null, error: 'Enter the last day of the warranty.' }
  if (f.expires < start) return { draft: null, error: 'The warranty can’t end before it starts.' }
  return { draft: { manufacturer: f.manufacturer.trim(), duration_months: null, expires_on: f.expires } }
}

export function WarrantyFields({ form, onForm, start, error }: { form: WarrantyForm; onForm(f: WarrantyForm): void; start: string; error?: string }) {
  const set = (patch: Partial<WarrantyForm>) => onForm({ ...form, ...patch })
  const months = form.months === 'date' ? null : Number(form.months)
  return (
    <>
      <div className="field">
        <span className="label">Length</span>
        <Chips label="Warranty length" value={form.months} onChange={(m) => set({ months: m })}
          options={[...['12', '24', '36', '60'].map((m) => ({ value: m, label: `${Number(m) / 12} ${m === '12' ? 'year' : 'years'}` })), { value: 'date', label: 'Other' }]} />
        {months && isIsoDate(start) && <p className="hint">Covered through {formatDate(warrantyEnd(start, months))}.</p>}
        {error && form.months !== 'date' && <p className="error">{error}</p>}
      </div>
      {form.months === 'date' && <TextField label="Last day of warranty" type="date" value={form.expires} onValue={(expires) => set({ expires })} error={error} />}
      <TextField label="Manufacturer" value={form.manufacturer} maxLength={120} onValue={(manufacturer) => set({ manufacturer })} placeholder="Optional" />
    </>
  )
}

export const Toggle = ({ label, hint, on, onChange }: { label: string; hint?: string; on: boolean; onChange(v: boolean): void }) => (
  <label className="toggle">
    <span><b>{label}</b>{hint && <small>{hint}</small>}</span>
    <input type="checkbox" role="switch" checked={on} onChange={(e) => onChange(e.target.checked)} />
  </label>
)
