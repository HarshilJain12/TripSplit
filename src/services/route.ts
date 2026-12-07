import { supabase } from '@/lib/supabase'
import { failWith, TripServiceError } from '@/features/trips/messages'
import type {
  LocationGroup,
  RouteSection,
  RouteSnapshot,
  StopStatus,
  StopType,
  TransportMode,
} from '@/domain/route'

/**
 * Data access for the itinerary. Three kinds of writes, by design:
 *  - structural (insert / delete / move / section): RPCs that take the revision
 *    the user was looking at and are rejected if it is stale;
 *  - field edits: only the changed columns, each checked against the value the
 *    user started from (update_stop_fields / update_leg_fields, Phase 6);
 *  - layout: one batched RPC per drag end.
 */

/** One consistent snapshot (revision + stops + legs + layout) in a single call. */
export async function getRoute(tripId: string): Promise<RouteSnapshot> {
  const { data, error } = await supabase.rpc('get_route', { p_trip_id: tripId })
  if (error) failWith(error)
  // Tolerate a database that does not have migration 0004 yet (no groups at all).
  return {
    ...data,
    stops: data.stops.map((s) => ({ ...s, group_id: s.group_id ?? null })),
    groups: data.groups ?? [],
    group_layout: data.group_layout ?? [],
  }
}

/** Idempotent: creates Origin -> Destination -> Return the first time, no-op afterwards. */
export async function ensureRoute(tripId: string): Promise<void> {
  const { error } = await supabase.rpc('ensure_route', { p_trip_id: tripId })
  if (error) failWith(error)
}

export type InsertStopInput = {
  name: string
  type: StopType
  subtype?: string | null
  /** Section for the new stop; omitted = same as the stop it follows. */
  section?: RouteSection | null
  /** Insert directly after this stop. Omitted = end of `section`. */
  afterStopId?: string | null
  /** Which half of a split leg keeps the existing leg's details. */
  keepLegInfoOn?: 'first' | 'second'
  /** Join the location group of the stop before or after (between two stops of one group this is automatic). */
  groupId?: string | null
  /** Make the new stop the first stop of a new location group with this name. */
  newGroupName?: string | null
}

export async function insertStop(tripId: string, revision: number, input: InsertStopInput): Promise<string> {
  // Only send the Phase 4 arguments when used, so a database without 0004 still accepts plain inserts.
  const group = {
    ...(input.groupId ? { p_group_id: input.groupId } : {}),
    ...(input.newGroupName?.trim() ? { p_new_group_name: input.newGroupName.trim() } : {}),
  }
  const { data, error } = await supabase.rpc('insert_stop', {
    p_trip_id: tripId,
    p_expected_revision: revision,
    p_name: input.name.trim(),
    p_type: input.type,
    p_subtype: input.subtype ?? null,
    p_section: input.section ?? null,
    p_after_stop_id: input.afterStopId ?? null,
    p_keep_info_on: input.keepLegInfoOn ?? 'first',
    ...group,
  })
  if (error) failWith(error)
  return data.stop_id
}

// --------------------------------------------------------- location groups ---

export async function createGroup(
  tripId: string,
  revision: number,
  input: { name: string; firstStopId: string; lastStopId?: string | null; notes?: string | null },
): Promise<string> {
  const { data, error } = await supabase.rpc('create_group', {
    p_trip_id: tripId,
    p_expected_revision: revision,
    p_name: input.name.trim(),
    p_first_stop_id: input.firstStopId,
    p_last_stop_id: input.lastStopId ?? null,
    p_notes: input.notes ?? null,
  })
  if (error) failWith(error)
  return data.group_id
}

/** Adds a stop to a group (it must sit next to it) or removes it (groupId null; edge stops only). */
export async function setStopGroup(tripId: string, revision: number, stopId: string, groupId: string | null): Promise<void> {
  const { error } = await supabase.rpc('set_stop_group', {
    p_trip_id: tripId,
    p_expected_revision: revision,
    p_stop_id: stopId,
    p_group_id: groupId,
  })
  if (error) failWith(error)
}

/** Removes the group label only: every stop, connection and note stays. */
export async function ungroup(tripId: string, revision: number, groupId: string): Promise<void> {
  const { error } = await supabase.rpc('ungroup', { p_trip_id: tripId, p_expected_revision: revision, p_group_id: groupId })
  if (error) failWith(error)
}

export async function moveGroup(tripId: string, revision: number, groupId: string, direction: 'earlier' | 'later'): Promise<void> {
  const { error } = await supabase.rpc('move_group', {
    p_trip_id: tripId,
    p_expected_revision: revision,
    p_group_id: groupId,
    p_direction: direction,
  })
  if (error) failWith(error)
}

export async function setGroupSection(tripId: string, revision: number, groupId: string, section: RouteSection): Promise<void> {
  const { error } = await supabase.rpc('set_group_section', {
    p_trip_id: tripId,
    p_expected_revision: revision,
    p_group_id: groupId,
    p_section: section,
  })
  if (error) failWith(error)
}

export type GroupChanges = { name?: string; notes?: string | null }

export async function updateGroup(group: Pick<LocationGroup, 'id' | 'version'>, changes: GroupChanges): Promise<void> {
  const { data, error } = await supabase
    .from('location_groups')
    .update(changes)
    .eq('id', group.id)
    .eq('version', group.version)
    .select('id')
  if (error) failWith(error)
  if (!data || data.length === 0) {
    throw new TripServiceError(
      'This location group was changed by someone else while you were editing it. The latest version has been loaded — please redo your change.',
      true,
    )
  }
}

