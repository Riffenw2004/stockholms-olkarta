import { CreditCard, Plus, Trash2 } from 'lucide-react'
import { useRef, useState, type CSSProperties } from 'react'
import { Link, useNavigate, useParams } from 'react-router-dom'
import { addDays, daysBetween, formatDate, formatShortDate, isIsoDate, relativeDays, today } from '@domain/dates.ts'
import { formatMoney } from '@domain/money.ts'
import { querySubscriptions } from '@domain/query.ts'
import { isActive, monthlyCost, nextPayment, paymentsUntil } from '@domain/status.ts'
import type { BillingCycle, Subscription, SubscriptionCategory } from '@domain/types.ts'
import { amountText, newId, parseAmount } from '../lib/form.ts'
import { CYCLE, optionsOf, SUBSCRIPTION } from '../lib/labels.ts'
import { treemap } from '../lib/treemap.ts'
import { useArchive } from '../state/archive.tsx'
import { MoneyField, Toggle } from '../ui/fields.tsx'
import { Button, Chips, ConfirmSheet, Empty, Glyph, IconButton, LinkButton, Page, Pill, Row, Section, SelectField, TextArea, TextField, useBusy, useToast } from '../ui/kit.tsx'

export function Subscriptions() {
  const { archive, now } = useArchive()
  const { currency } = archive.profile
  const totals = querySubscriptions(archive, 'active', now)
  const active = archive.subscriptions.filter((s) => isActive(s, now)).sort((a, b) => nextPayment(a, now).localeCompare(nextPayment(b, now)))
  const cancelled = archive.subscriptions.filter((s) => !isActive(s, now)).sort((a, b) => (b.cancelled_on ?? '').localeCompare(a.cancelled_on ?? ''))
  const payments = active.flatMap((s) => paymentsUntil(s, now, addDays(now, 30)).map((date) => ({ s, date }))).sort((a, b) => a.date.localeCompare(b.date))
  const [month, ...otherMonths] = totals.monthly_totals.length ? totals.monthly_totals : [{ amount: 0, currency }]
  const [year] = totals.yearly_totals.length ? totals.yearly_totals : [{ amount: 0, currency }]

  return (
    <Page title="Subscriptions" actions={<LinkButton to="/subscriptions/new" look="primary" icon={Plus}>Add</LinkButton>}>
      {!archive.subscriptions.length ? (
        <Empty icon={CreditCard} title="No subscriptions yet" action={<LinkButton to="/subscriptions/new" look="primary" icon={Plus}>Add a subscription</LinkButton>}>
          Add what you pay for regularly and see what it really costs you in a year.
        </Empty>
      ) : (
        <>
          <div className="card sub-total">
            <div className="hero-price"><span>{totals.active_count} active, per month</span><b>{formatMoney(month.amount, month.currency)}</b></div>
            <div className="hero-price small"><span>Per year</span><b>{formatMoney(year.amount, year.currency)}</b></div>
            {otherMonths.length > 0 && <p className="hint">Also {otherMonths.map((t) => formatMoney(t.amount, t.currency)).join(' and ')} a month. KEEPER doesn’t convert currencies.</p>}
          </div>
          <CostMap subs={active.filter((s) => s.currency === month.currency)} />
          <div className="home">
            <div className="home-main">
              <Section title="Active">
                {active.length ? <div className="card list">{active.map((s) => {
                  const date = nextPayment(s, now)
                  const trial = s.trial_ends_on && s.trial_ends_on >= now
                  return (
                    <Row key={s.id} to={`/subscriptions/${s.id}`} glyph={<Glyph icon={SUBSCRIPTION[s.category].icon} />} title={s.name}
                      detail={s.cancelled_on ? `Ends ${formatDate(s.cancelled_on, now)}` : `Next payment ${formatShortDate(date)}`}
                      end={<>{formatMoney(s.price, s.currency)}<em> / {CYCLE[s.billing_cycle]}</em></>}
                      sub={trial && <Pill tone="warn">Trial ends {formatShortDate(s.trial_ends_on!)}</Pill>} />
                  )
                })}</div> : <Empty icon={CreditCard} title="No active subscriptions" />}
              </Section>
              {cancelled.length > 0 && <Section title="Cancelled"><div className="card list">{cancelled.map((s) => (
                <Row key={s.id} to={`/subscriptions/${s.id}`} glyph={<Glyph icon={SUBSCRIPTION[s.category].icon} />} title={s.name} detail={`Ended ${formatDate(s.cancelled_on!, now)}`}
                  end={formatMoney(s.price, s.currency)} />
              ))}</div></Section>}
            </div>
            <Section title="Next 30 days">
              {payments.length ? <ol className="card agenda">{payments.map(({ s, date }) => (
                <li key={s.id + date}><time dateTime={date}><b>{formatShortDate(date)}</b><small>{relativeDays(daysBetween(now, date))}</small></time>
                  <Link to={`/subscriptions/${s.id}`}><b>{s.name}</b><small>{formatMoney(s.price, s.currency)}</small></Link></li>
              ))}</ol> : <Empty icon={CreditCard} title="No payments due" />}
            </Section>
          </div>
        </>
      )}
    </Page>
  )
}

