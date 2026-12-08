import { describe, expect, it } from 'vitest'
import { readTourPref, tourPrefKey, writeTourPref } from './tourPrefs'
import { pathForView, resolveStep, TOUR_STEPS, viewOfPath, type TourStep } from './tourSteps'

const TRIP = '30b0d444-09c4-430e-81de-21aecfc60fd6'
const step = (id: string) => TOUR_STEPS.find((s) => s.id === id) as TourStep
const only = (...ids: string[]) => (t: string) => ids.includes(t.replace(/\*$/, '')) || ids.includes(t)

describe('tour steps', () => {
  it('has ten short steps in the agreed order', () => {
    expect(TOUR_STEPS.map((s) => s.id)).toEqual([
      'chapters', 'navigate', 'insert', 'groups', 'travel', 'stop', 'timeline', 'members', 'expenses', 'analysis',
    ])
    for (const s of TOUR_STEPS) {
      for (const v of s.variants) expect(v.body.length).toBeLessThanOrEqual(240)
    }
  })

  it('every step ends with a note that needs nothing on screen (an empty or read-only trip never breaks it)', () => {
    for (const s of TOUR_STEPS) {
      expect(s.variants.at(-1)?.targets).toEqual([])
      expect(resolveStep(s, () => false).targets).toEqual([])
      expect(resolveStep(s, () => false).body.length).toBeGreaterThan(20)
    }
  })

  it('prefers the real element, then the creation control', () => {
    expect(resolveStep(step('groups'), only('group', 'add-group')).targets).toEqual(['group'])
    const fallback = resolveStep(step('groups'), only('add-group'))
    expect(fallback.targets).toEqual(['add-group'])
    expect(fallback.body).toMatch(/Create a location group/)
  })

  it('includes extra targets only when they are on screen', () => {
    expect(resolveStep(step('insert'), only('insert-stop', 'add-stop')).targets).toEqual(['insert-stop', 'add-stop'])
    expect(resolveStep(step('insert'), only('insert-stop')).targets).toEqual(['insert-stop'])
    // No connection yet: explain Add stop instead of the plus.
    const first = resolveStep(step('insert'), only('add-stop'))
    expect(first.targets).toEqual(['add-stop'])
    expect(first.body).toMatch(/Once there are two stops/)
    expect(resolveStep(step('members'), only('tab-members')).targets).toEqual(['tab-members'])
  })

  it('a trip without connections still explains transport', () => {
    const r = resolveStep(step('travel'), () => false)
    expect(r.targets).toEqual([])
    expect(r.body).toMatch(/two stops/)
  })

  it('only describes implemented transport modes', () => {
    expect(resolveStep(step('travel'), only('leg')).body).toMatch(/train, car, bus, flight, metro, bike or on foot/)
  })
})

describe('tour views', () => {
  it('maps paths to views and back', () => {
    expect(viewOfPath(`/trip/${TRIP}`, TRIP)).toBe('canvas')
    expect(viewOfPath(`/trip/${TRIP}/`, TRIP)).toBe('canvas')
    expect(viewOfPath(`/trip/${TRIP}/timeline`, TRIP)).toBe('timeline')
    expect(viewOfPath(`/trip/${TRIP}/settings`, TRIP)).toBe('other')
    expect(viewOfPath('/trips', TRIP)).toBe('other')
    for (const v of ['canvas', 'timeline', 'members', 'expenses', 'analysis'] as const) expect(viewOfPath(pathForView(TRIP, v), TRIP)).toBe(v)
  })
})

describe('tour preference', () => {
  const memory = () => {
    const m = new Map<string, string>()
    return { getItem: (k: string) => m.get(k) ?? null, setItem: (k: string, v: string) => void m.set(k, v) }
  }

  it('is stored per user', () => {
    const s = memory()
    expect(readTourPref(s, 'u1')).toBeNull()
    writeTourPref(s, 'u1', 'dismissed')
    expect(readTourPref(s, 'u1')).toBe('dismissed')
    expect(readTourPref(s, 'u2')).toBeNull()
    expect(tourPrefKey('u1')).not.toBe(tourPrefKey('u2'))
  })

  it('ignores unknown values and never throws when storage fails', () => {
    const s = memory()
    s.setItem(tourPrefKey('u1'), 'banana')
    expect(readTourPref(s, 'u1')).toBeNull()
    const broken = {
      getItem: () => {
        throw new Error('blocked')
      },
      setItem: () => {
        throw new Error('quota')
      },
    }
    expect(readTourPref(broken, 'u1')).toBeNull()
    expect(() => writeTourPref(broken, 'u1', 'completed')).not.toThrow()
    expect(readTourPref(null, 'u1')).toBeNull()
  })
})
