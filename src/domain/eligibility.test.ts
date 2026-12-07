import { describe, expect, it } from 'vitest'
import fc from 'fast-check'
import {
  crossesSpan,
  groupParticipationSummary,
  inWindow,
  itemParticipation,
  overlapsSpan,
  presenceStatus,
  presenceSummary,
  suggestParticipants,
  timeStatus,
  type ParticipationWindow,
} from './eligibility'
import { fromDateTimeInputs, type TimePoint } from './timing'

const TZ = 'Asia/Kolkata'
/** Local wall-clock time in the trip zone -> instant. */
const at = (local: string) => fromDateTimeInputs(local.slice(0, 10), local.slice(11, 16), TZ).iso!
const exact = (local: string): TimePoint => ({ iso: at(local), tbd: false })
const day = (d: string): TimePoint => ({ iso: fromDateTimeInputs(d, '', TZ).iso!, tbd: true })

// The brief's Manali Diaries: 15–20 Dec.
const aman: ParticipationWindow = { id: 'aman', from: at('2026-12-15T00:00'), until: null }
const riya: ParticipationWindow = { id: 'riya', from: at('2026-12-15T00:00'), until: null }
const karan: ParticipationWindow = { id: 'karan', from: at('2026-12-16T10:00'), until: at('2026-12-19T10:00') }
const neha: ParticipationWindow = { id: 'neha', from: at('2026-12-17T14:00'), until: null }
const GROUP = [aman, riya, karan, neha]

describe('boundary convention: from <= t < until', () => {
  it('includes the start instant and excludes the end instant', () => {
    expect(inWindow(karan, at('2026-12-16T10:00'))).toBe(true)
    expect(inWindow(karan, at('2026-12-16T09:59'))).toBe(false)
    expect(inWindow(karan, at('2026-12-19T09:59'))).toBe(true)
    expect(inWindow(karan, at('2026-12-19T10:00'))).toBe(false)
    expect(timeStatus(karan, exact('2026-12-16T09:59'), TZ)).toBe('not_joined')
    expect(timeStatus(karan, exact('2026-12-19T10:00'), TZ)).toBe('left')
  })

  it('an open window has no end', () => {
    expect(inWindow(aman, at('2030-01-01T00:00'))).toBe(true)
  })

  it('holds for arbitrary instants (property)', () => {
    fc.assert(
      fc.property(fc.integer({ min: 0, max: 10_000 }), fc.integer({ min: 1, max: 10_000 }), fc.integer({ min: -5, max: 20_000 }), (f, len, t) => {
        const base = Date.parse('2026-12-15T00:00:00Z')
        const w = { id: 'x', from: new Date(base + f * 60_000).toISOString(), until: new Date(base + (f + len) * 60_000).toISOString() }
        const instant = new Date(base + t * 60_000).toISOString()
        expect(inWindow(w, instant)).toBe(t >= f && t < f + len)
      }),
    )
  })

  it('a date-only moment is eligible only when the whole day is covered', () => {
    expect(timeStatus(aman, day('2026-12-16'), TZ)).toBe('eligible')
    expect(timeStatus(karan, day('2026-12-16'), TZ)).toBe('partial_day') // joins at 10 AM that day
    expect(timeStatus(karan, day('2026-12-17'), TZ)).toBe('eligible')
    expect(timeStatus(karan, day('2026-12-19'), TZ)).toBe('partial_day') // leaves at 10 AM
    expect(timeStatus(karan, day('2026-12-20'), TZ)).toBe('left')
    expect(timeStatus(neha, day('2026-12-16'), TZ)).toBe('not_joined')
    expect(timeStatus(aman, null, TZ)).toBe('undated')
  })

  it('uses the trip timezone for date-only days, not UTC', () => {
    // Joins 00:30 IST on 16 Dec = 19:00 UTC on 15 Dec. The 16 Dec (IST) day is still only partly covered.
    const w = { id: 'w', from: at('2026-12-16T00:30'), until: null }
    expect(timeStatus(w, day('2026-12-16'), TZ)).toBe('partial_day')
    expect(timeStatus(w, day('2026-12-17'), TZ)).toBe('eligible')
  })
})