/** Every subscription as a box, sized by what it costs a month. */
function CostMap({ subs }: { subs: Subscription[] }) {
  const costs = subs.map((s) => ({ s, cost: monthlyCost(s) })).filter((c) => c.cost > 0).sort((a, b) => b.cost - a.cost)
  if (costs.length < 2) return null
  const lead = costs.length > 9 ? costs.slice(0, 8) : costs
  const rest = costs.slice(lead.length)
  const total = costs.reduce((sum, c) => sum + c.cost, 0)
  const tiles = [
    ...lead.map(({ s, cost }) => ({ key: s.id, name: s.name, cost, to: `/subscriptions/${s.id}`, icon: SUBSCRIPTION[s.category].icon })),
    ...(rest.length ? [{ key: 'rest', name: `${rest.length} more`, cost: rest.reduce((sum, c) => sum + c.cost, 0), to: null, icon: CreditCard }] : []),
  ].sort((a, b) => b.cost - a.cost)
  const boxes = treemap(tiles.map((t) => t.cost), 160, 100)
  const { currency } = subs[0]
  return (
    <Section title="Where it goes each month">
      <div className="cost-map">{tiles.map((t, i) => {
        const { x, y, w, h } = boxes[i]
        const label = `${t.name}, ${formatMoney(t.cost, currency)} a month`
        const inside = <span><t.icon size={18} /><b>{t.name}</b><small>{formatMoney(t.cost, currency)}</small></span>
        const style = { left: `${x / 1.6}%`, top: `${y}%`, width: `${w / 1.6}%`, height: `${h}%`, '--share': `${14 + (t.cost / tiles[0].cost) * 34}%` } as CSSProperties
        return t.to ? <Link key={t.key} to={t.to} aria-label={label} title={label} style={style}>{inside}</Link>
          : <div key={t.key} role="img" aria-label={label} title={label} style={style}>{inside}</div>
      })}</div>
      <p className="hint">{tiles[0].to ? `${tiles[0].name} is ${Math.round((tiles[0].cost / total) * 100)}% of what you pay in ${currency}.` : ''}</p>
    </Section>
  )
}

export function SubscriptionForm() {
  const { id } = useParams()
  const { archive } = useArchive()
  const existing = archive.subscriptions.find((s) => s.id === id)
  if (id && !existing) return <Page title="Subscription" back="/subscriptions"><Empty icon={CreditCard} title="This subscription isn’t here" action={<LinkButton to="/subscriptions">All subscriptions</LinkButton>} /></Page>
  return <Form key={id ?? 'new'} existing={existing} />
}

