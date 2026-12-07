import { describe, expect, it } from 'vitest'
import { formatDate, formatDateRange, inclusiveDayCount, initialsOf, isUuid } from '@/lib/format'

describe('format', () => {
  it('counts inclusive calendar days', () => {
    expect(inclusiveDayCount('2026-12-15', '2026-12-22')).toBe(8)
    expect(inclusiveDayCount('2026-12-15', '2026-12-15')).toBe(1)
    expect(inclusiveDayCount('2026-12-30', '2027-01-02')).toBe(4)
    expect(inclusiveDayCount('nope', '2026-12-02')).toBe(0)
  })

  it('derives avatar initials', () => {
    expect(initialsOf('Alice Admin')).toBe('AA')
    expect(initialsOf('  bob  ')).toBe('B')
    expect(initialsOf('Mary Jane Watson')).toBe('MW')
    expect(initialsOf('')).toBe('?')
    expect(initialsOf('Aman (demo)')).toBe('AD')
    expect(initialsOf('(—)')).toBe('(')
  })

  it('formats calendar dates without timezone drift', () => {
    expect(formatDate('2026-12-01')).toBe('1 Dec 2026')
    expect(formatDate('2026-01-31')).toBe('31 Jan 2026')
  })

  it('formats ranges and single days', () => {
    expect(formatDateRange('2026-12-01', '2026-12-06')).toBe('1 Dec 2026 – 6 Dec 2026')
    expect(formatDateRange('2026-12-01', '2026-12-01')).toBe('1 Dec 2026')
  })

  it('validates uuids for route params', () => {
    expect(isUuid('11111111-1111-4111-8111-111111111111')).toBe(true)
    expect(isUuid('abc')).toBe(false)
    expect(isUuid(undefined)).toBe(false)
  })
})
