import { describe, expect, it } from 'vitest'
import { dayKeyInZone, fromZonedInput, toZonedInput } from './zonedTime'

describe('zoned time', () => {
  it('converts wall-clock time in Asia/Kolkata (UTC+5:30) to UTC and back', () => {
    const iso = fromZonedInput('2026-12-01T09:30', 'Asia/Kolkata')
    expect(iso).toBe('2026-12-01T04:00:00.000Z')
    expect(toZonedInput(iso, 'Asia/Kolkata')).toBe('2026-12-01T09:30')
  })

  it('shows the same instant differently in different zones', () => {
    const iso = '2026-12-01T20:00:00.000Z'
    expect(toZonedInput(iso, 'Asia/Kolkata')).toBe('2026-12-02T01:30')
    expect(toZonedInput(iso, 'America/New_York')).toBe('2026-12-01T15:00')
    expect(dayKeyInZone(iso, 'Asia/Kolkata')).toBe('2026-12-02') // crosses midnight vs UTC
    expect(dayKeyInZone(iso, 'UTC')).toBe('2026-12-01')
  })

  it('handles daylight-saving zones', () => {
    expect(fromZonedInput('2026-07-01T12:00', 'Europe/London')).toBe('2026-07-01T11:00:00.000Z') // BST
    expect(fromZonedInput('2026-12-01T12:00', 'Europe/London')).toBe('2026-12-01T12:00:00.000Z') // GMT
  })

  it('treats empty or invalid input as no value', () => {
    expect(fromZonedInput('', 'Asia/Kolkata')).toBeNull()
    expect(fromZonedInput('not a date', 'Asia/Kolkata')).toBeNull()
    expect(toZonedInput(null, 'Asia/Kolkata')).toBe('')
    expect(toZonedInput('garbage', 'Asia/Kolkata')).toBe('')
  })

  it('round-trips late-night times (overnight travel)', () => {
    for (const t of ['2026-12-01T23:45', '2026-12-02T00:00', '2026-12-02T00:15']) {
      expect(toZonedInput(fromZonedInput(t, 'Asia/Kolkata'), 'Asia/Kolkata')).toBe(t)
    }
  })
})
