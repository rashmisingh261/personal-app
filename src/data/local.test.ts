import { beforeEach, describe, expect, it } from 'vitest'
import { createLocalBackend } from './local'
import type { Backend } from './types'

let rashmi: Backend, harsh: Backend
// Two backend instances share one "database" (localStorage) but have separate sessions via sign-in swap.
async function as(email: string) {
  const b = createLocalBackend()
  await b.signIn(email, 'demo1234')
  return b
}

beforeEach(async () => {
  localStorage.clear()
  rashmi = createLocalBackend()
  harsh = rashmi
})

describe('goal CRUD', () => {
  it('creates, edits and deletes a goal', async () => {
    const b = await as('rashmi@example.com')
    const g = await b.insert('goals', { title: 'Run 10k', progress: 0, status: 'active' })
    expect(g.owner_id).toBeTruthy()
    expect((await b.list('goals')).map((x) => x.title)).toEqual(['Run 10k'])

    const up = await b.update('goals', g.id, { progress: 60 })
    expect(up.progress).toBe(60)
    expect(up.title).toBe('Run 10k')

    await b.remove('goals', g.id)
    expect(await b.list('goals')).toHaveLength(0)
  })
})

describe('private vs shared visibility', () => {
  it('hides private rows from the partner and shows shared ones', async () => {
    const r = await as('rashmi@example.com')
    await r.insert('goals', { title: 'secret', visibility: 'private' })
    await r.insert('goals', { title: 'ours', visibility: 'shared' })
    expect((await r.list('goals')).map((x) => x.title).sort()).toEqual(['ours', 'secret'])

    const h = await as('harsh@example.com')
    expect((await h.list('goals')).map((x) => x.title)).toEqual(['ours'])
  })

  it('defaults to private and never trusts a client-supplied owner', async () => {
    const r = await as('rashmi@example.com')
    const row = await r.insert('goals', { title: 'x', owner_id: 'someone-else', visibility: 'bogus' })
    expect(row.visibility).toBe('private')
    expect(row.owner_id).not.toBe('someone-else')
  })

  it('lets a partner edit shared rows but not delete them or change visibility', async () => {
    const r = await as('rashmi@example.com')
    const g = await r.insert('goals', { title: 'ours', visibility: 'shared' })
    const h = await as('harsh@example.com')
    expect((await h.update('goals', g.id, { progress: 40 })).progress).toBe(40)
    await expect(h.update('goals', g.id, { visibility: 'private' })).rejects.toThrow(/owner/)
    await expect(h.remove('goals', g.id)).rejects.toThrow()
    expect((await r.list('goals'))).toHaveLength(1)
  })

  it("blocks a partner from touching a private row", async () => {
    const r = await as('rashmi@example.com')
    const g = await r.insert('goals', { title: 'secret', visibility: 'private' })
    const h = await as('harsh@example.com')
    await expect(h.update('goals', g.id, { title: 'hacked' })).rejects.toThrow()
    await expect(h.remove('goals', g.id)).rejects.toThrow()
  })

  it('keeps data in other households invisible, even if shared', async () => {
    const r = await as('rashmi@example.com')
    await r.insert('goals', { title: 'ours', visibility: 'shared' })
    const stranger = createLocalBackend()
    await stranger.signUp('x@example.com', 'secret1', 'X')
    await stranger.createHousehold('Other')
    expect(await stranger.list('goals')).toHaveLength(0)
  })
})

describe('auth & households', () => {
  it('rejects bad credentials and unauthenticated access', async () => {
    await expect(rashmi.signIn('rashmi@example.com', 'wrong')).rejects.toThrow()
    await expect(harsh.list('goals')).rejects.toThrow(/Not signed in/)
  })
  it('joins by invite code and caps household at two members', async () => {
    const a = createLocalBackend()
    await a.signUp('a@example.com', 'secret1', 'A'); await a.createHousehold('Us')
    const code = (await a.getSession())!.household!.inviteCode
    const b = createLocalBackend()
    await b.signUp('b@example.com', 'secret1', 'B'); await b.joinHousehold(code)
    expect((await b.getSession())!.household!.members).toHaveLength(2)
    const c = createLocalBackend()
    await c.signUp('c@example.com', 'secret1', 'C')
    await expect(c.joinHousehold(code)).rejects.toThrow(/full/)
    await expect(c.joinHousehold('nope')).rejects.toThrow(/invalid/i)
  })
})
