import { useEffect, useId, useLayoutEffect, useRef, useState, type KeyboardEvent as ReactKeyboardEvent } from 'react'
import { createPortal } from 'react-dom'
import { ArrowLeft, ArrowRight, Compass, X } from 'lucide-react'
import { buttonClass } from '@/ui/buttonStyles'
import { FIT_CANVAS_EVENT, FOCUS_CANVAS_EVENT, resolveStep, type CanvasFocus, type ResolvedStep, type TourStep } from './tourSteps'

type Rect = { x: number; y: number; w: number; h: number }

const PAD = 6
const GAP = 12
const MARGIN = 12

type Found = Rect & { clipped: boolean; dist: number; el: Element }

/** The element plus any parts drawn outside its box (marked data-tour-part), e.g. a chapter title. */
function fullRect(el: Element) {
  const r = el.getBoundingClientRect()
  let { left, top, right, bottom } = r
  for (const part of el.querySelectorAll('[data-tour-part]')) {
    const p = part.getBoundingClientRect()
    left = Math.min(left, p.left)
    top = Math.min(top, p.top)
    right = Math.max(right, p.right)
    bottom = Math.max(bottom, p.bottom)
  }
  return { left, top, right, bottom }
}

function visibleRect(el: Element): Found | null {
  const r = fullRect(el)
  let x1 = Math.max(r.left, 0)
  let y1 = Math.max(r.top, 0)
  let x2 = Math.min(r.right, window.innerWidth)
  let y2 = Math.min(r.bottom, window.innerHeight)
  let cx = window.innerWidth / 2
  let cy = window.innerHeight / 2
  // Canvas content is clipped by the canvas frame: only the part inside it is visible.
  const frame = el.closest('.react-flow')
  if (frame && frame !== el) {
    const f = frame.getBoundingClientRect()
    x1 = Math.max(x1, f.left)
    y1 = Math.max(y1, f.top)
    x2 = Math.min(x2, f.right)
    y2 = Math.min(y2, f.bottom)
    cx = (f.left + f.right) / 2
    cy = (f.top + f.bottom) / 2
  }
  if (x2 - x1 < 4 || y2 - y1 < 4) return null
  const clipped = x1 > r.left + 1 || y1 > r.top + 1 || x2 < r.right - 1 || y2 < r.bottom - 1
  return { x: x1, y: y1, w: x2 - x1, h: y2 - y1, clipped, dist: Math.hypot((x1 + x2) / 2 - cx, (y1 + y2) / 2 - cy), el }
}

/** Every visible match for `id*`; otherwise the single best one: whole on screen, nearest the middle. */
function matches(target: string): Found[] {
  const all = target.endsWith('*')
  const id = all ? target.slice(0, -1) : target
  const found: Found[] = []
  for (const el of document.querySelectorAll(`[data-tour="${CSS.escape(id)}"]`)) {
    const r = visibleRect(el)
    if (r) found.push(r)
  }
  if (all) return found
  found.sort((a, b) => Number(a.clipped) - Number(b.clipped) || a.dist - b.dist)
  return found.slice(0, 1)
}

const isAvailable = (target: string) => matches(target).length > 0

/** Ask the canvas to centre (and size) a canvas target. Returns false for targets outside the canvas. */
function focusOnCanvas(target: string): boolean {
  const hit = matches(target)[0]
  const frame = hit?.el.closest('.react-flow')
  if (!hit || !frame) return false
  const r = fullRect(hit.el)
  const f = frame.getBoundingClientRect()
  const detail: CanvasFocus = { x: (r.left + r.right) / 2, y: (r.top + r.bottom) / 2, w: r.right - r.left, h: r.bottom - r.top, frameW: f.width, frameH: f.height }
  window.dispatchEvent(new CustomEvent(FOCUS_CANVAS_EVENT, { detail }))
  return true
}

