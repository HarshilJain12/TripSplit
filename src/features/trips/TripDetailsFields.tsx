import type { FieldErrors } from '@/features/auth/schemas'
import { SUPPORTED_CURRENCIES } from '@/features/trips/currencies'
import type { TripFieldKey } from '@/features/trips/schemas'
import { SelectField } from '@/ui/SelectField'
import { TextField } from '@/ui/TextField'

export type TripFormValues = {
  name: string
  origin: string
  destination: string
  startDate: string
  endDate: string
  returnToOrigin: boolean
  returnLabel: string
  currency: string
}

type Props = {
  values: TripFormValues
  onChange: (patch: Partial<TripFormValues>) => void
  errors: FieldErrors<TripFieldKey>
  disabled?: boolean
  /** Show the base-currency picker (creation only; the currency is fixed afterwards). */
  withCurrency?: boolean
  autoFocusName?: boolean
}

/** The fields shared by "Create trip" and "Trip settings". */
export function TripDetailsFields({ values, onChange, errors, disabled = false, withCurrency = false, autoFocusName = false }: Props) {
  return (
    <>
      <TextField
        label="Trip name"
        name="name"
        value={values.name}
        onChange={(e) => onChange({ name: e.target.value })}
        error={errors.name}
        disabled={disabled}
        autoFocus={autoFocusName}
        autoComplete="off"
        maxLength={100}
        placeholder="Manali Diaries"
      />

      <div className="grid gap-4 sm:grid-cols-2">
        <TextField
          label="Starting location"
          name="origin"
          value={values.origin}
          onChange={(e) => onChange({ origin: e.target.value })}
          error={errors.origin}
          disabled={disabled}
          autoComplete="off"
          maxLength={120}
          placeholder="IIT Patna"
        />
        <TextField
          label="Main destination"
          name="destination"
          value={values.destination}
          onChange={(e) => onChange({ destination: e.target.value })}
          error={errors.destination}
          disabled={disabled}
          autoComplete="off"
          maxLength={120}
          placeholder="Manali"
        />
      </div>

      <div className="grid gap-4 sm:grid-cols-2">
        <TextField
          label="Start date"
          name="startDate"
          type="date"
          value={values.startDate}
          onChange={(e) => onChange({ startDate: e.target.value })}
          error={errors.startDate}
          disabled={disabled}
        />
        <TextField
          label="End date"
          name="endDate"
          type="date"
          value={values.endDate}
          min={values.startDate || undefined}
          onChange={(e) => onChange({ endDate: e.target.value })}
          error={errors.endDate}
          disabled={disabled}
        />
      </div>

      <div className="flex flex-col gap-3">
        <label className="flex min-h-11 cursor-pointer items-center gap-3 text-sm font-medium text-ink">
          <input
            type="checkbox"
            name="returnToOrigin"
            checked={values.returnToOrigin}
            onChange={(e) => onChange({ returnToOrigin: e.target.checked })}
            disabled={disabled}
            className="size-5 accent-forest"
          />
          Return to the starting location
        </label>
        {!values.returnToOrigin && (
          <TextField
            label="Return destination"
            name="returnLabel"
            value={values.returnLabel}
            onChange={(e) => onChange({ returnLabel: e.target.value })}
            error={errors.returnLabel}
            disabled={disabled}
            autoComplete="off"
            maxLength={120}
            placeholder="Where the trip ends"
          />
        )}
      </div>

      {withCurrency && (
        <SelectField
          label="Base currency"
          name="currency"
          value={values.currency}
          onChange={(e) => onChange({ currency: e.target.value })}
          error={errors.currency}
          disabled={disabled}
          hint="All shared expenses are settled in this currency."
        >
          {SUPPORTED_CURRENCIES.map((c) => (
            <option key={c.code} value={c.code}>
              {c.code} — {c.name}
            </option>
          ))}
        </SelectField>
      )}
    </>
  )
}
