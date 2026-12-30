import { describe, expect, it } from 'vitest'
import { addDays, addMonths, daysBetween, isIsoDate } from '@domain/dates.ts'
import { sumByCurrency } from '@domain/money.ts'
import { queryPurchases, querySubscriptions, searchAll } from '@domain/query.ts'
import { reminders, upcoming } from '@domain/reminders.ts'
import { nextPayment, paymentsUntil, returnStatus, warrantyEnd } from '@domain/status.ts'
import { DEFAULT_PROFILE, type Archive, type Purchase, type Subscription } from '@domain/types.ts'
import { parseAmount } from './form.ts'
import { answerLocally } from './localAnswers.ts'

const NOW = '2027-01-16'
const purchase = (p: Partial<Purchase>): Purchase => ({
  id: 'p', product_name: 'Jacket', category: 'clothing', store: 'Farfetch', price: 3300, currency: 'SEK', purchase_date: '2026-12-20', return_deadline: null,
  vat_amount: null, receipt_reference: '', receipt_id: null, image_path: null, notes: '', source: 'manual', created_at: '2026-12-20T10:00:00Z', ...p,
})
const sub = (s: Partial<Subscription>): Subscription => ({
  id: 's', name: 'Spotify', category: 'music', price: 129, currency: 'SEK', billing_cycle: 'monthly', next_payment_date: '2027-01-20', trial_ends_on: null, cancelled_on: null, notes: '', ...s,
})
const archive = (a: Partial<Archive>): Archive => ({ profile: DEFAULT_PROFILE, purchases: [], returns: [], warranties: [], subscriptions: [], documents: [], notification_reads: [], ...a })

describe('dates', () => {
  it('clamps months to their last day and survives daylight saving', () => {
    expect(addMonths('2027-01-31', 1)).toBe('2027-02-28')
    expect(addMonths('2028-02-29', 12)).toBe('2029-02-28')
    expect(addMonths('2027-03-15', -3)).toBe('2026-12-15')
    expect(daysBetween('2027-03-27', '2027-03-29')).toBe(2)
    expect(addDays('2026-12-20', 30)).toBe('2027-01-19')
    expect(isIsoDate('2027-02-30')).toBe(false)
  })
  it('ends a warranty the day before the anniversary', () => expect(warrantyEnd('2026-03-05', 12)).toBe('2027-03-04'))
})

describe('money', () => {
  it('never mixes currencies and leads with the main one', () => {
    expect(sumByCurrency([{ currency: 'EUR', amount: 900 }, { currency: 'SEK', amount: 0.1 }, { currency: 'SEK', amount: 0.2 }], 'SEK'))
      .toEqual([{ currency: 'SEK', amount: 0.3 }, { currency: 'EUR', amount: 900 }])
  })
  it.each([['3 300,50', 3300.5], ['3,300.50', 3300.5], ['3.300,50', 3300.5], ['3,300', 3300], ['129', 129], ['9.99', 9.99], ['12,5', 12.5], ['', null], ['abc', null], ['-5', null], ['1.2.3', null]])(
    'reads %s as %s', (text, amount) => expect(parseAmount(text)).toBe(amount))
})

describe('returns', () => {
  it('never assumes a deadline', () => {
    const p = purchase({})
    expect(returnStatus(p, undefined, NOW)).toBe('no_deadline')
    expect(reminders(archive({ purchases: [p] }), NOW)).toEqual([])
  })
  it('counts the deadline day itself as open', () => {
    expect(returnStatus(purchase({ return_deadline: NOW }), undefined, NOW)).toBe('open')
    expect(returnStatus(purchase({ return_deadline: '2027-01-15' }), undefined, NOW)).toBe('expired')
  })
  it('reminds with the days left', () => {
    const [r] = reminders(archive({ purchases: [purchase({ return_deadline: '2027-01-19' })] }), NOW)
    expect(r).toMatchObject({ title: 'Jacket can be returned for 3 more days', daysLeft: 3, urgent: true })
  })
  it('keeps the status of a started return after the deadline', () => {
    const record = { purchase_id: 'p', progress: 'shipped' as const, instructions: '', carrier: '', tracking_number: '', refund_amount: null, refunded_on: null }
    expect(returnStatus(purchase({ return_deadline: '2027-01-01' }), record, NOW)).toBe('shipped')
  })
})

