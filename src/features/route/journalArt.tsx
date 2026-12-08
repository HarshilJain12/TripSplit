/**
 * Original illustration library for the V2 travel-journal canvas.
 *
 * Everything here is hand-written SVG drawn for TripSplit: generic scenes
 * (never a real landmark), side-view vehicle sketches and a compass rose.
 * Flat vintage-print fills, no gradients/filters, so dozens of them stay cheap.
 * Decorative only: every root is aria-hidden and ignores pointer events.
 */
import type { TransportMode } from '@/domain/route'
import type { Scene } from './journalScene'

const INK = '#4a3828'

type G = { ink?: string }

/* ---------------------------------------------------------------- scenes -- */
/* All scenes share a 172 × 112 frame (the Polaroid photo window). */

function Mountains() {
  return (
    <>
      <rect width="172" height="112" fill="#dfe3dc" />
      <circle cx="134" cy="28" r="10" fill="#efdca9" />
      <path d="M98 22q3-3 6 0q3-3 6 0M114 30q2-2 4 0q2-2 4 0" fill="none" stroke={INK} strokeWidth=".8" strokeOpacity=".6" />
      <path d="M0 70L22 46L36 58L58 28L80 56L98 42L118 62L142 36L172 60V112H0Z" fill="#a8b5b8" />
      <path d="M0 70L22 46L36 58L58 28L80 56L98 42L118 62L142 36L172 60" fill="none" stroke={INK} strokeOpacity=".45" strokeWidth=".9" />
      <path d="M51 37L58 28L65 37L61 35L58 39L55 35Z M135 45L142 36L149 45L145 43L142 46L139 43Z" fill="#f6f1e6" />
      <path d="M0 86L30 62L54 80L84 56L116 82L146 66L172 80V112H0Z" fill="#7f8d7a" />
      <path d="M0 86L30 62L54 80L84 56L116 82L146 66L172 80" fill="none" stroke={INK} strokeOpacity=".4" strokeWidth=".8" />
      <path d="M0 98Q60 86 172 98V112H0Z" fill="#6d7657" />
      <path d="M16 100l5-12 5 12ZM26 102l5-14 5 14ZM144 99l4-10 4 10ZM152 101l5-13 5 13Z" fill="#4f5740" />
    </>
  )
}

function Urban() {
  return (
    <>
      <rect width="172" height="112" fill="#e8dcc4" />
      <circle cx="40" cy="30" r="12" fill="#efd9a0" opacity=".8" />
      <g fill="#bcb5a4">
        <rect x="6" y="48" width="18" height="50" />
        <rect x="28" y="38" width="14" height="60" />
        <path d="M46 60h26v38H46z M50 60a9 9 0 0 1 18 0z" />
        <rect x="76" y="30" width="12" height="68" />
        <rect x="92" y="52" width="22" height="46" />
        <rect x="118" y="42" width="16" height="56" />
        <rect x="138" y="56" width="28" height="42" />
      </g>
      <path d="M81 30v-8M80 22h3" stroke={INK} strokeOpacity=".5" strokeWidth=".8" />
      <g fill="#8a7f6c">
        <rect x="0" y="70" width="30" height="30" />
        <path d="M34 66h24v34H34z M34 66l12-10 12 10z" />
        <rect x="62" y="74" width="20" height="26" />
        <rect x="86" y="64" width="26" height="36" />
        <rect x="116" y="72" width="20" height="28" />
        <path d="M140 68h32v32h-32z M140 68l16-8 16 8z" />
      </g>
      <g fill="#f1e2bd">
        {[6, 14, 22].map((x) => [76, 84].map((y) => <rect key={`a${x}${y}`} x={x} y={y} width="3" height="4" />))}
        {[40, 48].map((x) => [72, 80, 88].map((y) => <rect key={`b${x}${y}`} x={x} y={y} width="3" height="4" />))}
        {[92, 100].map((x) => [70, 78, 86].map((y) => <rect key={`c${x}${y}`} x={x} y={y} width="4" height="4" />))}
        {[146, 156].map((x) => [74, 82].map((y) => <rect key={`d${x}${y}`} x={x} y={y} width="4" height="5" />))}
      </g>
      <rect x="0" y="100" width="172" height="12" fill="#6b5640" />
      <path d="M0 106h172" stroke="#e8dcc4" strokeDasharray="7 6" strokeWidth="1.2" />
    </>
  )
}

