import { useId } from 'react'
import { AlertTriangle, Moon } from 'lucide-react'
import type { TimingWarning } from '@/domain/timing'

export type DateTimeValue = { date: string; time: string }

/**
 * A planned date with an OPTIONAL time. Leaving the time empty saves the value
 * as "date only" (time to be decided) — it is never shown as midnight.
 */
export function DateTimeInput({
  label,
  value,
  onChange,
  disabled,
  error,
  min,
  max,
}: {
  label: string
  value: DateTimeValue
  onChange: (v: DateTimeValue) => void
  disabled?: boolean
  error?: string | undefined
  min?: string
  max?: string
}) {
  const id = useId()
  const errorId = `${id}-error`
  const input =
    'min-h-11 min-w-0 rounded-md border bg-surface px-3 text-base text-ink disabled:opacity-60 ' +
    (error ? 'border-danger' : 'border-line-strong hover:border-ink-muted')
  return (
    <fieldset className="flex flex-col gap-1.5" aria-describedby={error ? errorId : undefined}>
      <legend className="mb-1.5 text-sm font-medium text-ink">{label}</legend>
      <div className="grid grid-cols-[minmax(0,1.4fr)_minmax(0,1fr)_auto] items-center gap-2">
        <label className="sr-only" htmlFor={`${id}-date`}>
          {label} date
        </label>
        <input
          id={`${id}-date`}
          type="date"
          className={input}
          value={value.date}
          min={min}
          max={max}
          disabled={disabled}
          aria-invalid={error ? true : undefined}
          onChange={(e) => onChange({ date: e.target.value, time: e.target.value ? value.time : '' })}
        />
        <label className="sr-only" htmlFor={`${id}-time`}>
          {label} time (optional)
        </label>
        <input
          id={`${id}-time`}
          type="time"
          className={input}
          value={value.time}
          disabled={disabled || !value.date}
          title={value.date ? 'Leave empty if the time isn’t known yet' : 'Pick a date first'}
          onChange={(e) => onChange({ ...value, time: e.target.value })}
        />
        <button
          type="button"
          disabled={disabled || (!value.date && !value.time)}
          onClick={() => onChange({ date: '', time: '' })}
          className="min-h-11 rounded-md px-2 text-sm font-semibold text-forest hover:bg-forest/10 disabled:opacity-40"
          aria-label={`Clear ${label.toLowerCase()}`}
        >
          Clear
        </button>
      </div>
      {value.date && !value.time && !error && <p className="text-sm text-ink-muted">Time to be decided — shown as “Time TBD”.</p>}
      {error && (
        <p id={errorId} className="text-sm font-medium text-danger">
          {error}
        </p>
      )}
    </fieldset>
  )
}

/** Gentle, non-blocking schedule notes. */
export function WarningList({ warnings }: { warnings: readonly TimingWarning[] }) {
  if (warnings.length === 0) return null
  return (
    <ul className="flex flex-col gap-1.5 rounded-md border border-mustard/60 bg-mustard/10 px-3 py-2 text-sm text-ink" aria-label="Schedule warnings">
      {warnings.map((w) => (
        <li key={w.code} className="flex items-start gap-2">
          <AlertTriangle className="mt-0.5 size-4 shrink-0 text-mustard-deep" aria-hidden="true" />
          <span>{w.message}</span>
        </li>
      ))}
    </ul>
  )
}

export function OvernightChip({ days }: { days: number }) {
  return (
    <span className="inline-flex items-center gap-1 rounded-sm bg-slate/15 px-1.5 py-0.5 text-xs font-semibold text-slate-deep">
      <Moon className="size-3.5" aria-hidden="true" />
      {days === 1 ? 'Overnight' : `${days} nights`}
    </span>
  )
}
