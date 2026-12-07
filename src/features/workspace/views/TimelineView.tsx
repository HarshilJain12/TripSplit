import { useCallback, useMemo, useState } from 'react'
import { Link } from 'react-router'
import { AlertTriangle, CalendarDays, ChevronDown, Moon } from 'lucide-react'
import type { Leg, LocationGroup, RouteModel, RouteSection, Stop } from '@/domain/route'
import {
  dayBreaks,
  dayHeading,
  formatClockPadded,
  groupDateSummary,
  journeyTiming,
  legArrival,
  legDeparture,
  legTimingLabel,
  STATUS_LABEL,
  stayDuration,
  stopStart,
  stopTimingLabel,
  timingWarnings,
  type TimingWarning,
} from '@/domain/timing'
import { modeLabel, SECTION_LABEL, stopTypeLabel, subtypeLabel } from '@/domain/transport'
import { DetailsPanel } from '@/features/route/DetailsPanel'
import { GroupIcon, ModeIcon, StopIcon } from '@/features/route/icons'
import { InsertStopDialog, type InsertTarget } from '@/features/route/InsertStopDialog'
import { PeopleBadge } from '@/features/route/PeopleBadge'
import { useRoutePeople, type PeopleSummary } from '@/features/route/participants'
import { useRouteSpend, type SpendSummary } from '@/features/expenses/routeSpend'
import { SpendBadge } from '@/features/expenses/SpendBadge'
import { useRoute } from '@/features/route/routeContext'
import type { Selection } from '@/features/route/TravelCanvas'
import { useCollapsedGroups } from '@/features/route/useCollapsedGroups'
import { useTripWorkspace } from '@/features/workspace/workspaceContext'
import { ViewFrame } from '@/features/workspace/views/ViewFrame'
import { formatDateRange, inclusiveDayCount } from '@/lib/format'

type Warnings = ReturnType<typeof timingWarnings>

/**
 * What the Timeline renders, in order: chapters -> calendar days -> groups -> stops,
 * with the connection after each stop. A group that spans several days is shown
 * once per day ("continued"), so every day heading reads top to bottom.
 */
type Block =
  | { kind: 'section'; section: RouteSection; first: boolean }
  | { kind: 'day'; dayKey: string }
  | { kind: 'stop'; stop: Stop; legAfter: Leg | undefined }
  | { kind: 'group'; group: LocationGroup; stops: Stop[]; continued: boolean; allStops: Stop[]; leaving: Leg | undefined }

function buildBlocks(model: RouteModel, breaks: Map<string, string>): Block[] {
  const out: Block[] = []
  let section: RouteSection | null = null
  for (const item of model.items) {
    if (item.section !== section) {
      out.push({ kind: 'section', section: item.section, first: section === null })
      section = item.section
    }
    if (item.kind === 'stop') {
      const day = breaks.get(item.stop.id)
      if (day) out.push({ kind: 'day', dayKey: day })
      out.push({ kind: 'stop', stop: item.stop, legAfter: model.legAfter.get(item.stop.id) })
      continue
    }
    // Split the group where a new day starts.
    const runs: Stop[][] = []
    item.stops.forEach((s, i) => {
      if (i === 0 || breaks.has(s.id)) runs.push([s])
      else runs[runs.length - 1]!.push(s)
    })
    runs.forEach((run, i) => {
      const day = breaks.get(run[0]!.id)
      if (day) out.push({ kind: 'day', dayKey: day })
      out.push({
        kind: 'group',
        group: item.group,
        stops: run,
        continued: i > 0,
        allStops: item.stops,
        leaving: model.legAfter.get(run[run.length - 1]!.id),
      })
    })
  }
  return out
}

function WarningIcons({ list }: { list: readonly TimingWarning[] | undefined }) {
  if (!list?.length) return null
  return (
    <ul className="mt-1 flex flex-col gap-0.5 text-sm text-mustard-deep">
      {list.map((w) => (
        <li key={w.code} className="flex items-start gap-1.5">
          <AlertTriangle className="mt-0.5 size-3.5 shrink-0" aria-hidden="true" />
          <span>{w.message}</span>
        </li>
      ))}
    </ul>
  )
}

type People = ReadonlyMap<string, PeopleSummary>
type Spend = ReadonlyMap<string, SpendSummary>

