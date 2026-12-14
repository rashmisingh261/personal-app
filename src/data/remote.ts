import type { SupabaseClient } from '@supabase/supabase-js'
import type { Backend, Household, RecordRow, Session } from './types'

const fail = (e: { message: string } | null) => { if (e) throw new Error(e.message) }

export function createSupabaseBackend(sb: SupabaseClient): Backend {
  return {
    kind: 'supabase',
    async getSession(): Promise<Session | null> {
      const { data } = await sb.auth.getSession()
      const user = data.session?.user
      if (!user) return null
      const { data: me, error } = await sb.from('profiles').select('id, display_name, household_id').eq('id', user.id).maybeSingle()
      fail(error)
      let household: Household | null = null
      if (me?.household_id) {
        const { data: h, error: he } = await sb.from('households').select('id, name, invite_code').eq('id', me.household_id).maybeSingle()
        fail(he)
        const { data: members, error: me2 } = await sb.from('profiles').select('id, display_name').eq('household_id', me.household_id)
        fail(me2)
        if (h) {
          household = {
            id: h.id, name: h.name, inviteCode: h.invite_code,
            members: (members ?? []).map((m) => ({ id: m.id, displayName: m.display_name })),
          }
        }
      }
      return {
        user: { id: user.id, email: user.email ?? '', displayName: me?.display_name ?? user.email ?? 'Me' },
        household,
      }
    },
    onAuthChange(cb) {
      const { data } = sb.auth.onAuthStateChange(() => cb())
      return () => data.subscription.unsubscribe()
    },
    async signIn(email, password) {
      const { error } = await sb.auth.signInWithPassword({ email, password })
      fail(error)
    },
    async signUp(email, password, displayName) {
      const { data, error } = await sb.auth.signUp({ email, password, options: { data: { display_name: displayName } } })
      fail(error)
      return { needsConfirmation: !data.session }
    },
    async signOut() { fail((await sb.auth.signOut()).error) },
    async createHousehold(name) { fail((await sb.rpc('create_household', { p_name: name })).error) },
    async joinHousehold(code) { fail((await sb.rpc('join_household', { p_code: code })).error) },
    async list(table) {
      const { data, error } = await sb.from(table).select('*').order('created_at', { ascending: false })
      fail(error)
      return (data ?? []) as RecordRow[]
    },
    async insert(table, values) {
      // owner_id / household_id are set server-side by the guard trigger.
      const { data, error } = await sb.from(table).insert(values).select().single()
      fail(error)
      return data as RecordRow
    },
    async update(table, id, values) {
      const { data, error } = await sb.from(table).update(values).eq('id', id).select().single()
      fail(error)
      return data as RecordRow
    },
    async uploadPhoto(file) {
      const { data: u } = await sb.auth.getUser()
      if (!u.user) throw new Error('Not signed in')
      const path = `${u.user.id}/${crypto.randomUUID()}.jpg`
      const { error } = await sb.storage.from('photos').upload(path, file, { contentType: file.type || 'image/jpeg', upsert: false })
      fail(error)
      return path
    },
    async photoUrl(path) {
      const { data, error } = await sb.storage.from('photos').createSignedUrl(path, 3600)
      fail(error)
      return data!.signedUrl
    },
    async removePhoto(path) {
      fail((await sb.storage.from('photos').remove([path])).error)
    },
    async remove(table, id) {
      const { error, count } = await sb.from(table).delete({ count: 'exact' }).eq('id', id)
      fail(error)
      if (count === 0) throw new Error('Not found or not allowed')
    },
  }
}
