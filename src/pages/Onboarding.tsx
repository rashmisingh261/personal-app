import { useState } from 'react'
import { backend } from '../data'
import { useAuth } from '../auth/AuthContext'
import { Button, inputCls } from '../components/ui'

export function Onboarding() {
  const { session, refresh } = useAuth()
  const [name, setName] = useState('')
  const [code, setCode] = useState('')
  const [error, setError] = useState<string | null>(null)
  const [busy, setBusy] = useState(false)

  async function run(fn: () => Promise<void>) {
    setError(null); setBusy(true)
    try { await fn(); await refresh() } catch (e) { setError((e as Error).message) } finally { setBusy(false) }
  }
  return (
    <main className="mx-auto flex min-h-screen max-w-md flex-col justify-center gap-4 px-4 py-10">
      <h1 className="text-2xl font-bold">Welcome, {session!.user.displayName}</h1>
      <p className="text-sm text-stone-600">A household connects you and your partner. Shared items are visible to both of you; everything else stays private.</p>
      <form className="space-y-2 rounded-xl border border-stone-200 bg-white p-4" onSubmit={(e) => { e.preventDefault(); void run(() => backend.createHousehold(name)) }}>
        <h2 className="font-semibold">Start a new household</h2>
        <input aria-label="Household name" className={inputCls} placeholder="e.g. Rashmi & Harsh" value={name} onChange={(e) => setName(e.target.value)} />
        <Button type="submit" disabled={busy}>Create household</Button>
      </form>
      <form className="space-y-2 rounded-xl border border-stone-200 bg-white p-4" onSubmit={(e) => { e.preventDefault(); void run(() => backend.joinHousehold(code)) }}>
        <h2 className="font-semibold">Join your partner’s household</h2>
        <input aria-label="Invite code" className={inputCls} placeholder="Invite code" value={code} onChange={(e) => setCode(e.target.value)} required />
        <Button type="submit" variant="soft" disabled={busy}>Join with code</Button>
      </form>
      {error && <p role="alert" className="text-sm text-red-600">{error}</p>}
      <Button variant="ghost" onClick={() => void backend.signOut()}>Sign out</Button>
    </main>
  )
}
