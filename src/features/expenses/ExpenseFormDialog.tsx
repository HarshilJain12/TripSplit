import { useContext, useMemo, useState, type FormEvent } from 'react'
import { AlertTriangle, Info, Trash2 } from 'lucide-react'
import { expenseEligibility, needingOverride, REASON_TEXT, type Classification } from '@/domain/expenseEligibility'
import { currencyExponent, formatMoney, MONEY_ERROR_TEXT, parseMoney, toInputString } from '@/domain/money'
import { equalSplitMembers, exactProgress, validateExact } from '@/domain/split'
import { formatPoint, toDateTimeInputs } from '@/domain/timing'
import { useParticipationWindows } from '@/features/route/participants'
import { RouteContext } from '@/features/route/routeContext'
import { useTripWorkspace } from '@/features/workspace/workspaceContext'
import type { Expense, ExpenseInput } from '@/services/expenses'
import type { ExpenseCategory, SplitMethod } from '@/types/database'
import { Alert } from '@/ui/Alert'
import { Button } from '@/ui/Button'
import { Dialog } from '@/ui/Dialog'
import { SelectField } from '@/ui/SelectField'
import { TextAreaField } from '@/ui/TextAreaField'
import { TextField } from '@/ui/TextField'
import {
  CATEGORIES,
  contextDisplay,
  contextMoment,
  contextOptions,
  contextParticipants,
  defaultCategory,
  defaultMoment,
  dtToIso,
  liveContextName,
  type ContextRef,
  type DT,
} from './expenseMeta'
import { useExpenses, type ExpenseFormRequest } from './expensesContext'

const inputClass = 'min-h-11 w-full rounded-md border border-line-strong bg-surface px-3 text-base disabled:opacity-60'

function DateTimeInputs({ legend, value, onChange, error, hint }: { legend: string; value: DT; onChange: (v: DT) => void; error?: string | undefined; hint?: string }) {
  return (
    <fieldset>
      <legend className="mb-1 text-sm font-medium">{legend}</legend>
      <div className="grid grid-cols-2 gap-2">
        <label className="flex flex-col gap-1 text-xs text-ink-muted">
          Date
          <input type="date" className={inputClass} value={value.date} onChange={(e) => onChange({ ...value, date: e.target.value })} aria-invalid={!!error} />
        </label>
        <label className="flex flex-col gap-1 text-xs text-ink-muted">
          Time
          <input type="time" className={inputClass} value={value.time} onChange={(e) => onChange({ ...value, time: e.target.value })} aria-invalid={!!error} />
        </label>
      </div>
      {hint && !error && <p className="mt-1 text-sm text-ink-muted">{hint}</p>}
      {error && <p className="mt-1 text-sm font-medium text-danger">{error}</p>}
    </fieldset>
  )
}

const encodeRef = (r: ContextRef | null) => (r ? `${r.kind}:${r.id}` : '')
const decodeRef = (v: string): ContextRef | null => {
  const [kind, id] = v.split(':')
  return (kind === 'stop' || kind === 'leg') && id ? { kind, id } : null
}

/** The shared Add / Edit expense dialog (opened through useExpenses().openForm). */
export function ExpenseFormDialog({ request, onClose }: { request: ExpenseFormRequest; onClose: () => void }) {
  const { canModify } = useExpenses()
  const readOnly = request.mode === 'edit' && !canModify(request.expense)
  const title = request.mode === 'create' ? 'Add expense' : readOnly ? 'Expense details' : 'Edit expense'
  return (
    <Dialog open onClose={onClose} title={title}>
      {readOnly && request.mode === 'edit' ? <ReadOnlyExpense expense={request.expense} onClose={onClose} /> : <ExpenseForm request={request} onClose={onClose} />}
    </Dialog>
  )
}

