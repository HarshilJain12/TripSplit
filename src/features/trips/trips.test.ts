import { describe, expect, it } from 'vitest'
import { createTripSchema, isIsoDate, returnLabelFor, tripSettingsSchema } from '@/features/trips/schemas'
import { buildInviteUrl, formatJoinCode, parseJoinCode } from '@/features/trips/invite'
import { tripErrorMessage } from '@/features/trips/messages'
import { journeySections, returnDestination } from '@/features/trips/display'
import { isSupportedCurrency } from '@/features/trips/currencies'
import { validate } from '@/features/auth/schemas'

const valid = {
  name: ' Manali Diaries ',
  origin: 'IIT Patna',
  destination: 'Manali',
  startDate: '2026-12-15',
  endDate: '2026-12-22',
  returnToOrigin: true,
  returnLabel: '',
  currency: 'INR',
}

describe('create-trip validation', () => {
  it('accepts a valid trip and trims text', () => {
    const r = validate(createTripSchema, valid)
    expect(r.ok).toBe(true)
    if (r.ok) expect(r.data.name).toBe('Manali Diaries')
  })

  it('requires every field', () => {
    const r = validate(createTripSchema, { ...valid, name: ' ', origin: '', destination: '', startDate: '', endDate: '' })
    expect(r.ok).toBe(false)
    if (!r.ok) expect(Object.keys(r.errors).sort()).toEqual(['destination', 'endDate', 'name', 'origin', 'startDate'])
  })

  it('rejects an end date before the start date, on the end date field', () => {
    const r = validate(createTripSchema, { ...valid, endDate: '2026-12-14' })
    expect(r.ok).toBe(false)
    if (!r.ok) expect(r.errors.endDate).toMatch(/before the start date/)
  })

  it('allows a one-day trip', () => {
    expect(validate(createTripSchema, { ...valid, endDate: valid.startDate }).ok).toBe(true)
  })

  it('rejects impossible calendar dates', () => {
    expect(isIsoDate('2026-02-30')).toBe(false)
    expect(isIsoDate('2026-12-15')).toBe(true)
    expect(validate(createTripSchema, { ...valid, startDate: '2026-02-30' }).ok).toBe(false)
  })

  it('rejects unsupported currencies', () => {
    expect(isSupportedCurrency('INR')).toBe(true)
    expect(isSupportedCurrency('XYZ')).toBe(false)
    const r = validate(createTripSchema, { ...valid, currency: 'XYZ' })
    expect(r.ok).toBe(false)
  })

  it('needs a return destination unless returning to the start', () => {
    const missing = validate(createTripSchema, { ...valid, returnToOrigin: false, returnLabel: '  ' })
    expect(missing.ok).toBe(false)
    if (!missing.ok) expect(missing.errors.returnLabel).toBeTruthy()
    expect(validate(createTripSchema, { ...valid, returnToOrigin: false, returnLabel: 'Delhi' }).ok).toBe(true)
  })

  it('settings schema has no currency field to tamper with', () => {
    const { currency: _unused, ...rest } = valid
    void _unused
    const r = validate(tripSettingsSchema, rest)
    expect(r.ok).toBe(true)
  })
})

describe('return destination', () => {
  it('stores NULL for "return to the starting location"', () => {
    expect(returnLabelFor({ returnToOrigin: true, returnLabel: 'ignored' })).toBeNull()
    expect(returnLabelFor({ returnToOrigin: false, returnLabel: ' Delhi ' })).toBe('Delhi')
  })

  it('resolves to the origin when NULL', () => {
    expect(returnDestination({ origin_label: 'IIT Patna', return_label: null })).toBe('IIT Patna')
    expect(returnDestination({ origin_label: 'IIT Patna', return_label: 'Delhi' })).toBe('Delhi')
  })

  it('derives three chapters from the trip row without inventing stops', () => {
    const s = journeySections({ origin_label: 'IIT Patna', destination_label: 'Manali', return_label: null })
    expect(s.map((x) => x.title)).toEqual(['Departure', 'Exploration', 'Return'])
    expect([s[0]!.from, s[0]!.to]).toEqual(['IIT Patna', 'Manali'])
    expect([s[2]!.from, s[2]!.to]).toEqual(['Manali', 'IIT Patna'])
  })
})

describe('join codes and invite links', () => {
  it('parses codes in any common shape', () => {
    expect(parseJoinCode('abcd2345')).toBe('ABCD2345')
    expect(parseJoinCode(' ABCD-2345 ')).toBe('ABCD2345')
    expect(parseJoinCode('abcd 2345')).toBe('ABCD2345')
  })

  it('extracts the code from a pasted invite link', () => {
    expect(parseJoinCode('https://tripsplit.vercel.app/join/ABCD2345')).toBe('ABCD2345')
    expect(parseJoinCode('http://localhost:5173/join/abcd2345?x=1#y')).toBe('ABCD2345')
    expect(parseJoinCode('http://localhost:5173/join/ABCD2345/')).toBe('ABCD2345')
  })

  it('rejects malformed or ambiguous codes', () => {
    expect(parseJoinCode('')).toBeNull()
    expect(parseJoinCode(null)).toBeNull()
    expect(parseJoinCode('ABC')).toBeNull()
    expect(parseJoinCode('ABCD234O')).toBeNull() // letter O is not in the alphabet
    expect(parseJoinCode('ABCD2341')).toBeNull() // digit 1 is not in the alphabet
    expect(parseJoinCode('ABCD23456')).toBeNull()
  })

  it('builds links from the given origin, never a hard-coded host', () => {
    expect(buildInviteUrl('https://tripsplit.example', 'ABCD2345')).toBe('https://tripsplit.example/join/ABCD2345')
    expect(buildInviteUrl('http://localhost:5173/', 'ABCD2345')).toBe('http://localhost:5173/join/ABCD2345')
    expect(parseJoinCode(buildInviteUrl('http://localhost:5173', 'ABCD2345'))).toBe('ABCD2345')
    expect(formatJoinCode('ABCD2345')).toBe('ABCD-2345')
  })
})

describe('error messages', () => {
  it('maps database codes to plain language', () => {
    expect(tripErrorMessage({ message: 'invalid_join_code' })).toMatch(/isn’t valid/)
    expect(tripErrorMessage({ message: 'trip_completed' })).toMatch(/completed/)
    expect(tripErrorMessage({ message: 'invalid_dates' })).toMatch(/end date/)
    expect(tripErrorMessage({ message: 'unsupported_currency' })).toMatch(/currency/)
    expect(tripErrorMessage({ message: 'not_trip_admin' })).toMatch(/admins/)
    expect(tripErrorMessage({ message: 'TypeError: Failed to fetch' })).toMatch(/Could not reach/)
  })

  it('does not leak unknown internals', () => {
    expect(tripErrorMessage({ message: 'relation "x" does not exist' })).toBe('Something went wrong. Please try again.')
    expect(tripErrorMessage(null)).toBe('Something went wrong. Please try again.')
  })
})
