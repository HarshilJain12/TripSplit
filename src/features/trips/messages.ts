type DbError = { message?: string | undefined; code?: string | undefined; details?: string | undefined }

/**
 * Turn a database / network error into a message a traveller can act on.
 * The database raises short machine codes (see supabase/migrations); anything
 * unrecognised falls back to a generic message rather than leaking internals.
 */
export function tripErrorMessage(error: DbError | null | undefined): string {
  const text = `${error?.message ?? ''} ${error?.details ?? ''}`
  const has = (s: string) => text.includes(s)

  if (/failed to fetch|networkerror|network request failed|load failed|fetch failed/i.test(text)) {
    return 'Could not reach the server. Check your connection and try again.'
  }
  if (has('invalid_dates') || has('trips_dates_ordered')) return 'The end date can’t be before the start date.'
  if (has('unsupported_currency') || has('trips_currency_supported')) return 'That currency isn’t supported yet.'
  if (has('invalid_join_code')) return 'That invitation isn’t valid. It may have been turned off or replaced with a new one.'
  if (has('trip_completed')) return 'This trip has been completed, so it can’t be changed or joined.'
  if (has('not_trip_admin')) return 'Only trip admins can do that.'
  if (has('not_authenticated') || error?.code === '28000') return 'Your session has expired. Please log in again.'
  if (error?.code === '42501' || has('permission denied') || has('row-level security')) {
    return 'You don’t have permission to do that.'
  }
  if (error?.code === '23514' || has('check constraint')) {
    return 'Some details were not accepted. Check the names and dates and try again.'
  }
  return 'Something went wrong. Please try again.'
}

/** Thrown by data-access functions so the UI can show `.message` directly. */
export class TripServiceError extends Error {
  constructor(message: string) {
    super(message)
    this.name = 'TripServiceError'
  }
}

export function failWith(error: DbError): never {
  throw new TripServiceError(tripErrorMessage(error))
}
