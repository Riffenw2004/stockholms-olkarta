import { PackagePlus, ScanLine, Sparkles } from 'lucide-react'
import { useState } from 'react'
import { useNavigate } from 'react-router-dom'
import { CURRENCIES } from '../lib/form.ts'
import { useArchive } from '../state/archive.tsx'
import { useSession } from '../state/session.tsx'
import { Button, SelectField, TextField, useBusy } from '../ui/kit.tsx'
import { Logo } from '../ui/Logo.tsx'

/** Shown once after sign-up: the basics, then straight to the first purchase. */
export function Onboarding() {
  const { archive, saveProfile } = useArchive()
  const { startDemo } = useSession()
  const navigate = useNavigate()
  const { busy, run } = useBusy()
  const [step, setStep] = useState(0)
  const [name, setName] = useState(archive.profile.display_name)
  const [currency, setCurrency] = useState(archive.profile.currency)
  const finish = (to: string) => run(async () => {
    await saveProfile({ display_name: name.trim(), currency, onboarded_at: new Date().toISOString() })
    navigate(to, { replace: true })
  })
  return (
    <main className="auth">
      <Logo size={40} />
      {step === 0 ? (
        <>
          <h1>Your archive is ready</h1>
          <form className="form" onSubmit={(e) => { e.preventDefault(); setStep(1) }}>
            <TextField label="What should KEEPER call you?" value={name} maxLength={80} autoComplete="given-name" onValue={setName} placeholder="Optional" />
            <SelectField label="Main currency" value={currency} options={CURRENCIES.map((c) => ({ value: c, label: c }))} onValue={setCurrency} hint="You can still save things in other currencies." />
            <Button type="submit" look="primary">Continue</Button>
          </form>
        </>
      ) : (
        <>
          <h1>Add your first purchase</h1>
          <p className="dim">Start with something you bought recently. The return window might still be open.</p>
          <div className="form">
            <Button look="primary" icon={ScanLine} busy={busy} onClick={() => finish('/scan')}>Scan a receipt</Button>
            <Button icon={PackagePlus} disabled={busy} onClick={() => finish('/purchases/new')}>Add it by hand</Button>
            <Button icon={Sparkles} disabled={busy} onClick={startDemo}>Look around the demo first</Button>
            <Button look="plain" disabled={busy} onClick={() => finish('/')}>Skip for now</Button>
          </div>
        </>
      )}
    </main>
  )
}
