import '@fontsource-variable/geist'
import './styles.css'
import { createRoot } from 'react-dom/client'
import { HashRouter, MemoryRouter } from 'react-router-dom'
import { App } from './App.tsx'
import { authLink, supabase } from './lib/supabase.ts'
import { applyTheme } from './lib/theme.ts'
import { SessionProvider } from './state/session.tsx'
import { ToastProvider } from './ui/kit.tsx'

applyTheme()
// Supabase has to read the hash of an email link or a Google sign-in before the router takes the hash over.
await supabase?.auth.getSession().catch(() => null)
if (authLink.recovery || authLink.error || location.hash.includes('access_token='))
  history.replaceState(null, '', `${location.pathname}#/`)

// The single-file preview runs inside a frame that doesn't allow route changes in its address.
const Router = import.meta.env.MODE === 'preview' ? MemoryRouter : HashRouter
createRoot(document.getElementById('root')!).render(
  <Router>
    <ToastProvider>
      <SessionProvider><App /></SessionProvider>
    </ToastProvider>
  </Router>,
)