describe('Manali Diaries scenario (actual timestamps)', () => {
  const item = (reference: TimePoint | null, end: TimePoint | null = reference, mode: 'all' | 'selected' = 'all', selectedIds: string[] = []) =>
    itemParticipation({ mode, selectedIds, reference, span: { start: reference, end }, members: GROUP, tz: TZ })

  it('Day 1 defaults to Aman and Riya only', () => {
    expect(item(exact('2026-12-15T07:00')).includedIds).toEqual(['aman', 'riya'])
  })

  it('Day 2 includes Karan after his 10 AM joining cutoff, not before', () => {
    expect(item(exact('2026-12-16T09:00')).includedIds).toEqual(['aman', 'riya'])
    expect(item(exact('2026-12-16T18:00')).includedIds).toEqual(['aman', 'riya', 'karan'])
  })

  it('Neha is excluded from earlier activities by default and can be explained', () => {
    const p = item(exact('2026-12-16T18:00'))
    const n = p.rows.find((r) => r.memberId === 'neha')!
    expect(n).toMatchObject({ time: 'not_joined', included: false, adminOnly: true })
  })

  it('Paragliding (Day 4) with Riya skipping: an explicit list', () => {
    const p = item(exact('2026-12-18T11:00'), exact('2026-12-18T14:00'), 'selected', ['aman', 'karan', 'neha'])
    expect(p.includedIds).toEqual(['aman', 'karan', 'neha'])
    expect(p.rows.find((r) => r.memberId === 'riya')).toMatchObject({ time: 'eligible', included: false })
    expect(p.selectedOutside).toEqual([])
  })

  it('Day 6 defaults exclude Karan (left on Day 5)', () => {
    expect(item(exact('2026-12-20T09:00')).includedIds).toEqual(['aman', 'riya', 'neha'])
  })

  it('a hotel stay that Neha joins in the middle is flagged for review, not auto-included', () => {
    const p = item(exact('2026-12-17T12:00'), exact('2026-12-19T11:00'))
    const n = p.rows.find((r) => r.memberId === 'neha')!
    expect(n).toMatchObject({ time: 'not_joined', included: false, crosses: true, adminOnly: false })
    expect(p.rows.find((r) => r.memberId === 'karan')).toMatchObject({ included: true, crosses: true })
  })

  it('an explicit selection stays the same when someone new joins', () => {
    const before = item(exact('2026-12-18T11:00'), null, 'selected', ['aman'])
    const after = itemParticipation({
      mode: 'selected',
      selectedIds: ['aman'],
      reference: exact('2026-12-18T11:00'),
      span: { start: exact('2026-12-18T11:00'), end: null },
      members: [...GROUP, { id: 'zoya', from: at('2026-12-15T00:00'), until: null }],
      tz: TZ,
    })
    expect(after.includedIds).toEqual(before.includedIds)
  })

  it('an undated stop is a tentative plan for everyone', () => {
    const p = item(null)
    expect(p.undated).toBe(true)
    expect(p.includedIds).toEqual(['aman', 'riya', 'karan', 'neha'])
    expect(p.rows.every((r) => r.time === 'undated' && !r.adminOnly)).toBe(true)
  })

  it('a selected member outside their dates is reported, not hidden', () => {
    const p = item(exact('2026-12-20T09:00'), null, 'selected', ['karan', 'aman'])
    expect(p.selectedOutside).toEqual(['karan'])
  })
})

describe('span overlap (mirrors the database guard)', () => {
  const span = { start: exact('2026-12-17T12:00'), end: exact('2026-12-19T11:00') }
  it('overlap and crossing', () => {
    expect(overlapsSpan(neha, span, TZ)).toBe(true)
    expect(crossesSpan(neha, span, TZ)).toBe(true)
    expect(overlapsSpan({ id: 'late', from: at('2026-12-19T11:00'), until: null }, span, TZ)).toBe(true) // joins at the very end instant
    expect(overlapsSpan({ id: 'later', from: at('2026-12-19T11:01'), until: null }, span, TZ)).toBe(false)
    expect(overlapsSpan({ id: 'gone', from: at('2026-12-15T00:00'), until: at('2026-12-17T12:00') }, span, TZ)).toBe(false)
  })
  it('a date-only end covers the whole local day', () => {
    const s = { start: day('2026-12-18'), end: day('2026-12-18') }
    expect(overlapsSpan({ id: 'x', from: at('2026-12-18T23:00'), until: null }, s, TZ)).toBe(true)
    expect(overlapsSpan({ id: 'y', from: at('2026-12-19T00:00'), until: null }, s, TZ)).toBe(false)
  })
  it('undated spans never restrict', () => {
    expect(overlapsSpan(neha, { start: null, end: null }, TZ)).toBe(true)
    expect(crossesSpan(neha, { start: null, end: null }, TZ)).toBe(false)
  })
})