function LegRow({ leg, model, tz, warnings, people, spend, onOpen }: { leg: Leg; model: RouteModel; tz: string; warnings: Warnings; people: People; spend: Spend; onOpen: () => void }) {
  const who = people.get(leg.id)
  const money = spend.get(leg.id)
  // Only worth a mention on a journey when not everyone is on it.
  const passengers = who && (who.selected || who.count < who.total) ? who : null
  const from = model.stopById.get(leg.from_stop_id)?.name ?? ''
  const to = model.stopById.get(leg.to_stop_id)?.name ?? ''
  const t = journeyTiming(leg, tz)
  const label = legTimingLabel(leg, tz)
  const incomplete = !!legDeparture(leg) !== !!legArrival(leg)
  const list = warnings.legs.get(leg.id)
  return (
    <div className="relative ml-[5.5rem] border-l-2 border-dashed border-line-strong py-1.5 pl-3 sm:ml-[6.5rem]">
      <button
        type="button"
        onClick={onOpen}
        className="flex min-h-11 w-full items-start gap-3 rounded-md px-2 py-1.5 text-left hover:bg-forest/5 focus-visible:outline-2"
        aria-label={`Connection from ${from} to ${to}: ${modeLabel(leg.mode)}${label ? `, ${label}` : ''}. Open details`}
      >
        <span className="mt-0.5 inline-flex size-7 shrink-0 items-center justify-center rounded-full border border-line-strong bg-surface text-forest">
          <ModeIcon mode={leg.mode} className="size-4" />
        </span>
        <span className="min-w-0 text-sm">
          <span className="flex flex-wrap items-center gap-x-2 gap-y-1 font-medium text-ink">
            {leg.mode === 'unspecified' ? <span className="text-ink-muted">Travel mode not chosen yet</span> : modeLabel(leg.mode)}
            {t.overnight && (
              <span className="inline-flex items-center gap-1 rounded-sm bg-slate/15 px-1.5 text-xs font-semibold text-slate-deep">
                <Moon className="size-3" aria-hidden="true" /> {t.daysLater === 1 ? 'Overnight' : `${t.daysLater} nights`}
              </span>
            )}
            {incomplete && <span className="rounded-sm border border-dashed border-line-strong px-1.5 text-xs text-ink-muted">Times incomplete</span>}
            {passengers && <PeopleBadge people={passengers} />}
            {money && <SpendBadge spend={money} className="text-xs" />}
          </span>
          {label && <span className="block text-ink-muted">{label}</span>}
          {leg.notes && <span className="block whitespace-pre-line text-ink-muted">{leg.notes}</span>}
          <WarningIcons list={list} />
        </span>
      </button>
    </div>
  )
}

function timeColumn(stop: Stop, tz: string): string {
  const p = stopStart(stop)
  if (!p) return '—'
  return p.tbd ? 'Time TBD' : formatClockPadded(p.iso, tz)
}

function StopCard({ stop, tz, warnings, people, spend, onOpen }: { stop: Stop; tz: string; warnings: Warnings; people: People; spend: Spend; onOpen: () => void }) {
  const who = people.get(stop.id)
  const money = spend.get(stop.id)
  const kind = subtypeLabel(stop.node_type, stop.subtype) ?? stopTypeLabel(stop.node_type)
  const duration = stayDuration(stop, tz)
  const dated = !!stopStart(stop)
  return (
    <div className="flex items-stretch gap-3">
      <p
        className={
          'w-[4.75rem] shrink-0 pt-3.5 text-right text-sm tabular-nums sm:w-[5.75rem] ' + (dated ? 'font-semibold text-forest' : 'text-ink-muted')
        }
        aria-hidden="true"
      >
        {timeColumn(stop, tz)}
      </p>
      <button
        type="button"
        onClick={onOpen}
        aria-label={`${stop.name}: ${stopTimingLabel(stop, tz)}. Open details`}
        className="flex min-w-0 flex-1 items-start gap-3 rounded-md border border-line bg-surface px-3.5 py-3 text-left shadow-card hover:border-forest focus-visible:outline-2"
      >
        <span
          className={
            'mt-0.5 inline-flex size-8 shrink-0 items-center justify-center rounded-full ' +
            (stop.anchor ? 'bg-terracotta/15 text-terracotta-deep' : 'bg-forest/10 text-forest')
          }
        >
          <StopIcon type={stop.node_type} subtype={stop.subtype} className="size-4" />
        </span>
        <span className="min-w-0">
          <span className="block text-[0.7rem] font-semibold uppercase tracking-[0.12em] text-ink-muted">
            {stop.anchor ? `${{ origin: 'Starting from', destination: 'Main destination', return: 'Returning to' }[stop.anchor]} · ${kind}` : kind}
            {stop.status !== 'planned' && <span className="ml-1 rounded-sm bg-mustard/30 px-1 text-ink">{STATUS_LABEL[stop.status]}</span>}
          </span>
          <span className="block break-words font-serif text-lg font-semibold leading-snug">{stop.name}</span>
          <span className={'block text-sm ' + (dated ? 'text-forest' : 'italic text-ink-muted')}>
            {stopTimingLabel(stop, tz)}
            {duration ? ` · ${duration}` : ''}
            {stop.schedule_tentative ? ' · tentative' : ''}
          </span>
          {(who || money) && (
            <span className="mt-1 flex flex-wrap items-center gap-2 text-sm">
              {who && <PeopleBadge people={who} />}
              {money && <SpendBadge spend={money} />}
            </span>
          )}
          {stop.notes && <span className="mt-1 block whitespace-pre-line text-sm text-ink-muted">{stop.notes}</span>}
          <WarningIcons list={warnings.stops.get(stop.id)} />
        </span>
      </button>
    </div>
  )
}

