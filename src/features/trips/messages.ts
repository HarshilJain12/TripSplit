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
  if (has('demo_unavailable')) return 'The demo trip isn’t available right now. You can still create your own trip.'
  if (has('demo_limit')) return 'You already have three copies of the demo trip. Open one of them from your trips list.'
  // Closing / reopening (migration 0010)
  if (has('ledger_changed')) {
    return 'Someone added, edited or deleted an expense while you were reviewing. The trip was NOT closed — check the updated summary and confirm again.'
  }
  if (has('trip_already_completed')) return 'This trip has already been closed.'
  if (has('trip_not_completed')) return 'This trip is not closed, so there is nothing to reopen.'
  if (has('use_close_trip') || has('use_reopen_trip')) return 'Use Close trip or Reopen trip for that.'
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
  // Location groups (migration 0004)
  if (has('group_not_contiguous')) {
    return 'A location group must be one continuous stretch of the route. Only a stop right next to the group can join it, and only its first or last stop can leave it.'
  }
  if (has('group_mixed_sections')) return 'All stops of a location group must be in the same chapter. Change the chapter of the whole group instead.'
  if (has('move_leaves_group')) return 'That stop is at the edge of its group. Remove it from the group first, or move the whole group.'
  if (has('group_nesting')) return 'Location groups can’t be placed inside other groups.'
  if (has('already_grouped')) return 'Some of those stops already belong to a location group.'
  if (has('invalid_stop_times')) return 'A stop can’t be left before it is reached — the departure must not be earlier than the arrival.'
  if (has('invalid_leg_times')) return 'A journey can’t arrive before it departs — check the dates and times.'
  if (has('tbd_needs_value')) return 'Pick a date first; the time can stay empty.'
  if (has('invalid_group_name')) return 'Give the location group a name (up to 80 characters).'
  if (has('invalid_group')) return 'A new stop can only join the group right before or after it.'
  if (has('group_not_found')) return 'That location group was just removed by someone else.'
  // Participation (migration 0006)
  if (has('participation_conflict')) {
    return 'Another admin changed these travel dates while you were editing. The latest dates have been loaded — please check and save again.'
  }
  if (has('invalid_participation') || has('trip_members_window_ordered')) return 'The leaving time must be after the joining time.'
  if (has('participant_outside_dates')) {
    return 'That person isn’t travelling with the group at this time. Only an admin can add someone outside their travel dates.'
  }
  if (has('invalid_participants')) return 'Only members of this trip can be selected.'
  if (has('invalid_participant_mode') || has('invalid_kind') || has('invalid_fields')) return 'That change isn’t possible.'
  if (has('leg_not_found')) return 'That connection was just changed or removed by someone else.'
  if (has('last_admin')) return 'A trip needs at least one admin. Make someone else an admin first.'
  if (has('invalid_status_transition')) return 'The trip can’t move to that status from where it is now.'
  if (has('status_unchanged')) return 'The trip already has that status.'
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
  throw new TripServiceError(
    tripErrorMessage(error),
    text.includes('route_conflict') ||
      text.includes('stop_not_found') ||
      text.includes('group_not_found') ||
      text.includes('leg_not_found') ||
      text.includes('participation_conflict') ||
      text.includes('ledger_changed'),
  )
}
