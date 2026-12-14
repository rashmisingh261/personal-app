import { AlertTriangle } from 'lucide-react'
import type { SetupError } from '../data'

export function SetupRequired({ error }: { error: NonNullable<SetupError> }) {
  return (
    <main className="mx-auto flex min-h-screen max-w-lg flex-col justify-center gap-4 px-4 py-10">
      <AlertTriangle className="h-10 w-10 text-amber-500" />
      <h1 className="text-2xl font-bold">{error.title}</h1>
      <p className="text-stone-600">{error.detail}</p>
      <ol className="list-decimal space-y-1 pl-5 text-sm text-stone-600">
        <li>Supabase dashboard → Project Settings → API: copy the <strong>Project URL</strong> and the <strong>anon public</strong> key.</li>
        <li>Vercel → Project → Settings → Environment Variables: add <code>VITE_SUPABASE_URL</code> and <code>VITE_SUPABASE_ANON_KEY</code> (Production, Preview).</li>
        <li>Redeploy. Never use the <code>service_role</code> key here.</li>
      </ol>
      <p className="text-xs text-stone-500">For safety, the app refuses to store your data in the browser when running in production.</p>
    </main>
  )
}
