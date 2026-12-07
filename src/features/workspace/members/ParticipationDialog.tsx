import { useState, type FormEvent } from 'react'
import { Clock } from 'lucide-react'
import type { Stop } from '@/domain/route'
import { formatPoint, fromDateTimeInputs, stopArrival, stopDeparture, toDateTimeInputs, type TimePoint } from '@/domain/timing'
import { useTripWorkspace } from '@/features/workspace/workspaceContext'
import { errorText } from '@/hooks/useAsyncData'
import { formatInstantDate } from '@/lib/format'
import { setParticipation, type WorkspaceMember } from '@/services/trips'
import { Alert } from '@/ui/Alert'
import { Button } from '@/ui/Button'
import { Dialog } from '@/ui/Dialog'
import { SelectField } from '@/ui/SelectField'

type Props = {
  member: WorkspaceMember
  stops: readonly Stop[]
  open: boolean
  onClose: () => void
}

type DT = { date: string; time: string }

const inputClass = 'min-h-11 w-full rounded-md border border-line-strong bg-surface px-3 text-base disabled:opacity-60'

/** A date + REQUIRED time (participation cutoffs have time-level precision), in the trip timezone. */
function DateTime({ legend, value, onChange, error }: { legend: string; value: DT; onChange: (v: DT) => void; error?: string }) {
  return (
    <fieldset>
      <legend className="mb-1 text-sm font-medium">{legend}</legend>
      <div className="grid grid-cols-2 gap-2">
        <label className="flex flex-col gap-1 text-xs text-ink-muted">
          Date
          <input type="date" required className={inputClass} value={value.date} onChange={(e) => onChange({ ...value, date: e.target.value })} aria-invalid={!!error} />
        </label>
        <label className="flex flex-col gap-1 text-xs text-ink-muted">
          Time
          <input type="time" required className={inputClass} value={value.time} onChange={(e) => onChange({ ...value, time: e.target.value })} aria-invalid={!!error} />
        </label>
      </div>
      {error && <p className="mt-1 text-sm font-medium text-danger">{error}</p>}
    </fieldset>
  )
}

const nowInputs = (tz: string): DT => toDateTimeInputs({ iso: new Date().toISOString(), tbd: false }, tz)

/** A stop's time as a suggestion; a date-only value suggests the start of that day. */
function suggestion(p: TimePoint | null, tz: string): { value: DT; text: string } | null {
  if (!p) return null
  const v = toDateTimeInputs(p, tz)
  return { value: { date: v.date, time: v.time || '00:00' }, text: p.tbd ? `${formatPoint(p, tz).split(' · ')[0]} (start of day — time not set)` : formatPoint(p, tz) }
}

/**
 * Admin-only editor for one member's OFFICIAL physical participation window.
 * Stop times are offered as suggestions only; nothing is copied without a click,
 * and changing a stop's schedule later never moves a confirmed window.
 */
export function ParticipationDialog({ member, stops, open, onClose }: Props) {
  return (
    <Dialog open={open} onClose={onClose} title={`Travel dates · ${member.displayName}`}>
      <ParticipationForm member={member} stops={stops} onClose={onClose} />
    </Dialog>
  )
}