function Coastal() {
  return (
    <>
      <rect width="172" height="112" fill="#e1e6e2" />
      <circle cx="118" cy="56" r="13" fill="#efd8a0" />
      <rect x="0" y="60" width="172" height="52" fill="#8ea4ac" />
      <path d="M104 66h28M108 72h20M112 78h12" stroke="#efd8a0" strokeWidth="1.2" strokeOpacity=".8" />
      <path d="M0 60c14-16 30-24 52-20 10 2 16 12 22 20Z" fill="#8c8a6c" />
      <path d="M0 60c14-16 30-24 52-20" fill="none" stroke={INK} strokeOpacity=".45" strokeWidth=".8" />
      <g fill="none" stroke="#f5f0e4" strokeWidth="1.1" strokeLinecap="round">
        <path d="M14 74q5-3 10 0t10 0M60 84q5-3 10 0t10 0M126 90q5-3 10 0t10 0M30 96q5-3 10 0t10 0" />
      </g>
      <path d="M62 74h22l-4 5H66Z" fill="#79563c" />
      <path d="M73 73V52l10 20Z" fill="#f6efe1" stroke={INK} strokeOpacity=".5" strokeWidth=".7" />
      <path d="M72 73V56l-7 16Z" fill="#e8dcc0" />
      <path d="M118 112c10-14 30-20 54-20v20Z" fill="#e4cf9f" />
      <path d="M152 96c-2-12 0-22 4-30" fill="none" stroke="#6b5640" strokeWidth="2" />
      <path d="M156 66c-8-2-14 2-16 6M156 66c6-6 14-6 16-2M156 66c-2-6-8-10-14-8M156 66c4 2 8 8 8 12" fill="none" stroke="#6d7657" strokeWidth="2.2" strokeLinecap="round" />
    </>
  )
}

function Rural() {
  return (
    <>
      <rect width="172" height="112" fill="#ebe1c9" />
      <circle cx="140" cy="26" r="10" fill="#efd8a0" />
      <path d="M0 66q40-20 86-6t86-4V112H0Z" fill="#a9ae88" />
      <path d="M0 80q50-14 100-2t72-2V112H0Z" fill="#8e9670" />
      <g stroke="#6d7657" strokeOpacity=".7" strokeWidth=".8" fill="none">
        <path d="M0 92q60-10 172 0M0 98q60-10 172 0M0 104q60-10 172 0" />
      </g>
      <rect x="40" y="52" width="24" height="16" fill="#c8a585" />
      <path d="M37 53l15-12 15 12Z" fill="#a45c43" />
      <rect x="49" y="59" width="6" height="9" fill="#79563c" />
      <path d="M100 66v-14" stroke="#6b5640" strokeWidth="2" />
      <circle cx="100" cy="48" r="9" fill="#6d7657" />
      <path d="M112 84h60M118 80v8M130 80v8M142 80v8M154 80v8M166 80v8" stroke="#79563c" strokeWidth="1.1" />
    </>
  )
}

function Forest() {
  const pine = (x: number, y: number, s: number, fill: string) => (
    <path key={`${x}-${y}`} d={`M${x} ${y}l${5 * s} ${-14 * s}l${5 * s} ${14 * s}Z M${x + 2 * s} ${y - 7 * s}l${3 * s} ${-10 * s}l${3 * s} ${10 * s}Z`} fill={fill} />
  )
  return (
    <>
      <rect width="172" height="112" fill="#dde2d6" />
      <path d="M0 62q40-10 86-2t86-6V112H0Z" fill="#b9c2b2" />
      {[8, 26, 44, 62, 82, 104, 124, 146, 160].map((x, i) => pine(x, 66 + (i % 2) * 4, 1.4, '#8d9a85'))}
      <path d="M0 82q40-8 86 0t86-4V112H0Z" fill="#8f9b7f" />
      {[0, 18, 34, 108, 126, 144, 160].map((x, i) => pine(x, 90 + (i % 2) * 3, 2, '#5d6b50'))}
      <path d="M72 112c6-14 10-22 22-30" fill="none" stroke="#e4d3ad" strokeWidth="7" strokeLinecap="round" />
      {[46, 60, 132].map((x, i) => pine(x, 110, 2.6 - i * 0.2, '#4f5740'))}
    </>
  )
}

