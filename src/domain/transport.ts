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

export const STOP_TYPES: readonly { type: StopType; label: string; hint: string }[] = [
  { type: 'location_group', label: 'Place / city', hint: 'A city, town, village or region' },
  { type: 'transit', label: 'Transit', hint: 'Station, airport, bus stand, cab pickup' },
  { type: 'accommodation', label: 'Accommodation', hint: 'Hotel, hostel, homestay, campsite' },
  { type: 'activity', label: 'Activity / stop', hint: 'Sightseeing, food, shopping, a break' },
]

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
    { value: 'cab', label: 'Cab pickup' },
  ],
  accommodation: [
    { value: 'hotel', label: 'Hotel' },
    { value: 'hostel', label: 'Hostel' },
    { value: 'homestay', label: 'Homestay' },
    { value: 'camp', label: 'Campsite' },
  ],
  activity: [
    { value: 'sightseeing', label: 'Sightseeing' },
    { value: 'food', label: 'Food / restaurant' },
    { value: 'shopping', label: 'Shopping' },
    { value: 'adventure', label: 'Adventure' },
    { value: 'religious', label: 'Religious visit' },
    { value: 'rest', label: 'Rest / fuel stop' },
  ],
}

export const SECTION_LABEL = {
  departure: { chapter: 'Chapter 01', title: 'Departure' },
  exploration: { chapter: 'Chapter 02', title: 'Exploration' },
  return: { chapter: 'Chapter 03', title: 'Return' },
} as const
