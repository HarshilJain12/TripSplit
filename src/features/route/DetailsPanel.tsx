import { useState, type FormEvent } from 'react'
import { ArrowLeft, ArrowRight, ChevronsDownUp, ChevronsUpDown, LogOut, MapPinned, Plus, Trash2, Ungroup, X } from 'lucide-react'
import {
  allowedSections,
  canDeleteStop,
  canLeaveGroup,
  checkGroupMove,
  checkMove,
  groupSectionOptions,
  joinableGroups,
  joinableNeighbours,
  legHasInfo,
  type Leg,
  type LocationGroup,
  type RouteSection,
  type Stop,
  type StopStatus,
  type StopType,
  type TransportMode,
} from '@/domain/route'
import { modeLabel, SECTION_LABEL, STOP_TYPES, stopTypeLabel, SUBTYPES, subtypeLabel, TRANSPORT_MODES } from '@/domain/transport'
import {
  compareTimes,
  formatPoint,
  groupDateSummary,
  fromDateTimeInputs,
  journeyTiming,
  legArrival,
  legDeparture,
  legSyncActions,
  legTimingLabel,
  STATUS_LABEL,
  stayDuration,
  stopArrival,
  stopDeparture,
  stopTimingLabel,
  timingWarnings,
  toDateTimeInputs,
  type SyncAction,
} from '@/domain/timing'
import { useTripWorkspace } from '@/features/workspace/workspaceContext'
import { Alert } from '@/ui/Alert'
import { Button } from '@/ui/Button'
import { Dialog } from '@/ui/Dialog'
import { SelectField } from '@/ui/SelectField'
import { TextAreaField } from '@/ui/TextAreaField'
import { TextField } from '@/ui/TextField'
import { ModeIcon, StopIcon } from './icons'
import { DateTimeInput, OvernightChip, WarningList, type DateTimeValue } from './ScheduleFields'
import { useRoute } from './routeContext'
import { useFieldDraft } from './useFieldDraft'
import { ParticipantSelector } from './ParticipantSelector'
import { ContextExpenses } from '@/features/expenses/ContextExpenses'
import { useExpenses } from '@/features/expenses/expensesContext'
import { useParticipationWindows } from './participants'
import { groupParticipationSummary, legParticipation, stopParticipation } from '@/domain/eligibility'
import { groupNameSchema, notesSchema, stopNameSchema } from './schemas'
import type { Selection } from './TravelCanvas'
import type { GroupChanges, StopChanges, LegChanges } from '@/services/route'

type PanelProps = {
  selection: NonNullable<Selection>
  onSelect: (selection: Selection) => void
  onClose: () => void
  collapsed: ReadonlySet<string>
  onToggleGroup: (groupId: string, value?: boolean) => void
  onAddToGroup: (groupId: string) => void
}

const KIND_LABEL = { stop: 'Stop', leg: 'Connection', group: 'Location group' } as const

/** Right-hand details panel on desktop; a bottom sheet on phones (see CanvasView). */
export function DetailsPanel({ selection, onSelect, onClose, collapsed, onToggleGroup, onAddToGroup }: PanelProps) {
  const route = useRoute()
  const model = route.model!
  const stop = selection.kind === 'stop' ? model.stopById.get(selection.id) : undefined
  const leg = selection.kind === 'leg' ? model.legById.get(selection.id) : undefined
  const group = selection.kind === 'group' ? model.groupById.get(selection.id) : undefined

  return (
    <div className="flex h-full flex-col">
      <div className="flex shrink-0 items-start justify-between gap-2 border-b border-line px-4 py-2">
        <div className="min-w-0 py-1.5">
          <p className="chapter text-sm">{KIND_LABEL[selection.kind]}</p>
          <h2 className="truncate text-lg">
            {stop
              ? stop.name
              : leg
                ? `${model.stopById.get(leg.from_stop_id)?.name} → ${model.stopById.get(leg.to_stop_id)?.name}`
                : group
                  ? group.name
                  : 'Not found'}
          </h2>
        </div>
        <button
          type="button"
          onClick={onClose}
          aria-label="Close details"
          className="-mr-2 inline-flex size-11 shrink-0 items-center justify-center rounded-md text-ink-muted hover:bg-forest/10 hover:text-forest"
        >
          <X className="size-5" aria-hidden="true" />
        </button>
      </div>
      <div className="min-h-0 flex-1 overflow-auto px-4 py-4">
        {stop ? (
          <StopDetails key={stop.id} stop={stop} onGone={onClose} onSelect={onSelect} />
        ) : leg ? (
          <LegDetails key={leg.id} leg={leg} />
        ) : group ? (
          <GroupDetails
            key={group.id}
            group={group}
            onSelect={onSelect}
            onGone={onClose}
            collapsed={collapsed.has(group.id)}
            onToggle={(v) => onToggleGroup(group.id, v)}
            onAddStop={() => onAddToGroup(group.id)}
          />
        ) : (
          <div className="flex flex-col gap-3">
            <Alert variant="info">
              {selection.kind === 'stop'
                ? 'This stop was deleted by another member. Any unsaved edits to it couldn’t be kept.'
                : selection.kind === 'leg'
                  ? 'This journey no longer exists — another member changed the stops around it. Select the new journey on the canvas.'
                  : 'This group was removed by another member. Its stops are still on the canvas.'}
            </Alert>
            <Button variant="secondary" onClick={onClose} className="self-start">
              Close
            </Button>
          </div>
        )}
      </div>
    </div>
  )
}

// ------------------------------------------------------------------- stop ----

type StopForm = {
  name: string
  type: StopType
  subtype: string
  notes: string
  arrival: DateTimeValue
  departure: DateTimeValue
  tentative: boolean
}