function Heritage() {
  return (
    <>
      <rect width="172" height="112" fill="#ecdcbf" />
      <circle cx="30" cy="24" r="10" fill="#efd8a0" />
      <path d="M8 98V52h10v-6h6v6h10V40h-4v-6h4v4h6v-4h6v4h4v-4h4v6h-4v12h10v-6h6v6h10V52h10v46Z" fill="#c49e74" />
      <path d="M100 98V60h8v-5h5v5h8v-5h5v5h8v-5h5v5h8v-5h5v5h8v38Z" fill="#b38d66" />
      <g fill="#7a5a3f">
        <path d="M18 98V80a7 7 0 0 1 14 0v18Z M40 98V76a8 8 0 0 1 16 0v22Z M64 98V80a7 7 0 0 1 14 0v18Z" />
        <path d="M110 98V82a6 6 0 0 1 12 0v16Z M132 98V82a6 6 0 0 1 12 0v16Z M154 98V82a6 6 0 0 1 12 0v16Z" />
        <rect x="44" y="50" width="3" height="8" />
        <rect x="52" y="50" width="3" height="8" />
      </g>
      <path d="M8 98V52M84 98V52M100 98V60" stroke={INK} strokeOpacity=".35" strokeWidth=".8" />
      <rect x="0" y="98" width="172" height="14" fill="#c9b48a" />
      <path d="M0 104h172" stroke="#a8916a" strokeWidth=".8" strokeDasharray="10 4" />
    </>
  )
}

function Journey() {
  return (
    <>
      <rect width="172" height="112" fill="#e9e0c8" />
      <circle cx="126" cy="40" r="12" fill="#efd8a0" />
      <path d="M0 64q46-14 92-4t80-6V112H0Z" fill="#b1b394" />
      <path d="M0 76q50-10 100 0t72-2V112H0Z" fill="#949c7a" />
      <path d="M78 66h6l30 46H52Z" fill="#d6c39e" />
      <path d="M81 68v6M81 80v8M81 94v10" stroke="#f6efe1" strokeWidth="1.4" />
      <path d="M128 92V70" stroke="#6b5640" strokeWidth="2" />
      <path d="M118 70h20l4 4-4 4h-20Z" fill="#c49e74" stroke={INK} strokeOpacity=".5" strokeWidth=".7" />
      <path d="M22 52q3-3 6 0q3-3 6 0" fill="none" stroke={INK} strokeWidth=".8" strokeOpacity=".6" />
    </>
  )
}

const SCENES: Record<Scene, () => React.JSX.Element> = {
  mountains: Mountains,
  urban: Urban,
  coastal: Coastal,
  rural: Rural,
  forest: Forest,
  heritage: Heritage,
  journey: Journey,
}

/** A scene "photograph" for a Polaroid. Fills its box (cropped like a print). */
export function SceneArt({ scene, className }: { scene: Scene; className?: string }) {
  const Art = SCENES[scene]
  return (
    <svg viewBox="0 0 172 112" preserveAspectRatio="xMidYMid slice" className={className} aria-hidden="true" focusable="false" style={{ pointerEvents: 'none' }}>
      <Art />
      {/* Print border: faded edge and corner wear. */}
      <rect x=".5" y=".5" width="171" height="111" fill="none" stroke="#fff8ea" strokeOpacity=".35" />
    </svg>
  )
}

/* -------------------------------------------------------------- vehicles -- */
/* Side-view sketches in a 44 × 26 box, ink on paper. */

