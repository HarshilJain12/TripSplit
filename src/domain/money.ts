/**
 * Money (PROJECT_PLAN §14, AGENTS §4). Amounts are integer MINOR units
 * (paise, cents, yen) everywhere. This module never does floating-point
 * arithmetic on money: parsing works on the digit string, formatting hands an
 * exact decimal string to Intl.NumberFormat.
 */

/** ISO 4217 minor-unit exponents for the trip currencies we support (others default to 2). */
const ZERO_DECIMAL = new Set(['JPY', 'KRW'])

export function currencyExponent(code: string): number {
  return ZERO_DECIMAL.has(code.toUpperCase()) ? 0 : 2
}

/**
 * Largest single amount we accept: 10^12 minor units (₹1,000 crore). Keeps
 * every amount, and sums of thousands of them, far inside
 * Number.MAX_SAFE_INTEGER. Mirrored by a CHECK in migration 0008.
 */
export const MAX_AMOUNT_MINOR = 1_000_000_000_000

export type MoneyError = 'empty' | 'invalid' | 'negative' | 'zero' | 'too_many_decimals' | 'too_large'

export type ParseResult = { ok: true; minor: number } | { ok: false; error: MoneyError }

const SHAPE = /^(\d+)(?:\.(\d*))?$|^\.(\d+)$/

/**
 * Parse what a person typed ("1,200.50", "₹ 99", "1200") into minor units.
 * Rejects empty, negative, zero (unless allowZero), non-numeric (NaN,
 * Infinity, "1e3"), more decimals than the currency has, and amounts above
 * MAX_AMOUNT_MINOR.
 */
export function parseMoney(input: string, currency: string, opts: { allowZero?: boolean } = {}): ParseResult {
  // Thousands separators, spaces and a leading currency symbol are cosmetic.
  const s = input.trim().replace(/[\s,]/g, '').replace(/^[^\w.+-]+/, '')
  if (s === '') return { ok: false, error: 'empty' }
  if (s.startsWith('-')) return /\d/.test(s) ? { ok: false, error: 'negative' } : { ok: false, error: 'invalid' }
  const m = SHAPE.exec(s.startsWith('+') ? s.slice(1) : s)
  if (!m) return { ok: false, error: 'invalid' }
  const intPart = m[1] ?? '0'
  const frac = m[2] ?? m[3] ?? ''
  const exp = currencyExponent(currency)
  // "12.50" in JPY or "1.005" in INR: refuse rather than round silently.
  const significant = frac.replace(/0+$/, '')
  if (significant.length > exp) return { ok: false, error: 'too_many_decimals' }
  const digits = (intPart + significant.padEnd(exp, '0')).replace(/^0+(?=\d)/, '')
  if (digits.length > 16) return { ok: false, error: 'too_large' }
  const minor = BigInt(digits)
  if (minor > BigInt(MAX_AMOUNT_MINOR)) return { ok: false, error: 'too_large' }
  if (minor === 0n && !opts.allowZero) return { ok: false, error: 'zero' }
  return { ok: true, minor: Number(minor) }
}

export const MONEY_ERROR_TEXT: Record<MoneyError, string> = {
  empty: 'Enter an amount.',
  invalid: 'Enter a number, like 1200 or 1,200.50.',
  negative: 'Amounts can’t be negative.',
  zero: 'The amount must be more than zero.',
  too_many_decimals: 'Too many decimal places for this currency.',
  too_large: 'That amount is too large.',
}

/** True for a safe, non-negative integer amount (what every money function accepts). */
export function isMinor(n: unknown): n is number {
  return typeof n === 'number' && Number.isSafeInteger(n) && n >= 0
}

/** Exact decimal string for minor units: 120050 INR → "1200.50", 1200 JPY → "1200". */
export function toDecimalString(minor: number, currency: string): string {
  if (!Number.isSafeInteger(minor)) throw new RangeError('minor units must be a safe integer')
  const exp = currencyExponent(currency)
  const neg = minor < 0
  const digits = String(Math.abs(minor)).padStart(exp + 1, '0')
  const body = exp === 0 ? digits : `${digits.slice(0, -exp)}.${digits.slice(-exp)}`
  return neg ? `-${body}` : body
}

/** Text for an input box when editing an amount (no grouping, no symbol; "1200.5" style trimmed to "1200.50"). */
export function toInputString(minor: number, currency: string): string {
  return toDecimalString(minor, currency)
}

const formatters = new Map<string, Intl.NumberFormat>()

function formatter(currency: string, locale: string, fraction: number): Intl.NumberFormat {
  const key = `${locale}|${currency}|${fraction}`
  let f = formatters.get(key)
  if (!f) {
    f = new Intl.NumberFormat(locale, {
      style: 'currency',
      currency,
      minimumFractionDigits: fraction,
      maximumFractionDigits: fraction,
    })
    formatters.set(key, f)
  }
  return f
}

/**
 * "₹1,200.50". `compact` drops an all-zero fraction ("₹1,200"). Formatting is
 * exact: Intl receives a decimal STRING, never minor / 100.
 */
export function formatMoney(minor: number, currency: string, opts: { compact?: boolean; locale?: string } = {}): string {
  const exp = currencyExponent(currency)
  const showFraction = !(opts.compact && exp > 0 && Math.abs(minor) % 10 ** exp === 0)
  const fraction = showFraction ? exp : 0
  const str = toDecimalString(minor, currency)
  const value = showFraction ? str : str.split('.')[0]
  // Intl.NumberFormat accepts an exact decimal string (ES2023); the cast keeps older lib typings happy.
  return formatter(currency, opts.locale ?? 'en-IN', fraction).format(value as unknown as number)
}

/** Sum of minor amounts; throws if the result would leave the safe-integer range. */
export function sumMinor(values: Iterable<number>): number {
  let total = 0
  for (const v of values) {
    total += v
    if (!Number.isSafeInteger(total)) throw new RangeError('money total overflow')
  }
  return total
}
