import { createClient } from '@supabase/supabase-js'

const url = import.meta.env.VITE_SUPABASE_URL as string | undefined
const anon = import.meta.env.VITE_SUPABASE_ANON_KEY as string | undefined

export const supabaseConfigured = Boolean(url && anon && !url.includes('YOUR-PROJECT'))
// Only the public anon key is ever used in the browser; data access is governed by RLS.
export const supabase = supabaseConfigured ? createClient(url!, anon!) : null
