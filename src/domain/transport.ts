import type { StopType, TransportMode } from './route'

export const TRANSPORT_MODES: readonly { mode: TransportMode; label: string }[] = [
  { mode: 'car', label: 'Car / Cab' },
  { mode: 'bus', label: 'Bus' },
  { mode: 'train', label: 'Train' },
  { mode: 'flight', label: 'Flight' },
  { mode: 'bike', label: 'Bike / Two-wheeler' },
  { mode: 'walk', label: 'Walking' },
  { mode: 'metro', label: 'Metro' },
  { mode: 'unspecified', label: 'Not decided yet' },
]

export function modeLabel(mode: TransportMode): string {
  return TRANSPORT_MODES.find((m) => m.mode === mode)?.label ?? 'Not decided yet'
}

/**
 * Physical stop categories. `location_group` is the legacy database value for a
 * plain PLACE (a city, campus or landmark used as the start, destination or
 * return point); the organisational Location Group container is a separate
 * thing (location_groups table). New stops pick one of the three physical
 * categories; "Place" is only shown for stops that already are one.
 */
export const STOP_TYPES: readonly { type: StopType; label: string; hint: string }[] = [
  { type: 'transit', label: 'Transit', hint: 'Station, airport, metro, bus stand, cab pickup, interchange' },
  { type: 'accommodation', label: 'Accommodation', hint: 'Hotel, hostel, homestay, resort, campsite, check-in or checkout' },
  { type: 'activity', label: 'Activity / stop', hint: 'Anything else: a tea break, a meal, sightseeing, shopping, a rest or fuel stop' },
  { type: 'location_group', label: 'Place', hint: 'A city, town, campus or landmark' },
]

/** Categories offered when creating a stop or changing an ordinary one. */
export const PHYSICAL_STOP_TYPES = STOP_TYPES.filter((t) => t.type !== 'location_group')

export function stopTypeLabel(type: StopType): string {
  return STOP_TYPES.find((t) => t.type === type)?.label ?? 'Stop'
}

/** Optional subtype suggestions. They change the icon only — no behaviour. */
export const SUBTYPES: Record<StopType, readonly { value: string; label: string }[]> = {
  location_group: [],
  transit: [
    { value: 'railway', label: 'Railway station' },
    { value: 'airport', label: 'Airport' },
    { value: 'metro', label: 'Metro station' },
    { value: 'bus', label: 'Bus stand' },
    { value: 'cab', label: 'Cab pickup point' },
    { value: 'interchange', label: 'Interchange' },
  ],
  accommodation: [
    { value: 'hotel', label: 'Hotel' },
    { value: 'hostel', label: 'Hostel' },
    { value: 'resort', label: 'Resort' },
    { value: 'homestay', label: 'Homestay' },
    { value: 'camp', label: 'Campsite' },
    { value: 'checkin', label: 'Check-in' },
    { value: 'checkout', label: 'Checkout' },
  ],
  activity: [
    { value: 'tea', label: 'Tea break' },
    { value: 'food', label: 'Food / restaurant' },
    { value: 'sightseeing', label: 'Sightseeing' },
    { value: 'adventure', label: 'Adventure activity' },
    { value: 'shopping', label: 'Shopping' },
    { value: 'religious', label: 'Religious visit' },
    { value: 'rest', label: 'Rest break' },
    { value: 'fuel', label: 'Fuel stop' },
    { value: 'photo', label: 'Photo stop' },
    { value: 'entertainment', label: 'Entertainment' },
    { value: 'nature', label: 'Nature' },
    { value: 'custom', label: 'Custom stop' },
  ],
}

export function subtypeLabel(type: StopType, subtype: string | null): string | null {
  if (!subtype) return null
  return SUBTYPES[type].find((s) => s.value === subtype)?.label ?? null
}

export const SECTION_LABEL = {
  departure: { chapter: 'Chapter I', title: 'Departure' },
  exploration: { chapter: 'Chapter II', title: 'Exploration' },
  return: { chapter: 'Chapter III', title: 'Return' },
} as const