function Train({ ink = INK }: G) {
  return (
    <g fill="none" stroke={ink} strokeWidth="1.3" strokeLinejoin="round" strokeLinecap="round">
      <path d="M4 19V10h8V6h4v4h12l6 4v5Z" fill="#a8b5b8" />
      <path d="M28 10V5h8v9" fill="#8a7f6c" />
      <path d="M30 7h4v4h-4z" fill="#f1e2bd" />
      <path d="M7 6h3" />
      <circle cx="9" cy="20" r="2.6" fill="#fbf5e7" />
      <circle cx="18" cy="20" r="2.6" fill="#fbf5e7" />
      <circle cx="29" cy="20" r="2.6" fill="#fbf5e7" />
      <path d="M1 23.5h42" strokeWidth="1" />
      <path d="M4 3c2-2 5-2 7 0" strokeOpacity=".5" />
    </g>
  )
}

function Car({ ink = INK }: G) {
  return (
    <g fill="none" stroke={ink} strokeWidth="1.3" strokeLinejoin="round" strokeLinecap="round">
      <path d="M4 18v-5l5-1 5-6h13l6 6 6 1v5Z" fill="#c49e74" />
      <path d="M15 7.5h5v4.5h-8.5ZM22 7.5h4l4 4.5h-8Z" fill="#f1e2bd" />
      <circle cx="12" cy="18.5" r="3" fill="#fbf5e7" />
      <circle cx="32" cy="18.5" r="3" fill="#fbf5e7" />
      <path d="M2 23h40" strokeDasharray="3 3" strokeWidth=".9" strokeOpacity=".6" />
    </g>
  )
}

function Bus({ ink = INK }: G) {
  return (
    <g fill="none" stroke={ink} strokeWidth="1.3" strokeLinejoin="round" strokeLinecap="round">
      <path d="M3 18V6c0-1 1-2 2-2h31c2 0 5 4 5 8v6Z" fill="#6d8295" />
      <path d="M6 7h6v5H6zM14 7h6v5h-6zM22 7h6v5h-6zM30 7h5l3 5h-8z" fill="#f1e2bd" />
      <path d="M3 14h38" strokeOpacity=".5" />
      <circle cx="11" cy="19" r="2.8" fill="#fbf5e7" />
      <circle cx="33" cy="19" r="2.8" fill="#fbf5e7" />
      <path d="M2 23.5h40" strokeDasharray="3 3" strokeWidth=".9" strokeOpacity=".6" />
    </g>
  )
}

function Scooter({ ink = INK }: G) {
  return (
    <g fill="none" stroke={ink} strokeWidth="1.3" strokeLinejoin="round" strokeLinecap="round">
      <path d="M12 17h14l3-6h-8c-4 0-8 2-9 6Z" fill="#b96f50" />
      <path d="M29 11l3-7h3M32 4h-2" />
      <path d="M31 6l4 11" />
      <path d="M14 11h7" strokeWidth="2.2" />
      <circle cx="11" cy="19" r="3.2" fill="#fbf5e7" />
      <circle cx="35" cy="19" r="3.2" fill="#fbf5e7" />
      <path d="M2 23.5h40" strokeDasharray="3 3" strokeWidth=".9" strokeOpacity=".6" />
    </g>
  )
}

function Plane({ ink = INK }: G) {
  return (
    <g fill="none" stroke={ink} strokeWidth="1.3" strokeLinejoin="round" strokeLinecap="round">
      <path d="M5 14c0-2 2-3 4-3h22l7 2c1 .4 1 1.6 0 2l-7 2H9c-2 0-4-1-4-3Z" fill="#e6e3d6" />
      <path d="M17 11l6-8h3l-2 8M17 17l6 6h3l-2-6M6 11l-2-5h3l4 5" fill="#c4a15a" />
      <path d="M31 12.5h3" />
      <path d="M38.5 10v8" strokeWidth="1" />
      <path d="M12 13.5h2M16 13.5h2M20 13.5h2" strokeOpacity=".6" />
    </g>
  )
}

function Metro({ ink = INK }: G) {
  return (
    <g fill="none" stroke={ink} strokeWidth="1.3" strokeLinejoin="round" strokeLinecap="round">
      <path d="M16 6l4-4h4M20 2l4 4" strokeWidth="1" />
      <path d="M4 19V8c0-1 1-2 2-2h28c3 0 6 5 6 9v4Z" fill="#c4a15a" />
      <path d="M7 9h6v5H7zM15 9h6v5h-6zM23 9h6v5h-6zM31 9h3l3 5h-6z" fill="#f6efe1" />
      <circle cx="11" cy="20.5" r="2.2" fill="#fbf5e7" />
      <circle cx="31" cy="20.5" r="2.2" fill="#fbf5e7" />
      <path d="M1 23.5h42" strokeWidth="1" />
    </g>
  )
}

