import type { AuthError } from '@supabase/supabase-js'
import { KeyRound, MailCheck } from 'lucide-react'
import { useEffect, useState, type ReactNode } from 'react'
import { Link, useNavigate } from 'react-router-dom'
import { AppError } from '../lib/errors.ts'
import { appUrl, authLink, canSendEmail, supabase } from '../lib/supabase.ts'
import { useSession } from '../state/session.tsx'
import { Button, TextField, useBusy, useToast } from '../ui/kit.tsx'
import { Logo } from '../ui/Logo.tsx'

const TEXT: Record<string, string> = {
  invalid_credentials: 'Wrong email or password.',
  email_not_confirmed: 'Confirm your email first. The link is in your inbox.',
  user_already_exists: 'There’s already an account with this email. Sign in instead.',
  weak_password: 'Choose a stronger password.',
  over_email_send_rate_limit: 'Too many emails sent. Try again in a few minutes.',
  over_request_rate_limit: 'Too many attempts. Try again in a few minutes.',
  same_password: 'That’s already your password.',
  email_address_invalid: 'This email address can’t be used. Check it and try again.',
  signup_disabled: 'New accounts are closed right now.',
  // The project still uses Supabase's test mailer, which only writes to its own team.
  email_address_not_authorized: 'KEEPER can’t send email to this address yet, so accounts aren’t open to everyone. You can still explore the demo.',
}
const check = (error: AuthError | null) => {
  if (!error) return
  if (error.status === 0 || error.name === 'AuthRetryableFetchError') throw new AppError('KEEPER can’t reach the server. Check your connection and try again.')
  throw new AppError(TEXT[error.code ?? ''] ?? 'That didn’t work. Try again.')
}
const validEmail = (v: string) => /^\S+@\S+\.\S+$/.test(v.trim())

function Frame({ title, children, foot }: { title: string; children: ReactNode; foot?: ReactNode }) {
  const { startDemo } = useSession()
  return (
    <main className="auth">
      <Link to="/" aria-label="KEEPER, start page"><Logo size={40} /></Link>
      <h1>{title}</h1>
      {supabase ? children : (
        <div className="card callout"><span><b>Accounts aren’t open yet</b><small>You can try everything in the demo. It uses sample data and saves nothing.</small></span></div>
      )}
      {!supabase && <Button look="primary" onClick={startDemo}>Explore the demo</Button>}
      {foot && <p className="dim">{foot}</p>}
    </main>
  )
}

const Sent = ({ email, children }: { email: string; children: ReactNode }) => (
  <div className="card callout calm"><MailCheck size={22} /><span><b>Check {email}</b><small>{children}</small></span></div>
)

function useCanSendEmail() {
  const [can, setCan] = useState(true)
  useEffect(() => { void canSendEmail.then(setCan) }, [])
  return can
}

export function Login() {
  const { busy, run } = useBusy()
  const navigate = useNavigate()
  const [email, setEmail] = useState('')
  const [password, setPassword] = useState('')
  const [error, setError] = useState(authLink.error ? 'That link has expired or was already used. Sign in, or ask for a new one.' : '')
  return (
    <Frame title="Welcome back" foot={<>New here? <Link to="/signup">Create an account</Link></>}>
      <form className="form" noValidate onSubmit={(e) => {
        e.preventDefault()
        if (!validEmail(email) || !password) return setError('Enter your email and password.')
        setError('')
        void run(async () => {
          const result = await supabase!.auth.signInWithPassword({ email: email.trim(), password })
          try { check(result.error); navigate('/', { replace: true }) } catch (e) { setError((e as Error).message) }
        })
      }}>
        {error && <p className="error" role="alert">{error}</p>}
        <TextField label="Email" type="email" autoComplete="email" value={email} onValue={setEmail} />
        <TextField label="Password" type="password" autoComplete="current-password" value={password} onValue={setPassword} />
        <Button type="submit" look="primary" busy={busy}>Sign in</Button>
        <Link to="/forgot" className="link">Forgot your password?</Link>
      </form>
    </Frame>
  )
}

