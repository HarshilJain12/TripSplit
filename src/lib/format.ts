const dateFormat = new Intl.DateTimeFormat('en-GB', {
  day: 'numeric',
  month: 'short',
  year: 'numeric',
  timeZone: 'UTC', // trip dates are calendar dates, not instants
})

/** Format a 'YYYY-MM-DD' calendar date, e.g. '2026-12-01' -> '1 Dec 2026'. */
export function formatDate(isoDate: string): string {
  const d = new Date(`${isoDate}T00:00:00Z`)
  return Number.isNaN(d.getTime()) ? isoDate : dateFormat.format(d)
}

export function formatDateRange(start: string, end: string): string {
  return start === end ? formatDate(start) : `${formatDate(start)} – ${formatDate(end)}`
}

const instantFormat = new Intl.DateTimeFormat('en-GB', { day: 'numeric', month: 'short', year: 'numeric' })

/** Format a timestamptz (an instant) as a date in the viewer's own time zone. */
export function formatInstantDate(iso: string): string {
  const d = new Date(iso)
  return Number.isNaN(d.getTime()) ? iso : instantFormat.format(d)
}

/** Inclusive number of calendar days in a 'YYYY-MM-DD' range (same day = 1). */
export function inclusiveDayCount(start: string, end: string): number {
  const a = Date.parse(`${start}T00:00:00Z`)
  const b = Date.parse(`${end}T00:00:00Z`)
  if (Number.isNaN(a) || Number.isNaN(b)) return 0
  return Math.round((b - a) / 86_400_000) + 1
}

/** Up to two initials for an avatar, e.g. 'Alice Admin' -> 'AA', 'bob' -> 'B'. */
export function initialsOf(name: string): string {
  // Only words that start with a letter or digit, so "Aman (demo)" -> "AD", not "A(".
  const all = name.trim().split(/\s+/).filter(Boolean)
  const words = all.map((w) => w.replace(/^[^\p{L}\p{N}]+/u, '')).filter(Boolean)
  const parts = words.length > 0 ? words : all
  if (parts.length === 0) return '?'
  const first = Array.from(parts[0]!)[0] ?? '?'
  const last = parts.length > 1 ? (Array.from(parts[parts.length - 1]!)[0] ?? '') : ''
  return (first + last).toUpperCase()
}

const UUID =/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i
export function isUuid(value: string | undefined): value is string {
  return !!value && UUID.test(value)
}
