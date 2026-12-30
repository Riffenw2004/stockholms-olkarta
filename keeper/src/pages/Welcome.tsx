import { Check, CreditCard, RotateCcw, ScanLine, ShieldCheck } from 'lucide-react'
import { useEffect, useRef, useState } from 'react'
import { useSession } from '../state/session.tsx'
import { Button, LinkButton } from '../ui/kit.tsx'
import { Logo } from '../ui/Logo.tsx'

const SCREENS = [
  {
    title: 'Everything you own, in one place',
    text: 'Purchases, receipts, warranties, subscriptions and important papers. Private to you.',
    art: (
      <div className="art-card">
        <div className="art-head"><b>Stone Island Jacket</b><span>3,300 SEK</span></div>
        <div className="lifeline"><div className="track"><i style={{ width: '38%' }} /><em style={{ left: '38%' }} /></div>
          <ol><li className="past"><small>Bought</small><b>Dec 20</b></li><li><small>Return by</small><b>Jan 19</b></li><li><small>Warranty ends</small><b>Dec 19</b></li></ol></div>
      </div>
    ),
  },
  {
    title: 'Scan it once',
    text: 'Photograph a receipt and check the details. KEEPER files the original with your purchase.',
    art: (
      <div className="art-scan">
        <div className="art-receipt"><b>Receipt</b><i /><i /><i /><i /><hr /><i /></div>
        <ul><li><Check size={16} />Store</li><li><Check size={16} />Date</li><li><Check size={16} />Items</li><li><Check size={16} />Total and VAT</li></ul>
      </div>
    ),
  },
  {
    title: 'Hear about it in time',
    text: 'Return windows, free trials, payments and warranties, counted down before they cost you.',
    art: (
      <div className="attention">
        <span className="danger"><span className="count"><b>3</b><small>days</small></span><span className="row-main"><b>Left to return your jacket</b><small><RotateCcw size={13} /> Return deadline</small></span></span>
        <span className="warn"><span className="count"><b>1</b><small>day</small></span><span className="row-main"><b>Until your free trial ends</b><small><CreditCard size={13} /> Subscription</small></span></span>
        <span className="warn"><span className="count"><b>30</b><small>days</small></span><span className="row-main"><b>Of laptop warranty left</b><small><ShieldCheck size={13} /> Warranty</small></span></span>
      </div>
    ),
  },
]

export function Welcome() {
  const { startDemo } = useSession()
  const rail = useRef<HTMLDivElement>(null)
  const [at, setAt] = useState(0)
  useEffect(() => { document.title = 'KEEPER' }, [])
  const go = (i: number) => rail.current?.scrollTo({ left: rail.current.clientWidth * i, behavior: matchMedia('(prefers-reduced-motion: reduce)').matches ? 'auto' : 'smooth' })
  return (
    <main className="welcome">
      <header><Logo size={34} /><b>KEEPER</b></header>
      <div className="rail" ref={rail} tabIndex={0} aria-label="What KEEPER does" onScroll={(e) => setAt(Math.round(e.currentTarget.scrollLeft / e.currentTarget.clientWidth))}>
        {SCREENS.map((s, i) => (
          <section key={s.title} aria-hidden={i !== at}>
            <div className="art" aria-hidden>{s.art}</div>
            <h1>{s.title}</h1><p>{s.text}</p>
          </section>
        ))}
      </div>
      <div className="dots">{SCREENS.map((s, i) => <button type="button" key={s.title} aria-label={s.title} aria-current={i === at} onClick={() => go(i)} />)}</div>
      <footer>
        <LinkButton to="/signup" look="primary">Create account</LinkButton>
        <Button icon={ScanLine} onClick={startDemo}>Explore the demo</Button>
        <LinkButton to="/login" look="plain">I already have an account</LinkButton>
      </footer>
      <p className="tagline">Everything you own. Everything you need. Nothing forgotten.</p>
    </main>
  )
}