function formFor(stop: Stop, tz: string): StopForm {
  return {
    name: stop.name,
    type: stop.node_type,
    subtype: stop.subtype ?? '',
    notes: stop.notes ?? '',
    arrival: toDateTimeInputs(stopArrival(stop), tz),
    departure: toDateTimeInputs(stopDeparture(stop), tz),
    tentative: stop.schedule_tentative,
  }
}

const sameDT = (a: DateTimeValue, b: DateTimeValue) => a.date === b.date && a.time === b.time

/** The stop as it would be saved from the form (for live validation, labels and warnings). */
function draftStop(stop: Stop, form: StopForm, tz: string): Stop {
  const a = fromDateTimeInputs(form.arrival.date, form.arrival.time, tz)
  const d = fromDateTimeInputs(form.departure.date, form.departure.time, tz)
  return {
    ...stop,
    node_type: form.type,
    arrival_at: a.iso,
    arrival_time_tbd: a.tbd,
    departure_at: d.iso,
    departure_time_tbd: d.tbd,
    schedule_tentative: form.tentative,
  }
}

const STATUSES: StopStatus[] = ['planned', 'in_progress', 'done', 'skipped']

const STOP_FIELD_LABEL: Record<keyof StopForm, string> = {
  name: 'name',
  type: 'category',
  subtype: 'kind',
  notes: 'notes',
  arrival: 'arrival',
  departure: 'departure',
  tentative: 'tentative mark',
}

/** Shown when someone else changed a field I'm also editing. Nothing is lost; the user decides. */
function ConflictNotice({ kind, fields, onKeepMine, onUseTheirs }: { kind: string; fields: string[]; onKeepMine: () => void; onUseTheirs: () => void }) {
  if (fields.length === 0) return null
  return (
    <Alert variant="info" title={`Someone else changed the ${[...new Set(fields)].join(' and ')} of this ${kind}`}>
      <p>You were editing the same {fields.length === 1 ? 'field' : 'fields'}. Your version is still in the form; their other changes are already shown. Choose which to keep before saving.</p>
      <div className="mt-2 flex flex-wrap gap-2">
        <Button type="button" variant="secondary" onClick={onUseTheirs}>
          Use their version
        </Button>
        <Button type="button" variant="ghost" onClick={onKeepMine}>
          Keep mine (overwrite on save)
        </Button>
      </div>
    </Alert>
  )
}

