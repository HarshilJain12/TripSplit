import type { TripStatus } from '@/types/database'

export const STATUS_LABEL: Record<TripStatus, string> = {
  planning: 'Planning',
  ongoing: 'Ongoing',
  completed: 'Completed',
}

type RouteFields = { origin_label: string; destination_label: string; return_label: string | null }

/** Where the trip ends. NULL return_label means "back to the starting location". */
export function returnDestination(t: Pick<RouteFields, 'origin_label' | 'return_label'>): string {
  return t.return_label ?? t.origin_label
}

/**
 * The three chapters every trip has. Derived from the persisted trip row only —
 * this is NOT a route data model and creates no stops (the real, single ordered
 * itinerary arrives with the route schema).
 */
export function journeySections(t: RouteFields) {
  const back = returnDestination(t)
  return [
    {
      key: 'departure' as const,
      chapter: 'Chapter I',
      title: 'Departure',
      blurb: 'The journey out',
      from: t.origin_label,
      to: t.destination_label,
    },
    {
      key: 'exploration' as const,
      chapter: 'Chapter II',
      title: 'Exploration',
      blurb: 'The main part of the trip',
      from: t.destination_label,
      to: t.destination_label,
    },
    {
      key: 'return' as const,
      chapter: 'Chapter III',
      title: 'Return',
      blurb: 'The way back',
      from: t.destination_label,
      to: back,
    },
  ]
}

export type JourneySection = ReturnType<typeof journeySections>[number]
