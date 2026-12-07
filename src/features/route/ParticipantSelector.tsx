import { useId, useState } from 'react'
import { Check, Search, Users } from 'lucide-react'
import type { ItemParticipation, ParticipantRow } from '@/domain/eligibility'
import { formatPoint } from '@/domain/timing'
import { useTripWorkspace } from '@/features/workspace/workspaceContext'
import { initialsOf } from '@/lib/format'
import { Alert } from '@/ui/Alert'
import type { Result } from './routeContext'

type Props = {
  /** 'stop' or 'leg' — wording only. */
  kind: 'stop' | 'leg'
  participation: ItemParticipation
  editable: boolean
  busy: boolean
  /** Applies a change on the server (add/remove are merged into the current list there). */
  onChange: (mode: 'all' | 'selected', add: string[], remove: string[]) => Promise<Result>
}

const NOUN = { stop: 'stop', leg: 'journey' } as const

/**
 * "Who's taking part" for one stop or journey. Collaborative: any member can
 * tick people, and each tick saves straight away (and merges with what others
 * tick at the same time). Adding someone outside their travel dates is an
 * eligibility override: admins only (the database enforces it too).
 * Nothing here charges anyone — expenses choose their own beneficiaries.
 */
export function ParticipantSelector({ kind, participation: p, editable, busy, onChange }: Props) {
  const { members, me, isAdmin, trip } = useTripWorkspace()
  const tz = trip.timezone
  const headingId = useId()
  const [query, setQuery] = useState('')
  const [error, setError] = useState<string | null>(null)
  const byId = new Map(members.map((m) => [m.id, m]))
  const selectedMode = p.mode === 'selected'
  const included = new Set(p.includedIds)
  const count = p.includedIds.length
  const total = p.rows.length

  async function apply(mode: 'all' | 'selected', add: string[], remove: string[] = []) {
    setError(null)
    const r = await onChange(mode, add, remove)
    if (!r.ok) setError(r.error)
  }

  function toggle(row: ParticipantRow) {
    const on = included.has(row.memberId)
    if (!selectedMode) {
      // First tick in "everyone" mode turns the current default list into an explicit one.
      const base = p.includedIds.filter((id) => id !== row.memberId)
      void apply('selected', on ? base : [...base, row.memberId])
    } else if (on) void apply('selected', [], [row.memberId])
    else void apply('selected', [row.memberId])
  }

  const canTick = (r: ParticipantRow) => editable && !busy && (isAdmin || !r.adminOnly || included.has(r.memberId))
  const travellingIds = p.rows.filter((r) => r.time === 'eligible' || r.time === 'undated').map((r) => r.memberId)

  function note(r: ParticipantRow): string | null {
    const m = byId.get(r.memberId)
    if (!m) return null
    const when = (iso: string) => formatPoint({ iso, tbd: false }, tz)
    const parts: string[] = []
    if (r.time === 'not_joined') parts.push(`Joins the group ${when(m.participates_from)}`)
    else if (r.time === 'left' && m.participates_until) parts.push(`Left the group ${when(m.participates_until)}`)
    else if (r.time === 'partial_day') parts.push('Joins or leaves during this day — time not known yet')
    // In at the start but crossing a boundary = leaves part-way; out at the start = joins part-way.
    if (r.crosses && r.time === 'eligible') parts.push(`Leaves during this ${NOUN[kind]} — check`)
    else if (r.crosses && r.time === 'not_joined') parts.push(`that’s during this ${NOUN[kind]} — check`)
    if (r.adminOnly && !included.has(r.memberId)) parts.push(isAdmin ? 'Outside their travel dates — you can still add them as an admin' : 'Outside their travel dates — only an admin can add them')
    if (r.explicit && (r.time === 'not_joined' || r.time === 'left')) parts.push('Selected although outside their travel dates')
    return parts.join(' · ') || null
  }

  const q = query.trim().toLowerCase()
  const rows = q ? p.rows.filter((r) => (byId.get(r.memberId)?.displayName ?? '').toLowerCase().includes(q)) : p.rows

  return (
    <section aria-labelledby={headingId} className="flex flex-col gap-3 rounded-md border border-line bg-paper-deep/40 p-3">
      <div className="flex items-start justify-between gap-2">
        <div>
          <h3 id={headingId} className="flex items-center gap-1.5 text-base">
            <Users className="size-4 text-forest" aria-hidden="true" /> Who’s taking part
          </h3>
          <p className="text-sm text-ink-muted">
            {count} of {total} {total === 1 ? 'member' : 'members'}
            {selectedMode ? ' · selected people' : p.undated ? ' · everyone (tentative)' : ' · everyone travelling then'}
          </p>
        </div>
      </div>

      {p.undated && (
        <p className="rounded-sm border border-dashed border-line-strong bg-surface px-2 py-1.5 text-sm text-ink-muted">
          No date yet, so who is travelling at that time can’t be checked. This list is a tentative plan; it’s checked against everyone’s travel dates once the {NOUN[kind]} has a date.
        </p>
      )}

      <div role="radiogroup" aria-label="Participation mode" className="grid grid-cols-1 gap-2 sm:grid-cols-2">
        {(
          [
            ['all', 'Everyone travelling then', 'Follows the travel dates automatically'],
            ['selected', 'Only selected people', 'A fixed list; new members aren’t added'],
          ] as const
        ).map(([mode, label, hint]) => (
          <button
            key={mode}
            type="button"
            role="radio"
            aria-checked={p.mode === mode}
            disabled={!editable || busy}
            onClick={() => {
              if (mode === p.mode) return
              if (mode === 'selected') void apply('selected', p.includedIds)
              else void apply('all', [])
            }}
            className={
              'flex min-h-11 flex-col items-start rounded-md border px-3 py-1.5 text-left text-sm disabled:opacity-60 ' +
              (p.mode === mode ? 'border-forest bg-forest/10 text-forest-deep' : 'border-line-strong bg-surface hover:border-forest')
            }
          >
            <span className="font-semibold">{label}</span>
            <span className="text-xs text-ink-muted">{hint}</span>
          </button>
        ))}
      </div>

      {total > 8 && (
        <label className="flex min-h-11 items-center gap-2 rounded-md border border-line-strong bg-surface px-3">
          <Search className="size-4 text-ink-muted" aria-hidden="true" />
          <span className="sr-only">Find a member</span>
          <input value={query} onChange={(e) => setQuery(e.target.value)} placeholder="Find a member" className="min-w-0 flex-1 bg-transparent outline-none" />
        </label>
      )}

      <ul className="flex flex-col gap-1">
        {rows.map((r) => {
          const m = byId.get(r.memberId)
          const on = included.has(r.memberId)
          const n = note(r)
          const disabled = !canTick(r)
          return (
            <li key={r.memberId}>
              <label
                className={
                  'flex min-h-11 items-center gap-3 rounded-md border px-2 py-1.5 ' +
                  (on ? 'border-forest/50 bg-surface' : 'border-transparent') +
                  (disabled ? ' cursor-not-allowed' : ' cursor-pointer hover:bg-surface')
                }
              >
                <input type="checkbox" className="size-5 shrink-0 accent-forest" checked={on} disabled={disabled} onChange={() => toggle(r)} />
                <span
                  aria-hidden="true"
                  className={
                    'flex size-8 shrink-0 items-center justify-center rounded-full font-serif text-xs font-semibold ' +
                    (on ? 'bg-forest text-paper' : 'bg-paper-deep text-ink-muted')
                  }
                >
                  {initialsOf(m?.displayName ?? '?')}
                </span>
                <span className="min-w-0 flex-1">
                  <span className="block truncate text-sm font-medium">
                    {m?.displayName ?? 'Member'}
                    {m?.id === me?.id ? ' (you)' : ''}
                  </span>
                  <span className="block text-xs text-ink-muted">
                    {on ? (r.explicit ? 'Selected' : 'Taking part') : 'Not taking part'}
                    {n ? ` · ${n}` : ''}
                  </span>
                </span>
                {on && <Check className="size-4 shrink-0 text-forest" aria-hidden="true" />}
              </label>
            </li>
          )
        })}
      </ul>

      {editable && (
        <div className="flex flex-wrap gap-2">
          <button
            type="button"
            disabled={busy}
            onClick={() => void apply('selected', travellingIds)}
            className="min-h-11 rounded-md border border-forest/40 px-3 text-sm font-semibold text-forest hover:bg-forest/10 disabled:opacity-50"
          >
            Select everyone travelling then
          </button>
          <button
            type="button"
            disabled={busy || count === 0}
            onClick={() => void apply('selected', [], p.includedIds)}
            className="min-h-11 rounded-md px-3 text-sm font-semibold text-ink-muted hover:bg-forest/10 disabled:opacity-50"
          >
            Clear
          </button>
        </div>
      )}
      {error && <Alert variant="error">{error}</Alert>}
      <p className="text-xs text-ink-muted">
        Each tick is saved straight away and seen by everyone. Skipping one {NOUN[kind]} doesn’t remove anyone from the trip, and this doesn’t charge anyone — expenses choose their own people.
      </p>
    </section>
  )
}
