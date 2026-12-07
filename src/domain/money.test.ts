import { describe, expect, it } from 'vitest'
import fc from 'fast-check'
import { currencyExponent, formatMoney, MAX_AMOUNT_MINOR, parseMoney, sumMinor, toDecimalString } from './money'

const ok = (minor: number) => ({ ok: true, minor })
const err = (error: string) => ({ ok: false, error })

describe('currency exponents', () => {
  it('JPY and KRW have no minor unit; INR, USD … have two', () => {
    expect(currencyExponent('JPY')).toBe(0)
    expect(currencyExponent('KRW')).toBe(0)
    expect(currencyExponent('INR')).toBe(2)
    expect(currencyExponent('USD')).toBe(2)
    expect(currencyExponent('EUR')).toBe(2)
  })
})

describe('parseMoney', () => {
  it('parses plain, grouped and decorated input into minor units', () => {
    expect(parseMoney('1200', 'INR')).toEqual(ok(120000))
    expect(parseMoney('1,200.50', 'INR')).toEqual(ok(120050))
    expect(parseMoney('1,20,000', 'INR')).toEqual(ok(12000000))
    expect(parseMoney('₹ 99.5', 'INR')).toEqual(ok(9950))
    expect(parseMoney('.75', 'USD')).toEqual(ok(75))
    expect(parseMoney('12.', 'INR')).toEqual(ok(1200))
    expect(parseMoney('0.01', 'INR')).toEqual(ok(1))
    expect(parseMoney('1200', 'JPY')).toEqual(ok(1200))
    expect(parseMoney('12.00', 'JPY')).toEqual(ok(12))
  })

  it('rejects zero, negative, empty and non-numbers', () => {
    expect(parseMoney('', 'INR')).toEqual(err('empty'))
    expect(parseMoney('   ', 'INR')).toEqual(err('empty'))
    expect(parseMoney('0', 'INR')).toEqual(err('zero'))
    expect(parseMoney('0.00', 'INR')).toEqual(err('zero'))
    expect(parseMoney('0', 'INR', { allowZero: true })).toEqual(ok(0))
    expect(parseMoney('-5', 'INR')).toEqual(err('negative'))
    expect(parseMoney('abc', 'INR')).toEqual(err('invalid'))
    expect(parseMoney('NaN', 'INR')).toEqual(err('invalid'))
    expect(parseMoney('Infinity', 'INR')).toEqual(err('invalid'))
    expect(parseMoney('1e3', 'INR')).toEqual(err('invalid'))
    expect(parseMoney('1.2.3', 'INR')).toEqual(err('invalid'))
    expect(parseMoney('0x10', 'INR')).toEqual(err('invalid'))
  })

  it('rejects more decimals than the currency allows (never rounds)', () => {
    expect(parseMoney('1.005', 'INR')).toEqual(err('too_many_decimals'))
    expect(parseMoney('12.5', 'JPY')).toEqual(err('too_many_decimals'))
    expect(parseMoney('1.100', 'INR')).toEqual(ok(110)) // trailing zeros are fine
  })

  it('rejects amounts outside the safe range', () => {
    expect(parseMoney('10000000000', 'INR')).toEqual(ok(MAX_AMOUNT_MINOR))
    expect(parseMoney('10000000000.01', 'INR')).toEqual(err('too_large'))
    expect(parseMoney('99999999999999999999999', 'INR')).toEqual(err('too_large'))
  })

  it('round-trips through the exact decimal string', () => {
    fc.assert(
      fc.property(fc.integer({ min: 1, max: MAX_AMOUNT_MINOR }), fc.constantFrom('INR', 'USD', 'JPY'), (minor, cur) => {
        expect(parseMoney(toDecimalString(minor, cur), cur)).toEqual(ok(minor))
      }),
    )
  })
})

describe('formatting', () => {
  it('formats exactly, with Indian grouping for INR', () => {
    expect(formatMoney(120050, 'INR')).toBe('₹1,200.50')
    expect(formatMoney(1260000, 'INR')).toBe('₹12,600.00')
    expect(formatMoney(1260000, 'INR', { compact: true })).toBe('₹12,600')
    expect(formatMoney(12000000, 'INR', { compact: true })).toBe('₹1,20,000')
    expect(formatMoney(3334, 'INR')).toBe('₹33.34')
    expect(formatMoney(1, 'INR')).toBe('₹0.01')
    expect(formatMoney(-170000, 'INR')).toBe('-₹1,700.00')
    expect(formatMoney(1200, 'JPY')).toMatch(/1,200$/)
    expect(toDecimalString(5, 'INR')).toBe('0.05')
    expect(toDecimalString(MAX_AMOUNT_MINOR, 'INR')).toBe('10000000000.00')
  })

  it('sumMinor refuses to overflow', () => {
    expect(sumMinor([1, 2, 3])).toBe(6)
    expect(() => sumMinor([Number.MAX_SAFE_INTEGER, 1])).toThrow(RangeError)
  })
})