function Footprints({ ink = INK }: G) {
  return (
    <g fill={ink} fillOpacity=".85">
      <ellipse cx="11" cy="16" rx="3.2" ry="5" transform="rotate(-12 11 16)" />
      <circle cx="9" cy="9.2" r="1" /><circle cx="11.2" cy="8.6" r="1" /><circle cx="13.3" cy="9" r="0.9" />
      <ellipse cx="29" cy="11" rx="3.2" ry="5" transform="rotate(14 29 11)" />
      <circle cx="28.5" cy="4.3" r="1" /><circle cx="30.8" cy="4.6" r="1" /><circle cx="32.6" cy="5.6" r="0.9" />
    </g>
  )
}

function Undecided({ ink = INK }: G) {
  return (
    <g fill="none" stroke={ink} strokeWidth="1.2" strokeLinecap="round">
      <circle cx="22" cy="13" r="9" strokeDasharray="2.5 2.5" />
      <path d="M19 10.5c0-2 1.5-3 3-3s3 1 3 2.8c0 2.2-3 2.2-3 4.4" />
      <circle cx="22" cy="17.6" r=".4" strokeWidth="1.6" />
    </g>
  )
}

const VEHICLES: Record<TransportMode, (p: G) => React.JSX.Element> = {
  train: Train,
  car: Car,
  bus: Bus,
  bike: Scooter,
  flight: Plane,
  metro: Metro,
  walk: Footprints,
  unspecified: Undecided,
}

/** Vehicle sketch as an inline SVG (for HTML labels). */
export function VehicleArt({ mode, className = 'h-[22px] w-[37px]' }: { mode: TransportMode; className?: string }) {
  const Art = VEHICLES[mode]
  return (
    <svg viewBox="0 0 44 26" className={className} aria-hidden="true" focusable="false">
      <Art />
    </svg>
  )
}

/** Vehicle sketch as an SVG group centred on (0, 0) — for the moving marker inside the edge layer. */
export function VehicleGlyphArt({ mode }: { mode: TransportMode }) {
  const Art = VEHICLES[mode]
  return (
    <g transform="translate(-22 -13)">
      <rect x="-3" y="-3" width="50" height="32" rx="3" fill="#fbf5e7" stroke={INK} strokeOpacity=".4" />
      <Art />
    </g>
  )
}

/* ---------------------------------------------------------- compass rose -- */
export function CompassRose({ size = 150 }: { size?: number }) {
  return (
    <svg width={size} height={size} viewBox="-60 -60 120 120" aria-hidden="true" focusable="false" style={{ pointerEvents: 'none' }}>
      <g fill="none" stroke="#79563c" strokeOpacity=".55">
        <circle r="44" strokeWidth=".8" />
        <circle r="40" strokeWidth=".5" strokeDasharray="1 3" />
        <circle r="10" strokeWidth=".8" />
      </g>
      <g stroke="#79563c" strokeOpacity=".55" strokeWidth=".7">
        <path d="M-31 -31L31 31M31 -31L-31 31" />
      </g>
      <path d="M0 -52L6 -6L0 0L-6 -6Z" fill="#a45c43" fillOpacity=".75" />
      <path d="M0 52L6 6L0 0L-6 6Z" fill="#79563c" fillOpacity=".55" />
      <path d="M52 0L6 6L0 0L6 -6Z M-52 0L-6 6L0 0L-6 -6Z" fill="#45596a" fillOpacity=".5" />
      <path d="M0 -52L-6 -6L0 0Z M0 52L-6 6L0 0Z M52 0L6 -6L0 0Z M-52 0L-6 6L0 0Z" fill="#4a3828" fillOpacity=".25" />
      <text y="-54" textAnchor="middle" fontFamily="'Special Elite', monospace" fontSize="9" fill="#79563c" fillOpacity=".8">
        N
      </text>
    </svg>
  )
}
