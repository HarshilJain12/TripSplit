import { useRef, useState, type FormEvent, type ReactNode } from 'react'
import { validate, type FieldErrors } from '@/features/auth/schemas'
import { returnDestination } from '@/features/trips/display'
import { returnLabelFor, tripSettingsSchema, type TripFieldKey } from '@/features/trips/schemas'
import { TripDetailsFields, type TripFormValues } from '@/features/trips/TripDetailsFields'
import { TripLifecycle } from '@/features/workspace/TripLifecycle'
import { useTripWorkspace } from '@/features/workspace/workspaceContext'
import { ViewFrame } from '@/features/workspace/views/ViewFrame'
import { errorText } from '@/hooks/useAsyncData'
import { formatDateRange } from '@/lib/format'
import { updateTripSettings, type TripSettingsChanges } from '@/services/trips'
import type { Trip } from '@/types/database'
import { Alert } from '@/ui/Alert'
import { Button } from '@/ui/Button'

function initialValues(t: Trip): TripFormValues {
  return {
    name: t.name,
    origin: t.origin_label,
    destination: t.destination_label,
    startDate: t.start_date,
    endDate: t.end_date,
    returnToOrigin: t.return_label === null,
    returnLabel: t.return_label ?? '',
    currency: t.currency_code,
  }
}

/** Only the columns whose value actually differs — never the whole row. */
function diff(t: Trip, v: ReturnType<typeof tripSettingsSchema.parse>): TripSettingsChanges {
  const changes: TripSettingsChanges = {}
  if (v.name !== t.name) changes.name = v.name
  if (v.origin !== t.origin_label) changes.origin_label = v.origin
  if (v.destination !== t.destination_label) changes.destination_label = v.destination
  const ret = returnLabelFor(v)
  if (ret !== t.return_label) changes.return_label = ret
  if (v.startDate !== t.start_date) changes.start_date = v.startDate
  if (v.endDate !== t.end_date) changes.end_date = v.endDate
  return changes
}

function ReadOnlySettings({ trip, reason }: { trip: Trip; reason: string }) {
  const rows: Array<[string, string]> = [
    ['Trip name', trip.name],
    ['Starting location', trip.origin_label],
    ['Main destination', trip.destination_label],
    ['Return destination', returnDestination(trip)],
    ['Dates', formatDateRange(trip.start_date, trip.end_date)],
    ['Base currency', trip.currency_code],
  ]
  return (
    <>
      <Alert variant="info">{reason}</Alert>
      <dl className="mt-4 divide-y divide-line rounded-lg border border-line bg-surface">
        {rows.map(([k, v]) => (
          <div key={k} className="flex flex-col gap-0.5 px-4 py-3 sm:flex-row sm:gap-6">
            <dt className="text-sm font-medium text-ink-muted sm:w-48 sm:shrink-0">{k}</dt>
            <dd className="break-words">{v}</dd>
          </div>
        ))}
      </dl>
    </>
  )
}

function SettingsForm({
  trip,
  reload,
  onSaved,
}: {
  trip: Trip
  reload: () => Promise<void>
  onSaved: (message: string | null) => void
}) {
  const [values, setValues] = useState<TripFormValues>(() => initialValues(trip))
  const [errors, setErrors] = useState<FieldErrors<TripFieldKey>>({})
  const [formError, setFormError] = useState<string | null>(null)
  const [saving, setSaving] = useState(false)
  const busy = useRef(false)

  async function onSubmit(e: FormEvent<HTMLFormElement>) {
    e.preventDefault()
    if (busy.current) return
    const form = e.currentTarget
    setFormError(null)
    onSaved(null)

    const result = validate<typeof tripSettingsSchema, TripFieldKey>(tripSettingsSchema, values)
    if (!result.ok) {
      setErrors(result.errors)
      const first = (['name', 'origin', 'destination', 'startDate', 'endDate', 'returnLabel'] as const).find((k) => result.errors[k])
      if (first) (form.elements.namedItem(first) as HTMLInputElement | null)?.focus()
      return
    }
    setErrors({})

    const changes = diff(trip, result.data)
    if (Object.keys(changes).length === 0) {
      onSaved('There was nothing to change.')
      return
    }

    busy.current = true
    setSaving(true)
    try {
      await updateTripSettings(trip.id, trip.version, changes)
      onSaved('Settings saved.') // set before the reload, which re-keys (resets) this form
      await reload() // the new version arrives through the shared workspace context
    } catch (err) {
      setFormError(errorText(err))
    } finally {
      busy.current = false
      setSaving(false)
    }
  }

  return (
    <form onSubmit={onSubmit} noValidate className="flex max-w-2xl flex-col gap-4">
      {formError && <Alert variant="error">{formError}</Alert>}

      <TripDetailsFields
        values={values}
        onChange={(patch) => {
          onSaved(null)
          setValues((v) => ({ ...v, ...patch }))
        }}
        errors={errors}
        disabled={saving}
      />

      <div className="rounded-md border border-line bg-surface px-4 py-3 text-sm">
        <p className="font-medium text-ink">Base currency: {trip.currency_code}</p>
        <p className="mt-0.5 text-ink-muted">
          Fixed when the trip was created, so recorded amounts can never be silently reinterpreted. Changing it will only
          ever be possible before any expense exists.
        </p>
      </div>

      <div>
        <Button type="submit" loading={saving}>
          {saving ? 'Saving…' : 'Save changes'}
        </Button>
      </div>
    </form>
  )
}

export default function SettingsView() {
  const { trip, isAdmin, reload } = useTripWorkspace()
  // Lives here, not in the form: the form re-mounts when the saved version arrives.
  const [notice, setNotice] = useState<string | null>(null)

  let body: ReactNode
  if (trip.status === 'completed') {
    body = <ReadOnlySettings trip={trip} reason="This trip is completed, so its settings are read-only." />
  } else if (!isAdmin) {
    body = <ReadOnlySettings trip={trip} reason="Only trip admins can change these settings. You can view them here." />
  } else {
    // key={version}: after a save (or someone else's edit) the form re-initialises from the stored values.
    body = (
      <>
        {notice && (
          <div className="mb-4 max-w-2xl">
            <Alert variant="success">{notice}</Alert>
          </div>
        )}
        <SettingsForm key={trip.version} trip={trip} reload={reload} onSaved={setNotice} />
      </>
    )
  }

  return (
    <ViewFrame chapter="Trip details" title="Settings" intro="The basics every part of the trip is built around.">
      <div className="mb-5 max-w-2xl">
        <TripLifecycle />
      </div>
      {body}
    </ViewFrame>
  )
}
