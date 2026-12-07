import { supabase } from '@/lib/supabase'
import { failWith, TripServiceError } from '@/features/trips/messages'
import type {
  Leg,
  RouteSection,
  RouteSnapshot,
  Stop,
  StopStatus,
  StopType,
  TransportMode,
} from '@/domain/route'

/**
 * Data access for the itinerary. Three kinds of writes, by design:
 *  - structural (insert / delete / move / section): RPCs that take the revision
 *    the user was looking at and are rejected if it is stale;
 *  - field edits: UPDATE of only the changed columns, guarded by the row's
 *    `version` (0 rows updated = someone else changed it first);
 *  - layout: one batched RPC per drag end.
 */

/** One consistent snapshot (revision + stops + legs + layout) in a single call. */
export async function getRoute(tripId: string): Promise<RouteSnapshot> {
  const { data, error } = await supabase.rpc('get_route', { p_trip_id: tripId })
  if (error) failWith(error)
  return data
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
}

export async function insertStop(tripId: string, revision: number, input: InsertStopInput): Promise<string> {
  const { data, error } = await supabase.rpc('insert_stop', {
    p_trip_id: tripId,
    p_expected_revision: revision,
    p_name: input.name.trim(),
    p_type: input.type,
    p_subtype: input.subtype ?? null,
    p_section: input.section ?? null,
    p_after_stop_id: input.afterStopId ?? null,
    p_keep_info_on: input.keepLegInfoOn ?? 'first',
  })
  if (error) failWith(error)
  return data.stop_id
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
  status?: StopStatus
}

export type LegChanges = {
  mode?: TransportMode
  notes?: string | null
  departure_at?: string | null
  arrival_at?: string | null
}

/** Updates only the given columns. Throws a conflict error if the row changed or vanished. */
export async function updateStop(stop: Pick<Stop, 'id' | 'version'>, changes: StopChanges): Promise<void> {
  const { data, error } = await supabase
    .from('stops')
    .update(changes)
    .eq('id', stop.id)
    .eq('version', stop.version)
    .select('id')
  if (error) failWith(error)
  if (!data || data.length === 0) {
    throw new TripServiceError(
      'This stop was changed by someone else while you were editing it. The latest version has been loaded — please redo your change.',
      true,
    )
  }
}

export async function updateLeg(leg: Pick<Leg, 'id' | 'version'>, changes: LegChanges): Promise<void> {
  const { data, error } = await supabase
    .from('legs')
    .update(changes)
    .eq('id', leg.id)
    .eq('version', leg.version)
    .select('id')
  if (error) failWith(error)
  if (!data || data.length === 0) {
    throw new TripServiceError(
      'This connection was changed by someone else while you were editing it. The latest version has been loaded — please redo your change.',
      true,
    )
  }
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
