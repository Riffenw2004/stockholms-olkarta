import { CalendarCheck, CreditCard, FilePlus2, PackagePlus, ReceiptText, ScanLine, ShieldCheck } from 'lucide-react'
import { useState } from 'react'
import { Link } from 'react-router-dom'
import { addDays, daysBetween, formatShortDate, relativeDays } from '@domain/dates.ts'
import { formatMoney } from '@domain/money.ts'
import { queryPurchases, querySubscriptions } from '@domain/query.ts'
import { upcoming, type Reminder, type UpcomingEvent } from '@domain/reminders.ts'
import { warrantyStatus } from '@domain/status.ts'
import { REMINDER_ICON } from '../lib/labels.ts'
import { useArchive } from '../state/archive.tsx'
import { Empty, LinkButton, Page, Section } from '../ui/kit.tsx'
import { DocumentRow, PurchaseRow } from '../ui/items.tsx'

const greeting = () => {
  const h = new Date().getHours()
  return h < 5 ? 'Good night' : h < 12 ? 'Good morning' : h < 18 ? 'Good afternoon' : 'Good evening'
}

export function Home() {
  const { archive, reminders } = useArchive()
  const { profile, purchases, warranties, documents, subscriptions } = archive
  const nothing = !purchases.length && !subscriptions.length && !documents.length && !warranties.length
  const name = profile.display_name.split(' ')[0]

  return (
    <Page title={name ? `${greeting()}, ${name}` : greeting()}>
      {nothing ? <FirstSteps /> : (
        <div className="home dash">
          <div className="home-main">
            <Section title="Needs your attention" more={reminders.length > 1 && <Link to="/notifications">All {reminders.length}</Link>}>
              {reminders.length ? (
                <div className="deck" role="group" aria-label="Needs your attention">
                  {reminders.slice(0, 8).map((r) => (
                    <Link key={r.key} to={r.link} className={r.urgent ? 'danger' : 'warn'}>
                      <Countdown reminder={r} />
                      <span className="row-main"><b>{r.title}</b><small>{r.detail}</small></span>
                    </Link>
                  ))}
                </div>
              ) : (
                <div className="card clear"><CalendarCheck size={22} /><span><b>Nothing needs you right now</b><small>Reminders show up here before a deadline.</small></span></div>
              )}
            </Section>
            <Overview />
            <nav className="quick-actions" aria-label="Quick actions">
              <Link to="/scan"><ScanLine size={20} />Scan receipt</Link>
              <Link to="/purchases/new"><PackagePlus size={20} />Purchase</Link>
              <Link to="/subscriptions/new"><CreditCard size={20} />Subscription</Link>
              <Link to="/documents/new"><FilePlus2 size={20} />Document</Link>
            </nav>
            <div className="recent"><Recent /></div>
          </div>
          <div className="side"><Calendar /></div>
        </div>
      )}
    </Page>
  )
}

function Overview() {
  const { archive, now } = useArchive()
  const all = queryPurchases(archive, {}, now)
  const open = queryPurchases(archive, { return_status: 'open' }, now).count
  const subs = querySubscriptions(archive, 'active', now)
  const expiring = archive.warranties.filter((w) => warrantyStatus(w, now, archive.profile.remind_warranty_days) === 'expiring').length
  const deadlines = upcoming(archive, now, 30).filter((e) => e.kind !== 'payment').length
  const [value, ...others] = all.totals.length ? all.totals : [{ amount: 0, currency: archive.profile.currency }]
  const [monthly, ...otherMonthly] = subs.monthly_totals.length ? subs.monthly_totals : [{ amount: 0, currency: archive.profile.currency }]
  const extra = (rest: typeof others) => rest.map((t) => `+ ${formatMoney(t.amount, t.currency)}`).join(' ')
  return (
    <Section title="Your archive">
      <div className="card ledger">
        <Link to="/purchases" className="lead">
          <span>Purchase value</span><b>{formatMoney(value.amount, value.currency)}</b>
          <small>{extra(others) || `${all.count} ${all.count === 1 ? 'purchase' : 'purchases'} tracked`}</small>
        </Link>
        <Link to="/subscriptions" className="lead">
          <span>Subscriptions</span><b>{formatMoney(monthly.amount, monthly.currency)}</b>
          <small>{(extra(otherMonthly) && `a month ${extra(otherMonthly)}`) || `a month, ${subs.active_count} active`}</small>
        </Link>
        <Link to="/purchases"><b>{all.count}</b><span>Purchases</span></Link>
        <Link to="/returns"><b>{open}</b><span>Open returns</span></Link>
        <Link to="/warranties"><b>{expiring}</b><span>Warranties expiring</span></Link>
        <Link to="/notifications"><b>{deadlines}</b><span>Deadlines in 30 days</span></Link>
      </div>
    </Section>
  )
}

const WEEKDAYS = ['M', 'T', 'W', 'T', 'F', 'S', 'S']

