/**
 * Conversions between an instant (stored as UTC) and the wall-clock time in the
 * trip's IANA timezone (PROJECT_PLAN G1). Pure; uses only Intl.
 */

const formatters = new Map<string, Intl.DateTimeFormat>()

function formatterFor(timeZone: string): Intl.DateTimeFormat {
  let f = formatters.get(timeZone)
  if (!f) {
    f = new Intl.DateTimeFormat('en-CA', {
      timeZone,
      hourCycle: 'h23',
      year: 'numeric',
      month: '2-digit',
      day: '2-digit',
      hour: '2-digit',
      minute: '2-digit',
      second: '2-digit',
    })
    formatters.set(timeZone, f)
  }
  return f
}

type Parts = { y: number; mo: number; d: number; h: number; mi: number; s: number }

function partsIn(ms: number, timeZone: string): Parts {
  const out: Record<string, number> = {}
  for (const p of formatterFor(timeZone).formatToParts(new Date(ms))) {
    if (p.type !== 'literal') out[p.type] = Number(p.value)
  }
  return { y: out.year!, mo: out.month!, d: out.day!, h: out.hour!, mi: out.minute!, s: out.second! }
}

/** Offset (ms) to add to a UTC instant to get the zone's wall-clock time. */
function offsetAt(ms: number, timeZone: string): number {
  const p = partsIn(ms, timeZone)
  return Date.UTC(p.y, p.mo - 1, p.d, p.h, p.mi, p.s) - Math.floor(ms / 1000) * 1000
}

const pad = (n: number, w = 2) => String(n).padStart(w, '0')

/** "2026-12-01T09:30" in the trip zone for a `<input type="datetime-local">`, or '' for no value. */
export function toZonedInput(iso: string | null, timeZone: string): string {
  if (!iso) return ''
  const ms = Date.parse(iso)
  if (Number.isNaN(ms)) return ''
  const p = partsIn(ms, timeZone)
  return `${pad(p.y, 4)}-${pad(p.mo)}-${pad(p.d)}T${pad(p.h)}:${pad(p.mi)}`
}

/** Inverse of toZonedInput: wall-clock text in the zone -> UTC ISO string, or null if empty/invalid. */
export function fromZonedInput(local: string, timeZone: string): string | null {
  const m = /^(\d{4})-(\d{2})-(\d{2})T(\d{2}):(\d{2})$/.exec(local)
  if (!m) return null
  const [y, mo, d, h, mi] = m.slice(1).map(Number) as [number, number, number, number, number]
  const asUtc = Date.UTC(y, mo - 1, d, h, mi)
  // Two passes settle correctly across a DST change.
  let guess = asUtc - offsetAt(asUtc, timeZone)
  guess = asUtc - offsetAt(guess, timeZone)
  return new Date(guess).toISOString()
}

/** The calendar day (YYYY-MM-DD) an instant falls on in the trip zone. */
export function dayKeyInZone(iso: string, timeZone: string): string {
  const p = partsIn(Date.parse(iso), timeZone)
  return `${pad(p.y, 4)}-${pad(p.mo)}-${pad(p.d)}`
}

/** "Mon 1 Dec" for one day, "1 Dec – 3 Dec" for several, in the trip zone. */
export function formatZonedDayRange(startIso: string, endIso: string, timeZone: string): string {
  const day = (iso: string, weekday: boolean) =>
    new Intl.DateTimeFormat('en-GB', { timeZone, day: 'numeric', month: 'short', ...(weekday ? { weekday: 'short' } : {}) }).format(
      new Date(iso),
    )
  return dayKeyInZone(startIso, timeZone) === dayKeyInZone(endIso, timeZone)
    ? day(startIso, true)
    : `${day(startIso, false)} – ${day(endIso, false)}`
}

/** "Mon 1 Dec, 09:30" in the trip zone. */
export function formatZoned(iso: string, timeZone: string): string {
  return new Intl.DateTimeFormat('en-GB', {
    timeZone,
    weekday: 'short',
    day: 'numeric',
    month: 'short',
    hour: '2-digit',
    minute: '2-digit',
    hourCycle: 'h23',
  }).format(new Date(iso))
}
