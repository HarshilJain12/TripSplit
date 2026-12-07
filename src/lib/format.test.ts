import { describe, expect, it } from 'vitest'
import { formatDate, formatDateRange, isUuid } from '@/lib/format'

describe('format', () => {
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