function StopDetails({ stop, onGone, onSelect }: { stop: Stop; onGone: () => void; onSelect: (s: Selection) => void }) {
  const route = useRoute()
  const { trip } = useTripWorkspace()
  const model = route.model!
  const tz = trip.timezone
  const editable = route.canEdit

  // Per-field draft: untouched fields follow the server live; a field someone else changes while I edit it is a conflict.
  const draftState = useFieldDraft<StopForm>(formFor(stop, tz), { arrival: sameDT, departure: sameDT })
  const { form, dirty: dirtyKeys, conflicts } = draftState
  const [errors, setErrors] = useState<{ name?: string; notes?: string }>({})
  const [message, setMessage] = useState<{ kind: 'error' | 'success'; text: string } | null>(null)
  const [saving, setSaving] = useState(false)
  const [confirmDelete, setConfirmDelete] = useState(false)

  const set = draftState.set
  const dirty = dirtyKeys.length > 0
  const windows = useParticipationWindows()
  const participation = stopParticipation(stop, windows, tz)

  // Live schedule checks on what the form would save.
  const draft = draftStop(stop, form, tz)
  const aPoint = stopArrival(draft)
  const dPoint = stopDeparture(draft)
  const intervalError = aPoint && dPoint && compareTimes(aPoint, dPoint, tz) > 0 ? 'Departure can’t be earlier than arrival.' : undefined
  const duration = intervalError ? null : stayDuration(draft, tz)
  const draftStops = model.stops.map((s) => (s.id === stop.id ? draft : s))
  const warnings =
    timingWarnings(
      { stops: draftStops, stopById: new Map(draftStops.map((s) => [s.id, s])), legAfter: model.legAfter, legBefore: model.legBefore },
      tz,
      trip.start_date,
      trip.end_date,
    ).stops.get(stop.id) ?? []
  // Explicit "take the journey's time" offers (never applied on their own).
  const legIn = model.legBefore.get(stop.id)
  const legOut = model.legAfter.get(stop.id)
  const offers = [
    ...(legIn ? legSyncActions(legIn, model.stopById.get(legIn.from_stop_id), stop, tz).filter((x) => x.kind === 'stop_arrival_from_leg') : []),
    ...(legOut ? legSyncActions(legOut, stop, model.stopById.get(legOut.to_stop_id), tz).filter((x) => x.kind === 'stop_departure_from_leg') : []),
  ]

  async function save(e: FormEvent) {
    e.preventDefault()
    const name = stopNameSchema.safeParse(form.name)
    const notes = notesSchema.safeParse(form.notes)
    if (!name.success || !notes.success) {
      setErrors({ name: name.success ? undefined : name.error.issues[0]?.message, notes: notes.success ? undefined : notes.error.issues[0]?.message })
      return
    }
    setErrors({})
    if (intervalError || conflicts.length > 0) return
    // Only the fields this user changed are sent, each checked against the value they started from.
    const changes: StopChanges = {}
    const has = (k: keyof StopForm) => dirtyKeys.includes(k)
    if (has('name')) changes.name = name.data
    if (has('type')) changes.node_type = form.type
    if (has('subtype') || has('type')) changes.subtype = form.subtype || null
    if (has('notes')) changes.notes = form.notes.trim() || null
    if (has('arrival')) {
      changes.arrival_at = draft.arrival_at
      changes.arrival_time_tbd = draft.arrival_time_tbd
    }
    if (has('departure')) {
      changes.departure_at = draft.departure_at
      changes.departure_time_tbd = draft.departure_time_tbd
    }
    if (has('tentative')) changes.schedule_tentative = form.tentative
    if (Object.keys(changes).length === 0) return

    setSaving(true)
    const r = await route.updateStop(stop, changes)
    setSaving(false)
    if (r.ok) {
      setMessage({ kind: 'success', text: 'Saved.' })
      draftState.clear(dirtyKeys)
    } else setMessage({ kind: 'error', text: r.error })
  }

  const earlier = checkMove(model, stop.id, 'earlier')
  const later = checkMove(model, stop.id, 'later')
  const sections = allowedSections(model, stop.id)
  const del = canDeleteStop(stop)

  async function act(fn: () => Promise<{ ok: true } | { ok: false; error: string }>) {
    setMessage(null)
    const r = await fn()
    if (!r.ok) setMessage({ kind: 'error', text: r.error })
  }

  return (
    <div className="flex flex-col gap-5">
      <ConflictNotice kind="stop" fields={conflicts.map((k) => STOP_FIELD_LABEL[k])} onKeepMine={() => conflicts.forEach(draftState.keepMine)} onUseTheirs={() => conflicts.forEach(draftState.useTheirs)} />
      {!editable && <Alert variant="info">You can view this trip but not change it.</Alert>}

      <fieldset disabled={!editable || route.busy}>
        <legend className="mb-2 text-sm font-medium">Status</legend>
        <div className="grid grid-cols-2 gap-2 sm:grid-cols-4">
          {STATUSES.map((s) => (
            <button
              key={s}
              type="button"
              aria-pressed={stop.status === s}
              onClick={() => {
                if (s !== stop.status) void act(() => route.updateStop(stop, { status: s }, { status: stop.status }))
              }}
              className={
                'min-h-11 rounded-md border px-2 text-sm font-medium disabled:opacity-60 ' +
                (stop.status === s ? 'border-forest bg-forest/10 text-forest-deep' : 'border-line-strong bg-surface hover:border-forest')
              }
            >
              {STATUS_LABEL[s]}
            </button>
          ))}
        </div>
        <p className="mt-2 text-sm text-ink-muted">Saved as soon as you pick it. Nothing changes status automatically.</p>
      </fieldset>

      <form onSubmit={save} noValidate className="flex flex-col gap-4">
        <TextField label="Name" value={form.name} onChange={(e) => set('name', e.target.value)} error={errors.name} maxLength={120} disabled={!editable} />
        <SelectField
          label="Category"
          value={form.type}
          onChange={(e) => {
            set('type', e.target.value as StopType)
            set('subtype', '')
          }}
          disabled={!editable || !!stop.anchor}
          hint={stop.anchor ? 'The start, destination and return point are always places.' : undefined}
        >
          {/* The legacy "Place" category is only listed for stops that already use it (the fixed anchors). */}
          {STOP_TYPES.filter((t) => t.type !== 'location_group' || stop.node_type === 'location_group').map((t) => (
            <option key={t.type} value={t.type}>
              {t.label}
            </option>
          ))}
        </SelectField>
        {SUBTYPES[form.type].length > 0 && (
          <SelectField label="Kind (optional)" value={form.subtype} onChange={(e) => set('subtype', e.target.value)} disabled={!editable} hint="Changes the icon and label.">
            <option value="">—</option>
            {SUBTYPES[form.type].map((s) => (
              <option key={s.value} value={s.value}>
                {s.label}
              </option>
            ))}
          </SelectField>
        )}
        <section aria-labelledby="schedule-heading" className="flex flex-col gap-3 rounded-md border border-line bg-paper-deep/40 p-3">
          <div>
            <h3 id="schedule-heading" className="text-base">
              Schedule
            </h3>
            <p className="text-sm text-ink-muted">
              {stopTimingLabel(draft, tz)}
              {duration ? ` · ${duration}` : ''}
              {form.tentative ? ' · tentative' : ''}
            </p>
          </div>
          <DateTimeInput
            label={stop.node_type === 'accommodation' || form.type === 'accommodation' ? 'Check-in / arrival' : 'Arrival'}
            value={form.arrival}
            onChange={(v) => set('arrival', v)}
            disabled={!editable}
          />
          <DateTimeInput
            label={stop.node_type === 'accommodation' || form.type === 'accommodation' ? 'Check-out / departure' : 'Departure'}
            value={form.departure}
            onChange={(v) => set('departure', v)}
            disabled={!editable}
            error={intervalError}
            min={form.arrival.date || undefined}
          />
          <label className="flex min-h-11 items-center gap-2 text-sm">
            <input
              type="checkbox"
              className="size-5 accent-forest"
              checked={form.tentative}
              onChange={(e) => set('tentative', e.target.checked)}
              disabled={!editable}
            />
            These timings are tentative
          </label>
          {offers.map((o) => (
            <button
              key={o.kind}
              type="button"
              disabled={!editable}
              onClick={() => set(o.kind === 'stop_arrival_from_leg' ? 'arrival' : 'departure', toDateTimeInputs(o.value, tz))}
              className="min-h-11 rounded-md border border-forest/40 px-3 text-left text-sm font-semibold text-forest hover:bg-forest/10 disabled:opacity-50"
            >
              {o.kind === 'stop_arrival_from_leg' ? 'Use the arriving journey’s time' : 'Use the leaving journey’s time'} (
              {formatPoint(o.value, tz)}) — then save
            </button>
          ))}
          <WarningList warnings={warnings} />
          <p className="text-xs text-ink-muted">Dates and times are in the trip’s timezone ({tz}).</p>
        </section>
        <TextAreaField label="Notes" value={form.notes} onChange={(e) => set('notes', e.target.value)} error={errors.notes} maxLength={2000} disabled={!editable} />
        {message && <Alert variant={message.kind}>{message.text}</Alert>}
        {editable && (
          <Button type="submit" loading={saving} disabled={!dirty || route.busy || !!intervalError || conflicts.length > 0}>
            Save changes
          </Button>
        )}
      </form>

      <ParticipantSelector
        kind="stop"
        participation={participation}
        editable={editable}
        busy={route.busy}
        onChange={(mode, add, remove) => route.setParticipants('stop', stop.id, mode, add, remove)}
      />

      <ContextExpenses kind="stop" item={stop} editable={editable} />

      {editable && (
        <section aria-labelledby="pos-heading" className="border-t border-line pt-4">
          <h3 id="pos-heading" className="text-base">
            Place in the route
          </h3>
          <p className="mb-3 text-sm text-ink-muted">
            This changes the itinerary order (not where the card sits on the canvas). {stop.anchor && 'The start, main destination and return point stay in place.'}
          </p>
          {!stop.anchor && (
            <div className="flex flex-col gap-3">
              <div className="grid grid-cols-2 gap-2">
                <Button
                  type="button"
                  variant="secondary"
                  disabled={!earlier.ok || route.busy}
                  onClick={() => void act(() => route.moveStop(stop.id, 'earlier'))}
                >
                  <ArrowLeft className="size-4" aria-hidden="true" /> Move earlier
                </Button>
                <Button
                  type="button"
                  variant="secondary"
                  disabled={!later.ok || route.busy}
                  onClick={() => void act(() => route.moveStop(stop.id, 'later'))}
                >
                  Move later <ArrowRight className="size-4" aria-hidden="true" />
                </Button>
              </div>
              {(!earlier.ok || !later.ok) && (
                <p className="text-sm text-ink-muted">
                  {!earlier.ok ? `Earlier: ${earlier.reason}` : ''} {!later.ok ? `Later: ${later.reason}` : ''}
                </p>
              )}
              <SelectField
                label="Chapter"
                value={stop.section}
                onChange={(e) => void act(() => route.setStopSection(stop.id, e.target.value as RouteSection))}
                disabled={route.busy || sections.length < 2}
                hint={
                  stop.group_id
                    ? 'A stop follows its location group’s chapter. Change the chapter from the group’s details.'
                    : sections.length < 2
                      ? 'This stop sits between two stops of the same chapter. Move it earlier or later to cross into another chapter.'
                      : 'Switches chapter without changing the order.'
                }
              >
                {(sections.length ? sections : [stop.section]).map((s) => (
                  <option key={s} value={s}>
                    {SECTION_LABEL[s].title}
                  </option>
                ))}
              </SelectField>
            </div>
          )}
        </section>
      )}

      <StopGroupSection stop={stop} onSelect={onSelect} act={act} />

      {editable && (
        <section className="border-t border-line pt-4">
          {del.ok ? (
            <button
              type="button"
              onClick={() => setConfirmDelete(true)}
              disabled={route.busy}
              className="inline-flex min-h-11 w-full items-center justify-center gap-2 rounded-md border border-danger/50 px-4 text-sm font-semibold text-danger hover:bg-danger-soft disabled:opacity-60"
            >
              <Trash2 className="size-4" aria-hidden="true" /> Delete this stop
            </button>
          ) : (
            <p className="text-sm text-ink-muted">{del.reason}</p>
          )}
        </section>
      )}

      <DeleteStopDialog stop={stop} open={confirmDelete} onClose={() => setConfirmDelete(false)} onDeleted={onGone} />
    </div>
  )
}

