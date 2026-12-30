import { CreditCard, FileText, Package, Search as SearchIcon, ShieldCheck } from 'lucide-react'
import { useEffect, useRef } from 'react'
import { useSearchParams } from 'react-router-dom'
import { searchAll, type SearchHit } from '@domain/query.ts'
import { useArchive } from '../state/archive.tsx'
import { Empty, Glyph, Page, Row, Section } from '../ui/kit.tsx'

const GROUPS: { kind: SearchHit['kind']; title: string; icon: typeof Package }[] = [
  { kind: 'purchase', title: 'Purchases', icon: Package }, { kind: 'subscription', title: 'Subscriptions', icon: CreditCard },
  { kind: 'document', title: 'Documents and receipts', icon: FileText }, { kind: 'warranty', title: 'Warranties', icon: ShieldCheck },
]

export function Search() {
  const { archive } = useArchive()
  // Kept in the address so Back from a result returns to the same results.
  const [params, setParams] = useSearchParams()
  const text = params.get('q') ?? ''
  const input = useRef<HTMLInputElement>(null)
  useEffect(() => input.current?.focus(), [])
  const hits = searchAll(archive, text)
  return (
    <Page title="Search" back="/" narrow>
      <label className="search big"><SearchIcon size={20} /><input ref={input} type="search" aria-label="Search everything" placeholder="Products, stores, receipts, documents" value={text}
        onChange={(e) => setParams(e.target.value ? { q: e.target.value } : {}, { replace: true })} /></label>
      {GROUPS.map(({ kind, title, icon }) => {
        const rows = hits.filter((h) => h.kind === kind)
        return rows.length > 0 && (
          <Section key={kind} title={title}><div className="card list">{rows.slice(0, 20).map((h) => <Row key={h.id} to={h.link} glyph={<Glyph icon={icon} />} title={h.title} detail={<span className="cap">{h.detail}</span>} />)}</div></Section>
        )
      })}
      {!text.trim() ? <Empty icon={SearchIcon} title="Find anything you’ve saved">Purchases, receipts, subscriptions, documents and warranties.</Empty>
        : !hits.length && <Empty icon={SearchIcon} title={`Nothing matches “${text}”`}>Check the spelling or try a shorter word.</Empty>}
    </Page>
  )
}