function Form({ existing }: { existing?: Subscription }) {
  const { archive, now, save, remove } = useArchive()
  const navigate = useNavigate()
  const toast = useToast()
  const { busy, run } = useBusy()
  const rowId = useRef(existing?.id ?? newId())
  const [deleting, setDeleting] = useState(false)
  const [form, setForm] = useState({
    name: existing?.name ?? '', category: existing?.category ?? ('other' as SubscriptionCategory), price: amountText(existing?.price), currency: existing?.currency ?? archive.profile.currency,
    billing_cycle: existing?.billing_cycle ?? ('monthly' as BillingCycle), next_payment_date: existing ? nextPayment(existing, now) : '',
    trial: !!existing?.trial_ends_on, trial_ends_on: existing?.trial_ends_on ?? '', cancelled: !!existing?.cancelled_on, cancelled_on: existing?.cancelled_on ?? '', notes: existing?.notes ?? '',
  })
  const [errors, setErrors] = useState<Record<string, string>>({})
  const set = (patch: Partial<typeof form>) => setForm({ ...form, ...patch })
  const amount = parseAmount(form.price)
  const perYear = amount !== null ? amount * { weekly: 52, monthly: 12, yearly: 1 }[form.billing_cycle] : null

  const submit = () => {
    const found: Record<string, string> = {}
    if (!form.name.trim()) found.name = 'Give the subscription a name.'
    if (amount === null) found.price = form.price.trim() ? 'Enter an amount, like 129 or 9.99.' : 'Enter the price.'
    if (!isIsoDate(form.next_payment_date)) found.next = 'Enter the next payment date.'
    if (form.trial && !isIsoDate(form.trial_ends_on)) found.trial = 'Enter the last day of the trial.'
    if (form.cancelled && !isIsoDate(form.cancelled_on)) found.cancelled = 'Enter the date it ends.'
    setErrors(found)
    if (Object.keys(found).length) return
    void run(async () => {
      const { trial, cancelled, ...rest } = form
      // Untouched dates keep the original anchor, so the 31st survives short months.
      const anchor = existing && form.next_payment_date === nextPayment(existing, now) && form.billing_cycle === existing.billing_cycle ? existing.next_payment_date : form.next_payment_date
      await save('subscriptions', {
        ...existing, ...rest, id: rowId.current, name: form.name.trim(), price: amount!, next_payment_date: anchor,
        trial_ends_on: trial ? form.trial_ends_on : null, cancelled_on: cancelled ? form.cancelled_on : null,
      })
      toast('Subscription saved')
      navigate('/subscriptions', { replace: true })
    })
  }
  return (
    <Page title={existing ? existing.name : 'New subscription'} back="/subscriptions" narrow actions={existing && <IconButton icon={Trash2} label="Delete subscription" onClick={() => setDeleting(true)} />}>
      <form className="form" noValidate onSubmit={(e) => { e.preventDefault(); submit() }}>
        <TextField label="Name" value={form.name} maxLength={120} autoFocus={!existing} onValue={(name) => set({ name })} error={errors.name} placeholder="Spotify" />
        <div className="cols">
          <MoneyField label="Price" amount={form.price} currency={form.currency} onAmount={(price) => set({ price })} onCurrency={(currency) => set({ currency })} error={errors.price}
            hint={perYear !== null && form.billing_cycle !== 'yearly' ? `${formatMoney(perYear, form.currency)} a year` : undefined} />
          <div className="field"><span className="label">Billed</span><Chips label="Billed" value={form.billing_cycle} onChange={(billing_cycle) => set({ billing_cycle })}
            options={[{ value: 'weekly', label: 'Weekly' }, { value: 'monthly', label: 'Monthly' }, { value: 'yearly', label: 'Yearly' }]} /></div>
        </div>
        <div className="cols">
          <TextField label="Next payment" type="date" value={form.next_payment_date} onValue={(next_payment_date) => set({ next_payment_date })} error={errors.next} hint="Later payments are worked out from this date." />
          <SelectField label="Category" value={form.category} options={optionsOf(SUBSCRIPTION)} onValue={(category) => set({ category })} />
        </div>
        <fieldset className="card group">
          <Toggle label="Free trial" hint="Get a reminder before it turns into a paid plan." on={form.trial} onChange={(trial) => set({ trial })} />
          {form.trial && <TextField label="Trial ends" type="date" value={form.trial_ends_on} onValue={(trial_ends_on) => set({ trial_ends_on })} error={errors.trial} />}
        </fieldset>
        {existing && (
          <fieldset className="card group">
            <Toggle label="Cancelled" hint="KEEPER only keeps the record. Cancel with the provider as well." on={form.cancelled} onChange={(cancelled) => set({ cancelled, cancelled_on: form.cancelled_on || today() })} />
            {form.cancelled && <TextField label="Ends on" type="date" value={form.cancelled_on} onValue={(cancelled_on) => set({ cancelled_on })} error={errors.cancelled} />}
          </fieldset>
        )}
        <TextArea label="Notes" value={form.notes} onValue={(notes) => set({ notes })} placeholder="Notice period, which card it’s charged to" />
        <div className="actions sticky"><Button onClick={() => navigate(-1)}>Cancel</Button><Button type="submit" look="primary" busy={busy}>Save subscription</Button></div>
      </form>
      {deleting && existing && <ConfirmSheet title={`Delete ${existing.name}?`} action="Delete subscription" onClose={() => setDeleting(false)}
        onConfirm={async () => { await remove('subscriptions', existing.id); toast('Subscription deleted'); navigate('/subscriptions', { replace: true }) }}>
        This removes it from KEEPER for good. To keep a record of it, mark it as cancelled instead.</ConfirmSheet>}
    </Page>
  )
}
