import { useState, type FormEvent } from 'react'
import { ArrowLeft, ArrowRight, Trash2, X } from 'lucide-react'
import {
  allowedSections,
  canDeleteStop,
  checkMove,
  legHasInfo,
  type Leg,
  type RouteSection,
  type Stop,
  type StopStatus,
  type StopType,
  type TransportMode,
} from '@/domain/route'
import { modeLabel, SECTION_LABEL, STOP_TYPES, SUBTYPES, TRANSPORT_MODES } from '@/domain/transport'
import { fromZonedInput, toZonedInput } from '@/domain/zonedTime'
import { useTripWorkspace } from '@/features/workspace/workspaceContext'
import { Alert } from '@/ui/Alert'
import { Button } from '@/ui/Button'
import { Dialog } from '@/ui/Dialog'
import { SelectField } from '@/ui/SelectField'
import { TextAreaField } from '@/ui/TextAreaField'
import { TextField } from '@/ui/TextField'
import { ModeIcon } from './icons'
import { useRoute } from './routeContext'
import { notesSchema, stopNameSchema } from './schemas'
import type { Selection } from './TravelCanvas'
import type { StopChanges, LegChanges } from '@/services/route'

type PanelProps = { selection: NonNullable<Selection>; onClose: () => void }

/** Right-hand details panel on desktop; a bottom sheet on phones (see CanvasView). */
export function DetailsPanel({ selection, onClose }: PanelProps) {
  const route = useRoute()
  const model = route.model!
  const stop = selection.kind === 'stop' ? model.stopById.get(selection.id) : undefined
  const leg = selection.kind === 'leg' ? [...model.legAfter.values()].find((l) => l.id === selection.id) : undefined

  return (
    <div className="flex h-full flex-col">
      <div className="flex shrink-0 items-start justify-between gap-2 border-b border-line px-4 py-2">
        <div className="min-w-0 py-1.5">
          <p className="chapter text-sm">{selection.kind === 'stop' ? 'Stop' : 'Connection'}</p>
          <h2 className="truncate text-lg">
            {stop ? stop.name : leg ? `${model.stopById.get(leg.from_stop_id)?.name} → ${model.stopById.get(leg.to_stop_id)?.name}` : 'Not found'}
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
          <StopDetails key={stop.id} stop={stop} onGone={onClose} />
        ) : leg ? (
          <LegDetails key={leg.id} leg={leg} />
        ) : (
          <Alert variant="info">This item was just removed or changed by someone else.</Alert>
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
  arrival: string
  departure: string
  status: StopStatus
}

function formFor(stop: Stop, tz: string): StopForm {
  return {
    name: stop.name,
    type: stop.node_type,
    subtype: stop.subtype ?? '',
    notes: stop.notes ?? '',
    arrival: toZonedInput(stop.arrival_at, tz),
    departure: toZonedInput(stop.departure_at, tz),
    status: stop.status,
  }
}

function StopDetails({ stop, onGone }: { stop: Stop; onGone: () => void }) {
  const route = useRoute()
  const { trip } = useTripWorkspace()
  const model = route.model!
  const tz = trip.timezone
  const editable = route.canEdit

  // The form edits a snapshot taken when it opened. `baseVersion` is what Save is checked against.
  const [base, setBase] = useState(() => ({ version: stop.version, form: formFor(stop, tz) }))
  const [form, setForm] = useState<StopForm>(base.form)
  const [errors, setErrors] = useState<{ name?: string; notes?: string }>({})
  const [message, setMessage] = useState<{ kind: 'error' | 'success'; text: string } | null>(null)
  const [saving, setSaving] = useState(false)
  const [confirmDelete, setConfirmDelete] = useState(false)

  const staleSource = stop.version !== base.version
  const set = <K extends keyof StopForm>(k: K, v: StopForm[K]) => setForm((f) => ({ ...f, [k]: v }))
  const dirty = (Object.keys(form) as (keyof StopForm)[]).some((k) => form[k] !== base.form[k])

  function reloadLatest() {
    const next = { version: stop.version, form: formFor(stop, tz) }
    setBase(next)
    setForm(next.form)
    setMessage(null)
    setErrors({})
  }

  async function save(e: FormEvent) {
    e.preventDefault()
    const name = stopNameSchema.safeParse(form.name)
    const notes = notesSchema.safeParse(form.notes)
    if (!name.success || !notes.success) {
      setErrors({ name: name.success ? undefined : name.error.issues[0]?.message, notes: notes.success ? undefined : notes.error.issues[0]?.message })
      return
    }
    setErrors({})
    // Only the columns that actually changed are sent.
    const changes: StopChanges = {}
    if (form.name.trim() !== base.form.name) changes.name = name.data
    if (form.type !== base.form.type) changes.node_type = form.type
    if (form.subtype !== base.form.subtype || form.type !== base.form.type) changes.subtype = form.subtype || null
    if (form.notes !== base.form.notes) changes.notes = form.notes.trim() || null
    if (form.arrival !== base.form.arrival) changes.arrival_at = fromZonedInput(form.arrival, tz)
    if (form.departure !== base.form.departure) changes.departure_at = fromZonedInput(form.departure, tz)
    if (form.status !== base.form.status) changes.status = form.status
    if (Object.keys(changes).length === 0) return

    setSaving(true)
    const r = await route.updateStop({ ...stop, version: base.version }, changes)
    setSaving(false)
    if (r.ok) {
      setMessage({ kind: 'success', text: 'Saved.' })
      setBase((b) => ({ version: b.version + 1, form: { ...form, name: form.name.trim() } }))
    } else setMessage({ kind: 'error', text: r.error })
  }

  const warnings: string[] = []
  const a = form.arrival ? fromZonedInput(form.arrival, tz) : null
  const d = form.departure ? fromZonedInput(form.departure, tz) : null
  if (a && d && d < a) warnings.push('Departure is earlier than arrival. You can still save — just check the times.')

  const earlier = checkMove(model, stop.id, 'earlier')
  const later = checkMove(model, stop.id, 'later')
  const sections = allowedSections(model, stop.id)
  const del = canDeleteStop(stop)

  // Structural actions (move / chapter) update this stop's row once on the server; follow that
  // version bump so it isn't mistaken for somebody else's edit.
  async function act(fn: () => Promise<{ ok: true } | { ok: false; error: string }>) {
    setMessage(null)
    const inSync = base.version === stop.version
    const r = await fn()
    if (!r.ok) setMessage({ kind: 'error', text: r.error })
    else if (inSync) setBase((b) => ({ ...b, version: b.version + 1 }))
  }

  return (
    <div className="flex flex-col gap-5">
      {staleSource && (
        <Alert variant="info" title="Someone else updated this stop">
          <p>Your edits are kept below, but saving will be refused to avoid overwriting their change.</p>
          <button type="button" onClick={reloadLatest} className="mt-1 min-h-11 font-semibold text-forest underline">
            Discard my edits and show the latest
          </button>
        </Alert>
      )}
      {!editable && <Alert variant="info">You can view this trip but not change it.</Alert>}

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
          {STOP_TYPES.map((t) => (
            <option key={t.type} value={t.type}>
              {t.label}
            </option>
          ))}
        </SelectField>
        {SUBTYPES[form.type].length > 0 && (
          <SelectField label="Kind (optional)" value={form.subtype} onChange={(e) => set('subtype', e.target.value)} disabled={!editable}>
            <option value="">—</option>
            {SUBTYPES[form.type].map((s) => (
              <option key={s.value} value={s.value}>
                {s.label}
              </option>
            ))}
          </SelectField>
        )}
        {form.type === 'activity' && (
          <SelectField label="Status" value={form.status} onChange={(e) => set('status', e.target.value as StopStatus)} disabled={!editable}>
            <option value="planned">Planned</option>
            <option value="done">Done</option>
            <option value="skipped">Skipped</option>
          </SelectField>
        )}
        <TextField
          label="Arrival (optional)"
          type="datetime-local"
          value={form.arrival}
          onChange={(e) => set('arrival', e.target.value)}
          disabled={!editable}
          hint={`Times are in the trip’s timezone (${tz}).`}
        />
        <TextField label="Departure (optional)" type="datetime-local" value={form.departure} onChange={(e) => set('departure', e.target.value)} disabled={!editable} />
        {warnings.map((w) => (
          <Alert key={w} variant="info">
            {w}
          </Alert>
        ))}
        <TextAreaField label="Notes" value={form.notes} onChange={(e) => set('notes', e.target.value)} error={errors.notes} maxLength={2000} disabled={!editable} />
        {message && <Alert variant={message.kind}>{message.text}</Alert>}
        {editable && (
          <Button type="submit" loading={saving} disabled={!dirty || route.busy}>
            Save changes
          </Button>
        )}
      </form>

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
                  sections.length < 2
                    ? 'This stop sits between two stops of the same chapter. Move it earlier or later to cross into another chapter.'
                    : 'Switches chapter without changing the order.'
                }
              >
                {sections.map((s) => (
                  <option key={s} value={s}>
                    {SECTION_LABEL[s].title}
                  </option>
                ))}
              </SelectField>
            </div>
          )}
        </section>
      )}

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