function measure(targets: readonly string[]): Rect[] {
  const vw = window.innerWidth
  const vh = window.innerHeight
  return targets.flatMap(matches).map((r) => {
    const x = Math.max(2, Math.round(r.x - PAD))
    const y = Math.max(2, Math.round(r.y - PAD))
    return { x, y, w: Math.min(vw - 2, Math.round(r.x + r.w + PAD)) - x, h: Math.min(vh - 2, Math.round(r.y + r.h + PAD)) - y }
  })
}

/** Beside the highlighted area if there is room (below, above, right, left), else at the bottom. */
function placeCard(holes: Rect[], card: { w: number; h: number }, vw: number, vh: number) {
  const clampX = (x: number) => Math.min(Math.max(x, MARGIN), Math.max(MARGIN, vw - card.w - MARGIN))
  const clampY = (y: number) => Math.min(Math.max(y, MARGIN), Math.max(MARGIN, vh - card.h - MARGIN))
  if (holes.length === 0) return { left: clampX((vw - card.w) / 2), top: clampY((vh - card.h) / 2) }
  const u = holes.reduce((a, r) => {
    const x = Math.min(a.x, r.x)
    const y = Math.min(a.y, r.y)
    return { x, y, w: Math.max(a.x + a.w, r.x + r.w) - x, h: Math.max(a.y + a.h, r.y + r.h) - y }
  })
  // Anchor horizontally on the first (main) target, not the union of far-apart extras.
  const main = holes[0]!
  const cx = main.x + main.w / 2
  if (u.y + u.h + GAP + card.h <= vh - MARGIN) return { left: clampX(cx - card.w / 2), top: u.y + u.h + GAP }
  if (u.y - GAP - card.h >= MARGIN) return { left: clampX(cx - card.w / 2), top: u.y - GAP - card.h }
  const cy = main.y + main.h / 2
  if (u.x + u.w + GAP + card.w <= vw - MARGIN) return { left: u.x + u.w + GAP, top: clampY(cy - card.h / 2) }
  if (u.x - GAP - card.w >= MARGIN) return { left: u.x - GAP - card.w, top: clampY(cy - card.h / 2) }
  // Extras far apart (e.g. a bottom tab and a header button on a phone): sit beside the main one.
  if (holes.length > 1) {
    if (main.y + main.h + GAP + card.h <= vh - MARGIN) return { left: clampX(cx - card.w / 2), top: main.y + main.h + GAP }
    if (main.y - GAP - card.h >= MARGIN) return { left: clampX(cx - card.w / 2), top: main.y - GAP - card.h }
  }
  // No free side: keep to the opposite half of the screen from the main target.
  return { left: clampX((vw - card.w) / 2), top: cy > vh / 2 ? MARGIN : clampY(vh - card.h - MARGIN) }
}

type Props = {
  step: TourStep
  index: number
  total: number
  /** The step's view is on screen (the provider navigates there first). */
  ready: boolean
  /** The step needed a view change: give the destination time to render before falling back. */
  settleMs: number
  onNext: () => void
  onBack: () => void
  onClose: () => void
}

/**
 * Spotlight tour overlay. Dims the screen through an SVG mask with a cut-out around each
 * target, and shows a paper note beside it. The overlay takes every pointer event, so
 * nothing in the trip can be changed while the tour is open; keyboard focus stays in the
 * note (Tab cycles, Esc closes, ← / → step).
 */