/** Five weeks from this Monday. Tap a marked day to see only that day. */
function Calendar() {
  const { archive, now } = useArchive()
  const [picked, setPicked] = useState<string | null>(null)
  const start = addDays(now, -((new Date(`${now}T12:00:00Z`).getUTCDay() + 6) % 7))
  const days = Array.from({ length: 35 }, (_, i) => addDays(start, i))
  const events = upcoming(archive, now, daysBetween(now, days[34]))
  const byDay = new Map<string, UpcomingEvent[]>()
  for (const e of events) byDay.set(e.date, [...(byDay.get(e.date) ?? []), e])
  const day = picked && byDay.has(picked) ? picked : null
  const shown = day ? byDay.get(day)! : events.slice(0, 4)
  return (
    <Section title="Coming up" more={day && <button type="button" className="link" onClick={() => setPicked(null)}>Show next</button>}>
      <div className="card calendar">
        <div className="weekdays" aria-hidden>{WEEKDAYS.map((d, i) => <span key={i}>{d}</span>)}</div>
        <div className="days">{days.map((d) => {
          const on = byDay.get(d)
          const number = Number(d.slice(8))
          const label = <>{number}{number === 1 && <small>{formatShortDate(d).slice(0, 3)}</small>}</>
          const look = d === now ? 'now' : d < now ? 'past' : ''
          if (!on) return <span key={d} className={look}>{label}</span>
          const due = on.some((e) => e.kind !== 'payment')
          return (
            <button type="button" key={d} className={`${look} ${due ? 'due' : 'pay'}`} aria-pressed={d === day} aria-label={`${formatShortDate(d)}: ${on.map((e) => e.title).join(', ')}`}
              onClick={() => setPicked(d === day ? null : d)}>{label}</button>
          )
        })}</div>
        <p className="legend"><span className="due">Deadline</span><span className="pay">Payment</span></p>
        {shown.length ? (
          <ol className="agenda" aria-live="polite">{shown.map((e, i) => (
            <li key={e.id}>
              <time dateTime={e.date} className={i && shown[i - 1].date === e.date ? 'same' : ''}><b>{formatShortDate(e.date)}</b><small>{relativeDays(daysBetween(now, e.date))}</small></time>
              <Link to={e.link}><b>{e.title}</b><small>{e.detail}</small></Link>
            </li>
          ))}</ol>
        ) : <p className="agenda dim">Nothing planned in these weeks.</p>}
      </div>
    </Section>
  )
}

/** A ring that empties over the last 30 days. */
const Countdown = ({ reminder: r }: { reminder: Reminder }) => {
  const Icon = REMINDER_ICON[r.kind]
  return (
    <span className="ring">
      <svg viewBox="0 0 80 80" aria-hidden><circle cx="40" cy="40" r="35" /><circle cx="40" cy="40" r="35" pathLength={100} strokeDasharray={`${Math.max(0, Math.min(100, (r.daysLeft / 30) * 100))} 100`} /></svg>
      <span>{r.daysLeft > 0 ? <><b>{r.daysLeft}</b><small>{r.daysLeft === 1 ? 'day' : 'days'}</small></> : <Icon size={26} />}</span>
    </span>
  )
}

function Recent() {
  const { archive } = useArchive()
  const purchases = [...archive.purchases].sort((a, b) => b.created_at.localeCompare(a.created_at)).slice(0, 4)
  const receipts = archive.documents.filter((d) => d.category === 'receipt').sort((a, b) => b.created_at.localeCompare(a.created_at)).slice(0, 3)
  return (
    <>
      <Section title="Recent purchases" more={purchases.length > 0 && <Link to="/purchases">See all</Link>}>
        {purchases.length ? <div className="card list">{purchases.map((p) => <PurchaseRow key={p.id} purchase={p} />)}</div>
          : <Empty icon={PackagePlus} title="No purchases yet" action={<LinkButton to="/scan" icon={ScanLine}>Scan a receipt</LinkButton>} />}
      </Section>
      <Section title="Recent receipts" more={receipts.length > 0 && <Link to="/documents?category=receipt">See all</Link>}>
        {receipts.length ? <div className="card list">{receipts.map((d) => <DocumentRow key={d.id} document={d} />)}</div>
          : <Empty icon={ReceiptText} title="No receipts yet">Receipts you scan or attach are kept here.</Empty>}
      </Section>
    </>
  )
}

const FirstSteps = () => (
  <div className="first">
    <Link to="/scan" className="card first-lead">
      <ScanLine size={30} />
      <b>Start with a receipt</b>
      <span>Take a photo or upload a PDF. KEEPER stores it and helps you track the return and warranty.</span>
    </Link>
    <Link to="/purchases/new" className="card"><PackagePlus size={22} /><b>Add a purchase by hand</b></Link>
    <Link to="/subscriptions/new" className="card"><CreditCard size={22} /><b>Add a subscription</b></Link>
    <Link to="/documents/new" className="card"><FilePlus2 size={22} /><b>Store a document</b></Link>
    <Link to="/warranties/new" className="card"><ShieldCheck size={22} /><b>Add a warranty</b></Link>
  </div>
)
