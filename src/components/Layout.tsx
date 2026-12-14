import { useEffect, useState } from 'react'
import { NavLink, Outlet, useLocation } from 'react-router-dom'
import { Heart, WifiOff } from 'lucide-react'
import { useAuth } from '../auth/AuthContext'
import { isLocalMode } from '../data'
import { NAV } from '../nav'

function useOnline() {
  const [online, setOnline] = useState(navigator.onLine)
  useEffect(() => {
    const on = () => setOnline(true), off = () => setOnline(false)
    window.addEventListener('online', on); window.addEventListener('offline', off)
    return () => { window.removeEventListener('online', on); window.removeEventListener('offline', off) }
  }, [])
  return online
}

export function Layout() {
  const { session } = useAuth()
  const online = useOnline()
  const { pathname } = useLocation()
  useEffect(() => { window.scrollTo(0, 0) }, [pathname])
  return (
    <div className="min-h-screen md:flex">
      <aside className="sticky top-0 hidden h-screen w-60 shrink-0 overflow-y-auto border-r border-stone-200 bg-white p-4 md:block">
        <div className="mb-6 flex items-center gap-2 font-bold"><Heart className="h-5 w-5 fill-rose-500 text-rose-500" /> Life OS</div>
        <nav aria-label="Main" className="space-y-1">
          {NAV.map(({ to, label, icon: I, end }) => (
            <NavLink key={to} to={to} end={end}
              className={({ isActive }) => `flex min-h-10 items-center gap-2 rounded-lg px-3 py-2 text-sm ${isActive ? 'bg-rose-50 font-semibold text-rose-700' : 'text-stone-600 hover:bg-stone-100'}`}>
              <I className="h-4 w-4 shrink-0" /> {label}
            </NavLink>
          ))}
        </nav>
        <p className="mt-6 text-xs text-stone-400">Signed in as {session!.user.displayName}</p>
      </aside>

      <div className="min-w-0 flex-1">
        {isLocalMode && <div className="bg-amber-100 px-4 py-1 text-center text-xs text-amber-900">Local development mode — data is stored in this browser only</div>}
        {!online && (
          <div role="status" className="flex items-center justify-center gap-2 bg-amber-500 px-4 py-1.5 text-center text-xs font-medium text-black">
            <WifiOff className="h-3.5 w-3.5" /> You’re offline. You can look around, but changes can’t be saved until you reconnect — nothing is queued.
          </div>
        )}
        <main className="mx-auto max-w-6xl p-4 pb-28 md:p-6 md:pb-6"><Outlet /></main>
      </div>

      <nav aria-label="Mobile" className="fixed inset-x-0 bottom-0 z-40 flex overflow-x-auto border-t border-stone-200 bg-white pb-[env(safe-area-inset-bottom)] md:hidden">
        {NAV.map(({ to, short, icon: I, end }) => (
          <NavLink key={to} to={to} end={end}
            className={({ isActive }) => `flex min-h-14 min-w-[4.5rem] flex-1 flex-col items-center justify-center gap-0.5 px-2 py-2 text-[11px] ${isActive ? 'text-rose-600' : 'text-stone-500'}`}>
            <I className="h-5 w-5" /> {short}
          </NavLink>
        ))}
      </nav>
    </div>
  )
}
