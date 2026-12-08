import { supabase } from '@/lib/supabase'
import { failWith, TripServiceError } from '@/features/trips/messages'
import type { MemberStatus, PreviewTripRow, Trip, TripRole, TripStatus } from '@/types/database'

// ---------------------------------------------------------------- listing ----

export type TripListItem = {
  id: string
  name: string
  origin_label: string
  destination_label: string
  return_label: string | null
  start_date: string
  end_date: string
  status: TripStatus
  /** Members who have not left. */
  memberCount: number
  myRole: TripRole
}

const LIST_COLUMNS =
  'id, name, origin_label, destination_label, return_label, start_date, end_date, status, trip_members(user_id, role, status)'

/** Trips the signed-in user belongs to. Row-Level Security returns nothing else. */
export async function listMyTrips(userId: string): Promise<TripListItem[]> {
  const { data, error } = await supabase.from('trips').select(LIST_COLUMNS).order('start_date', { ascending: true })
  if (error) failWith(error)
  return (data ?? []).map((t) => {
    const members = t.trip_members ?? []
    const mine = members.find((m) => m.user_id === userId)
    return {
      id: t.id,
      name: t.name,
      origin_label: t.origin_label,
      destination_label: t.destination_label,
      return_label: t.return_label,
      start_date: t.start_date,
      end_date: t.end_date,
      status: t.status,
      memberCount: members.filter((m) => m.status === 'active').length,
      myRole: mine?.role ?? 'member',
    }
  })
}

// -------------------------------------------------------------- workspace ----

export type WorkspaceMember = {
  id: string
  user_id: string
  role: TripRole
  status: MemberStatus
  joined_at: string
  participates_from: string
  participates_until: string | null
  join_stop_id: string | null
  leave_stop_id: string | null
  /** null = the window is still the system default (never set by an admin). */
  participation_set_by: string | null
  participation_set_at: string | null
  displayName: string
}

export type TripWorkspaceData = { trip: Trip; members: WorkspaceMember[] }

/**
 * One trip plus its members, or null when the trip does not exist OR the user
 * is not a member (indistinguishable by design — RLS hides it).
 */
export async function getTripWorkspace(tripId: string): Promise<TripWorkspaceData | null> {
  const [tripRes, membersRes] = await Promise.all([
    supabase.from('trips').select('*').eq('id', tripId).maybeSingle(),
    supabase
      .from('trip_members')
      .select('id, user_id, role, status, joined_at, participates_from, participates_until, join_stop_id, leave_stop_id, participation_set_by, participation_set_at, profiles!user_id(display_name)')
      .eq('trip_id', tripId),
  ])
  if (tripRes.error) failWith(tripRes.error)
  if (membersRes.error) failWith(membersRes.error)
  if (!tripRes.data) return null

  const members: WorkspaceMember[] = (membersRes.data ?? [])
    .map((m) => ({
      id: m.id,
      user_id: m.user_id,
      role: m.role,
      status: m.status,
      joined_at: m.joined_at,
      participates_from: m.participates_from,
      participates_until: m.participates_until,
      join_stop_id: m.join_stop_id ?? null,
      leave_stop_id: m.leave_stop_id ?? null,
      participation_set_by: m.participation_set_by ?? null,
      participation_set_at: m.participation_set_at ?? null,
      displayName: m.profiles?.display_name ?? 'Traveller',
    }))
    // Stable, documented order: joined_at, then id (same as the equal-split rule).
    .sort((a, b) => (a.joined_at < b.joined_at ? -1 : a.joined_at > b.joined_at ? 1 : a.id < b.id ? -1 : 1))

  return { trip: tripRes.data, members }
}

// ----------------------------------------------------------------- create ----

export type NewTrip = {
  name: string
  origin: string
  destination: string
  startDate: string
  endDate: string
  currency: string
  /** null = return to the starting location */
  returnLabel: string | null
}

/** Atomic server-side: trip row + creator's admin membership in one transaction. */
export async function createTrip(input: NewTrip): Promise<string> {
  const { data, error } = await supabase.rpc('create_trip', {
    p_name: input.name,
    p_origin: input.origin,
    p_destination: input.destination,
    p_start_date: input.startDate,
    p_end_date: input.endDate,
    p_currency: input.currency,
    p_return_label: input.returnLabel,
  })
  if (error) failWith(error)
  if (!data) throw new TripServiceError('Something went wrong. Please try again.')
  return data
}

/**
 * Builds the example trip "Manali Diaries (demo)" for the signed-in user only
 * (migration 0011). Companions are dormant accounts nobody can sign in as.
 */
export async function createDemoTrip(): Promise<string> {
  const { data, error } = await supabase.rpc('create_demo_trip')
  if (error) failWith(error)
  if (!data) throw new TripServiceError('Something went wrong. Please try again.')
  return data
}

