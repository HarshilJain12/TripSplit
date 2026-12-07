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
  // Route / itinerary (migration 0003)
  if (has('route_conflict')) {
    return 'Someone else just changed the route, so this change was not applied. The latest route has been loaded — please try again.'
  }
  if (has('not_trip_member')) return 'Only active members of this trip can change the route.'
  if (has('anchor_protected')) return 'The start, main destination and return point can’t be moved or deleted.'
  if (has('move_blocked')) return 'That stop can’t move any further in that direction.'
  if (has('invalid_section')) return 'That chapter isn’t possible here — chapters must stay in order: Departure, Exploration, Return.'
  if (has('invalid_position')) return 'A stop can’t be placed there.'
  if (has('invalid_name')) return 'Give the stop a name (up to 120 characters).'
  if (has('stop_not_found')) return 'That stop was just removed by someone else.'
  if (has('route_not_initialized')) return 'The route isn’t set up yet. Reload the page.'
  if (has('route_corrupt')) return 'That change would have broken the route, so it was cancelled. Nothing was saved.'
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
  /** True when the server rejected the call because our copy of the route was stale. */
  readonly conflict: boolean
  constructor(message: string, conflict = false) {
    super(message)
    this.name = 'TripServiceError'
    this.conflict = conflict
  }
}

export function failWith(error: DbError): never {
  const text = `${error.message ?? ''} ${error.details ?? ''}`
  throw new TripServiceError(tripErrorMessage(error), text.includes('route_conflict') || text.includes('stop_not_found'))
}
