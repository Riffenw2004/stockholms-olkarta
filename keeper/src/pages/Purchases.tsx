import { LayoutGrid, List, PackagePlus, Plus, RotateCcw, ScanLine, Search, ShieldCheck } from 'lucide-react'
import { useState, type ReactNode } from 'react'
import { NavLink } from 'react-router-dom'
import { daysBetween, formatDate, relativeDays } from '@domain/dates.ts'
import { formatMoney, formatTotals, sumByCurrency } from '@domain/money.ts'
import { filterPurchases, type PurchaseQuery } from '@domain/query.ts'
import { RETURN_STATUS_LABEL, returnStatus, warrantyStatus } from '@domain/status.ts'
import type { Purchase, PurchaseCategory, Warranty } from '@domain/types.ts'
import { optionsOf, PURCHASE } from '../lib/labels.ts'
import { useArchive } from '../state/archive.tsx'
import { Chips, Empty, Glyph, LinkButton, Page, Pill, Row, Section } from '../ui/kit.tsx'
import { daysText, PurchaseImage, PurchaseRow, PurchaseTile, toneFor, useReturn, WindowBar } from '../ui/items.tsx'

const Tabs = () => (
  <nav className="tabs" aria-label="Purchases">
    <NavLink to="/purchases" end>All</NavLink><NavLink to="/returns">Returns</NavLink><NavLink to="/warranties">Warranties</NavLink>
  </nav>
)

const VIEW = 'keeper-purchase-view'
const savedView = () => { try { return localStorage.getItem(VIEW) === 'list' ? 'list' : 'shelf' } catch { return 'shelf' } }

export function Purchases() {
  const [view, setView] = useState<'shelf' | 'list'>(savedView)
  const show = (v: typeof view) => { setView(v); try { localStorage.setItem(VIEW, v) } catch { /* private mode */ } }
  const { archive, now } = useArchive()
  const [text, setText] = useState('')
  const [category, setCategory] = useState<PurchaseCategory | 'all'>('all')
  const [sort, setSort] = useState<NonNullable<PurchaseQuery['sort']>>('newest')
  const rows = filterPurchases(archive, { text, category: category === 'all' ? null : category, sort }, now)
  const totals = sumByCurrency(rows.map((p) => ({ currency: p.currency, amount: p.price })), archive.profile.currency)
  const [limit, setLimit] = useState(60)
  const used = new Set(archive.purchases.map((p) => p.category))

  return (
    <Page title="Purchases" actions={<><LinkButton to="/scan" icon={ScanLine}>Scan</LinkButton><LinkButton to="/purchases/new" look="primary" icon={Plus}>Add</LinkButton></>}>
      <Tabs />
      {!archive.purchases.length ? (
        <Empty icon={PackagePlus} title="Nothing here yet" action={<LinkButton to="/scan" look="primary" icon={ScanLine}>Scan a receipt</LinkButton>}>
          Add something you bought and KEEPER keeps its receipt, return deadline and warranty together.
        </Empty>
      ) : (
        <>
          <div className="filters">
            <label className="search"><Search size={18} /><input type="search" aria-label="Search purchases" placeholder="Product, store or note" value={text} onChange={(e) => setText(e.target.value)} /></label>
            <select aria-label="Sort" value={sort} onChange={(e) => setSort(e.target.value as typeof sort)}>
              <option value="newest">Newest</option><option value="oldest">Oldest</option><option value="price_high">Highest price</option>
              <option value="price_low">Lowest price</option><option value="return_deadline">Return deadline</option>
            </select>
          </div>
          <Chips<typeof category> label="Category" value={category} onChange={setCategory}
            options={[{ value: 'all' as const, label: 'All' }, ...optionsOf(PURCHASE).filter((o) => used.has(o.value))]} />
          {rows.length ? (
            <>
              <div className="summary"><p>{rows.length} {rows.length === 1 ? 'purchase' : 'purchases'}, {formatTotals(totals, archive.profile.currency)}</p>
                <div className="switch" role="group" aria-label="Layout">
                  <button type="button" aria-label="Shelf" aria-pressed={view === 'shelf'} onClick={() => show('shelf')}><LayoutGrid size={18} /></button>
                  <button type="button" aria-label="List" aria-pressed={view === 'list'} onClick={() => show('list')}><List size={18} /></button>
                </div></div>
              {view === 'shelf' ? <div className="shelf">{rows.slice(0, limit).map((p) => <PurchaseTile key={p.id} purchase={p} />)}</div>
                : <div className="card list">{rows.slice(0, limit).map((p) => <PurchaseRow key={p.id} purchase={p} />)}</div>}
              {rows.length > limit && <button type="button" className="btn quiet center" onClick={() => setLimit(limit + 60)}>Show more</button>}
            </>
          ) : <Empty icon={Search} title="No matches">Try another word or category.</Empty>}
        </>
      )}
    </Page>
  )
}

