import { BellOff, CheckCheck } from 'lucide-react'
import { Link } from 'react-router-dom'
import { formatDate } from '@domain/dates.ts'
import { REMINDER_ICON } from '../lib/labels.ts'
import { useArchive } from '../state/archive.tsx'
import { Button, Empty, Glyph, Page, useBusy } from '../ui/kit.tsx'

export function Notifications() {
  const { reminders, unread, now, markRead } = useArchive()
  const { busy, run } = useBusy()
  const isUnread = new Set(unread.map((r) => r.key))
  return (
    <Page title="Notifications" back="/" narrow actions={unread.length > 0 && <Button icon={CheckCheck} busy={busy} onClick={() => run(() => markRead(unread.map((r) => r.key)))}>Mark all read</Button>}>
      {reminders.length ? (
        <ul className="card list notices">
          {reminders.map((r) => (
            <li key={r.key} className={isUnread.has(r.key) ? 'unread' : ''}>
              <Link to={r.link} className="row" onClick={() => { if (isUnread.has(r.key)) void markRead([r.key]).catch(() => {}) }}>
                <Glyph icon={REMINDER_ICON[r.kind]} />
                <span className="row-main"><b>{r.title}</b><small>{r.detail}, {formatDate(r.date, now)}</small></span>
              </Link>
              {isUnread.has(r.key) && <button type="button" className="dot" disabled={busy} aria-label={`Mark “${r.title}” as read`} onClick={() => run(() => markRead([r.key]))} />}
            </li>
          ))}
        </ul>
      ) : <Empty icon={BellOff} title="You’re all caught up">Reminders appear here before a deadline. Choose how early in <Link to="/settings">Settings</Link>.</Empty>}
    </Page>
  )
}
