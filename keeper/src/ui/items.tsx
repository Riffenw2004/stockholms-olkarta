import { useEffect, useState } from 'react'
import { Link } from 'react-router-dom'
import { daysBetween, formatDate, formatShortDate } from '@domain/dates.ts'
import { formatMoney } from '@domain/money.ts'
import { RETURN_STATUS_LABEL, returnStatus } from '@domain/status.ts'
import type { Purchase, VaultDocument } from '@domain/types.ts'
import { DOCUMENT, PURCHASE } from '../lib/labels.ts'
import { useArchive } from '../state/archive.tsx'
import { Glyph, Pill, Row, type Tone } from './kit.tsx'

/** A private file's address, or null while it loads. */
export function useFileUrl(path: string | null | undefined) {
  const { repo } = useArchive()
  const [state, setState] = useState<{ path: string; url: string | null; failed: boolean } | null>(null)
  useEffect(() => {
    if (!path) return
    let live = true
    repo.fileUrl(path).then(
      (url) => live && setState({ path, url, failed: false }),
      () => live && setState({ path, url: null, failed: true }),
    )
    return () => { live = false }
  }, [repo, path])
  return state && state.path === path ? state : { url: null, failed: false }
}

export function PurchaseImage({ purchase, large }: { purchase: Purchase; large?: boolean }) {
  const { url } = useFileUrl(purchase.image_path)
  const Icon = PURCHASE[purchase.category].icon
  return <span className={`glyph ${large ? 'large' : ''}`}>{url ? <img src={url} alt="" /> : <Icon size={large ? 34 : 20} />}</span>
}

export const toneFor = (days: number): Tone => (days <= 3 ? 'danger' : days <= 7 ? 'warn' : 'calm')
export const daysText = (days: number) => (days === 0 ? 'Last day' : `${days} ${days === 1 ? 'day' : 'days'} left`)

export function useReturn(purchase: Purchase) {
  const { archive, now } = useArchive()
  const record = archive.returns.find((r) => r.purchase_id === purchase.id)
  const status = returnStatus(purchase, record, now)
  const left = purchase.return_deadline ? daysBetween(now, purchase.return_deadline) : null
  return { record, status, left }
}

export function ReturnPill({ purchase }: { purchase: Purchase }) {
  const { status, left } = useReturn(purchase)
  if (status === 'no_deadline') return null
  if (status === 'open') return <Pill tone={toneFor(left!)}>{daysText(left!)}</Pill>
  if (status === 'expired') return null
  return <Pill tone={status === 'refunded' ? 'calm' : 'warn'}>{RETURN_STATUS_LABEL[status]}</Pill>
}

export const PurchaseRow = ({ purchase: p }: { purchase: Purchase }) => {
  const { now } = useArchive()
  return (
    <Row to={`/purchases/${p.id}`} glyph={<PurchaseImage purchase={p} />} title={p.product_name}
      detail={[p.store, formatDate(p.purchase_date, now)].filter(Boolean).join(', ')}
      end={formatMoney(p.price, p.currency)} sub={<ReturnPill purchase={p} />} />
  )
}

/** The purchase as a tile on the shelf. */
export const PurchaseTile = ({ purchase: p }: { purchase: Purchase }) => (
  <Link to={`/purchases/${p.id}`} className="card tile">
    <PurchaseImage purchase={p} large />
    <ReturnPill purchase={p} />
    <span className="row-main"><b>{p.product_name}</b><small>{p.store}</small></span>
    <span className="price">{formatMoney(p.price, p.currency)}</span>
  </Link>
)

export const DocumentRow = ({ document: d }: { document: VaultDocument }) => {
  const { now } = useArchive()
  const left = d.expires_on ? daysBetween(now, d.expires_on) : null
  return (
    <Row to={`/documents/${d.id}`} glyph={<Glyph icon={DOCUMENT[d.category].icon} />} title={d.name}
      detail={`Added ${formatDate(d.created_at.slice(0, 10), now)}`}
      sub={left !== null && <Pill tone={left < 0 ? 'danger' : left <= 30 ? 'warn' : 'muted'}>{left < 0 ? 'Expired' : `Until ${formatShortDate(d.expires_on!)}`}</Pill>} />
  )
}

/** How much of a window has passed, from its first day to its last. */
export function WindowBar({ from, to, now, tone }: { from: string; to: string; now: string; tone: Tone }) {
  const total = Math.max(1, daysBetween(from, to))
  const used = Math.min(100, Math.max(0, (daysBetween(from, now) / total) * 100))
  return <span className={`window ${tone}`} aria-hidden><i style={{ width: `${used}%` }} /></span>
}
