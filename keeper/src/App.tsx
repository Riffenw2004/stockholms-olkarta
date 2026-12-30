import { Bell, CreditCard, FilePlus2, Files, House, MessageCircle, Package, PackagePlus, Plus, ScanLine, Search as SearchIcon, Settings as Cog, ShieldCheck, type LucideIcon } from 'lucide-react'
import { useEffect, useState } from 'react'
import { Link, Navigate, NavLink, Outlet, Route, Routes, useLocation, useNavigate } from 'react-router-dom'
import { authLink } from './lib/supabase.ts'
import { Ask } from './pages/Ask.tsx'
import { Forgot, Login, NewPassword, Signup } from './pages/Auth.tsx'
import { DocumentDetail, DocumentNew, Documents } from './pages/Documents.tsx'
import { Home } from './pages/Home.tsx'
import { Notifications } from './pages/Notifications.tsx'
import { Onboarding } from './pages/Onboarding.tsx'
import { PurchaseDetail } from './pages/PurchaseDetail.tsx'
import { PurchaseForm } from './pages/PurchaseForm.tsx'
import { Purchases, Returns, Warranties } from './pages/Purchases.tsx'
import { Scan } from './pages/Scan.tsx'
import { Search } from './pages/Search.tsx'
import { Settings } from './pages/Settings.tsx'
import { SubscriptionForm, Subscriptions } from './pages/Subscriptions.tsx'
import { WarrantyDetail, WarrantyEdit } from './pages/Warranty.tsx'
import { Welcome } from './pages/Welcome.tsx'
import { ArchiveProvider, useArchive } from './state/archive.tsx'
import { useSession } from './state/session.tsx'
import { Logo } from './ui/Logo.tsx'
import { Splash } from './ui/Splash.tsx'
import { Sheet } from './ui/kit.tsx'

export function App() {
  const { ready, repo, user } = useSession()
  const [recovering, setRecovering] = useState(authLink.recovery)
  if (!ready) return <Splash />
  if (recovering && user) return <NewPassword onDone={() => setRecovering(false)} />
  if (!repo)
    return (
      <Routes>
        <Route path="/" element={authLink.error ? <Login /> : <Welcome />} />
        <Route path="/login" element={<Login />} />
        <Route path="/signup" element={<Signup />} />
        <Route path="/forgot" element={<Forgot />} />
        <Route path="*" element={<Navigate to="/login" replace />} />
      </Routes>
    )
  return <ArchiveProvider key={repo.demo ? 'demo' : user!.id} repo={repo}><SignedIn /></ArchiveProvider>
}

function SignedIn() {
  const { archive } = useArchive()
  if (!archive.profile.onboarded_at) return <Onboarding />
  return (
    <Routes>
      <Route element={<Shell />}>
        <Route path="/" element={<Home />} />
        <Route path="/scan" element={<Scan />} />
        <Route path="/purchases" element={<Purchases />} />
        <Route path="/purchases/new" element={<PurchaseForm />} />
        <Route path="/purchases/:id" element={<PurchaseDetail />} />
        <Route path="/purchases/:id/edit" element={<PurchaseForm />} />
        <Route path="/returns" element={<Returns />} />
        <Route path="/warranties" element={<Warranties />} />
        <Route path="/warranties/new" element={<WarrantyEdit />} />
        <Route path="/warranties/:id" element={<WarrantyDetail />} />
        <Route path="/warranties/:id/edit" element={<WarrantyEdit />} />
        <Route path="/subscriptions" element={<Subscriptions />} />
        <Route path="/subscriptions/new" element={<SubscriptionForm />} />
        <Route path="/subscriptions/:id" element={<SubscriptionForm />} />
        <Route path="/documents" element={<Documents />} />
        <Route path="/documents/new" element={<DocumentNew />} />
        <Route path="/documents/:id" element={<DocumentDetail />} />
        <Route path="/ask" element={<Ask />} />
        <Route path="/notifications" element={<Notifications />} />
        <Route path="/search" element={<Search />} />
        <Route path="/settings" element={<Settings />} />
        <Route path="*" element={<Navigate to="/" replace />} />
      </Route>
    </Routes>
  )
}

