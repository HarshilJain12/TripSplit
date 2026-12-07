import { tripErrorMessage } from '@/features/trips/messages'

type DbError = { message?: string | undefined; code?: string | undefined; details?: string | undefined }

/** Human messages for the expense RPCs (migration 0008); anything else falls back to the shared mapping. */
export function expenseErrorMessage(error: DbError | null | undefined): string {
  const text = `${error?.message ?? ''} ${error?.details ?? ''}`
  const has = (s: string) => text.includes(s)
  if (has('expense_conflict')) {
    return 'Someone else changed this expense while you were editing it, so nothing was saved. The latest version has been loaded — check it and save again.'
  }
  if (has('expense_not_found')) return 'That expense was just deleted by someone else.'
  if (has('not_expense_owner')) return 'Only the person who recorded this expense, or a trip admin, can change it.'
  if (has('beneficiary_not_eligible')) {
    return 'Someone you selected isn’t travelling with the group at that time. Only an admin can include them (as an override).'
  }
  if (has('override_required')) return 'Someone selected isn’t travelling then. Tick “Include anyway (admin override)” to confirm.'
  if (has('allocation_sum_mismatch')) return 'The shares must add up exactly to the total.'
  if (has('amount_too_small')) return 'The amount is too small to split between that many people.'
  if (has('no_beneficiaries')) return 'Choose at least one person this expense is for.'
  if (has('duplicate_beneficiary')) return 'Someone is listed twice.'
  if (has('invalid_beneficiary')) return 'Only members of this trip can share an expense.'
  if (has('invalid_allocation')) return 'Each share must be a positive amount.'
  if (has('invalid_payer')) return 'Choose who paid from the trip’s members.'
  if (has('invalid_amount')) return 'Enter an amount greater than zero.'
  if (has('invalid_title')) return 'Give the expense a title (up to 120 characters).'
  if (has('service_date_only_for_advance')) return 'A “used on” date only applies to advance payments.'
  if (has('context_not_found')) return 'That stop or journey was just removed. Choose another, or record it as a general expense.'
  if (has('invalid_context')) return 'An expense can belong to one stop or one journey, not both.'
  if (has('expense_exists')) return 'This expense was already recorded.'
  if (has('not_trip_member')) return 'Only active members of this trip can record or change expenses.'
  return tripErrorMessage(error)
}