export function Signup() {
  const { busy, run } = useBusy()
  const navigate = useNavigate()
  const [form, setForm] = useState({ name: '', email: '', password: '' })
  const [errors, setErrors] = useState<Record<string, string>>({})
  const [sent, setSent] = useState(false)
  const email = useCanSendEmail()
  return (
    <Frame title="Create your archive" foot={<>Already have an account? <Link to="/login">Sign in</Link></>}>
      {sent ? <Sent email={form.email}>We sent a link to confirm your account. Open it to get started.</Sent> : (
        <form className="form" noValidate onSubmit={(e) => {
          e.preventDefault()
          const found: Record<string, string> = {}
          if (!validEmail(form.email)) found.email = 'Enter a valid email address.'
          if (form.password.length < 8) found.password = 'Use at least 8 characters.'
          setErrors(found)
          if (Object.keys(found).length) return
          void run(async () => {
            const { data, error } = await supabase!.auth.signUp({
              email: form.email.trim(), password: form.password,
              options: { data: { display_name: form.name.trim() }, emailRedirectTo: appUrl() },
            })
            try { check(error); if (data.session) navigate('/', { replace: true }); else setSent(true) } catch (e) { setErrors({ all: (e as Error).message }) }
          })
        }}>
          {errors.all && <p className="error" role="alert">{errors.all}</p>}
          <TextField label="First name" autoComplete="given-name" maxLength={80} value={form.name} onValue={(name) => setForm({ ...form, name })} placeholder="Optional" />
          <TextField label="Email" type="email" autoComplete="email" value={form.email} onValue={(email) => setForm({ ...form, email })} error={errors.email} />
          <TextField label="Password" type="password" autoComplete="new-password" value={form.password} onValue={(password) => setForm({ ...form, password })} error={errors.password} hint="At least 8 characters." />
          {!email && <div className="card callout"><KeyRound size={20} /><span><b>Save your password somewhere safe</b><small>KEEPER can’t reset it for you yet. Without it you can’t get back to your archive.</small></span></div>}
          <Button type="submit" look="primary" busy={busy}>Create account</Button>
        </form>
      )}
    </Frame>
  )
}

export function Forgot() {
  const { busy, run } = useBusy()
  const [email, setEmail] = useState('')
  const [error, setError] = useState('')
  const [sent, setSent] = useState(false)
  const canSend = useCanSendEmail()
  return (
    <Frame title="Reset your password" foot={<Link to="/login">Back to sign in</Link>}>
      {!canSend ? (
        <div className="card callout"><KeyRound size={20} /><span><b>Passwords can’t be reset yet</b><small>KEEPER doesn’t send email so far. If your browser or phone saves passwords, look for it there. If you’re still signed in on another device, you can choose a new one in Settings.</small></span></div>
      ) : sent ? <Sent email={email}>If there’s an account with this email, a reset link is on its way.</Sent> : (
        <form className="form" noValidate onSubmit={(e) => {
          e.preventDefault()
          if (!validEmail(email)) return setError('Enter a valid email address.')
          void run(async () => { check((await supabase!.auth.resetPasswordForEmail(email.trim(), { redirectTo: appUrl() })).error); setSent(true) })
        }}>
          <TextField label="Email" type="email" autoComplete="email" value={email} onValue={(v) => { setEmail(v); setError('') }} error={error} />
          <Button type="submit" look="primary" busy={busy}>Send reset link</Button>
        </form>
      )}
    </Frame>
  )
}

export function NewPassword({ onDone }: { onDone(): void }) {
  const toast = useToast()
  const { busy, run } = useBusy()
  const [password, setPassword] = useState('')
  const [error, setError] = useState('')
  return (
    <Frame title="Choose a new password">
      <form className="form" noValidate onSubmit={(e) => {
        e.preventDefault()
        if (password.length < 8) return setError('Use at least 8 characters.')
        void run(async () => { check((await supabase!.auth.updateUser({ password })).error); toast('Password changed'); onDone() })
      }}>
        <TextField label="New password" type="password" autoComplete="new-password" value={password} onValue={(v) => { setPassword(v); setError('') }} error={error} hint="At least 8 characters." />
        <Button type="submit" look="primary" busy={busy}>Save password</Button>
      </form>
    </Frame>
  )
}