function ParticipationForm({ member, stops, onClose }: Omit<Props, 'open'>) {
  const { trip, reload } = useTripWorkspace()
  const tz = trip.timezone
  const ongoing = trip.status === 'ongoing'
  const initialFrom = toDateTimeInputs({ iso: member.participates_from, tbd: false }, tz)
  const initialUntil = member.participates_until ? toDateTimeInputs({ iso: member.participates_until, tbd: false }, tz) : null

  const [from, setFrom] = useState<DT>(initialFrom)
  const [joinStop, setJoinStop] = useState(member.join_stop_id ?? '')
  const [leaves, setLeaves] = useState(!!member.participates_until)
  const [until, setUntil] = useState<DT>(initialUntil ?? { date: trip.end_date, time: '' })
  const [leaveStop, setLeaveStop] = useState(member.leave_stop_id ?? '')
  const [errors, setErrors] = useState<{ from?: string; until?: string }>({})
  const [formError, setFormError] = useState<string | null>(null)
  const [saving, setSaving] = useState(false)

  const stopById = new Map(stops.map((s) => [s.id, s]))
  const joinS = stopById.get(joinStop)
  const leaveS = stopById.get(leaveStop)
  const joinSuggestion = joinS ? suggestion(stopArrival(joinS) ?? stopDeparture(joinS), tz) : null
  const leaveSuggestion = leaveS ? suggestion(stopDeparture(leaveS) ?? stopArrival(leaveS), tz) : null
  const tripStart: DT = { date: trip.start_date, time: '00:00' }
  const newlyLeaving = leaves && !member.participates_until

  async function save(e: FormEvent) {
    e.preventDefault()
    const f = /^\d{2}:\d{2}$/.test(from.time) ? fromDateTimeInputs(from.date, from.time, tz) : { iso: null }
    const u = leaves ? (/^\d{2}:\d{2}$/.test(until.time) ? fromDateTimeInputs(until.date, until.time, tz) : { iso: null }) : { iso: null }
    const next: typeof errors = {}
    if (!f.iso) next.from = 'Choose the date and time they join the group.'
    if (leaves && !u.iso) next.until = 'Choose the date and time they leave.'
    if (f.iso && u.iso && Date.parse(u.iso) <= Date.parse(f.iso)) next.until = 'Leaving must be after joining.'
    setErrors(next)
    if (Object.keys(next).length > 0) return
    setSaving(true)
    setFormError(null)
    try {
      await setParticipation(member, { from: f.iso!, until: leaves ? u.iso : null, joinStopId: joinStop || null, leaveStopId: leaves ? leaveStop || null : null })
      await reload()
      onClose()
    } catch (err) {
      setFormError(errorText(err))
      await reload()
    } finally {
      setSaving(false)
    }
  }

  const stopOptions = stops.map((s) => (
    <option key={s.id} value={s.id}>
      {s.name}
      {stopArrival(s) ? ` · ${formatPoint(stopArrival(s)!, tz)}` : stopDeparture(s) ? ` · ${formatPoint(stopDeparture(s)!, tz)}` : ''}
    </option>
  ))

  return (
    <form onSubmit={save} noValidate className="flex flex-col gap-4">
      <p className="text-sm text-ink-muted">
        {member.displayName} joined the planning workspace on {formatInstantDate(member.joined_at)}. Travelling with the group is separate: these times decide who is
        included by default in stops, journeys and, later, expenses. Times are in the trip’s timezone ({tz}).
      </p>

      <section className="flex flex-col gap-3 rounded-md border border-line bg-paper-deep/40 p-3">
        <h3 className="text-base">Joins the group</h3>
        <SelectField label="Joining stop (optional)" value={joinStop} onChange={(e) => setJoinStop(e.target.value)} hint="Where they meet the group. It doesn’t set the time by itself.">
          <option value="">— No particular stop —</option>
          {stopOptions}
        </SelectField>
        {joinSuggestion && (
          <button type="button" onClick={() => setFrom(joinSuggestion.value)} className="min-h-11 rounded-md border border-forest/40 px-3 text-left text-sm font-semibold text-forest hover:bg-forest/10">
            Use the stop’s arrival: {joinSuggestion.text}
          </button>
        )}
        <DateTime legend="Joins at" value={from} onChange={setFrom} error={errors.from} />
        <div className="flex flex-wrap gap-2">
          <button type="button" onClick={() => setFrom(tripStart)} className="min-h-11 rounded-md px-3 text-sm font-semibold text-forest hover:bg-forest/10">
            From the start of the trip
          </button>
          {ongoing && (
            <button type="button" onClick={() => setFrom(nowInputs(tz))} className="inline-flex min-h-11 items-center gap-1 rounded-md px-3 text-sm font-semibold text-forest hover:bg-forest/10">
              <Clock className="size-4" aria-hidden="true" /> Joined just now
            </button>
          )}
        </div>
      </section>

      <section className="flex flex-col gap-3 rounded-md border border-line bg-paper-deep/40 p-3">
        <label className="flex min-h-11 items-center gap-2 text-base font-semibold">
          <input type="checkbox" className="size-5 accent-forest" checked={leaves} onChange={(e) => setLeaves(e.target.checked)} />
          Leaves before the trip ends
        </label>
        {leaves && (
          <>
            <SelectField label="Leaving stop (optional)" value={leaveStop} onChange={(e) => setLeaveStop(e.target.value)}>
              <option value="">— No particular stop —</option>
              {stopOptions}
            </SelectField>
            {leaveSuggestion && (
              <button type="button" onClick={() => setUntil(leaveSuggestion.value)} className="min-h-11 rounded-md border border-forest/40 px-3 text-left text-sm font-semibold text-forest hover:bg-forest/10">
                Use the stop’s departure: {leaveSuggestion.text}
              </button>
            )}
            <DateTime legend="Leaves at" value={until} onChange={setUntil} error={errors.until} />
            {ongoing && (
              <button type="button" onClick={() => setUntil(nowInputs(tz))} className="inline-flex min-h-11 items-center gap-1 self-start rounded-md px-3 text-sm font-semibold text-forest hover:bg-forest/10">
                <Clock className="size-4" aria-hidden="true" /> Left just now
              </button>
            )}
            <p className="text-sm text-ink-muted">
              From this moment they aren’t included by default in later stops, journeys or expenses. They keep access to the trip, the expenses, their balance
              and the final settlement — nothing is deleted.
            </p>
          </>
        )}
      </section>

      <p className="text-xs text-ink-muted">Rule: someone takes part in anything that happens from the moment they join, up to (not including) the moment they leave.</p>
      {formError && <Alert variant="error">{formError}</Alert>}
      <div className="flex flex-wrap justify-end gap-2">
        <Button type="button" variant="ghost" onClick={onClose} disabled={saving}>
          Cancel
        </Button>
        <Button type="submit" loading={saving}>
          {newlyLeaving ? 'Confirm early departure' : 'Save travel dates'}
        </Button>
      </div>
    </form>
  )
}
