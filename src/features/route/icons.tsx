import {
  Bed,
  Bike,
  Bus,
  Camera,
  Car,
  CircleHelp,
  Compass,
  Footprints,
  Landmark,
  MapPin,
  Plane,
  ShoppingBag,
  TentTree,
  TrainFront,
  TramFront,
  Utensils,
  Fuel,
  Hotel,
  type LucideIcon,
} from 'lucide-react'
import type { StopType, TransportMode } from '@/domain/route'

const MODE_ICONS: Record<TransportMode, LucideIcon> = {
  car: Car,
  bus: Bus,
  train: TrainFront,
  flight: Plane,
  bike: Bike,
  walk: Footprints,
  metro: TramFront,
  unspecified: CircleHelp,
}

export function ModeIcon({ mode, className = 'size-4' }: { mode: TransportMode; className?: string }) {
  const Icon = MODE_ICONS[mode]
  return <Icon className={className} aria-hidden="true" />
}

const SUBTYPE_ICONS: Record<string, LucideIcon> = {
  railway: TrainFront,
  airport: Plane,
  metro: TramFront,
  bus: Bus,
  cab: Car,
  hotel: Hotel,
  hostel: Bed,
  homestay: Bed,
  camp: TentTree,
  sightseeing: Camera,
  food: Utensils,
  shopping: ShoppingBag,
  adventure: Compass,
  religious: Landmark,
  rest: Fuel,
}

const TYPE_ICONS: Record<StopType, LucideIcon> = {
  location_group: MapPin,
  transit: TrainFront,
  accommodation: Bed,
  activity: Camera,
}

/** Subtype (if set) decides the icon; otherwise the category does. Appearance only. */
export function StopIcon({
  type,
  subtype,
  className = 'size-5',
}: {
  type: StopType
  subtype: string | null
  className?: string
}) {
  const Icon = (subtype ? SUBTYPE_ICONS[subtype] : undefined) ?? TYPE_ICONS[type]
  return <Icon className={className} aria-hidden="true" />
}