describe('suggestParticipants (Phase 7 interface)', () => {
  it('time-eligible ∩ the linked item’s explicit participants, with reasons', () => {
    const r = suggestParticipants({ members: GROUP, at: exact('2026-12-18T11:00'), tz: TZ, context: { mode: 'selected', ids: ['aman', 'karan', 'neha'] } })
    expect(r.eligible).toEqual(['aman', 'riya', 'karan', 'neha'])
    expect(r.suggested).toEqual(['aman', 'karan', 'neha'])
    expect(r.excluded).toEqual([{ memberId: 'riya', reason: 'not_in_context' }])
  })
  it('a late joiner is not suggested for an earlier expense; an early leaver not for a later one', () => {
    expect(suggestParticipants({ members: GROUP, at: exact('2026-12-16T20:00'), tz: TZ }).excluded).toEqual([{ memberId: 'neha', reason: 'not_joined' }])
    expect(suggestParticipants({ members: GROUP, at: exact('2026-12-20T09:00'), tz: TZ }).excluded).toEqual([{ memberId: 'karan', reason: 'left' }])
  })
  it('missing time never silently charges anyone', () => {
    const r = suggestParticipants({ members: GROUP, at: null, tz: TZ })
    expect(r.suggested).toEqual([])
    expect(r.excluded.every((e) => e.reason === 'undated')).toBe(true)
    expect(suggestParticipants({ members: GROUP, at: day('2026-12-16'), tz: TZ }).suggested).toEqual(['aman', 'riya'])
  })
  it('is independent of input order (property)', () => {
    fc.assert(
      fc.property(fc.shuffledSubarray(GROUP, { minLength: GROUP.length }), (shuffled) => {
        const a = suggestParticipants({ members: GROUP, at: exact('2026-12-18T11:00'), tz: TZ }).suggested
        const b = suggestParticipants({ members: shuffled, at: exact('2026-12-18T11:00'), tz: TZ }).suggested
        expect([...b].sort()).toEqual([...a].sort())
      }),
    )
  })
})

describe('members view status', () => {
  const now = at('2026-12-17T09:00')
  it('derives travelling / scheduled / left / unscheduled', () => {
    expect(presenceStatus(aman, now, { isDefault: true, planning: false })).toBe('travelling')
    expect(presenceStatus(neha, now, { isDefault: false, planning: false })).toBe('scheduled')
    expect(presenceStatus(neha, now, { isDefault: true, planning: true })).toBe('unscheduled')
    expect(presenceStatus(karan, at('2026-12-19T10:00'), { isDefault: false, planning: false })).toBe('left')
    expect(presenceSummary(['travelling', 'travelling', 'scheduled', 'left'])).toEqual({ total: 4, travelling: 2, later: 1, left: 1 })
  })
})

describe('group summaries', () => {
  const p = (ids: string[]) => itemParticipation({ mode: 'selected', selectedIds: ids, reference: null, span: { start: null, end: null }, members: GROUP, tz: TZ })
  it('same people everywhere vs mixed', () => {
    expect(groupParticipationSummary([p(['aman', 'riya']), p(['riya', 'aman'])], 4)).toBe('2 of 4 members')
    expect(groupParticipationSummary([p(['aman', 'riya', 'karan', 'neha'])], 4)).toBe('All 4 members')
    expect(groupParticipationSummary([p(['aman']), p(['aman', 'riya', 'neha'])], 4)).toBe('Mixed · 1–3 of 4 per stop')
    expect(groupParticipationSummary([], 4)).toBeNull()
  })
})
