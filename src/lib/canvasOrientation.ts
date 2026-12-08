import { useSyncExternalStore } from 'react'

/**
 * How the journey canvas is laid out on THIS device: left to right (made for
 * computers) or top to bottom (made for phones). A display preference only —
 * stored in this browser, never in the database, and it never changes the
 * itinerary. `null` means the person has not chosen yet (we ask once).
 */
export type CanvasOrientation = 'horizontal' | 'vertical'

const KEY = 'tripsplit:canvas-layout:v1'
const EVENT = 'tripsplit:canvas-layout-change'
/** Fallback when storage is blocked: the choice lasts until the page reloads. */
let memory: CanvasOrientation | null = null

function read(): CanvasOrientation | null {
  try {
    const v = window.localStorage.getItem(KEY)
    return v === 'horizontal' || v === 'vertical' ? v : null
  } catch {
    return null
  }
}

export function setCanvasOrientation(value: CanvasOrientation): void {
  try {
    window.localStorage.setItem(KEY, value)
  } catch {
    memory = value
  }
  window.dispatchEvent(new Event(EVENT))
}

function subscribe(onChange: () => void): () => void {
  window.addEventListener(EVENT, onChange)
  window.addEventListener('storage', onChange)
  return () => {
    window.removeEventListener(EVENT, onChange)
    window.removeEventListener('storage', onChange)
  }
}

const snapshot = () => read() ?? memory

/** The stored choice right now (null if none), for event handlers. */
export function getChosenCanvasOrientation(): CanvasOrientation | null {
  return snapshot()
}

/** What we suggest for this screen: phones and narrow windows get the top-to-bottom layout. */
export function suggestedOrientation(): CanvasOrientation {
  if (typeof window === 'undefined' || !window.matchMedia) return 'horizontal'
  return window.matchMedia('(max-width: 767px)').matches ? 'vertical' : 'horizontal'
}

/** The chosen layout (or null if not chosen yet), kept in sync across components and tabs. */
export function useChosenCanvasOrientation(): CanvasOrientation | null {
  return useSyncExternalStore(subscribe, snapshot, () => null)
}

/**
 * Whether to ask "phone or computer?": only on phone-sized screens, and only until answered.
 * On a computer the left-to-right layout is used straight away (the toolbar can still switch).
 */
export function useLayoutQuestionPending(): boolean {
  return useChosenCanvasOrientation() === null && suggestedOrientation() === 'vertical'
}

/** The layout to draw: the person's choice, else the suggestion for this screen. */
export function useCanvasOrientation(): CanvasOrientation {
  return useChosenCanvasOrientation() ?? suggestedOrientation()
}
