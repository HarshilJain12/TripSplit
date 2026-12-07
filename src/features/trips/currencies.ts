/**
 * Currencies a trip can use as its base currency. Keep in sync with
 * public.is_supported_currency() in supabase/migrations/0002_*.sql — the
 * database is the authority; this list only drives the picker and early validation.
 */
export const SUPPORTED_CURRENCIES = [
  { code: 'INR', name: 'Indian rupee' },
  { code: 'USD', name: 'US dollar' },
  { code: 'EUR', name: 'Euro' },
  { code: 'GBP', name: 'Pound sterling' },
  { code: 'AED', name: 'UAE dirham' },
  { code: 'SGD', name: 'Singapore dollar' },
  { code: 'THB', name: 'Thai baht' },
  { code: 'JPY', name: 'Japanese yen' },
  { code: 'AUD', name: 'Australian dollar' },
  { code: 'CAD', name: 'Canadian dollar' },
  { code: 'CHF', name: 'Swiss franc' },
  { code: 'NPR', name: 'Nepalese rupee' },
  { code: 'LKR', name: 'Sri Lankan rupee' },
  { code: 'MYR', name: 'Malaysian ringgit' },
  { code: 'IDR', name: 'Indonesian rupiah' },
  { code: 'BDT', name: 'Bangladeshi taka' },
  { code: 'CNY', name: 'Chinese yuan' },
  { code: 'KRW', name: 'South Korean won' },
] as const

export const DEFAULT_CURRENCY = 'INR'

const CODES: ReadonlySet<string> = new Set(SUPPORTED_CURRENCIES.map((c) => c.code))

export function isSupportedCurrency(code: string): boolean {
  return CODES.has(code)
}