/**
 * Chronological reading of the SAME persisted route the canvas edits: chapters,
 * then calendar days (from the stops' dates in the trip timezone), then groups and
 * stops in itinerary order, with each connection. Undated stops stay in place.
 * Tapping anything opens the same details panel the canvas uses.
 */
export default function TimelineView() {
  const { trip } = useTripWorkspace()
  const route = useRoute()
  const model = route.model!
  const tz = trip.timezone
  const days = inclusiveDayCount(trip.start_date, trip.end_date)
  const [selection, setSelection] = useState<Selection>(null)
  const [insertTarget, setInsertTarget] = useState<InsertTarget>(null)
  const { collapsed, toggle } = useCollapsedGroups(route.tripId)

  const breaks = useMemo(
    () => new Map(dayBreaks(model.stops, tz, trip.start_date, trip.end_date).map((b) => [b.stopId, b.dayKey])),
    [model, tz, trip.start_date, trip.end_date],
  )
  const warnings = useMemo(() => timingWarnings(model, tz, trip.start_date, trip.end_date), [model, tz, trip.start_date, trip.end_date])
  const blocks = useMemo(() => buildBlocks(model, breaks), [model, breaks])
  const people = useRoutePeople(model)
  const spend = useRouteSpend(model)
  const open = useCallback((s: Selection) => setSelection(s), [])
  const datedCount = model.stops.filter((s) => !!stopStart(s)).length

  return (
    <ViewFrame
      chapter="Day by day"
      title="Timeline"
      intro={`${formatDateRange(trip.start_date, trip.end_date)} · ${days} ${days === 1 ? 'day' : 'days'}. The itinerary in the order you’ll travel — the same route as the canvas, split into calendar days.`}
    >
      <p className="mb-5 text-sm text-ink-muted">
        {datedCount === 0
          ? 'No dates yet: open a stop to plan its arrival and departure, and the Timeline groups it by day.'
          : `Times are in the trip’s timezone (${tz}). Tap a stop or connection to plan it.`}{' '}
        {route.canEdit && (
          <>
            Reordering and adding stops is easiest on the{' '}
            <Link to={`/trip/${trip.id}`} className="font-semibold text-forest underline">
              Canvas
            </Link>
            .
          </>
        )}
      </p>
      <ol className="flex flex-col">
        {blocks.map((b) => {
          if (b.kind === 'section') {
            const label = SECTION_LABEL[b.section]
            return (
              <li key={`sec-${b.section}`} className={b.first ? 'mb-3' : 'mb-3 mt-8'}>
                <p className="chapter text-sm">{label.chapter}</p>
                <h3 className="text-2xl">{label.title}</h3>
              </li>
            )
          }
          if (b.kind === 'day') {
            return (
              <li key={`day-${b.dayKey}`} className="mb-2 mt-4 flex items-center gap-2 border-b border-dashed border-slate/50 pb-1">
                <CalendarDays className="size-4 text-slate-deep" aria-hidden="true" />
                <h4 className="text-sm font-bold uppercase tracking-[0.12em] text-slate-deep">{dayHeading(b.dayKey, trip.start_date, trip.end_date)}</h4>
              </li>
            )
          }
          if (b.kind === 'stop') {
            return (
              <li key={b.stop.id} className="flex flex-col">
                <StopCard stop={b.stop} tz={tz} warnings={warnings} people={people} spend={spend} onOpen={() => open({ kind: 'stop', id: b.stop.id })} />
                {b.legAfter && <LegRow leg={b.legAfter} model={model} tz={tz} warnings={warnings} people={people} spend={spend} onOpen={() => open({ kind: 'leg', id: b.legAfter!.id })} />}
              </li>
            )
          }
          const { group, stops } = b
          const summary = groupDateSummary(b.allStops, tz, trip.start_date)
          return (
            <li key={`${group.id}-${stops[0]!.id}`} className="flex flex-col">
              <details open className="group/tl rounded-lg border-2 border-dashed border-terracotta/45 bg-surface/50">
                <summary className="flex min-h-11 cursor-pointer list-none items-center gap-3 px-3.5 py-2.5 [&::-webkit-details-marker]:hidden">
                  <span aria-hidden="true" className="inline-flex size-8 shrink-0 items-center justify-center rounded-sm border border-dotted border-terracotta/70 text-terracotta-deep">
                    <GroupIcon className="size-4" />
                  </span>
                  <span className="min-w-0 flex-1">
                    <span className="block text-[0.7rem] font-semibold uppercase tracking-[0.12em] text-terracotta-deep">
                      Location group{b.continued ? ' · continued' : ''}
                    </span>
                    <span className="block break-words font-serif text-xl font-semibold leading-snug">{group.name}</span>
                    <span className="block text-sm text-ink-muted">
                      {summary ? `${summary} · ` : ''}
                      {b.allStops.length} {b.allStops.length === 1 ? 'stop' : 'stops'}
                    </span>
                  </span>
                  <button
                    type="button"
                    onClick={(e) => {
                      e.preventDefault()
                      open({ kind: 'group', id: group.id })
                    }}
                    className="min-h-11 shrink-0 rounded-md px-2 text-sm font-semibold text-terracotta-deep hover:bg-terracotta/10"
                  >
                    Details
                  </button>
                  <ChevronDown className="size-5 shrink-0 text-ink-muted transition-transform group-open/tl:rotate-180" aria-hidden="true" />
                </summary>
                {group.notes && !b.continued && <p className="whitespace-pre-line px-3.5 pb-2 text-sm text-ink-muted">{group.notes}</p>}
                <ol className="flex flex-col px-3 pb-3">
                  {stops.map((s, i) => {
                    const inner = i < stops.length - 1 ? model.legAfter.get(s.id) : undefined
                    return (
                      <li key={s.id} className="flex flex-col">
                        <StopCard stop={s} tz={tz} warnings={warnings} people={people} spend={spend} onOpen={() => open({ kind: 'stop', id: s.id })} />
                        {inner && <LegRow leg={inner} model={model} tz={tz} warnings={warnings} people={people} spend={spend} onOpen={() => open({ kind: 'leg', id: inner.id })} />}
                      </li>
                    )
                  })}
                </ol>
              </details>
              {/* The connection leaving this part of the group is shown outside it. */}
              {b.leaving && <LegRow leg={b.leaving} model={model} tz={tz} warnings={warnings} people={people} spend={spend} onOpen={() => open({ kind: 'leg', id: b.leaving!.id })} />}
            </li>
          )
        })}
      </ol>

      {selection && (
        <aside
          aria-label="Details"
          className={
            'fixed inset-x-0 bottom-0 z-30 max-h-[75%] overflow-hidden rounded-t-lg border-t border-line-strong bg-paper shadow-pop ' +
            'md:inset-y-0 md:left-auto md:right-0 md:max-h-none md:w-[24rem] md:rounded-none md:border-l md:border-t-0'
          }
        >
          <DetailsPanel
            selection={selection}
            onSelect={setSelection}
            onClose={() => setSelection(null)}
            collapsed={collapsed}
            onToggleGroup={toggle}
            onAddToGroup={(groupId) => setInsertTarget({ kind: 'group-end', groupId })}
          />
        </aside>
      )}
      <InsertStopDialog target={insertTarget} onClose={() => setInsertTarget(null)} onInserted={(id) => setSelection({ kind: 'stop', id })} />
    </ViewFrame>
  )
}
