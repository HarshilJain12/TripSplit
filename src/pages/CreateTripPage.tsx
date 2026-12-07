import { useRef, useState, type FormEvent } from 'react'
import { Link, useNavigate } from 'react-router'
import { ArrowLeft } from 'lucide-react'
import { validate, type FieldErrors } from '@/features/auth/schemas'
import { DEFAULT_CURRENCY } from '@/features/trips/currencies'
import { createTripSchema, returnLabelFor, type TripFieldKey } from '@/features/trips/schemas'
import { TripDetailsFields, type TripFormValues } from '@/features/trips/TripDetailsFields'
import { errorText } from '@/hooks/useAsyncData'
import { createTrip } from '@/services/trips'
import { Alert } from '@/ui/Alert'
import { Button } from '@/ui/Button'
import { buttonClass } from '@/ui/buttonStyles'

const EMPTY: TripFormValues = {
  name: '',
  origin: '',
  destination: '',
  startDate: '',
  endDate: '',
  returnToOrigin: true,
  returnLabel: '',
  currency: DEFAULT_CURRENCY,
}

const FOCUS_ORDER: TripFieldKey[] = ['name', 'origin', 'destination', 'startDate', 'endDate', 'returnLabel', 'currency']

export default function CreateTripPage() {
  const navigate = useNavigate()
  const [values, setValues] = useState<TripFormValues>(EMPTY)
  const [errors, setErrors] = useState<FieldErrors<TripFieldKey>>({})
  const [formError, setFormError] = useState<string | null>(null)
  const [submitting, setSubmitting] = useState(false)
  // A ref, not just state: two quick clicks must never create two trips.
  const inFlight = useRef(false)

  function change(patch: Partial<TripFormValues>) {
    setValues((v) => {
      const next = { ...v, ...patch }
      // Convenience: picking a start date proposes the same day as the end until chosen otherwise.
      if (patch.startDate && (!next.endDate || next.endDate < patch.startDate)) next.endDate = patch.startDate
      return next
    })
  }

  async function onSubmit(e: FormEvent<HTMLFormElement>) {
    e.preventDefault()
    if (inFlight.current) return
    const form = e.currentTarget
    setFormError(null)

    const result = validate<typeof createTripSchema, TripFieldKey>(createTripSchema, values)
    if (!result.ok) {
      setErrors(result.errors)
      const first = FOCUS_ORDER.find((k) => result.errors[k])
      if (first) (form.elements.namedItem(first) as HTMLElement | null)?.focus()
      return
    }
    setErrors({})

    inFlight.current = true
    setSubmitting(true)
    try {
      const id = await createTrip({
        name: result.data.name,
        origin: result.data.origin,
        destination: result.data.destination,
        startDate: result.data.startDate,
        endDate: result.data.endDate,
        currency: result.data.currency,
        returnLabel: returnLabelFor(result.data),
      })
      navigate(`/trip/${id}`, { replace: true }) // leave the form mounted-state behind; Back won't resubmit
    } catch (err) {
      // Everything the person typed stays in the form.
      setFormError(errorText(err))
      inFlight.current = false
      setSubmitting(false)
    }
  }

  return (
    <div className="mx-auto max-w-2xl px-4 py-8 sm:px-6 sm:py-12">
      <Link to="/trips" className="mb-6 inline-flex min-h-11 items-center gap-1.5 text-sm font-semibold text-forest">
        <ArrowLeft className="size-4" aria-hidden="true" />
        My trips
      </Link>

      <p className="chapter text-sm">A new chapter</p>
      <h1 className="mt-1 text-3xl sm:text-4xl">Create a trip</h1>
      <p className="mt-2 text-ink-muted">
        Just the essentials. Stops, transport, hotels and costs are added later on the trip’s canvas.
      </p>

      <form
        onSubmit={onSubmit}
        noValidate
        aria-busy={submitting}
        className="mt-6 flex flex-col gap-4 rounded-lg border border-line bg-surface p-5 shadow-card sm:p-6"
      >
        {formError && <Alert variant="error" title="We couldn’t create the trip">{formError}</Alert>}

        <TripDetailsFields values={values} onChange={change} errors={errors} disabled={submitting} withCurrency autoFocusName />

        <div className="mt-2 flex flex-wrap gap-2">
          <Button type="submit" loading={submitting}>
            {submitting ? 'Creating trip…' : 'Create trip'}
          </Button>
          <Link to="/trips" className={buttonClass('ghost')} aria-disabled={submitting || undefined}>
            Cancel
          </Link>
        </div>
      </form>
    </div>
  )
}
