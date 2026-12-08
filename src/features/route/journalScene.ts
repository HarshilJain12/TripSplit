/**
 * Presentation helpers for the V2 journal canvas. Pure and deterministic:
 * they only choose decoration (which generic scene, how much tilt) and never
 * touch order, timing, money or eligibility.
 */
export type Scene = 'mountains' | 'urban' | 'coastal' | 'rural' | 'forest' | 'heritage' | 'journey'

/** Generic words in a place name that suggest a landscape (no real landmarks are drawn). */
const NAME_HINTS: [RegExp, Scene][] = [
  [/\b(beach|coast|sea|bay|island|harbou?r|port|lagoon|shore)\b/i, 'coastal'],
  [/\b(hills?|mount|mountains?|valley|pass|peak|himalaya\w*|ghats?|summit|glacier|snow)\b/i, 'mountains'],
  [/\b(fort|palace|temple|old town|heritage|ruins?|monastery|caves?|museum|mahal)\b/i, 'heritage'],
  [/\b(forest|woods?|jungle|national park|reserve|sanctuary)\b/i, 'forest'],
  [/\b(village|farm|countryside|orchard|tea estate|plantation)\b/i, 'rural'],
  [/\b(city|downtown|central|market|metro|airport|station|nagar)\b/i, 'urban'],
]

/** What each stop subtype says about the place around it. */
const SUBTYPE_SCENE: Record<string, Scene> = {
  adventure: 'mountains',
  nature: 'forest',
  camp: 'forest',
  resort: 'coastal',
  religious: 'heritage',
  homestay: 'rural',
  tea: 'rural',
  railway: 'urban',
  airport: 'urban',
  metro: 'urban',
  bus: 'urban',
  shopping: 'urban',
  food: 'urban',
  entertainment: 'urban',
  hotel: 'urban',
}

/**
 * Pick a generic scene for a location group: a hint in its name wins, then a
 * hint in its stops' names, then the most common landscape among its stops'
 * subtypes (ties → first seen), otherwise a neutral "journey" road.
 */
export function inferScene(name: string, subtypes: readonly (string | null)[], stopNames: readonly string[] = []): Scene {
  for (const [re, scene] of NAME_HINTS) if (re.test(name)) return scene
  for (const n of stopNames) for (const [re, scene] of NAME_HINTS) if (re.test(n)) return scene
  const count = new Map<Scene, number>()
  for (const s of subtypes) {
    const scene = s ? SUBTYPE_SCENE[s] : undefined
    if (scene) count.set(scene, (count.get(scene) ?? 0) + 1)
  }
  let best: Scene = 'journey'
  let n = 0
  for (const [scene, c] of count) {
    if (c > n) {
      best = scene
      n = c
    }
  }
  return best
}

/** Stable small rotation (degrees, in [-max, max]) for decorative surfaces, derived from an id. */
export function tiltFor(id: string, max: number): number {
  let h = 2166136261
  for (let i = 0; i < id.length; i++) {
    h ^= id.charCodeAt(i)
    h = Math.imul(h, 16777619)
  }
  const unit = ((h >>> 0) % 1000) / 999 // 0..1
  return Math.round((unit * 2 - 1) * max * 10) / 10
}

const MONTHS: Record<string, string> = {
  JAN: 'January', FEB: 'February', MAR: 'March', APR: 'April', MAY: 'May', JUN: 'June',
  JUL: 'July', AUG: 'August', SEP: 'September', OCT: 'October', NOV: 'November', DEC: 'December',
}

/** "DAY 02 · 16 DEC" → { day: "Day 02", date: "16 December" }. Unknown shapes pass through. */
export function splitDayLabel(label: string): { day: string; date: string | null } {
  const [first = '', second] = label.split(' · ')
  const month = (s: string) => s.replace(/\b([A-Z]{3})\b/, (m) => MONTHS[m] ?? m)
  if (!second) return { day: month(first), date: null }
  return { day: first.replace(/^DAY\b/, 'Day'), date: month(second) }
}

const ROMAN = ['I', 'II', 'III', 'IV', 'V', 'VI']
export function roman(n: number): string {
  return ROMAN[n - 1] ?? String(n)
}
