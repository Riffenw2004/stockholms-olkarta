import { ChevronLeft, Eye, EyeOff, LoaderCircle, X, type LucideIcon } from 'lucide-react'
import {
  createContext, useCallback, useContext, useEffect, useId, useRef, useState,
  type ButtonHTMLAttributes, type InputHTMLAttributes, type ReactNode, type TextareaHTMLAttributes,
} from 'react'
import { Link, useLocation, useNavigate } from 'react-router-dom'
import { messageOf } from '../lib/errors.ts'

// Buttons ---------------------------------------------------------------------

type ButtonProps = ButtonHTMLAttributes<HTMLButtonElement> & { look?: 'primary' | 'quiet' | 'plain' | 'danger'; busy?: boolean; icon?: LucideIcon }
export function Button({ look = 'quiet', busy, icon: Icon, children, className = '', type = 'button', disabled, ...rest }: ButtonProps) {
  return (
    <button type={type} className={`btn ${look} ${className}`} disabled={disabled || busy} aria-busy={busy || undefined} {...rest}>
      {busy ? <LoaderCircle className="spin" size={18} /> : Icon && <Icon size={18} />}
      {children}
    </button>
  )
}

export const LinkButton = ({ to, look = 'quiet', icon: Icon, children }: { to: string; look?: ButtonProps['look']; icon?: LucideIcon; children: ReactNode }) => (
  <Link to={to} className={`btn ${look}`}>{Icon && <Icon size={18} />}{children}</Link>
)

export const IconButton = ({ label, icon: Icon, ...rest }: { label: string; icon: LucideIcon } & ButtonHTMLAttributes<HTMLButtonElement>) => (
  <button type="button" className="icon-btn" aria-label={label} title={label} {...rest}><Icon size={20} /></button>
)

// Page frame --------------------------------------------------------------------

export function Page({ title, back, actions, children, narrow, stacked }: { title: string; back?: string; actions?: ReactNode; children: ReactNode; narrow?: boolean; stacked?: boolean }) {
  const navigate = useNavigate()
  const { key } = useLocation()
  useEffect(() => { document.title = `${title} · KEEPER` }, [title])
  return (
    <main className={`page ${narrow ? 'narrow' : ''} ${stacked ? 'stacked' : ''}`}>
      <header className="page-head">
        {back && <IconButton icon={ChevronLeft} label="Back" onClick={() => (key === 'default' ? navigate(back) : navigate(-1))} />}
        <h1>{title}</h1>
        {actions && <div className="page-actions">{actions}</div>}
      </header>
      {children}
    </main>
  )
}

export const Section = ({ title, more, children }: { title: string; more?: ReactNode; children: ReactNode }) => (
  <section className="section">
    <div className="section-head"><h2>{title}</h2>{more}</div>
    {children}
  </section>
)

export const Empty = ({ icon: Icon, title, children, action }: { icon: LucideIcon; title: string; children?: ReactNode; action?: ReactNode }) => (
  <div className="empty">
    <span className="glyph"><Icon size={22} /></span>
    <h3>{title}</h3>
    {children && <p>{children}</p>}
    {action}
  </div>
)

export const Row = ({ to, glyph, title, detail, end, sub }: { to: string; glyph: ReactNode; title: string; detail?: ReactNode; end?: ReactNode; sub?: ReactNode }) => (
  <Link to={to} className="row">
    {glyph}
    <span className="row-main"><b>{title}</b>{detail && <small>{detail}</small>}</span>
    {(end || sub) && <span className="row-end">{end && <span>{end}</span>}{sub && <small>{sub}</small>}</span>}
  </Link>
)

export const Glyph = ({ icon: Icon }: { icon: LucideIcon }) => <span className="glyph"><Icon size={20} /></span>
export type Tone = 'calm' | 'warn' | 'danger' | 'muted'
export const Pill = ({ tone = 'muted', children }: { tone?: Tone; children: ReactNode }) => <span className={`pill ${tone}`}>{children}</span>

export function Chips<T extends string>({ label, options, value, onChange }: { label: string; options: { value: T; label: string; count?: number }[]; value: T; onChange(v: T): void }) {
  return (
    <div className="chips" role="group" aria-label={label}>
      {options.map((o) => (
        <button type="button" key={o.value} aria-pressed={o.value === value} onClick={() => onChange(o.value)}>
          {o.label}{o.count !== undefined && <small>{o.count}</small>}
        </button>
      ))}
    </div>
  )
}

// Form fields -------------------------------------------------------------------

export function Field({ label, error, hint, children }: { label: string; error?: string; hint?: ReactNode; children(props: { id: string; 'aria-invalid'?: true; 'aria-describedby'?: string }): ReactNode }) {
  const id = useId()
  const note = error || hint
  return (
    <div className="field">
      <label htmlFor={id}>{label}</label>
      {children({ id, 'aria-invalid': error ? true : undefined, 'aria-describedby': note ? `${id}-note` : undefined })}
      {note && <p id={`${id}-note`} className={error ? 'error' : 'hint'}>{note}</p>}
    </div>
  )
}