function ExpenseForm({ request, onClose }: { request: ExpenseFormRequest; onClose: () => void }) {
  const { trip, members, me, isAdmin } = useTripWorkspace()
  const route = useContext(RouteContext)
  const model = route?.model ?? null
  const ledger = useExpenses()
  const windows = useParticipationWindows()
  const tz = trip.timezone
  const currency = trip.currency_code
  const editing = request.mode === 'edit' ? request.expense : null
  const names = useMemo(() => new Map(members.map((m) => [m.id, m.displayName])), [members])
  const nameOf = (id: string) => names.get(id) ?? 'Former member'

  // ------------------------------------------------------------ state ----
  const initialRef: ContextRef | null = editing
    ? editing.stop_id
      ? { kind: 'stop', id: editing.stop_id }
      : editing.leg_id
        ? { kind: 'leg', id: editing.leg_id }
        : null
    : request.mode === 'create'
      ? (request.context ?? null)
      : null
  const [ctxValue, setCtxValue] = useState(encodeRef(initialRef))
  const ref = decodeRef(ctxValue)

  const [titleText, setTitleText] = useState(editing?.title ?? '')
  const [amountText, setAmountText] = useState(
    editing ? toInputString(editing.amount_minor, currency) : request.mode === 'create' && request.prefillAmountMinor ? toInputString(request.prefillAmountMinor, currency) : '',
  )
  const [category, setCategory] = useState<ExpenseCategory>(
    editing?.category ?? (request.mode === 'create' ? (request.category ?? defaultCategory(model, initialRef)) : 'food'),
  )
  const [when, setWhen] = useState<DT>(editing ? toDateTimeInputs({ iso: editing.occurred_at, tbd: false }, tz) : defaultMoment(contextMoment(model, initialRef), tz))
  const [paidBy, setPaidBy] = useState(editing?.paid_by ?? me?.id ?? members[0]?.id ?? '')
  const [split, setSplit] = useState<SplitMethod>(editing?.split_method ?? 'equal')
  const [classification, setClassification] = useState<Classification>(editing?.classification ?? 'regular')
  const [hasService, setHasService] = useState(!!editing?.service_at)
  const [service, setService] = useState<DT>(
    editing?.service_at ? toDateTimeInputs({ iso: editing.service_at, tbd: false }, tz) : defaultMoment(contextMoment(model, initialRef) ?? { iso: `${trip.start_date}T06:30:00.000Z`, tbd: true }, tz),
  )
  // null = follow the suggestion; an array = the user's own choice (kept when the date changes).
  const [chosen, setChosen] = useState<string[] | null>(editing ? editing.allocations.map((a) => a.member_id) : null)
  const [exactText, setExactText] = useState<Record<string, string>>(() =>
    editing?.split_method === 'exact' ? Object.fromEntries(editing.allocations.map((a) => [a.member_id, toInputString(a.amount_minor, currency)])) : {},
  )
  const [notes, setNotes] = useState(editing?.notes ?? '')
  const [override, setOverride] = useState(!!editing?.override_by)
  const [overrideReason, setOverrideReason] = useState(editing?.override_reason ?? '')
  const [clientId] = useState(() => crypto.randomUUID())
  const [errors, setErrors] = useState<Record<string, string>>({})
  const [formError, setFormError] = useState<string | null>(null)
  const [saving, setSaving] = useState(false)
  const [confirmDelete, setConfirmDelete] = useState(false)

  // ---------------------------------------------------------- derived ----
  const amount = parseMoney(amountText, currency)
  const amountMinor = amount.ok ? amount.minor : null
  const occurredIso = dtToIso(when, tz)
  const serviceIso = classification === 'fixed_advance' && hasService ? dtToIso(service, tz) : null

  const eligibility = useMemo(
    () =>
      occurredIso
        ? expenseEligibility({
            members: windows,
            classification,
            occurredAt: occurredIso,
            serviceAt: serviceIso,
            trip: { startDate: trip.start_date, endDate: trip.end_date, tz },
            context: contextParticipants(model, ref),
          })
        : null,
    // eslint-disable-next-line react-hooks/exhaustive-deps -- ref is derived from ctxValue
    [occurredIso, serviceIso, classification, windows, trip.start_date, trip.end_date, tz, model, ctxValue],
  )
  const selected = chosen ?? eligibility?.suggested ?? []
  const selectedSet = new Set(selected)
  // Members in the stable (joined_at, id) order: the remainder order.
  const selectedMembers = members.filter((m) => selectedSet.has(m.id))
  const outside = eligibility ? needingOverride(selected, eligibility) : []
  const rowFor = (id: string) => eligibility?.rows.find((r) => r.memberId === id)

  const equalPreview = useMemo(() => {
    if (split !== 'equal' || amountMinor === null || selectedMembers.length === 0 || amountMinor < selectedMembers.length) return null
    return new Map(equalSplitMembers(amountMinor, selectedMembers).map((a) => [a.memberId, a.amount]))
  }, [split, amountMinor, selectedMembers])

  const exactParsed = selectedMembers.map((m) => {
    const text = exactText[m.id] ?? ''
    const r = text.trim() === '' ? null : parseMoney(text, currency)
    return { id: m.id, text, minor: r && r.ok ? r.minor : null, error: r && !r.ok ? MONEY_ERROR_TEXT[r.error] : null }
  })
  const progress = exactProgress(amountMinor ?? 0, exactParsed.map((x) => x.minor))

  const toggle = (id: string) => {
    const next = new Set(selected)
    if (next.has(id)) next.delete(id)
    else next.add(id)
    setChosen(members.filter((m) => next.has(m.id)).map((m) => m.id))
  }

  const changeContext = (v: string) => {
    setCtxValue(v)
    const r = decodeRef(v)
    if (!editing) {
      setCategory(defaultCategory(model, r))
      const moment = contextMoment(model, r)
      if (moment) setWhen(defaultMoment(moment, tz))
    }
  }

  // ------------------------------------------------------------ submit ----
  async function submit(e: FormEvent) {
    e.preventDefault()
    const next: Record<string, string> = {}
    if (!titleText.trim()) next.title = 'Give the expense a title.'
    else if (titleText.trim().length > 120) next.title = 'Keep the title under 120 characters.'
    if (!amount.ok) next.amount = MONEY_ERROR_TEXT[amount.error]
    if (!occurredIso) next.when = 'Choose a date and time.'
    if (classification === 'fixed_advance' && hasService && !serviceIso) next.service = 'Choose when it is used, or untick the option.'
    if (!paidBy) next.paidBy = 'Choose who paid.'
    if (selectedMembers.length === 0) next.people = 'Choose at least one person this expense is for.'
    else if (split === 'equal' && amountMinor !== null && amountMinor < selectedMembers.length) next.people = 'The amount is too small to split between that many people.'
    if (split === 'exact' && amountMinor !== null && selectedMembers.length > 0) {
      if (exactParsed.some((x) => x.minor === null)) next.people = 'Enter an amount for every selected person (leave someone out instead of 0).'
      else {
        const check = validateExact(amountMinor, exactParsed.map((x) => ({ memberId: x.id, amount: x.minor! })), new Set(members.map((m) => m.id)))
        if (!check.ok) {
          const mismatch = check.issues.find((i) => i.code === 'sum_mismatch')
          next.people = mismatch && mismatch.code === 'sum_mismatch'
            ? `The shares must add up exactly to ${formatMoney(amountMinor, currency)}: ${formatMoney(Math.abs(mismatch.difference), currency)} ${mismatch.difference > 0 ? 'still to assign' : 'too much'}.`
            : 'Each share must be a positive amount.'
        }
      }
    }
    if (outside.length > 0 && !(isAdmin && override)) {
      next.people = isAdmin
        ? `${outside.map(nameOf).join(', ')} ${outside.length === 1 ? 'isn’t' : 'aren’t'} travelling then. Tick “Include anyway” to confirm, or remove them.`
        : `${outside.map(nameOf).join(', ')} ${outside.length === 1 ? 'isn’t' : 'aren’t'} travelling then. Only an admin can include them — remove them to continue.`
    }
    setErrors(next)
    if (Object.keys(next).length > 0) return

    const input: ExpenseInput = {
      title: titleText,
      amountMinor: amountMinor!,
      category,
      occurredAt: occurredIso!,
      paidBy,
      splitMethod: split,
      allocations: split === 'exact' ? exactParsed.map((x) => ({ memberId: x.id, amountMinor: x.minor! })) : selectedMembers.map((m) => ({ memberId: m.id })),
      classification,
      serviceAt: serviceIso,
      stopId: ref?.kind === 'stop' ? ref.id : null,
      legId: ref?.kind === 'leg' ? ref.id : null,
      notes: notes || null,
      override: outside.length > 0 && isAdmin && override,
      overrideReason: overrideReason || null,
    }
    setSaving(true)
    setFormError(null)
    const res = editing ? await ledger.update(editing, input) : await ledger.create(clientId, input)
    setSaving(false)
    if (res.ok) onClose()
    else setFormError(res.error)
  }

  async function remove() {
    if (!editing) return
    setSaving(true)
    const res = await ledger.remove(editing)
    setSaving(false)
    if (res.ok) onClose()
    else {
      setConfirmDelete(false)
      setFormError(res.error)
    }
  }

  // ------------------------------------------------------ context list ----
  const { stops: stopOptions, legs: legOptions } = contextOptions(model)
  const refIsLive = !ref || !!liveContextName(model, ref)
  const removedLabel = editing && ref && !refIsLive ? contextDisplay(editing, model).text : null
  const exp = currencyExponent(currency)
  const nobodyTravelling = eligibility && eligibility.basis === 'occurred_at' && eligibility.rows.every((r) => !r.allowed)

  return (
    <form onSubmit={submit} noValidate className="flex flex-col gap-4">
      <TextField label="What was it for?" value={titleText} onChange={(e) => setTitleText(e.target.value)} error={errors.title} placeholder="e.g. Dinner at Chokhi Dhani" maxLength={120} data-autofocus />
      <div className="grid gap-3 sm:grid-cols-2">
        <TextField
          label={`Amount (${currency})`}
          inputMode={exp === 0 ? 'numeric' : 'decimal'}
          autoComplete="off"
          value={amountText}
          onChange={(e) => setAmountText(e.target.value)}
          error={errors.amount}
          placeholder={exp === 0 ? '1200' : '1200.00'}
        />
        <SelectField label="Category" value={category} onChange={(e) => setCategory(e.target.value as ExpenseCategory)}>
          {CATEGORIES.map((c) => (
            <option key={c.value} value={c.value}>
              {c.label}
            </option>
          ))}
        </SelectField>
      </div>

      <SelectField label="Paid by" value={paidBy} onChange={(e) => setPaidBy(e.target.value)} error={errors.paidBy} hint="Anyone can record an expense paid by someone else.">
        {members.map((m) => (
          <option key={m.id} value={m.id}>
            {m.displayName}
            {m.id === me?.id ? ' (you)' : ''}
          </option>
        ))}
      </SelectField>

      <SelectField label="Belongs to" value={ctxValue} onChange={(e) => changeContext(e.target.value)} hint="Optional. Linking it to a stop or journey shows it there; the ledger is the same.">
        <option value="">General trip expense</option>
        {removedLabel && <option value={ctxValue}>{removedLabel}</option>}
        {stopOptions.length > 0 && (
          <optgroup label="Stops">
            {stopOptions.map((s) => (
              <option key={s.id} value={`stop:${s.id}`}>
                {s.label}
              </option>
            ))}
          </optgroup>
        )}
        {legOptions.length > 0 && (
          <optgroup label="Journeys">
            {legOptions.map((l) => (
              <option key={l.id} value={`leg:${l.id}`}>
                {l.label}
              </option>
            ))}
          </optgroup>
        )}
      </SelectField>

      <fieldset className="flex flex-col gap-2">
        <legend className="mb-1 text-sm font-medium">Kind of payment</legend>
        <div className="grid grid-cols-2 gap-2" role="radiogroup">
          {(
            [
              ['regular', 'Regular', 'Paid when it happened'],
              ['fixed_advance', 'Advance / fixed', 'Paid ahead, e.g. a hotel booking'],
            ] as const
          ).map(([value, label, sub]) => (
            <label key={value} className={`flex min-h-11 cursor-pointer flex-col rounded-md border px-3 py-2 ${classification === value ? 'border-forest bg-forest/10' : 'border-line-strong'}`}>
              <span className="flex items-center gap-2 font-semibold">
                <input type="radio" name="classification" className="size-4 accent-forest" checked={classification === value} onChange={() => setClassification(value)} />
                {label}
              </span>
              <span className="text-xs text-ink-muted">{sub}</span>
            </label>
          ))}
        </div>
      </fieldset>

      <DateTimeInputs
        legend={classification === 'fixed_advance' ? 'Paid on' : 'When'}
        value={when}
        onChange={setWhen}
        error={errors.when}
        hint={`Trip timezone: ${tz}.${classification === 'regular' ? ' Decides who was travelling then.' : ''}`}
      />

      {classification === 'fixed_advance' && (
        <section className="flex flex-col gap-2 rounded-md border border-line bg-paper-deep/40 p-3">
          <label className="flex min-h-11 items-center gap-2 font-semibold">
            <input type="checkbox" className="size-5 accent-forest" checked={hasService} onChange={(e) => setHasService(e.target.checked)} />
            It’s used at a particular time
          </label>
          {hasService ? (
            <DateTimeInputs legend="Used on" value={service} onChange={setService} error={errors.service} hint="Who was travelling at this moment is suggested — not who was there on the payment date." />
          ) : (
            <p className="text-sm text-ink-muted">A whole-trip cost (e.g. a package): choose exactly who it covers below. Anyone travelling on this trip can be included.</p>
          )}
        </section>
      )}

      <fieldset className="flex flex-col gap-2">
        <legend className="mb-1 text-sm font-medium">Split</legend>
        <div className="grid grid-cols-2 gap-2">
          {(
            [
              ['equal', 'Equally'],
              ['exact', 'Exact amounts'],
            ] as const
          ).map(([value, label]) => (
            <label key={value} className={`flex min-h-11 cursor-pointer items-center gap-2 rounded-md border px-3 font-semibold ${split === value ? 'border-forest bg-forest/10' : 'border-line-strong'}`}>
              <input type="radio" name="split" className="size-4 accent-forest" checked={split === value} onChange={() => setSplit(value)} />
              {label}
            </label>
          ))}
        </div>
      </fieldset>

      <fieldset aria-describedby="people-help">
        <legend className="mb-1 text-sm font-medium">For whom ({selectedMembers.length} selected)</legend>
        <p id="people-help" className="mb-2 text-sm text-ink-muted">
          {eligibility?.basis === 'trip_dates'
            ? 'Choose who this covers.'
            : chosen === null
              ? 'Suggested: everyone travelling then' + (ref ? ' who takes part in this stop / journey.' : '.') + ' Change it freely.'
              : 'Your selection. '}
          {chosen !== null && eligibility && eligibility.basis !== 'trip_dates' && (
            <button type="button" className="font-semibold text-forest underline underline-offset-2" onClick={() => setChosen(null)}>
              Use the suggestion ({eligibility.suggested.length})
            </button>
          )}
        </p>
        {nobodyTravelling && (
          <p className="mb-2 flex gap-2 rounded-md bg-mustard/15 p-2 text-sm">
            <Info className="mt-0.5 size-4 shrink-0" aria-hidden="true" />
            Nobody is travelling with the group at this time. Paid ahead for something later? Choose “Advance / fixed”.
          </p>
        )}
        <ul className="flex flex-col divide-y divide-line rounded-md border border-line">
          {members.map((m) => {
            const row = rowFor(m.id)
            const on = selectedSet.has(m.id)
            const ex = exactParsed.find((x) => x.id === m.id)
            const note = row && !row.allowed ? REASON_TEXT[row.reason] : row && !row.inContext ? 'Not in this stop / journey' : null
            return (
              <li key={m.id} className="flex flex-wrap items-center gap-x-3 gap-y-1 px-3 py-1.5">
                <label className="flex min-h-11 flex-1 cursor-pointer items-center gap-2">
                  <input type="checkbox" className="size-5 accent-forest" checked={on} onChange={() => toggle(m.id)} />
                  <span className="font-medium">{m.displayName}</span>
                  {note && <span className={`text-xs ${row && !row.allowed ? 'text-terracotta-deep' : 'text-ink-muted'}`}>{note}</span>}
                </label>
                {on && split === 'equal' && equalPreview && <span className="tabular-nums text-sm text-ink-muted">{formatMoney(equalPreview.get(m.id) ?? 0, currency)}</span>}
                {on && split === 'exact' && (
                  <input
                    aria-label={`Share for ${m.displayName}`}
                    inputMode={exp === 0 ? 'numeric' : 'decimal'}
                    className={`${inputClass} w-32 text-right tabular-nums ${ex?.error ? 'border-danger' : ''}`}
                    value={exactText[m.id] ?? ''}
                    onChange={(e) => setExactText({ ...exactText, [m.id]: e.target.value })}
                    placeholder="0.00"
                  />
                )}
              </li>
            )
          })}
        </ul>
        {split === 'exact' && amountMinor !== null && (
          <p className={`mt-2 text-sm tabular-nums ${progress.remaining === 0 ? 'text-forest' : 'text-terracotta-deep'}`} aria-live="polite">
            Total {formatMoney(amountMinor, currency)} · allocated {formatMoney(progress.allocated, currency)} ·{' '}
            {progress.remaining >= 0 ? `remaining ${formatMoney(progress.remaining, currency)}` : `over by ${formatMoney(-progress.remaining, currency)}`}
          </p>
        )}
        {errors.people && <p className="mt-2 text-sm font-medium text-danger">{errors.people}</p>}
      </fieldset>

      {outside.length > 0 && (
        <div className="flex flex-col gap-2 rounded-md border border-terracotta/50 bg-terracotta/10 p-3 text-sm">
          <p className="flex gap-2">
            <AlertTriangle className="mt-0.5 size-4 shrink-0 text-terracotta-deep" aria-hidden="true" />
            <span>
              {outside.map(nameOf).join(', ')} {outside.length === 1 ? 'isn’t' : 'aren’t'} travelling with the group at this time. Review the selection
              {editing ? ' (the date may have changed)' : ''}.
            </span>
          </p>
          {isAdmin && (
            <>
              <label className="flex min-h-11 items-center gap-2 font-semibold">
                <input type="checkbox" className="size-5 accent-forest" checked={override} onChange={(e) => setOverride(e.target.checked)} />
                Include anyway (admin override)
              </label>
              {override && <TextField label="Reason (optional)" value={overrideReason} onChange={(e) => setOverrideReason(e.target.value)} maxLength={300} />}
              <p className="text-xs text-ink-muted">Their travel dates don’t change; only this expense includes them.</p>
            </>
          )}
        </div>
      )}

      <TextAreaField label="Notes (optional)" value={notes} onChange={(e) => setNotes(e.target.value)} maxLength={1000} rows={2} />

      {editing && (
        <p className="text-xs text-ink-muted">
          Recorded by {nameOf(editing.recorded_by)}
          {editing.override_by ? ` · ${nameOf(editing.override_by)} (admin) included someone outside their travel dates` : ''}.
        </p>
      )}
      {formError && <Alert variant="error">{formError}</Alert>}
      <div className="flex flex-wrap items-center justify-between gap-2">
        {editing ? (
          confirmDelete ? (
            <span className="flex flex-wrap items-center gap-2 text-sm">
              Delete this expense? Totals and balances update for everyone.
              <Button type="button" variant="secondary" className="border-danger text-danger hover:bg-danger-soft" onClick={() => void remove()} loading={saving}>
                Delete
              </Button>
              <Button type="button" variant="ghost" onClick={() => setConfirmDelete(false)}>
                Keep
              </Button>
            </span>
          ) : (
            <Button type="button" variant="ghost" onClick={() => setConfirmDelete(true)} disabled={saving}>
              <Trash2 className="size-4" aria-hidden="true" /> Delete
            </Button>
          )
        ) : (
          <span />
        )}
        {!confirmDelete && (
          <div className="flex gap-2">
            <Button type="button" variant="ghost" onClick={onClose} disabled={saving}>
              Cancel
            </Button>
            <Button type="submit" loading={saving}>
              {editing ? 'Save changes' : 'Add expense'}
            </Button>
          </div>
        )}
      </div>
    </form>
  )
}