function DeleteStopDialog({ stop, open, onClose, onDeleted }: { stop: Stop; open: boolean; onClose: () => void; onDeleted: () => void }) {
  const route = useRoute()
  const model = route.model!
  const [error, setError] = useState<string | null>(null)
  const [working, setWorking] = useState(false)

  const i = model.stops.findIndex((s) => s.id === stop.id)
  const before = model.stops[i - 1]
  const after = model.stops[i + 1]
  const lost = [model.legBefore.get(stop.id), model.legAfter.get(stop.id)].filter((l): l is Leg => !!l && legHasInfo(l))
  const { totals } = useExpenses()
  const kept = [totals.stops.get(stop.id), totals.legs.get(model.legBefore.get(stop.id)?.id ?? ''), totals.legs.get(model.legAfter.get(stop.id)?.id ?? '')].reduce(
    (n, t) => n + (t?.count ?? 0),
    0,
  )

  async function confirm() {
    setWorking(true)
    setError(null)
    const r = await route.deleteStop(stop.id)
    setWorking(false)
    if (r.ok) {
      onClose()
      onDeleted()
    } else setError(r.error)
  }

  return (
    <Dialog open={open} onClose={onClose} title="Delete this stop?">
      <div className="flex flex-col gap-4">
        <p>
          <strong>{stop.name}</strong> will be removed from the route.
          {before && after && (
            <>
              {' '}
              <strong>{before.name}</strong> will connect directly to <strong>{after.name}</strong>, with no travel mode chosen.
            </>
          )}
        </p>
        {lost.length > 0 && (
          <Alert variant="info" title="Connection details will be dropped">
            The connections to and from this stop have details ({lost.map((l) => modeLabel(l.mode)).join(', ')}
            {lost.some((l) => l.notes) ? ', notes' : ''}). The new connection starts empty.
          </Alert>
        )}
        {kept > 0 && (
          <Alert variant="info" title={`${kept} ${kept === 1 ? 'expense stays' : 'expenses stay'} in the ledger`}>
            Expenses recorded on this stop or its connections are never deleted. They keep counting in totals and balances, and the expense list shows them as
            “removed stop / journey”, where they can still be edited or linked elsewhere.
          </Alert>
        )}
        {error && <Alert variant="error">{error}</Alert>}
        <div className="flex flex-wrap justify-end gap-2">
          <Button variant="ghost" onClick={onClose} data-autofocus>
            Keep it
          </Button>
          <button
            type="button"
            onClick={() => void confirm()}
            disabled={working}
            className="inline-flex min-h-11 items-center justify-center rounded-md bg-danger px-4 text-sm font-semibold text-paper hover:opacity-90 disabled:opacity-60"
          >
            {working ? 'Deleting…' : 'Delete stop'}
          </button>
        </div>
      </div>
    </Dialog>
  )
}

