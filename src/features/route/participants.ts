import { useMemo } from 'react'
import { legParticipation, stopParticipation, type ItemParticipation, type ParticipationWindow } from '@/domain/eligibility'
import type { RouteModel } from '@/domain/route'
import { useTripWorkspace } from '@/features/workspace/workspaceContext'
import { initialsOf } from '@/lib/format'

/** Every member's physical participation window, in the stable (joined_at, id) order. */
export function useParticipationWindows(): ParticipationWindow[] {
  const { members } = useTripWorkspace()
  return useMemo(() => members.map((m) => ({ id: m.id, from: m.participates_from, until: m.participates_until })), [members])
}

/** Compact, display-only summary for a canvas card / journey chip. */
export type PeopleSummary = {
  count: number
  total: number
  /** An explicit participant list (vs "everyone travelling then"). */
  selected: boolean
  /** No date yet: the list is tentative. */
  undated: boolean
  initials: { id: string; text: string }[]
  /** Accessible sentence, e.g. "3 of 4 members take part (selected)". */
  label: string
}

/**
 * People summaries for every stop and journey, keyed by id (shared by the
 * Canvas and the Timeline). Empty for a one-person trip: no indicators needed.
 */
export function useRoutePeople(model: RouteModel): Map<string, PeopleSummary> {
  const { members, trip } = useTripWorkspace()
  const windows = useParticipationWindows()
  const tz = trip.timezone
  return useMemo(() => {
    const names = new Map(members.map((m) => [m.id, m.displayName]))
    const out = new Map<string, PeopleSummary>()
    if (windows.length < 2) return out
    for (const st of model.stops) out.set(st.id, peopleSummary(stopParticipation(st, windows, tz), names))
    for (const l of model.legAfter.values()) out.set(l.id, peopleSummary(legParticipation(l, windows, tz), names))
    return out
  }, [model, windows, members, tz])
}

export function peopleSummary(p: ItemParticipation, names: ReadonlyMap<string, string>): PeopleSummary {
  const count = p.includedIds.length
  const total = p.rows.length
  const label =
    `${count} of ${total} ${total === 1 ? 'member' : 'members'} take part` +
    (p.mode === 'selected' ? ' (selected people)' : p.undated ? ' (no date yet — tentative)' : ' (everyone travelling then)')
  return {
    count,
    total,
    selected: p.mode === 'selected',
    undated: p.undated,
    initials: p.includedIds.slice(0, 3).map((id) => ({ id, text: initialsOf(names.get(id) ?? '?') })),
    label,
  }
}