// ------------------------------------------------------------------- join ----

/** Minimal preview for a join code; null for an unknown, replaced or disabled code. */
export async function previewTrip(code: string): Promise<PreviewTripRow | null> {
  const { data, error } = await supabase.rpc('preview_trip', { p_code: code })
  if (error) failWith(error)
  return data?.[0] ?? null
}

/** Idempotent: joining a trip you already belong to just returns its id. */
export async function joinTrip(code: string): Promise<string> {
  const { data, error } = await supabase.rpc('join_trip', { p_code: code })
  if (error) failWith(error)
  if (!data) throw new TripServiceError('Something went wrong. Please try again.')
  return data
}

export async function rotateJoinCode(tripId: string): Promise<string> {
  const { data, error } = await supabase.rpc('rotate_join_code', { p_trip_id: tripId })
  if (error) failWith(error)
  return data
}

export async function setJoinEnabled(tripId: string, enabled: boolean): Promise<void> {
  const { error } = await supabase.rpc('set_join_enabled', { p_trip_id: tripId, p_enabled: enabled })
  if (error) failWith(error)
}

// --------------------------------------------------------------- settings ----

export type TripSettingsChanges = {
  name?: string
  origin_label?: string
  destination_label?: string
  return_label?: string | null
  start_date?: string
  end_date?: string
  /** An ESTIMATE in minor units (null = no budget). Admin-only via RLS; never part of balances. */
  budget_minor?: number | null
}

/**
 * Update ONLY the changed settings columns, and only if nobody else changed the
 * trip since it was loaded (`version`). Row-Level Security limits this to admins
 * of a non-completed trip; if it matches no row we say so instead of guessing.
 */
export async function updateTripSettings(
  tripId: string,
  expectedVersion: number,
  changes: TripSettingsChanges,
): Promise<void> {
  if (Object.keys(changes).length === 0) return
  const { data, error } = await supabase
    .from('trips')
    .update(changes)
    .eq('id', tripId)
    .eq('version', expectedVersion)
    .select('id')
  if (error) failWith(error)
  if (!data || data.length === 0) {
    throw new TripServiceError(
      'Your changes weren’t saved. Someone else may have just edited this trip, or you’re not allowed to change its settings. Reload and try again.',
    )
  }
}

// ------------------------------------------------ membership (Phase 6) ----

export type ParticipationInput = {
  from: string
  until: string | null
  joinStopId: string | null
  leaveStopId: string | null
}

/**
 * Admin-only: the official physical participation window. `expected` is the
 * window the admin was looking at; if another admin changed it meanwhile the
 * server refuses (conflict) instead of overwriting.
 */
export async function setParticipation(
  member: Pick<WorkspaceMember, 'id' | 'participates_from' | 'participates_until'>,
  input: ParticipationInput,
): Promise<void> {
  const { error } = await supabase.rpc('set_participation', {
    p_member_id: member.id,
    p_from: input.from,
    p_until: input.until,
    p_join_stop_id: input.joinStopId,
    p_leave_stop_id: input.until ? input.leaveStopId : null,
    p_expected_from: member.participates_from,
    p_expected_until: member.participates_until,
  })
  if (error) failWith(error)
}

/** Admin-only; the database refuses to remove the last admin. */
export async function setMemberRole(memberId: string, role: TripRole): Promise<void> {
  const { error } = await supabase.rpc('set_member_role', { p_member_id: memberId, p_role: role })
  if (error) failWith(error)
}

/** Admin-only: planning -> ongoing, recording the actual start time. Participation windows are untouched. */
export async function startTrip(tripId: string): Promise<void> {
  const { error } = await supabase.rpc('start_trip', { p_trip_id: tripId })
  if (error) failWith(error)
}

// ------------------------------------------------------- closing (0010) ----

/** A short hash of the live ledger. The close dialog loads it with the summary it shows. */
export async function ledgerFingerprint(tripId: string): Promise<string> {
  const { data, error } = await supabase.rpc('trip_ledger_fingerprint', { p_trip_id: tripId })
  if (error) failWith(error)
  return data as string
}

/**
 * Admin-only. Closes the trip IF the ledger still matches the fingerprint the
 * admin confirmed; otherwise throws a conflict ('ledger_changed') and nothing changes.
 */
export async function closeTrip(tripId: string, fingerprint: string): Promise<void> {
  const { error } = await supabase.rpc('close_trip', { p_trip_id: tripId, p_expected_fingerprint: fingerprint })
  if (error) failWith(error)
}

/** Admin-only: completed -> ongoing. Expenses and the route become editable again. */
export async function reopenTrip(tripId: string): Promise<void> {
  const { error } = await supabase.rpc('reopen_trip', { p_trip_id: tripId })
  if (error) failWith(error)
}