// ------------------------------------------------- stop: location group ----

type Act = (fn: () => Promise<{ ok: true } | { ok: false; error: string }>) => Promise<void>

/** Which location group a stop belongs to, and the safe ways to change that. */
function StopGroupSection({ stop, onSelect, act }: { stop: Stop; onSelect: (s: Selection) => void; act: Act }) {
  const route = useRoute()
  const model = route.model!
  const editable = route.canEdit
  const group = stop.group_id ? model.groupById.get(stop.group_id) : undefined
  const [newName, setNewName] = useState('')
  const [nameError, setNameError] = useState<string | undefined>()

  if (!group && !editable) return null
  const leave = canLeaveGroup(model, stop.id)
  const joinable = joinableGroups(model, stop.id)
  const canStartGroup = !group && stop.anchor !== 'origin' && stop.anchor !== 'return'

  async function create(e: FormEvent) {
    e.preventDefault()
    const parsed = groupNameSchema.safeParse(newName)
    if (!parsed.success) return setNameError(parsed.error.issues[0]?.message)
    setNameError(undefined)
    await act(async () => {
      const r = await route.createGroup({ name: parsed.data, firstStopId: stop.id })
      if (r.ok) setNewName('')
      return r
    })
  }

  return (
    <section aria-labelledby="grp-heading" className="border-t border-line pt-4">
      <h3 id="grp-heading" className="text-base">
        Location group
      </h3>
      {group ? (
        <div className="mt-1 flex flex-col gap-3">
          <p className="text-sm">
            Part of{' '}
            <button type="button" onClick={() => onSelect({ kind: 'group', id: group.id })} className="min-h-11 font-semibold text-terracotta-deep underline">
              {group.name}
            </button>{' '}
            · {SECTION_LABEL[stop.section].title}
          </p>
          {editable &&
            (leave.ok ? (
              <Button type="button" variant="secondary" disabled={route.busy} onClick={() => void act(() => route.setStopGroup(stop.id, null))}>
                <LogOut className="size-4" aria-hidden="true" /> Remove from {group.name}
              </Button>
            ) : (
              <p className="text-sm text-ink-muted">{leave.reason}</p>
            ))}
          <p className="text-sm text-ink-muted">Removing a stop from a group keeps the stop, its connections and notes.</p>
        </div>
      ) : (
        <div className="mt-1 flex flex-col gap-3">
          <p className="text-sm text-ink-muted">Not in a group. Groups gather nearby stops — like everything in one city — into one card.</p>
          {joinable.map((g) => (
            <Button key={g.id} type="button" variant="secondary" disabled={route.busy} onClick={() => void act(() => route.setStopGroup(stop.id, g.id))}>
              <MapPinned className="size-4" aria-hidden="true" /> Add to {g.name}
            </Button>
          ))}
          {canStartGroup && (
            <form onSubmit={create} noValidate className="flex flex-col gap-2">
              <TextField
                label="Start a new group with this stop"
                value={newName}
                onChange={(e) => setNewName(e.target.value)}
                error={nameError}
                placeholder="e.g. Delhi"
                maxLength={80}
                autoComplete="off"
              />
              <Button type="submit" variant="secondary" disabled={route.busy}>
                Create group
              </Button>
            </form>
          )}
        </div>
      )}
    </section>
  )
}

// ------------------------------------------------------------------ group ----

type GroupDetailsProps = {
  group: LocationGroup
  onSelect: (s: Selection) => void
  onGone: () => void
  collapsed: boolean
  onToggle: (collapse: boolean) => void
  onAddStop: () => void
}

