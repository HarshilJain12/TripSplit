import { useViewportStore } from '@xyflow/react'
import worldMap from '@/assets/journal/world-map.svg'

const MAP_W = 4200
const MAP_H = 1657
/** On-screen map scale at canvas zoom 1 (map ≈ 1900 px wide). */
const BASE = 0.45
/** How strongly the map follows canvas zoom: 1 = in lock-step, 0 = fixed size. */
const FOLLOW = 0.4

/**
 * Decorative vintage world map behind the journey. It sits in the viewport portal (flow
 * coordinates), so it pans 1:1 with the cards, but it is counter-scaled so that zooming the
 * canvas only grows it gently (on-screen scale = BASE · zoom^FOLLOW). Only a zoom change
 * re-renders this component; panning costs nothing extra.
 */
export function WorldMapLayer({ cx, cy }: { cx: number; cy: number }) {
  const zoom = useViewportStore((s) => s.transform[2])
  const scale = (BASE * Math.pow(zoom, FOLLOW)) / zoom
  return (
    <img
      src={worldMap}
      alt=""
      aria-hidden="true"
      draggable={false}
      className="world-map-layer"
      width={MAP_W}
      height={MAP_H}
      style={{ left: cx, top: cy, transform: `scale(${scale}) translate(-50%, -50%)` }}
    />
  )
}
