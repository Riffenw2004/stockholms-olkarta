import type { User } from '@supabase/supabase-js'
import { createContext, useContext, useEffect, useMemo, useState, type ReactNode } from 'react'
import { demoRepo } from '../lib/demoRepo.ts'
import { liveRepo } from '../lib/liveRepo.ts'
import type { Repo } from '../lib/repo.ts'
import { authLink, supabase } from '../lib/supabase.ts'

interface Session {
  ready: boolean
  user: User | null
  /** Null when signed out and not in the demo. */
  repo: Repo | null
  startDemo(): void
  endDemo(): void
}

const Context = createContext<Session>(null!)
export const useSession = () => useContext(Context)

const DEMO = 'keeper-demo'
const store = {
  get: () => { try { return sessionStorage.getItem(DEMO) === '1' } catch { return false } },
  set: (on: boolean) => { try { if (on) sessionStorage.setItem(DEMO, '1'); else sessionStorage.removeItem(DEMO) } catch { /* private mode */ } },
}

export function SessionProvider({ children }: { children: ReactNode }) {
  const [ready, setReady] = useState(!supabase)
  const [user, setUser] = useState<User | null>(null)
  const [demo, setDemo] = useState(store.get)

  useEffect(() => {
    if (!supabase) return
    const { data } = supabase.auth.onAuthStateChange((_event, session) => {
      if (session) authLink.error = null // a stale "link expired" must not outlive signing in
      // Token refreshes hand over a new object for the same person: keep the old one.
      setUser((old) => (old && session?.user.id === old.id && session.user.updated_at === old.updated_at ? old : session?.user ?? null))
      setReady(true)
    })
    return () => data.subscription.unsubscribe()
  }, [])

  const userId = user?.id
  const repo = useMemo(() => (demo ? demoRepo() : supabase && userId ? liveRepo(supabase, userId) : null), [demo, userId])

  const value = useMemo<Session>(() => ({
    ready, user, repo,
    startDemo: () => { store.set(true); setDemo(true) },
    endDemo: () => { store.set(false); setDemo(false) },
  }), [ready, user, repo])
  return <Context value={value}>{children}</Context>
}