const NAV: { to: string; label: string; short?: string; icon: LucideIcon; also?: string[] }[] = [
  { to: '/', label: 'Home', icon: House },
  { to: '/purchases', label: 'Purchases', icon: Package, also: ['/returns', '/warranties', '/scan'] },
  { to: '/subscriptions', label: 'Subscriptions', short: 'Subs', icon: CreditCard },
  { to: '/documents', label: 'Documents', short: 'Docs', icon: Files },
  { to: '/ask', label: 'Ask KEEPER', short: 'Ask', icon: MessageCircle },
]

const ADD: { to: string; label: string; icon: LucideIcon }[] = [
  { to: '/purchases/new', label: 'Purchase', icon: PackagePlus },
  { to: '/subscriptions/new', label: 'Subscription', icon: CreditCard },
  { to: '/documents/new', label: 'Document', icon: FilePlus2 },
  { to: '/warranties/new', label: 'Warranty', icon: ShieldCheck },
]

function Shell() {
  const [adding, setAdding] = useState(false)
  const { unread, repo } = useArchive()
  const { user, endDemo } = useSession()
  const { pathname } = useLocation()
  const navigate = useNavigate()
  useEffect(() => { window.scrollTo(0, 0) }, [pathname])
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === 'k') { e.preventDefault(); navigate('/search') }
    }
    addEventListener('keydown', onKey)
    return () => removeEventListener('keydown', onKey)
  }, [navigate])

  const active = (n: (typeof NAV)[number]) => (n.to === '/' ? pathname === '/' : [n.to, ...(n.also ?? [])].some((p) => pathname.startsWith(p)))
  const bell = <><Bell size={20} />{unread.length > 0 && <i className="badge">{unread.length > 9 ? '9+' : unread.length}</i>}</>
  const bellLabel = unread.length ? `Notifications, ${unread.length} unread` : 'Notifications'
  return (
    <div className="shell">
      <aside className="sidebar">
        <Link to="/" className="brand"><Logo size={28} /><b>KEEPER</b></Link>
        <Link to="/search" className="search-link"><SearchIcon size={17} />Search<kbd>⌘K</kbd></Link>
        <nav aria-label="Main">{NAV.map((n) => <Link key={n.to} to={n.to} aria-current={active(n) ? 'page' : undefined}><n.icon size={19} />{n.label}</Link>)}</nav>
        <div className="sidebar-foot">
          <Link to="/scan" className="btn primary"><Plus size={18} />Scan receipt</Link>
          <NavLink to="/notifications" aria-label={bellLabel}>{bell}Notifications</NavLink>
          <NavLink to="/settings"><Cog size={19} />Settings</NavLink>
        </div>
      </aside>
      <div className="content">
        <header className="topbar">
          <Link to="/" aria-label="KEEPER, home"><Logo size={28} /></Link>
          <span />
          <Link to="/search" className="icon-btn" aria-label="Search"><SearchIcon size={20} /></Link>
          <Link to="/notifications" className="icon-btn" aria-label={bellLabel}>{bell}</Link>
          <Link to="/settings" className="icon-btn" aria-label="Settings"><Cog size={20} /></Link>
        </header>
        {repo.demo && (
          <div className="demo-bar"><span><b>Demo</b> with sample data. Nothing here is saved.</span>
            <button type="button" onClick={() => { endDemo(); navigate(user ? '/' : '/signup') }}>{user ? 'Back to my archive' : 'Create account'}</button></div>
        )}
        <Outlet />
      </div>
      <div className="dock">
        <nav className="tabbar" aria-label="Main">{NAV.map((n) => <Link key={n.to} to={n.to} aria-label={n.label} aria-current={active(n) ? 'page' : undefined}><n.icon size={22} /><span>{n.short ?? n.label}</span></Link>)}</nav>
        <button type="button" className="add" aria-label="Add something" onClick={() => setAdding(true)}><Plus size={26} /></button>
      </div>
      {adding && (
        <Sheet title="Add to KEEPER" onClose={() => setAdding(false)}>
          <nav className="add-grid" aria-label="Add" onClick={(e) => (e.target as Element).closest('a') && setAdding(false)}>
            <Link to="/scan" className="lead"><ScanLine size={28} /><span><b>Scan a receipt</b><small>Take a photo or choose a file</small></span></Link>
            {ADD.map((a) => <Link key={a.to} to={a.to}><a.icon size={22} /><b>{a.label}</b></Link>)}
          </nav>
        </Sheet>
      )}
    </div>
  )
}
