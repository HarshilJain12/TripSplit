import { z } from 'zod'
import { isSupportedCurrency } from '@/features/trips/currencies'

/** True for a real calendar date written 'YYYY-MM-DD' (rejects 2026-02-30). */
export function isIsoDate(value: string): boolean {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(value)) return false
  const d = new Date(`${value}T00:00:00Z`)
  return !Number.isNaN(d.getTime()) && d.toISOString().slice(0, 10) === value
}

const place = (label: string) =>
  z
    .string()
    .trim()
    .min(1, `Enter the ${label}.`)
    .max(120, 'Use 120 characters or fewer.')

const date = (label: string) =>
  z
    .string()
    .min(1, `Choose the ${label}.`)
    .refine(isIsoDate, `Choose a valid ${label}.`)

const fields = {
  name: z.string().trim().min(1, 'Give your trip a name.').max(100, 'Use 100 characters or fewer.'),
  origin: place('starting location'),
  destination: place('main destination'),
  startDate: date('start date'),
  endDate: date('end date'),
  /** When true the return destination is the starting location (stored as NULL). */
  returnToOrigin: z.boolean(),
  returnLabel: z.string().trim().max(120, 'Use 120 characters or fewer.'),
}

type Rules = {
  startDate: string
  endDate: string
  returnToOrigin: boolean
  returnLabel: string
}

function crossFieldRules(v: Rules, ctx: z.RefinementCtx) {
  if (isIsoDate(v.startDate) && isIsoDate(v.endDate) && v.endDate < v.startDate) {
    ctx.addIssue({ code: 'custom', path: ['endDate'], message: 'The end date can’t be before the start date.' })
  }
  if (!v.returnToOrigin && v.returnLabel.length === 0) {
    ctx.addIssue({
      code: 'custom',
      path: ['returnLabel'],
      message: 'Enter the return destination, or tick “Return to the starting location”.',
    })
  }
}

export const createTripSchema = z
  .object({
    ...fields,
    currency: z.string().refine(isSupportedCurrency, 'Choose a supported currency.'),
  })
  .superRefine(crossFieldRules)

/** Settings form: same fields, but the currency is fixed after creation. */
export const tripSettingsSchema = z.object(fields).superRefine(crossFieldRules)

export type CreateTripInput = z.output<typeof createTripSchema>
export type TripSettingsInput = z.output<typeof tripSettingsSchema>
export type TripFieldKey = keyof typeof fields | 'currency'

/** The value stored for the return destination: NULL means "same as origin". */
export function returnLabelFor(input: { returnToOrigin: boolean; returnLabel: string }): string | null {
  return input.returnToOrigin ? null : input.returnLabel.trim() || null
}
