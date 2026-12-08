import { describe, expect, it } from 'vitest'
import { inferScene, roman, splitDayLabel, tiltFor } from './journalScene'

describe('journal canvas decoration helpers', () => {
  it('prefers a generic hint in the place name', () => {
    expect(inferScene('Baga Beach', ['food'])).toBe('coastal')
    expect(inferScene('Spiti Valley', [])).toBe('mountains')
    expect(inferScene('Amber Fort area', [])).toBe('heritage')
  })

  it('otherwise uses the most common landscape among the stops, then a neutral road', () => {
    expect(inferScene('Delhi', ['railway', 'shopping', 'tea'])).toBe('urban')
    expect(inferScene('Lahaul', ['adventure', 'adventure', 'homestay'])).toBe('mountains')
    expect(inferScene('Somewhere', [null, 'custom'])).toBe('journey')
    expect(inferScene('Somewhere', [])).toBe('journey')
    // A stop's name can say it too ("Rohtang Pass" → mountains), after the group's own name.
    expect(inferScene('Lahaul day trip', ['sightseeing', 'custom'], ['Sissu', 'Rohtang Pass'])).toBe('mountains')
  })

  it('gives each id a stable tilt inside the bound', () => {
    const ids = ['a', 'b', 'group-1', '7f0e3c1a-0000-4000-8000-000000000000']
    for (const id of ids) {
      const t = tiltFor(id, 2.5)
      expect(Math.abs(t)).toBeLessThanOrEqual(2.5)
      expect(tiltFor(id, 2.5)).toBe(t)
    }
    expect(new Set(ids.map((id) => tiltFor(id, 2.5))).size).toBeGreaterThan(1)
  })

  it('splits day labels into a handwritten day and a full date', () => {
    expect(splitDayLabel('DAY 02 · 16 DEC')).toEqual({ day: 'Day 02', date: '16 December' })
    expect(splitDayLabel('21 DEC')).toEqual({ day: '21 December', date: null })
    expect(roman(1)).toBe('I')
    expect(roman(3)).toBe('III')
  })
})
