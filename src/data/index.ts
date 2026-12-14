import { supabase, supabaseConfigured } from '../lib/supabase'
import { createSupabaseBackend } from './remote'
import type { Backend } from './types'

/**
 * Production NEVER falls back to browser storage. The local backend exists only for `npm run dev`
 * (import.meta.env.DEV) and is dynamically imported so it is not part of the production bundle.
 * In a production build without Supabase credentials, `setupError` is set and the app shows a setup screen.
 */
export type SetupError = { title: string; detail: string } | null

let backendImpl: Backend | null = null
export let setupError: SetupError = null

if (supabaseConfigured && supabase) {
  backendImpl = createSupabaseBackend(supabase)
} else if (import.meta.env.DEV) {
  backendImpl = (await import('./local')).createLocalBackend()
} else {
  setupError = {
    title: 'Supabase is not configured',
    detail: 'This deployment is missing VITE_SUPABASE_URL and/or VITE_SUPABASE_ANON_KEY. Add both in your hosting environment variables and redeploy.',
  }
}

const unavailable = () => { throw new Error(setupError?.detail ?? 'Backend unavailable') }
export const backend: Backend = backendImpl ?? new Proxy({} as Backend, { get: () => unavailable })
export const isLocalMode = backend.kind === 'local'
