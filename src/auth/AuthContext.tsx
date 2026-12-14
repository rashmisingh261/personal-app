import { createContext, useCallback, useContext, useEffect, useMemo, useState, type ReactNode } from 'react'
import { backend } from '../data'
import type { Session } from '../data/types'

interface AuthState {
  session: Session | null
  loading: boolean
  refresh: () => Promise<void>
  nameOf: (userId: string) => string
}
const Ctx = createContext<AuthState | null>(null)

export function AuthProvider({ children }: { children: ReactNode }) {
  const [session, setSession] = useState<Session | null>(null)
  const [loading, setLoading] = useState(true)

  const refresh = useCallback(async () => {
    try { setSession(await backend.getSession()) } catch { setSession(null) } finally { setLoading(false) }
  }, [])

  useEffect(() => {
    void refresh()
    return backend.onAuthChange(() => void refresh())
  }, [refresh])

  const value = useMemo<AuthState>(() => ({
    session, loading, refresh,
    nameOf: (id) => session?.household?.members.find((m) => m.id === id)?.displayName ?? (id === session?.user.id ? session.user.displayName : 'Partner'),
  }), [session, loading, refresh])
  return <Ctx.Provider value={value}>{children}</Ctx.Provider>
}

export function useAuth() {
  const c = useContext(Ctx)
  if (!c) throw new Error('useAuth outside AuthProvider')
  return c
}