// -------------------------------------------------------------------- leg ----

function LegDetails({ leg }: { leg: Leg }) {
  const route = useRoute()
  const { trip } = useTripWorkspace()
  const tz = trip.timezone
  const editable = route.canEdit

  const [base, setBase] = useState(() => ({
    version: leg.version,
    notes: leg.notes ?? '',
    dep: toZonedInput(leg.departure_at, tz),
    arr: toZonedInput(leg.arrival_at, tz),
  }))
  const [notes, setNotes] = useState(base.notes)
  const [dep, setDep] = useState(base.dep)
  const [arr, setArr] = useState(base.arr)
  const [notesError, setNotesError] = useState<string | undefined>()
  const [message, setMessage] = useState<{ kind: 'error' | 'success'; text: string } | null>(null)
  const [saving, setSaving] = useState(false)

  // `base.version` is the row version our unsaved notes/times were typed against.
  const stale = leg.version !== base.version
  const dirty = notes !== base.notes || dep !== base.dep || arr !== base.arr

  function reloadLatest() {
    const next = { version: leg.version, notes: leg.notes ?? '', dep: toZonedInput(leg.departure_at, tz), arr: toZonedInput(leg.arrival_at, tz) }
    setBase(next)
    setNotes(next.notes)
    setDep(next.dep)
    setArr(next.arr)
    setMessage(null)
  }

  async function chooseMode(mode: TransportMode) {
    if (mode === leg.mode) return
    setMessage(null)
    const inSync = base.version === leg.version
    const r = await route.updateLeg(leg, { mode })
    if (!r.ok) setMessage({ kind: 'error', text: r.error })
    // Our own mode change bumps the row version; only follow it if nothing else changed meanwhile.
    else if (inSync) setBase((b) => ({ ...b, version: b.version + 1 }))
  }

  async function save(e: FormEvent) {
    e.preventDefault()
    const parsed = notesSchema.safeParse(notes)
    if (!parsed.success) {
      setNotesError(parsed.error.issues[0]?.message)
      return
    }
    setNotesError(undefined)
    const changes: LegChanges = {}
    if (notes !== base.notes) changes.notes = notes.trim() || null
    if (dep !== base.dep) changes.departure_at = fromZonedInput(dep, tz)
    if (arr !== base.arr) changes.arrival_at = fromZonedInput(arr, tz)
    setSaving(true)
    const r = await route.updateLeg({ ...leg, version: base.version }, changes)
    setSaving(false)
    if (r.ok) {
      setMessage({ kind: 'success', text: 'Saved.' })
      setBase((b) => ({ version: b.version + 1, notes, dep, arr }))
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

      {stale && (
        <Alert variant="info" title="Someone else updated this connection">
          <p>Saving your notes or times will be refused to avoid overwriting their change.</p>
          <button type="button" onClick={reloadLatest} className="mt-1 min-h-11 font-semibold text-forest underline">
            Discard my edits and show the latest
          </button>
        </Alert>
      )}
      <form onSubmit={save} noValidate className="flex flex-col gap-4">
        <TextField label="Departs (optional)" type="datetime-local" value={dep} onChange={(e) => setDep(e.target.value)} disabled={!editable} hint={`Times are in the trip’s timezone (${tz}).`} />
        <TextField label="Arrives (optional)" type="datetime-local" value={arr} onChange={(e) => setArr(e.target.value)} disabled={!editable} />
        <TextAreaField label="Notes" value={notes} onChange={(e) => setNotes(e.target.value)} error={notesError} maxLength={2000} disabled={!editable} placeholder="Booking reference, platform, pickup point…" />
        {message && <Alert variant={message.kind}>{message.text}</Alert>}
        {editable && (
          <Button type="submit" loading={saving} disabled={!dirty || route.busy}>
            Save notes and times
          </Button>
        )}
      </form>
    </div>
  )
}