/** Canvas offset of a group container (visual only). */
export async function saveGroupPosition(tripId: string, groupId: string, dx: number, dy: number): Promise<void> {
  const { error } = await supabase.rpc('set_group_position', { p_trip_id: tripId, p_group_id: groupId, p_dx: dx, p_dy: dy })
  if (error) failWith(error)
}

export async function deleteStop(tripId: string, revision: number, stopId: string): Promise<void> {
  const { error } = await supabase.rpc('delete_stop', {
    p_trip_id: tripId,
    p_expected_revision: revision,
    p_stop_id: stopId,
  })
  if (error) failWith(error)
}

export async function moveStop(
  tripId: string,
  revision: number,
  stopId: string,
  direction: 'earlier' | 'later',
): Promise<void> {
  const { error } = await supabase.rpc('move_stop', {
    p_trip_id: tripId,
    p_expected_revision: revision,
    p_stop_id: stopId,
    p_direction: direction,
  })
  if (error) failWith(error)
}

export async function setStopSection(
  tripId: string,
  revision: number,
  stopId: string,
  section: RouteSection,
): Promise<void> {
  const { error } = await supabase.rpc('set_stop_section', {
    p_trip_id: tripId,
    p_expected_revision: revision,
    p_stop_id: stopId,
    p_section: section,
  })
  if (error) failWith(error)
}

export type StopChanges = {
  name?: string
  node_type?: StopType
  subtype?: string | null
  notes?: string | null
  arrival_at?: string | null
  departure_at?: string | null
  arrival_time_tbd?: boolean
  departure_time_tbd?: boolean
  schedule_tentative?: boolean
  status?: StopStatus
  /** Phase 7: an ESTIMATE in minor units (null = none). Never money. */
  est_cost_minor?: number | null
}

export type LegChanges = {
  mode?: TransportMode
  notes?: string | null
  departure_at?: string | null
  arrival_at?: string | null
  departure_time_tbd?: boolean
  arrival_time_tbd?: boolean
  est_cost_minor?: number | null
}

const FIELD_LABEL: Record<string, string> = {
  name: 'name',
  node_type: 'category',
  subtype: 'kind',
  notes: 'notes',
  arrival_at: 'arrival',
  arrival_time_tbd: 'arrival',
  departure_at: 'departure',
  departure_time_tbd: 'departure',
  schedule_tentative: 'tentative mark',
  status: 'status',
  mode: 'travel mode',
  est_cost_minor: 'estimate',
}

function conflictError(kind: 'stop' | 'connection', fields: string[]): TripServiceError {
  const names = [...new Set(fields.map((f) => FIELD_LABEL[f] ?? f))]
  return new TripServiceError(
    `Someone else changed the ${names.join(' and ')} of this ${kind} while you were editing it, so nothing was saved. The latest version has been loaded — choose whose value to keep and save again.`,
    true,
  )
}

/**
 * Field-level optimistic concurrency (migration 0006). Sends ONLY the changed
 * columns plus the value each had when the user started editing (`expected`).
 * If another member changed one of those same columns meanwhile, nothing is
 * written and a conflict error is thrown; changes to OTHER columns of the row
 * never block this save, so independent edits by two people both survive.
 */
export async function updateStop(stopId: string, changes: StopChanges, expected: StopChanges): Promise<void> {
  if (Object.keys(changes).length === 0) return
  const { data, error } = await supabase.rpc('update_stop_fields', { p_stop_id: stopId, p_changes: changes, p_expected: expected })
  if (error) failWith(error)
  if (data.status === 'conflict') throw conflictError('stop', data.fields)
}

export async function updateLeg(legId: string, changes: LegChanges, expected: LegChanges): Promise<void> {
  if (Object.keys(changes).length === 0) return
  const { data, error } = await supabase.rpc('update_leg_fields', { p_leg_id: legId, p_changes: changes, p_expected: expected })
  if (error) failWith(error)
  if (data.status === 'conflict') throw conflictError('connection', data.fields)
}

/** The current values of exactly the columns being changed — the usual `expected` for a one-tap edit. */
export function currentValues<T extends object, C extends object>(row: T, changes: C): C {
  const out: Record<string, unknown> = {}
  for (const k of Object.keys(changes)) out[k] = (row as Record<string, unknown>)[k] ?? null
  return out as C
}

/**
 * Participants of a stop or journey. `add` / `remove` are applied to the
 * current list on the server, so two people ticking different names at once
 * both win. Switching to 'all' clears the explicit list.
 */
export async function setParticipants(
  kind: 'stop' | 'leg',
  id: string,
  mode: 'all' | 'selected',
  add: string[] = [],
  remove: string[] = [],
): Promise<void> {
  const { error } = await supabase.rpc('set_participants', { p_kind: kind, p_id: id, p_mode: mode, p_add: add, p_remove: remove })
  if (error) failWith(error)
}

/** Saves canvas offsets (visual only). Called once per drag end, never per frame. */
export async function saveStopPositions(
  tripId: string,
  positions: { stop_id: string; dx: number; dy: number }[],
): Promise<void> {
  if (positions.length === 0) return
  const { error } = await supabase.rpc('set_stop_positions', { p_trip_id: tripId, p_positions: positions })
  if (error) failWith(error)
}

/** Auto Arrange: every stop back to its automatic slot. Does not touch the itinerary. */
export async function resetLayout(tripId: string): Promise<void> {
  const { error } = await supabase.rpc('reset_layout', { p_trip_id: tripId })
  if (error) failWith(error)
}
