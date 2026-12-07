import {
  ArrowLeftRight,
  Bed,
  BedDouble,
  Bike,
  Binoculars,
  Bus,
  BusFront,
  Camera,
  CarTaxiFront,
  CircleHelp,
  Coffee,
  Drama,
  Footprints,
  Fuel,
  Hotel,
  Landmark,
  LogIn,
  LogOut,
  MapPin,
  MapPinned,
  Mountain,
  Palmtree,
  Plane,
  ShoppingBag,
  Sofa,
  Sparkles,
  TentTree,
  TrainFront,
  TramFront,
  Trees,
  Utensils,
  type LucideIcon,
} from 'lucide-react'
import type { StopType, TransportMode } from '@/domain/route'

const MODE_ICONS: Record<TransportMode, LucideIcon> = {
  car: CarTaxiFront,
  bus: BusFront,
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

/** The vehicle glyph drawn inside the canvas SVG (the moving marker on a selected connection). */
export function VehicleGlyph({ mode, color }: { mode: TransportMode; color: string }) {
  const Icon = MODE_ICONS[mode]
  return <Icon x={-7} y={-7} width={14} height={14} color={color} strokeWidth={2.2} />
}

const SUBTYPE_ICONS: Record<string, LucideIcon> = {
  // transit
  railway: TrainFront,
  airport: Plane,
  metro: TramFront,
  bus: Bus,
  cab: CarTaxiFront,
  interchange: ArrowLeftRight,
  // accommodation
  hotel: Hotel,
  hostel: BedDouble,
  resort: Palmtree,
  homestay: Bed,
  camp: TentTree,
  checkin: LogIn,
  checkout: LogOut,
  // activity
  tea: Coffee,
  food: Utensils,
  sightseeing: Binoculars,
  adventure: Mountain,
  shopping: ShoppingBag,
  religious: Landmark,
  rest: Sofa,
  fuel: Fuel,
  photo: Camera,
  entertainment: Drama,
  nature: Trees,
  custom: Sparkles,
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

export function GroupIcon({ className = 'size-5' }: { className?: string }) {
  return <MapPinned className={className} aria-hidden="true" />
}