export function GuidedTour({ step, index, total, ready, settleMs, onNext, onBack, onClose }: Props) {
  const [resolved, setResolved] = useState<(ResolvedStep & { id: string }) | null>(null)
  const [holes, setHoles] = useState<Rect[]>([])
  const [viewport, setViewport] = useState({ w: window.innerWidth, h: window.innerHeight })
  const [cardSize, setCardSize] = useState({ w: 360, h: 230 })
  const cardRef = useRef<HTMLDivElement>(null)
  const titleId = useId()
  const bodyId = useId()
  const maskId = useId()
  const current = resolved && resolved.id === step.id ? resolved : null
  const last = index === total - 1

  // Resolve the step once its view is showing; wait (bounded) for the preferred target.
  useEffect(() => {
    if (!ready) return
    let timer = 0
    const startedAt = performance.now()
    // Steps about the whole journey first frame it (a view change only: nothing is saved).
    const settle = window.matchMedia('(prefers-reduced-motion: reduce)').matches ? 120 : 480
    const minWait = step.fitCanvas ? settle : 0
    if (step.fitCanvas) window.dispatchEvent(new CustomEvent(FIT_CANVAS_EVENT))
    const tick = () => {
      const first = step.variants[0]?.targets[0]
      if (performance.now() - startedAt < minWait) {
        timer = window.setTimeout(tick, 80)
        return
      }
      if (!first || isAvailable(first) || performance.now() - startedAt > settleMs) {
        const res = { id: step.id, ...resolveStep(step, isAvailable) }
        const main = res.targets[0]
        // Small canvas items are brought to the middle at a readable size first (view only).
        if (step.focusCanvas && main && focusOnCanvas(main)) timer = window.setTimeout(() => setResolved(res), settle)
        else setResolved(res)
        return
      }
      timer = window.setTimeout(tick, 80)
    }
    timer = window.setTimeout(tick, 60)
    return () => window.clearTimeout(timer)
  }, [step, ready, settleMs])

  // Follow the targets every frame (the canvas can pan, zoom and animate under the overlay).
  useEffect(() => {
    if (!current) return
    let raf = 0
    let prev = ''
    const loop = () => {
      const next = measure(current.targets)
      const key = JSON.stringify(next)
      if (key !== prev) {
        prev = key
        setHoles(next)
      }
      raf = requestAnimationFrame(loop)
    }
    loop()
    return () => cancelAnimationFrame(raf)
  }, [current])

  useEffect(() => {
    const onResize = () => setViewport({ w: window.innerWidth, h: window.innerHeight })
    window.addEventListener('resize', onResize)
    return () => window.removeEventListener('resize', onResize)
  }, [])

  // The note's real size decides where it fits beside the highlight.
  const hasCard = current !== null
  useLayoutEffect(() => {
    const el = cardRef.current
    if (!el) return
    const update = () => setCardSize((s) => (s.w === el.offsetWidth && s.h === el.offsetHeight ? s : { w: el.offsetWidth, h: el.offsetHeight }))
    update()
    const ro = new ResizeObserver(update)
    ro.observe(el)
    return () => ro.disconnect()
  }, [hasCard])

  // Move focus into the note on every step, and give it back when the tour closes.
  useEffect(() => {
    if (current) cardRef.current?.focus({ preventScroll: true })
  }, [current])
  useEffect(() => {
    const before = document.activeElement instanceof HTMLElement ? document.activeElement : null
    return () => {
      if (before?.isConnected) before.focus({ preventScroll: true })
      else document.querySelector<HTMLElement>('[data-tour="help"]')?.focus({ preventScroll: true })
    }
  }, [])

  // Esc closes from anywhere while the tour is open.
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        e.preventDefault()
        e.stopPropagation()
        onClose()
      }
    }
    window.addEventListener('keydown', onKey, true)
    return () => window.removeEventListener('keydown', onKey, true)
  }, [onClose])

  const onCardKey = (e: ReactKeyboardEvent<HTMLDivElement>) => {
    if (e.key === 'ArrowRight') {
      e.preventDefault()
      onNext()
    } else if (e.key === 'ArrowLeft' && index > 0) {
      e.preventDefault()
      onBack()
    } else if (e.key === 'Tab') {
      const items = [...(cardRef.current?.querySelectorAll<HTMLElement>('button:not([disabled])') ?? [])]
      const first = items[0]
      const lastItem = items[items.length - 1]
      if (!first || !lastItem) return
      if (e.shiftKey && (document.activeElement === first || document.activeElement === cardRef.current)) {
        e.preventDefault()
        lastItem.focus()
      } else if (!e.shiftKey && document.activeElement === lastItem) {
        e.preventDefault()
        first.focus()
      }
    }
  }

  const shownHoles = current ? holes : []
  const pos = placeCard(shownHoles, cardSize, viewport.w, viewport.h)

  return createPortal(
    <div className="fixed inset-0 z-[1000]" data-testid="guided-tour">
      {/* Dim layer with a cut-out per target; it also blocks clicks on the app underneath. */}
      <svg className="absolute inset-0 size-full" aria-hidden="true" onClick={(e) => e.stopPropagation()}>
        <defs>
          <mask id={maskId}>
            <rect width="100%" height="100%" fill="white" />
            {shownHoles.map((r, i) => (
              <rect key={i} x={r.x} y={r.y} width={r.w} height={r.h} rx="8" fill="black" />
            ))}
          </mask>
        </defs>
        <rect width="100%" height="100%" fill="rgb(38 26 14 / 0.58)" mask={`url(#${maskId})`} />
        {shownHoles.map((r, i) => (
          <g key={i}>
            <rect x={r.x} y={r.y} width={r.w} height={r.h} rx="8" fill="none" stroke="#fff8e6" strokeOpacity="0.85" strokeWidth="4" />
            <rect x={r.x} y={r.y} width={r.w} height={r.h} rx="8" fill="none" stroke="#e5aa32" strokeWidth="2.5" />
          </g>
        ))}
      </svg>

      {current && (
        <div
          ref={cardRef}
          role="dialog"
          aria-modal="true"
          aria-labelledby={titleId}
          aria-describedby={bodyId}
          tabIndex={-1}
          onKeyDown={onCardKey}
          className="journal-sheet absolute w-[min(22.5rem,calc(100vw-1.5rem))] rounded-md p-4 text-ink outline-none motion-safe:transition-[left,top] motion-safe:duration-200"
          style={{ left: pos.left, top: pos.top }}
        >
          <div className="flex items-center gap-2">
            <span className="inline-flex size-7 shrink-0 items-center justify-center rounded-full border border-mustard-deep/40 bg-mustard/20 text-mustard-deep" aria-hidden="true">
              <Compass className="size-4" />
            </span>
            <p className="typewriter flex-1 text-xs uppercase tracking-wider text-terracotta-deep">
              Step {index + 1} of {total}
            </p>
            <button
              type="button"
              onClick={onClose}
              aria-label="Close the tour"
              className="-mr-2 -mt-1 inline-flex size-11 shrink-0 items-center justify-center rounded-md text-ink-muted hover:bg-forest/10 hover:text-forest"
            >
              <X className="size-5" aria-hidden="true" />
            </button>
          </div>
          <h2 id={titleId} className="mt-1 font-serif text-xl leading-tight">
            {step.title}
          </h2>
          <p id={bodyId} className="mt-2 text-sm leading-relaxed text-ink">
            {current.body}
          </p>
          <div className="mt-4 flex items-center gap-2">
            <button type="button" onClick={onClose} className="mr-auto min-h-11 rounded-md px-1 text-sm font-semibold text-ink-muted underline-offset-2 hover:text-forest hover:underline">
              Skip tour
            </button>
            <button type="button" onClick={onBack} disabled={index === 0} className={buttonClass('secondary', 'px-3')}>
              <ArrowLeft className="size-4" aria-hidden="true" /> Back
            </button>
            <button type="button" onClick={onNext} className={buttonClass('primary', 'px-3')}>
              {last ? 'Finish' : 'Next'} {!last && <ArrowRight className="size-4" aria-hidden="true" />}
            </button>
          </div>
        </div>
      )}
    </div>,
    document.body,
  )
}
