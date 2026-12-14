import { describe, expect, it } from 'vitest'
import { groupSum, inScope, isoDay, streak } from './analytics'
import type { RecordRow } from '../data/types'

const d = (n: number) => { const x = new Date(2026, 5, 15); x.setDate(x.getDate() - n); return isoDay(x) }
const today = new Date(2026, 5, 15)

describe('streak', () => {
  it('counts consecutive days ending today', () => expect(streak([d(0), d(1), d(2)], today)).toBe(3))
  it('still counts when today is not yet checked', () => expect(streak([d(1), d(2)], today)).toBe(2))
  it('breaks on a gap', () => expect(streak([d(0), d(2)], today)).toBe(1))
  it('is zero with no recent check-ins', () => expect(streak([d(5)], today)).toBe(0))
})
describe('scope + grouping', () => {
  const row = (owner: string, vis: 'private' | 'shared') => ({ owner_id: owner, visibility: vis }) as RecordRow
  it('filters by scope', () => {
    expect(inScope(row('me', 'private'), 'mine', 'me')).toBe(true)
    expect(inScope(row('me', 'private'), 'shared', 'me')).toBe(false)
    expect(inScope(row('you', 'shared'), 'partner', 'me')).toBe(true)
    expect(inScope(row('me', 'shared'), 'partner', 'me')).toBe(false)
  })
  it('sums by group', () => expect(groupSum([1, 2, 3], (n) => (n > 1 ? 'a' : 'b'), (n) => n)).toEqual([{ name: 'b', value: 1 }, { name: 'a', value: 5 }]))
})