type InputProps = { label: string; error?: string; hint?: ReactNode; onValue(v: string): void } & Omit<InputHTMLAttributes<HTMLInputElement>, 'onChange'>
export const TextField = ({ label, error, hint, onValue, ...rest }: InputProps) => (
  <Field label={label} error={error} hint={hint}>{(p) => <input {...rest} {...p} onChange={(e) => onValue(e.target.value)} />}</Field>
)
/** Hidden by default, with a button to check what was typed. */
export function PasswordField({ label, error, hint, onValue, ...rest }: InputProps) {
  const [shown, setShown] = useState(false)
  return (
    <Field label={label} error={error} hint={hint}>{(p) => (
      <div className="password">
        <input {...rest} {...p} type={shown ? 'text' : 'password'} autoCapitalize="none" autoCorrect="off" spellCheck={false} onChange={(e) => onValue(e.target.value)} />
        <IconButton icon={shown ? EyeOff : Eye} label={shown ? 'Hide password' : 'Show password'} onClick={() => setShown(!shown)} />
      </div>
    )}</Field>
  )
}
export const TextArea = ({ label, onValue, ...rest }: { label: string; onValue(v: string): void } & TextareaHTMLAttributes<HTMLTextAreaElement>) => (
  <Field label={label}>{(p) => <textarea rows={3} maxLength={4000} {...rest} {...p} onChange={(e) => onValue(e.target.value)} />}</Field>
)
export const SelectField = <T extends string>({ label, value, options, onValue, hint }: { label: string; value: T; options: { value: T; label: string }[]; onValue(v: T): void; hint?: ReactNode }) => (
  <Field label={label} hint={hint}>{(p) => (
    <select {...p} value={value} onChange={(e) => onValue(e.target.value as T)}>
      {options.map((o) => <option key={o.value} value={o.value}>{o.label}</option>)}
    </select>
  )}</Field>
)

// Sheet: slides up on a phone, centred on a desktop -----------------------------

export function Sheet({ title, onClose, children }: { title: string; onClose(): void; children: ReactNode }) {
  const ref = useRef<HTMLDialogElement>(null)
  const id = useId()
  useEffect(() => {
    const dialog = ref.current!
    dialog.showModal()
    return () => dialog.close()
  }, [])
  return (
    <dialog ref={ref} className="sheet" aria-labelledby={id} onCancel={(e) => { e.preventDefault(); onClose() }}
      onPointerDown={(e) => e.target === e.currentTarget && onClose()}>
      <div className="sheet-body">
        <header><h2 id={id}>{title}</h2><IconButton icon={X} label="Close" onClick={onClose} /></header>
        {children}
      </div>
    </dialog>
  )
}

export function ConfirmSheet({ title, children, action, onConfirm, onClose }: { title: string; children: ReactNode; action: string; onConfirm(): Promise<unknown>; onClose(): void }) {
  const { busy, run } = useBusy()
  return (
    <Sheet title={title} onClose={onClose}>
      <p className="dim">{children}</p>
      <div className="actions">
        <Button onClick={onClose}>Keep it</Button>
        <Button look="danger" busy={busy} onClick={() => run(onConfirm)}>{action}</Button>
      </div>
    </Sheet>
  )
}

// Toasts and busy state -----------------------------------------------------------

const ToastContext = createContext<(text: string, tone?: 'ok' | 'error') => void>(() => {})
export const useToast = () => useContext(ToastContext)

export function ToastProvider({ children }: { children: ReactNode }) {
  const [toast, setToast] = useState<{ text: string; tone: string; id: number } | null>(null)
  const ref = useRef<HTMLDivElement>(null)
  const show = useCallback((text: string, tone: 'ok' | 'error' = 'ok') => setToast({ text, tone, id: Date.now() }), [])
  useEffect(() => {
    if (!toast) return
    ref.current?.showPopover?.() // the top layer keeps it above an open sheet
    const timer = setTimeout(() => setToast(null), toast.tone === 'error' ? 6000 : 3000)
    return () => clearTimeout(timer)
  }, [toast])
  return (
    <ToastContext value={show}>
      {children}
      <div aria-live="polite">{toast && <div ref={ref} key={toast.id} popover="manual" className={`toast ${toast.tone}`}>{toast.text}</div>}</div>
    </ToastContext>
  )
}

/** Runs an action once at a time and shows what went wrong if it fails. */
export function useBusy() {
  const [busy, setBusy] = useState(false)
  const lock = useRef(false)
  const toast = useToast()
  const run = useCallback(async (action: () => Promise<unknown>) => {
    if (lock.current) return
    lock.current = true
    setBusy(true)
    try {
      await action()
    } catch (e) {
      toast(messageOf(e), 'error')
    } finally {
      lock.current = false
      setBusy(false)
    }
  }, [toast])
  return { busy, run }
}
