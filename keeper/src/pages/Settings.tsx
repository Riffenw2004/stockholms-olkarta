import { LogOut } from 'lucide-react'
import { useState, type CSSProperties } from 'react'
import { useNavigate } from 'react-router-dom'
import { AppError } from '../lib/errors.ts'
import { CURRENCIES } from '../lib/form.ts'
import { callFunction } from '../lib/liveRepo.ts'
import { supabase } from '../lib/supabase.ts'
import { getPalette, getTheme, PALETTES, setPalette, setTheme, type Theme } from '../lib/theme.ts'
import { useArchive } from '../state/archive.tsx'
import { useSession } from '../state/session.tsx'
import { Button, Chips, Page, PasswordField, Section, SelectField, Sheet, TextField, useBusy, useToast } from '../ui/kit.tsx'

export function Settings() {
  const { archive, saveProfile, repo } = useArchive()
  const { user, endDemo } = useSession()
  const { profile } = archive
  const google = user?.app_metadata.provider === 'google'
  const navigate = useNavigate()
  const toast = useToast()
  const { busy, run } = useBusy()
  const [name, setName] = useState(profile.display_name)
  const [theme, setLook] = useState(getTheme)
  const [palette, setColors] = useState(getPalette)
  const [sheet, setSheet] = useState<'password' | 'delete' | null>(null)
  const change = (patch: Parameters<typeof saveProfile>[0]) => run(async () => { await saveProfile(patch); toast('Saved') })
  const days = (values: number[], current: number) =>
    [...new Set([...values, current])].sort((a, b) => a - b).map((d) => ({ value: String(d), label: d === 0 ? 'On the day' : `${d} ${d === 1 ? 'day' : 'days'} before` }))

  return (
    <Page title="Settings" narrow>
      <Section title="Profile">
        <form className="card group" onSubmit={(e) => { e.preventDefault(); void change({ display_name: name.trim() }) }}>
          <div className="with-button">
            <TextField label="Name" value={name} maxLength={80} autoComplete="given-name" onValue={setName} />
            {name.trim() !== profile.display_name && <Button type="submit" look="primary" busy={busy}>Save</Button>}
          </div>
          <SelectField label="Main currency" value={profile.currency} options={[...new Set([profile.currency, ...CURRENCIES])].map((c) => ({ value: c, label: c }))} onValue={(currency) => change({ currency })}
            hint="Used for new entries and shown first in totals. Amounts are never converted." />
        </form>
      </Section>
      <Section title="Appearance">
        <div className="card group">
          <div className="palettes" role="group" aria-label="Colors">{PALETTES.map((p) => (
            <button type="button" key={p.value} aria-pressed={p.value === palette} onClick={() => { setColors(p.value); setPalette(p.value) }}>
              <i style={{ '--a': p.accent, '--b': p.base } as CSSProperties} />{p.label}</button>
          ))}</div>
          <Chips<Theme> label="Appearance" value={theme} onChange={(t) => { setLook(t); setTheme(t) }}
          options={[{ value: 'dark', label: 'Dark' }, { value: 'light', label: 'Light' }, { value: 'system', label: 'Match device' }]} /></div>
      </Section>
      <Section title="Remind me">
        <div className="card group cols">
          <SelectField label="Return deadlines" value={String(profile.remind_return_days)} options={days([3, 7, 14, 30], profile.remind_return_days)} onValue={(v) => change({ remind_return_days: +v })} />
          <SelectField label="Warranties" value={String(profile.remind_warranty_days)} options={days([14, 30, 60, 90], profile.remind_warranty_days)} onValue={(v) => change({ remind_warranty_days: +v })} />
          <SelectField label="Payments" value={String(profile.remind_payment_days)} options={days([0, 1, 3, 7], profile.remind_payment_days)} onValue={(v) => change({ remind_payment_days: +v })} />
          <SelectField label="Document renewals" value={String(profile.remind_document_days)} options={days([14, 30, 60, 90], profile.remind_document_days)} onValue={(v) => change({ remind_document_days: +v })} />
        </div>
        <p className="hint">Reminders appear inside KEEPER.</p>
      </Section>
      <Section title="Account">
        {repo.demo ? (
          <div className="card note"><span><b>You’re in the demo</b><small>Everything here is sample data and disappears when you leave.</small></span><Button onClick={() => { endDemo(); navigate('/') }}>Leave demo</Button></div>
        ) : (
          <div className="card group">
            <p className="dim">Signed in {google && 'with Google '}as <b>{user?.email}</b></p>
            <div className="actions left">
              {!google && <Button onClick={() => setSheet('password')}>Change password</Button>}
              <Button icon={LogOut} busy={busy} onClick={() => run(async () => { const { error } = await supabase!.auth.signOut({ scope: 'local' }); if (error) throw error; navigate('/') })}>Sign out</Button>
            </div>
            <button type="button" className="link danger" onClick={() => setSheet('delete')}>Delete account</button>
          </div>
        )}
      </Section>
      {sheet === 'password' && <PasswordSheet onClose={() => setSheet(null)} />}
      {sheet === 'delete' && <DeleteSheet onClose={() => setSheet(null)} />}
    </Page>
  )
}

function PasswordSheet({ onClose }: { onClose(): void }) {
  const toast = useToast()
  const { busy, run } = useBusy()
  const [password, setPassword] = useState('')
  const [error, setError] = useState('')
  return (
    <Sheet title="Change password" onClose={onClose}>
      <form className="form" noValidate onSubmit={(e) => {
        e.preventDefault()
        if (password.length < 8) return setError('Use at least 8 characters.')
        void run(async () => {
          const { error } = await supabase!.auth.updateUser({ password })
          if (error) throw new AppError(error.code === 'same_password' ? 'That’s already your password.' : error.message)
          toast('Password changed')
          onClose()
        })
      }}>
        <PasswordField label="New password" autoComplete="new-password" value={password} onValue={setPassword} error={error} hint="At least 8 characters." />
        <div className="actions"><Button onClick={onClose}>Cancel</Button><Button type="submit" look="primary" busy={busy}>Change password</Button></div>
      </form>
    </Sheet>
  )
}

function DeleteSheet({ onClose }: { onClose(): void }) {
  const { busy, run } = useBusy()
  const navigate = useNavigate()
  const [typed, setTyped] = useState('')
  return (
    <Sheet title="Delete your account?" onClose={onClose}>
      <form className="form" onSubmit={(e) => {
        e.preventDefault()
        void run(async () => {
          await callFunction(supabase!, 'delete-account', { confirm: 'DELETE' }).catch((error) => {
            throw error instanceof AppError && error.code === 'ai_not_configured' ? new AppError('Account deletion isn’t set up on this server yet.') : error
          })
          await supabase!.auth.signOut({ scope: 'local' })
          navigate('/')
        })
      }}>
        <p className="dim">Every purchase, subscription, warranty and file is deleted at once. This can’t be undone.</p>
        <TextField label="Type DELETE to confirm" value={typed} autoComplete="off" autoCapitalize="characters" onValue={setTyped} />
        <div className="actions"><Button onClick={onClose}>Keep my account</Button><Button type="submit" look="danger" busy={busy} disabled={typed.trim() !== 'DELETE'}>Delete everything</Button></div>
      </form>
    </Sheet>
  )
}