function GroupDetails({ group, onSelect, onGone, collapsed, onToggle, onAddStop }: GroupDetailsProps) {
  const route = useRoute()
  const { trip } = useTripWorkspace()
  const model = route.model!
  const editable = route.canEdit
  const stops = model.groupStops.get(group.id) ?? []
  const dates = groupDateSummary(stops, trip.timezone, trip.start_date)
  // Groups have no participants of their own: summarise their stops (edit them on each stop).
  const windows = useParticipationWindows()
  const people = groupParticipationSummary(stops.map((st) => stopParticipation(st, windows, trip.timezone)), windows.length)

  const [base, setBase] = useState(() => ({ version: group.version, name: group.name, notes: group.notes ?? '' }))
  const [name, setName] = useState(base.name)
  const [notes, setNotes] = useState(base.notes)
  const [errors, setErrors] = useState<{ name?: string; notes?: string }>({})
  const [message, setMessage] = useState<{ kind: 'error' | 'success'; text: string } | null>(null)
  const [saving, setSaving] = useState(false)
  const [confirmUngroup, setConfirmUngroup] = useState(false)

  const stale = group.version !== base.version
  const dirty = name !== base.name || notes !== base.notes

  function reloadLatest() {
    const next = { version: group.version, name: group.name, notes: group.notes ?? '' }
    setBase(next)
    setName(next.name)
    setNotes(next.notes)
    setErrors({})
    setMessage(null)
  }

  async function save(e: FormEvent) {
    e.preventDefault()
    const n = groupNameSchema.safeParse(name)
    const t = notesSchema.safeParse(notes)
    if (!n.success || !t.success) {
      setErrors({ name: n.success ? undefined : n.error.issues[0]?.message, notes: t.success ? undefined : t.error.issues[0]?.message })
      return
    }
    setErrors({})
    const changes: GroupChanges = {}
    if (n.data !== base.name) changes.name = n.data
    if (notes !== base.notes) changes.notes = notes.trim() || null
    if (Object.keys(changes).length === 0) return
    setSaving(true)
    const r = await route.updateGroup({ ...group, version: base.version }, changes)
    setSaving(false)
    if (r.ok) {
      setMessage({ kind: 'success', text: 'Saved.' })
      setBase((b) => ({ version: b.version + 1, name: n.data, notes }))
      setName(n.data)
    } else setMessage({ kind: 'error', text: r.error })
  }

  async function act(fn: () => Promise<{ ok: true } | { ok: false; error: string }>) {
    setMessage(null)
    const r = await fn()
    if (!r.ok) setMessage({ kind: 'error', text: r.error })
  }

  const earlier = checkGroupMove(model, group.id, 'earlier')
  const later = checkGroupMove(model, group.id, 'later')
  const sections = groupSectionOptions(model, group.id)
  const { before, after } = joinableNeighbours(model, group.id)
  const section = stops[0]?.section ?? 'exploration'

  return (
    <div className="flex flex-col gap-5">
      {!editable && <Alert variant="info">You can view this trip but not change it.</Alert>}
      <p className="text-sm text-ink-muted">
        {stops.length} {stops.length === 1 ? 'stop' : 'stops'} · {SECTION_LABEL[section].title}
        {dates ? ` · ${dates}` : ''}
      </p>
      {people && (
        <p className="-mt-3 text-sm text-ink-muted">
          <span className="font-medium text-ink">Taking part:</span> {people}. Choose people on each stop or journey.
        </p>
      )}

      <Button type="button" variant="secondary" onClick={() => onToggle(!collapsed)}>
        {collapsed ? <ChevronsUpDown className="size-4" aria-hidden="true" /> : <ChevronsDownUp className="size-4" aria-hidden="true" />}
        {collapsed ? 'Expand on canvas' : 'Collapse on canvas'}
      </Button>
      <p className="-mt-3 text-xs text-ink-muted">Expanding or collapsing only changes your own screen.</p>

      {stale && (
        <Alert variant="info" title="Someone else updated this group">
          <p>Saving your edits will be refused to avoid overwriting their change.</p>
          <button type="button" onClick={reloadLatest} className="mt-1 min-h-11 font-semibold text-forest underline">
            Discard my edits and show the latest
          </button>
        </Alert>
      )}
      <form onSubmit={save} noValidate className="flex flex-col gap-4">
        <TextField label="Group name" value={name} onChange={(e) => setName(e.target.value)} error={errors.name} maxLength={80} disabled={!editable} />
        <TextAreaField label="Notes" value={notes} onChange={(e) => setNotes(e.target.value)} error={errors.notes} maxLength={2000} disabled={!editable} />
        {message && <Alert variant={message.kind}>{message.text}</Alert>}
        {editable && (
          <Button type="submit" loading={saving} disabled={!dirty || route.busy}>
            Save changes
          </Button>
        )}
      </form>

      <section aria-labelledby="gstops-heading" className="border-t border-line pt-4">
        <h3 id="gstops-heading" className="text-base">
          Stops in this group
        </h3>
        <ol className="mt-2 flex flex-col gap-1">
          {stops.map((s, i) => (
            <li key={s.id}>
              <button
                type="button"
                onClick={() => onSelect({ kind: 'stop', id: s.id })}
                className="flex min-h-11 w-full items-center gap-2 rounded-md px-2 text-left text-sm hover:bg-forest/10"
              >
                <span className="w-5 text-right text-xs tabular-nums text-ink-muted">{i + 1}</span>
                <StopIcon type={s.node_type} subtype={s.subtype} className="size-4 shrink-0 text-forest" />
                <span className="min-w-0 flex-1 truncate font-medium">{s.name}</span>
                <span className="text-xs text-ink-muted">{subtypeLabel(s.node_type, s.subtype) ?? stopTypeLabel(s.node_type)}</span>
              </button>
            </li>
          ))}
        </ol>
        {editable && (
          <div className="mt-3 flex flex-col gap-2">
            <Button type="button" variant="secondary" disabled={route.busy} onClick={onAddStop}>
              <Plus className="size-4" aria-hidden="true" /> Add a stop to this group
            </Button>
            {before && (
              <Button type="button" variant="ghost" disabled={route.busy} onClick={() => void act(() => route.setStopGroup(before.id, group.id))}>
                Bring in “{before.name}” (just before)
              </Button>
            )}
            {after && (
              <Button type="button" variant="ghost" disabled={route.busy} onClick={() => void act(() => route.setStopGroup(after.id, group.id))}>
                Bring in “{after.name}” (just after)
              </Button>
            )}
            <p className="text-sm text-ink-muted">Use + on a connection inside the group to add a stop between two of its stops.</p>
          </div>
        )}
      </section>

      {editable && (
        <section aria-labelledby="gpos-heading" className="border-t border-line pt-4">
          <h3 id="gpos-heading" className="text-base">
            Place in the route
          </h3>
          <p className="mb-3 text-sm text-ink-muted">Moves the whole group, with all its stops, past the next stop or group.</p>
          <div className="grid grid-cols-2 gap-2">
            <Button type="button" variant="secondary" disabled={!earlier.ok || route.busy} onClick={() => void act(() => route.moveGroup(group.id, 'earlier'))}>
              <ArrowLeft className="size-4" aria-hidden="true" /> Move earlier
            </Button>
            <Button type="button" variant="secondary" disabled={!later.ok || route.busy} onClick={() => void act(() => route.moveGroup(group.id, 'later'))}>
              Move later <ArrowRight className="size-4" aria-hidden="true" />
            </Button>
          </div>
          {(!earlier.ok || !later.ok) && (
            <p className="mt-2 text-sm text-ink-muted">
              {!earlier.ok ? `Earlier: ${earlier.reason}` : ''} {!later.ok ? `Later: ${later.reason}` : ''}
            </p>
          )}
          <div className="mt-3">
            <SelectField
              label="Chapter"
              value={section}
              onChange={(e) => void act(() => route.setGroupSection(group.id, e.target.value as RouteSection))}
              disabled={route.busy || sections.length < 2}
              hint={
                sections.length < 2
                  ? stops.some((s) => s.anchor)
                    ? 'This group holds a fixed point of the trip, so its chapter stays.'
                    : 'The group sits between stops of one chapter. Move it earlier or later to cross chapters.'
                  : 'Moves every stop of the group to this chapter without changing the order.'
              }
            >
              {(sections.length ? sections : [section]).map((s) => (
                <option key={s} value={s}>
                  {SECTION_LABEL[s].title}
                </option>
              ))}
            </SelectField>
          </div>
        </section>
      )}

      {editable && (
        <section className="border-t border-line pt-4">
          <Button type="button" variant="secondary" disabled={route.busy} onClick={() => setConfirmUngroup(true)}>
            <Ungroup className="size-4" aria-hidden="true" /> Ungroup
          </Button>
          <p className="mt-2 text-sm text-ink-muted">Removes the group only. Every stop, connection and note stays in the route.</p>
        </section>
      )}

      <Dialog open={confirmUngroup} onClose={() => setConfirmUngroup(false)} title={`Ungroup ${group.name}?`}>
        <div className="flex flex-col gap-4">
          <p>
            The {stops.length} {stops.length === 1 ? 'stop' : 'stops'} of <strong>{group.name}</strong> stay exactly where they are in the route, with
            their connections and notes. Only the group (its name and notes) is removed.
          </p>
          <div className="flex flex-wrap justify-end gap-2">
            <Button variant="ghost" onClick={() => setConfirmUngroup(false)} data-autofocus>
              Keep the group
            </Button>
            <Button
              onClick={() =>
                void route.ungroup(group.id).then((r) => {
                  setConfirmUngroup(false)
                  if (r.ok) onGone()
                  else setMessage({ kind: 'error', text: r.error })
                })
              }
              loading={route.busy}
            >
              Ungroup
            </Button>
          </div>
        </div>
      </Dialog>
    </div>
  )
}