export function Returns() {
  const { archive, now } = useArchive()
  const records = new Map(archive.returns.map((r) => [r.purchase_id, r]))
  const withStatus = archive.purchases.map((p) => ({ p, status: returnStatus(p, records.get(p.id), now) }))
  const pick = (...s: string[]) => withStatus.filter((x) => s.includes(x.status)).map((x) => x.p)
  const open = pick('open').sort((a, b) => a.return_deadline!.localeCompare(b.return_deadline!))
  const moving = pick('initiated', 'shipped', 'refund_pending')
  const done = pick('refunded', 'expired').sort((a, b) => (b.return_deadline ?? '').localeCompare(a.return_deadline ?? ''))
  const unknown = pick('no_deadline').sort((a, b) => b.purchase_date.localeCompare(a.purchase_date))
  const waiting = moving.flatMap((p) => { const r = records.get(p.id); return r?.refund_amount ? [{ amount: r.refund_amount, currency: p.currency }] : [] })

  return (
    <Page title="Returns" actions={<LinkButton to="/purchases/new" look="primary" icon={Plus}>Add</LinkButton>}>
      <Tabs />
      {!open.length && !moving.length && !done.length && !unknown.length && (
        <Empty icon={RotateCcw} title="No returns to watch" action={<LinkButton to="/purchases/new" look="primary" icon={Plus}>Add a purchase</LinkButton>}>
          Set a return deadline on a purchase and the countdown shows up here.
        </Empty>
      )}
      {open.length > 0 && <Section title="Can still be returned"><div className="countdowns">{open.map((p) => <CountdownCard key={p.id} purchase={p} />)}</div></Section>}
      {moving.length > 0 && (
        <Section title="On the way back" more={waiting.length > 0 && <span className="dim">{formatTotals(sumByCurrency(waiting), '')} to come</span>}>
          <div className="card list">{moving.map((p) => <PurchaseRow key={p.id} purchase={p} />)}</div>
        </Section>
      )}
      {unknown.length > 0 && (
        <Section title="No deadline set">
          <div className="card list">{unknown.map((p) => (
            <Row key={p.id} to={`/purchases/${p.id}/edit`} glyph={<PurchaseImage purchase={p} />} title={p.product_name} detail={`Bought ${formatDate(p.purchase_date, now)}`} end="Set date" />
          ))}</div>
        </Section>
      )}
      {done.length > 0 && (
        <Section title="Closed">
          <div className="card list">{done.map((p) => <ClosedRow key={p.id} purchase={p} />)}</div>
        </Section>
      )}
    </Page>
  )
}

const ClosedRow = ({ purchase: p }: { purchase: Purchase }) => {
  const { status, record } = useReturn(p)
  return <Row to={`/purchases/${p.id}`} glyph={<PurchaseImage purchase={p} />} title={p.product_name} detail={p.store}
    end={status === 'refunded' && record?.refund_amount != null ? formatMoney(record.refund_amount, p.currency) : undefined}
    sub={<Pill tone={status === 'refunded' ? 'calm' : 'muted'}>{RETURN_STATUS_LABEL[status]}</Pill>} />
}

function CountdownCard({ purchase: p }: { purchase: Purchase }) {
  const { now } = useArchive()
  const { left } = useReturn(p)
  const tone = toneFor(left!)
  return (
    <LinkCard to={`/purchases/${p.id}`} tone={tone} title={p.product_name} big={left === 0 ? 'Today' : String(left)} unit={left === 0 ? 'last day' : left === 1 ? 'day left' : 'days left'}
      detail={[p.store, `by ${formatDate(p.return_deadline!, now)}`].filter(Boolean).join(', ')} bar={<WindowBar from={p.purchase_date} to={p.return_deadline!} now={now} tone={tone} />} />
  )
}

const LinkCard = ({ to, tone, title, big, unit, detail, bar }: { to: string; tone: string; title: string; big: string; unit: string; detail: string; bar: ReactNode }) => (
  <NavLink to={to} className={`card countdown ${tone}`}>
    <span className="big"><b>{big}</b><small>{unit}</small></span>
    {bar}
    <span className="row-main"><b>{title}</b><small>{detail}</small></span>
  </NavLink>
)

export function Warranties() {
  const { archive, now } = useArchive()
  const groups: Record<'expiring' | 'active' | 'expired', Warranty[]> = { expiring: [], active: [], expired: [] }
  for (const w of archive.warranties) groups[warrantyStatus(w, now, archive.profile.remind_warranty_days)].push(w)
  groups.active.sort((a, b) => a.expires_on.localeCompare(b.expires_on))
  groups.expiring.sort((a, b) => a.expires_on.localeCompare(b.expires_on))
  groups.expired.sort((a, b) => b.expires_on.localeCompare(a.expires_on))
  const row = (w: Warranty) => {
    const left = daysBetween(now, w.expires_on)
    const purchase = archive.purchases.find((p) => p.id === w.purchase_id)
    return <Row key={w.id} to={`/warranties/${w.id}`} glyph={purchase ? <PurchaseImage purchase={purchase} /> : <Glyph icon={ShieldCheck} />} title={w.product_name}
      detail={[w.manufacturer, left < 0 ? `ended ${relativeDays(left)}` : `until ${formatDate(w.expires_on, now)}`].filter(Boolean).join(', ')}
      sub={left < 0 ? undefined : <Pill tone={left <= archive.profile.remind_warranty_days ? 'warn' : 'calm'}>{left > 60 ? `${Math.round(left / 30.44)} months left` : daysText(left)}</Pill>} />
  }
  return (
    <Page title="Warranties" actions={<LinkButton to="/warranties/new" look="primary" icon={Plus}>Add</LinkButton>}>
      <Tabs />
      {!archive.warranties.length && (
        <Empty icon={ShieldCheck} title="No warranties yet" action={<LinkButton to="/warranties/new" look="primary" icon={Plus}>Add a warranty</LinkButton>}>
          Keep the warranty next to the receipt, so proof of purchase is one tap away when something breaks.
        </Empty>
      )}
      {groups.expiring.length > 0 && <Section title="Expiring soon"><div className="card list">{groups.expiring.map(row)}</div></Section>}
      {groups.active.length > 0 && <Section title="Active"><div className="card list">{groups.active.map(row)}</div></Section>}
      {groups.expired.length > 0 && <Section title="Expired"><div className="card list">{groups.expired.map(row)}</div></Section>}
    </Page>
  )
}
