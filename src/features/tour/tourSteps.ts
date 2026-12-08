/**
 * Guided tour content and the pure rules for choosing what each step highlights.
 *
 * Targets are the values of `data-tour="…"` attributes on real UI elements (never CSS
 * classes). A target ending in `*` highlights every visible match (e.g. all three chapters);
 * otherwise only the first visible match is used.
 *
 * Each step lists variants in order of preference. A variant applies when its FIRST target
 * is on screen; its other targets are extras, highlighted only if present. The last variant
 * has no targets: a centred note with an explanation that needs nothing on screen, so a new,
 * empty or read-only trip never breaks the tour.
 */
export type TourView = 'canvas' | 'timeline' | 'members' | 'expenses' | 'analysis'

export type TourVariant = { readonly targets: readonly string[]; readonly body: string }

export type TourStep = {
  readonly id: string
  readonly view: TourView
  readonly title: string
  readonly variants: readonly TourVariant[]
  /** Frame the whole journey on the canvas before highlighting (view only, never saved). */
  readonly fitCanvas?: boolean
  /** Centre the highlighted canvas item at a readable size first (view only, never saved). */
  readonly focusCanvas?: boolean
}

/** Window event (detail: CanvasFocus, screen pixels) asking the canvas to centre an item. */
export const FOCUS_CANVAS_EVENT = 'tripsplit:tour-focus-canvas'
export type CanvasFocus = { x: number; y: number; w: number; h: number; frameW: number; frameH: number }

/** Window event the canvas listens for to fit the whole journey into view. */
export const FIT_CANVAS_EVENT = 'tripsplit:tour-fit-canvas'

const TRAVEL =
  'Click a connection to choose how you travel: train, car, bus, flight, metro, bike or on foot. You can also record its timings, notes and journey expenses.'