/** Someone who may not change this expense still sees exactly how it was split. */
function ReadOnlyExpense({ expense: x, onClose }: { expense: Expense; onClose: () => void }) {
  const { trip, members } = useTripWorkspace()
  const route = useContext(RouteContext)
  const tz = trip.timezone
  const currency = trip.currency_code
  const nameOf = (id: string) => members.find((m) => m.id === id)?.displayName ?? 'Former member'
  const ctx = contextDisplay(x, route?.model ?? null)
  return (
    <div className="flex flex-col gap-3">
      <p className="text-xl font-semibold tabular-nums">{formatMoney(x.amount_minor, currency)}</p>
      <p>{x.title}</p>
      <dl className="grid grid-cols-[auto_1fr] gap-x-4 gap-y-1 text-sm">
        <dt className="text-ink-muted">Paid by</dt>
        <dd>{nameOf(x.paid_by)}</dd>
        <dt className="text-ink-muted">{x.classification === 'fixed_advance' ? 'Paid on' : 'When'}</dt>
        <dd>{formatPoint({ iso: x.occurred_at, tbd: false }, tz)}</dd>
        {x.service_at && (
          <>
            <dt className="text-ink-muted">Used on</dt>
            <dd>{formatPoint({ iso: x.service_at, tbd: false }, tz)}</dd>
          </>
        )}
        <dt className="text-ink-muted">Belongs to</dt>
        <dd>{ctx.text}</dd>
        <dt className="text-ink-muted">Split</dt>
        <dd>{x.split_method === 'equal' ? 'Equally' : 'Exact amounts'}</dd>
        <dt className="text-ink-muted">Recorded by</dt>
        <dd>{nameOf(x.recorded_by)}</dd>
      </dl>
      <ul className="divide-y divide-line rounded-md border border-line text-sm">
        {x.allocations.map((a) => (
          <li key={a.member_id} className="flex justify-between px-3 py-2">
            <span>{nameOf(a.member_id)}</span>
            <span className="tabular-nums">{formatMoney(a.amount_minor, currency)}</span>
          </li>
        ))}
      </ul>
      {x.notes && <p className="text-sm text-ink-muted">{x.notes}</p>}
      <p className="text-xs text-ink-muted">Only {nameOf(x.recorded_by)} (who recorded it) or a trip admin can change it.</p>
      <div className="flex justify-end">
        <Button type="button" variant="secondary" onClick={onClose}>
          Close
        </Button>
      </div>
    </div>
  )
}