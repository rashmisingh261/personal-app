import { useState, type FormEvent } from 'react'
import { Heart } from 'lucide-react'
import { backend, isLocalMode } from '../data'
import { Button, inputCls } from '../components/ui'

export function Login() {
  const [mode, setMode] = useState<'in' | 'up'>('in')
  const [email, setEmail] = useState('')
  const [password, setPassword] = useState('')
  const [name, setName] = useState('')
  const [error, setError] = useState<string | null>(null)
  const [info, setInfo] = useState<string | null>(null)
  const [busy, setBusy] = useState(false)

  async function submit(e: FormEvent) {
    e.preventDefault()
    setError(null); setInfo(null); setBusy(true)
    try {
      if (mode === 'in') await backend.signIn(email, password)
      else {
        const r = await backend.signUp(email, password, name)
        if (r.needsConfirmation) setInfo('Check your email to confirm your address, then sign in.')
      }
    } catch (err) { setError((err as Error).message) } finally { setBusy(false) }
  }
  async function quick(addr: string) {
    setError(null)
    try { await backend.signIn(addr, 'demo1234') } catch (err) { setError((err as Error).message) }
  }

  return (
    <main className="mx-auto flex min-h-screen max-w-sm flex-col justify-center px-4 py-10">
      <div className="mb-6 text-center">
        <Heart className="mx-auto h-10 w-10 fill-rose-500 text-rose-500" />
        <h1 className="mt-2 text-2xl font-bold">Life OS</h1>
        <p className="text-sm text-stone-500">Rashmi &amp; Harsh — your life, together and apart.</p>
      </div>
      <form onSubmit={submit} className="space-y-3 rounded-2xl border border-stone-200 bg-white p-5 shadow-sm">
        {mode === 'up' && (
          <label className="block text-sm"><span className="mb-1 block font-medium">Your name</span>
            <input className={inputCls} value={name} onChange={(e) => setName(e.target.value)} required autoComplete="name" /></label>
        )}
        <label className="block text-sm"><span className="mb-1 block font-medium">Email</span>
          <input className={inputCls} type="email" value={email} onChange={(e) => setEmail(e.target.value)} required autoComplete="email" /></label>
        <label className="block text-sm"><span className="mb-1 block font-medium">Password</span>
          <input className={inputCls} type="password" minLength={6} value={password} onChange={(e) => setPassword(e.target.value)} required autoComplete={mode === 'in' ? 'current-password' : 'new-password'} /></label>
        {error && <p role="alert" className="text-sm text-red-600">{error}</p>}
        {info && <p role="status" className="text-sm text-emerald-700">{info}</p>}
        <Button type="submit" className="w-full" disabled={busy}>{busy ? 'Please wait…' : mode === 'in' ? 'Sign in' : 'Create account'}</Button>
        <button type="button" className="w-full text-center text-sm text-rose-700 hover:underline" onClick={() => { setMode(mode === 'in' ? 'up' : 'in'); setError(null) }}>
          {mode === 'in' ? 'New here? Create an account' : 'Have an account? Sign in'}
        </button>
      </form>
      {isLocalMode && (
        <div className="mt-4 rounded-xl border border-amber-300 bg-amber-50 p-4 text-sm">
          <p className="font-semibold text-amber-900">Local development mode</p>
          <p className="mt-1 text-amber-800">Supabase isn’t configured, so data lives in this browser only. Use a demo account:</p>
          <div className="mt-2 flex gap-2">
            <Button variant="soft" onClick={() => quick('rashmi@example.com')}>Continue as Rashmi</Button>
            <Button variant="soft" onClick={() => quick('harsh@example.com')}>Continue as Harsh</Button>
          </div>
        </div>
      )}
    </main>
  )
}