export const TOUR_STEPS: readonly TourStep[] = [
  {
    id: 'chapters',
    view: 'canvas',
    title: 'Your travel journal',
    fitCanvas: true,
    variants: [
      {
        targets: ['region*'],
        body: 'Your journey is divided into three chapters: Departure, Exploration and Return. Together they tell your whole trip, from the first step out of the door to the road back home.',
      },
      {
        targets: ['chapters'],
        body: 'Your journey is divided into three chapters: Departure, Exploration and Return. Use these shortcuts to jump straight to any of them.',
      },
      {
        targets: [],
        body: 'Your journey is divided into three chapters: Departure, Exploration and Return. Together they tell your whole trip from beginning to end.',
      },
    ],
  },
  {
    id: 'navigate',
    view: 'canvas',
    title: 'Find your way around',
    variants: [
      {
        // Editors in the computer layout (Auto Arrange is only there).
        targets: ['auto-arrange', 'zoom-controls'],
        body: 'Drag the paper to pan; scroll, pinch or use these buttons to zoom. Drag cards to tidy the page. That never changes your itinerary order, and Auto Arrange puts everything back in place.',
      },
      {
        targets: ['zoom-controls', 'layout-switch'],
        body: 'Drag the paper to move around; scroll, pinch or use these buttons to zoom. The toolbar switches between the phone layout (top to bottom) and the computer layout (left to right).',
      },
      {
        targets: [],
        body: 'Drag the paper to pan; scroll or pinch to zoom. Dragging cards only tidies the page: it never changes your itinerary order.',
      },
    ],
  },
  {
    id: 'insert',
    view: 'canvas',
    title: 'Add and insert stops',
    focusCanvas: true,
    variants: [
      {
        targets: ['insert-stop', 'add-stop'],
        body: 'Click the plus between two stops to insert a destination, hotel, station or activity right there. Add stop puts a new one at the end of the journey.',
      },
      {
        targets: ['add-stop'],
        body: 'Use Add stop to put a destination, hotel, station or activity on your journey. Once there are two stops, a plus between them lets you insert more in between.',
      },
      {
        targets: [],
        body: 'Active members can add stops, or insert one between two stops with the plus on their connection, while the trip is open.',
      },
    ],
  },
  {
    id: 'groups',
    view: 'canvas',
    title: 'Location groups',
    focusCanvas: true,
    variants: [
      {
        targets: ['group'],
        body: 'A location group keeps the smaller stops of one city together. Open its page to reveal the hotels, markets, stations and activities inside, and close it again to keep the map tidy.',
      },
      {
        targets: ['add-group'],
        body: 'Create a location group to gather the hotels, markets, stations and activities of one city on a single postcard you can open and close.',
      },
      { targets: [], body: 'Location groups gather the smaller stops of one city on a postcard you can open and close.' },
    ],
  },
  {
    id: 'travel',
    view: 'canvas',
    title: 'How you travel',
    focusCanvas: true,
    variants: [
      { targets: ['leg'], body: TRAVEL },
      { targets: [], body: 'When your journey has two stops, a connection appears between them. ' + TRAVEL },
    ],
  },
  {
    id: 'stop',
    view: 'canvas',
    title: 'Stop details',
    focusCanvas: true,
    variants: [
      {
        targets: ['stop'],
        body: 'Open any stop to set its arrival and departure times, notes, who is coming along, estimated costs and actual expenses. Every money field is optional.',
      },
      {
        targets: ['add-stop'],
        body: 'Each stop you add has its own page: arrival and departure times, notes, who is coming along, estimated costs and actual expenses. Every money field is optional.',
      },
      {
        targets: [],
        body: 'Each stop has its own page: arrival and departure times, notes, who is coming along, estimated costs and actual expenses. Every money field is optional.',
      },
    ],
  },
  {
    id: 'timeline',
    view: 'timeline',
    title: 'The Timeline',
    variants: [
      { targets: ['tab-timeline'], body: 'The Timeline lists your itinerary day by day, in order. It is the handiest view on your phone while you travel.' },
      { targets: [], body: 'The Timeline lists your itinerary day by day, in order. It is the handiest view on your phone while you travel.' },
    ],
  },
  {
    id: 'members',
    view: 'members',
    title: 'Travel together',
    variants: [
      {
        targets: ['tab-members', 'invite'],
        body: 'Invite your companions and plan together. Members shows when everyone joins or leaves the trip, and on each stop you choose who takes part.',
      },
      { targets: [], body: 'Members shows who is travelling and when each person joins or leaves the trip; on each stop you choose who takes part.' },
    ],
  },
  {
    id: 'expenses',
    view: 'expenses',
    title: 'Expenses',
    variants: [
      {
        targets: ['tab-expenses', 'add-expense'],
        body: 'Record a shared expense from any view: who paid and who shares it, split equally or in exact amounts. Estimated costs are kept separate from what was actually paid.',
      },
      {
        targets: ['tab-expenses'],
        body: 'Every shared expense lives here: who paid, who shares it, equal or exact splits. Estimated costs are kept separate from what was actually paid.',
      },
      { targets: [], body: 'Every shared expense lives here: who paid, who shares it, equal or exact splits. Estimates are kept separate from actual payments.' },
    ],
  },
  {
    id: 'analysis',
    view: 'analysis',
    title: 'Analysis and settling up',
    variants: [
      {
        targets: ['tab-analysis'],
        body: 'See where the money went, everyone’s balance and the fewest payments needed to settle up. When the adventure is over, the admin can close the trip from Members.',
      },
      { targets: [], body: 'See where the money went, everyone’s balance and the fewest payments needed to settle up.' },
    ],
  },
]

export type ResolvedStep = { readonly targets: readonly string[]; readonly body: string }

/** Picks the first variant whose first target is on screen (extras only if present). */
export function resolveStep(step: TourStep, isAvailable: (target: string) => boolean): ResolvedStep {
  for (const v of step.variants) {
    const [first] = v.targets
    if (first === undefined) return { targets: [], body: v.body }
    if (isAvailable(first)) return { targets: v.targets.filter((t) => t === first || isAvailable(t)), body: v.body }
  }
  const last = step.variants[step.variants.length - 1]
  return { targets: [], body: last ? last.body : '' }
}

const VIEW_SEGMENT: Record<TourView, string> = {
  canvas: '',
  timeline: 'timeline',
  members: 'members',
  expenses: 'expenses',
  analysis: 'analysis',
}

export function pathForView(tripId: string, view: TourView): string {
  const seg = VIEW_SEGMENT[view]
  return seg ? `/trip/${tripId}/${seg}` : `/trip/${tripId}`
}

/** Which workspace view a pathname shows ('other' for settings or anything unknown). */
export function viewOfPath(pathname: string, tripId: string): TourView | 'other' {
  const base = `/trip/${tripId}`
  if (!pathname.startsWith(base)) return 'other'
  const rest = pathname.slice(base.length).replace(/^\/+|\/+$/g, '')
  if (rest === '') return 'canvas'
  const hit = (Object.keys(VIEW_SEGMENT) as TourView[]).find((v) => VIEW_SEGMENT[v] === rest)
  return hit ?? 'other'
}