describe('subscriptions', () => {
  it('rolls payments forward from the original date', () => {
    expect(nextPayment(sub({ next_payment_date: '2026-10-31' }), '2027-02-10')).toBe('2027-02-28')
    expect(nextPayment(sub({ next_payment_date: '2026-10-31' }), '2027-03-01')).toBe('2027-03-31')
    expect(nextPayment(sub({ next_payment_date: '2027-01-02', billing_cycle: 'weekly' }), NOW)).toBe(NOW)
    expect(nextPayment(sub({ next_payment_date: '2024-02-29', billing_cycle: 'yearly' }), NOW)).toBe('2027-02-28')
  })
  it('stops payments at the cancellation date', () => {
    expect(paymentsUntil(sub({ next_payment_date: '2027-01-20', cancelled_on: '2027-02-21' }), NOW, '2027-06-01')).toEqual(['2027-01-20', '2027-02-20'])
  })
  it('totals weekly, monthly and yearly billing', () => {
    const q = querySubscriptions(archive({ subscriptions: [sub({}), sub({ id: 'w', price: 12, billing_cycle: 'weekly' }), sub({ id: 'y', price: 1200, billing_cycle: 'yearly' }), sub({ id: 'c', cancelled_on: '2027-01-01' })] }), 'active', NOW)
    expect(q).toMatchObject({ active_count: 3, monthly_totals: [{ amount: 281 }], yearly_totals: [{ amount: 129 * 12 + 624 + 1200 }] })
  })
  it('shows the trial end instead of a payment while a trial runs', () => {
    const a = archive({ subscriptions: [sub({ trial_ends_on: '2027-01-17', next_payment_date: '2027-01-17' })] })
    expect(reminders(a, NOW).map((r) => r.title)).toEqual(['Spotify free trial ends tomorrow'])
    expect(upcoming(a, NOW, 10).map((e) => e.detail)).toEqual(['Free trial ends'])
  })
})

describe('questions', () => {
  const a = archive({
    purchases: [purchase({ return_deadline: '2027-01-19' }), purchase({ id: 'l', product_name: 'Laptop', store: 'Apple', category: 'electronics', price: 1200, currency: 'EUR', purchase_date: '2027-01-05' })],
    subscriptions: [sub({})],
  })
  it('filters and totals in code', () => {
    expect(queryPurchases(a, { from: '2026-12-01', to: '2026-12-31' }, NOW)).toMatchObject({ count: 1, totals: [{ currency: 'SEK', amount: 3300 }] })
  })
  it('answers the common ones without AI', () => {
    expect(answerLocally(a, 'What did I buy last month?', NOW)).toContain('in December 2026')
    expect(answerLocally(a, 'Which products can still be returned?', NOW)).toContain('3 days left')
    expect(answerLocally(a, 'Show me all purchases from Apple.', NOW)).toContain('Laptop')
    expect(answerLocally(a, 'How much have I spent on clothing this year?', NOW)).toBe('Your archive has no purchases on clothing this year.')
    expect(answerLocally(a, 'How much do I spend on subscriptions?', NOW)).toContain('129 SEK')
  })
  it('declines what it does not understand', () => {
    expect(answerLocally(a, 'Should I sell my laptop?', NOW)).toBeNull()
    expect(answerLocally(a, 'What is the weather this month?', NOW)).toBeNull()
  })
  it('searches every section', () => expect(searchAll(a, 'spot')).toMatchObject([{ kind: 'subscription', title: 'Spotify' }]))
})