// -------------------------------------------------------------------- leg ----

type LegForm = { notes: string; dep: DateTimeValue; arr: DateTimeValue }
const LEG_FIELD_LABEL: Record<keyof LegForm, string> = { notes: 'booking notes', dep: 'departure', arr: 'arrival' }

function LegDetails({ leg }: { leg: Leg }) {
  const route = useRoute()
  const { trip } = useTripWorkspace()
  const model = route.model!
  const tz = trip.timezone
  const editable = route.canEdit
  const from = model.stopById.get(leg.from_stop_id)
  const to = model.stopById.get(leg.to_stop_id)

  const formOf = (l: Leg): LegForm => ({
    notes: l.notes ?? '',
    dep: toDateTimeInputs(legDeparture(l), tz),
    arr: toDateTimeInputs(legArrival(l), tz),
  })
  const draftState = useFieldDraft<LegForm>(formOf(leg), { dep: sameDT, arr: sameDT })
  const { form, dirty: dirtyKeys, conflicts } = draftState
  const { notes, dep, arr } = form
  const setNotes = (v: string) => draftState.set('notes', v)
  const setDep = (v: DateTimeValue) => draftState.set('dep', v)
  const setArr = (v: DateTimeValue) => draftState.set('arr', v)
  const [notesError, setNotesError] = useState<string | undefined>()
  const [message, setMessage] = useState<{ kind: 'error' | 'success'; text: string } | null>(null)
  const [saving, setSaving] = useState(false)
  const dirty = dirtyKeys.length > 0
  const windows = useParticipationWindows()
  const participation = legParticipation(leg, windows, tz)

  // Live checks on what the form would save.
  const d = fromDateTimeInputs(dep.date, dep.time, tz)
  const a = fromDateTimeInputs(arr.date, arr.time, tz)
  const draft: Leg = { ...leg, departure_at: d.iso, departure_time_tbd: d.tbd, arrival_at: a.iso, arrival_time_tbd: a.tbd }
  const dPoint = legDeparture(draft)
  const aPoint = legArrival(draft)
  const intervalError = dPoint && aPoint && compareTimes(dPoint, aPoint, tz) > 0 ? 'Arrival can’t be earlier than departure.' : undefined
  const journey = journeyTiming(draft, tz)
  const warnings =
    timingWarnings(
      {
        stops: model.stops,
        stopById: model.stopById,
        legBefore: model.legBefore,
        legAfter: new Map([...model.legAfter].map(([k, l]) => [k, l.id === leg.id ? draft : l])),
      },
      tz,
      trip.start_date,
      trip.end_date,
    ).legs.get(leg.id) ?? []
  // Stop -> journey offers fill this form; journey -> stop offers write that stop when clicked.
  const offers = legSyncActions(draft, from, to, tz)

  async function chooseMode(mode: TransportMode) {
    if (mode === leg.mode) return
    setMessage(null)
    const r = await route.updateLeg(leg, { mode }, { mode: leg.mode })
    if (!r.ok) setMessage({ kind: 'error', text: r.error })
  }

  async function applyOffer(o: SyncAction) {
    setMessage(null)
    if (o.kind === 'leg_departure_from_stop') return setDep(toDateTimeInputs(o.value, tz))
    if (o.kind === 'leg_arrival_from_stop') return setArr(toDateTimeInputs(o.value, tz))
    // Writing a neighbouring stop: an explicit click, version-guarded like any stop edit.
    const target = model.stopById.get(o.stopId)
    if (!target) return
    const changes: StopChanges =
      o.kind === 'stop_departure_from_leg'
        ? { departure_at: o.value.iso, departure_time_tbd: o.value.tbd }
        : { arrival_at: o.value.iso, arrival_time_tbd: o.value.tbd }
    const r = await route.updateStop(target, changes)
    setMessage(r.ok ? { kind: 'success', text: `${target.name} updated.` } : { kind: 'error', text: r.error })
  }

  async function save(e: FormEvent) {
    e.preventDefault()
    const parsed = notesSchema.safeParse(notes)
    if (!parsed.success) {
      setNotesError(parsed.error.issues[0]?.message)
      return
    }
    setNotesError(undefined)
    if (intervalError || conflicts.length > 0) return
    const changes: LegChanges = {}
    if (dirtyKeys.includes('notes')) changes.notes = notes.trim() || null
    if (dirtyKeys.includes('dep')) {
      changes.departure_at = d.iso
      changes.departure_time_tbd = d.tbd
    }
    if (dirtyKeys.includes('arr')) {
      changes.arrival_at = a.iso
      changes.arrival_time_tbd = a.tbd
    }
    if (Object.keys(changes).length === 0) return
    setSaving(true)
    const r = await route.updateLeg(leg, changes)
    setSaving(false)
    if (r.ok) {
      setMessage({ kind: 'success', text: 'Saved.' })
      draftState.clear(dirtyKeys)
    } else setMessage({ kind: 'error', text: r.error })
  }

  return (
    <div className="flex flex-col gap-5">
      {!editable && <Alert variant="info">You can view this trip but not change it.</Alert>}

      <fieldset disabled={!editable || route.busy}>
        <legend className="mb-2 text-sm font-medium">How do you travel?</legend>
        <div className="grid grid-cols-2 gap-2">
          {TRANSPORT_MODES.map((m) => {
            const active = leg.mode === m.mode
            return (
              <button
                key={m.mode}
                type="button"
                aria-pressed={active}
                onClick={() => void chooseMode(m.mode)}
                className={
                  'flex min-h-11 items-center gap-2 rounded-md border px-3 text-left text-sm font-medium disabled:opacity-60 ' +
                  (active ? 'border-forest bg-forest/10 text-forest-deep' : 'border-line-strong bg-surface hover:border-forest')
                }
              >
                <ModeIcon mode={m.mode} className="size-4 shrink-0" />
                <span>{m.label}</span>
              </button>
            )
          })}
        </div>
        <p className="mt-2 text-sm text-ink-muted">The mode is saved as soon as you pick it.</p>
      </fieldset>

      <ConflictNotice kind="connection" fields={conflicts.map((k) => LEG_FIELD_LABEL[k])} onKeepMine={() => conflicts.forEach(draftState.keepMine)} onUseTheirs={() => conflicts.forEach(draftState.useTheirs)} />
      <form onSubmit={save} noValidate className="flex flex-col gap-4">
        <section aria-labelledby="journey-heading" className="flex flex-col gap-3 rounded-md border border-line bg-paper-deep/40 p-3">
          <div>
            <h3 id="journey-heading" className="text-base">
              Journey times
            </h3>
            <p className="flex flex-wrap items-center gap-2 text-sm text-ink-muted">
              <span>{legTimingLabel(draft, tz) ?? 'No times yet'}</span>
              {journey.overnight && <OvernightChip days={journey.daysLater} />}
            </p>
          </div>
          <DateTimeInput label="Departs" value={dep} onChange={setDep} disabled={!editable} />
          <DateTimeInput label="Arrives" value={arr} onChange={setArr} disabled={!editable} error={intervalError} min={dep.date || undefined} />
          {journey.overnight && (
            <p className="text-sm text-ink-muted">
              One journey across {journey.daysLater === 1 ? 'midnight' : `${journey.daysLater} midnights`}. It stays a single connection — no stop is added at midnight.
            </p>
          )}
          {offers.length > 0 && (
            <div className="flex flex-col gap-2">
              <p className="text-sm font-medium">Line up with the stops</p>
              {offers.map((o) => (
                <button
                  key={o.kind}
                  type="button"
                  disabled={!editable || route.busy}
                  onClick={() => void applyOffer(o)}
                  className="min-h-11 rounded-md border border-forest/40 px-3 text-left text-sm font-semibold text-forest hover:bg-forest/10 disabled:opacity-50"
                >
                  {o.label}
                  {o.kind.startsWith('leg_') ? ' — then save' : ''}
                </button>
              ))}
            </div>
          )}
          <WarningList warnings={warnings} />
          <p className="text-xs text-ink-muted">Dates and times are in the trip’s timezone ({tz}). Leave a time empty if it isn’t known yet.</p>
        </section>
        <TextAreaField
          label="Booking notes"
          value={notes}
          onChange={(e) => setNotes(e.target.value)}
          error={notesError}
          maxLength={2000}
          disabled={!editable}
          placeholder="Booking reference, platform, pickup point…"
        />
        {message && <Alert variant={message.kind}>{message.text}</Alert>}
        {editable && (
          <Button type="submit" loading={saving} disabled={!dirty || route.busy || !!intervalError || conflicts.length > 0}>
            Save notes and times
          </Button>
        )}
      </form>

      <ParticipantSelector
        kind="leg"
        participation={participation}
        editable={editable}
        busy={route.busy}
        onChange={(mode, add, remove) => route.setParticipants('leg', leg.id, mode, add, remove)}
      />

      <ContextExpenses kind="leg" item={leg} editable={editable} />
    </div>
  )
}
