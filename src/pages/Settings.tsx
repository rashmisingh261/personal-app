import { useState } from 'react'
import { Copy, LogOut } from 'lucide-react'
import { useAuth } from '../auth/AuthContext'
import { backend, isLocalMode } from '../data'
import { loadSampleData } from '../lib/sample'
import { CURRENCIES, getCurrency, setCurrency } from '../lib/analytics'
import { getTheme, setTheme, type Theme } from '../lib/theme'
import { Button, Card, useToast } from '../components/ui'

export function Settings() {
  const { session } = useAuth()
  const toast = useToast()
  const [busy, setBusy] = useState(false)
  const h = session!.household!
  return (
    <div className="max-w-xl space-y-4">
      <h1 className="text-2xl font-bold">Settings</h1>
      <Card title="Account">
        <p className="text-sm">{session!.user.displayName} · {session!.user.email}</p>
        <Button variant="soft" className="mt-3" onClick={() => void backend.signOut()}><LogOut className="h-4 w-4" /> Sign out</Button>
      </Card>
      <Card title="Appearance & display">
        <label className="mb-3 block text-sm">Theme
          <select className="mt-1 block w-full rounded-lg border border-stone-300 bg-white px-3 py-2 text-base sm:text-sm" defaultValue={getTheme()} onChange={(e) => setTheme(e.target.value as Theme)}>
            <option value="dark">Dark</option><option value="light">Light</option>
          </select>
        </label>
        <label className="block text-sm">Currency (display only — amounts are never converted)
          <select className="mt-1 block w-full rounded-lg border border-stone-300 bg-white px-3 py-2 text-base sm:text-sm" defaultValue={getCurrency()} onChange={(e) => { setCurrency(e.target.value); location.reload() }}>
            {CURRENCIES.map((c) => <option key={c}>{c}</option>)}
          </select>
        </label>
      </Card>
      <Card title={`Household: ${h.name}`}>
        <ul className="mb-3 text-sm">{h.members.map((m) => <li key={m.id}>• {m.displayName}{m.id === session!.user.id ? ' (you)' : ''}</li>)}</ul>
        {h.members.length < 2 && (
          <div className="rounded-lg bg-rose-50 p-3 text-sm">
            <p>Invite your partner: they sign up, then choose “Join” and enter this code.</p>
            <div className="mt-2 flex items-center gap-2">
              <code className="rounded bg-white px-2 py-1">{h.inviteCode}</code>
              <Button variant="soft" onClick={() => { void navigator.clipboard?.writeText(h.inviteCode); toast('ok', 'Invite code copied') }}><Copy className="h-4 w-4" /> Copy</Button>
            </div>
          </div>
        )}
      </Card>
      {isLocalMode && (
        <Card title="Local development data">
          <p className="mb-3 text-sm text-stone-600">Adds clearly-fake sample records for the signed-in user (some private, some shared) to explore the app. Not available when Supabase is configured.</p>
          <Button disabled={busy} onClick={async () => { setBusy(true); try { await loadSampleData(); toast('ok', 'Sample data added — open any module') } catch (e) { toast('err', (e as Error).message) } finally { setBusy(false) } }}>
            Load sample data
          </Button>
        </Card>
      )}
    </div>
  )
}
