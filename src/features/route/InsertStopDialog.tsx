import { useState, type FormEvent } from 'react'
import { insertSectionOptions, legHasInfo, neighbours, type RouteSection, type StopType } from '@/domain/route'
import { modeLabel, SECTION_LABEL, STOP_TYPES, SUBTYPES } from '@/domain/transport'
import { Alert } from '@/ui/Alert'
import { Button } from '@/ui/Button'
import { Dialog } from '@/ui/Dialog'
import { SelectField } from '@/ui/SelectField'
import { TextField } from '@/ui/TextField'
import { useRoute } from './routeContext'
import { stopNameSchema } from './schemas'

/** `after`: the "+" on a connection (A -> B becomes A -> X -> B). `section`: the toolbar's Add stop. */
export type InsertTarget = { kind: 'after'; stopId: string } | { kind: 'section' } | null

type Props = {
  target: InsertTarget
  onClose: () => void
  onInserted: (stopId: string) => void
}

export function InsertStopDialog({ target, onClose, onInserted }: Props) {
  return (
    <Dialog
      open={target !== null}
      onClose={onClose}
      title={target?.kind === 'after' ? 'Insert a stop' : 'Add a stop'}
    >
      {target && <InsertStopForm target={target} onClose={onClose} onInserted={onInserted} />}
    </Dialog>
  )
}

function InsertStopForm({ target, onClose, onInserted }: { target: NonNullable<InsertTarget>; onClose: () => void; onInserted: (id: string) => void }) {
  const route = useRoute()
  const model = route.model!

  const after = target.kind === 'after' ? model.stopById.get(target.stopId) : undefined
  const next = target.kind === 'after' ? neighbours(model, target.stopId).next : undefined
  const leg = target.kind === 'after' ? model.legAfter.get(target.stopId) : undefined
  const sectionOptions: RouteSection[] =
    target.kind === 'after' ? insertSectionOptions(model, target.stopId) : ['departure', 'exploration', 'return']

  const [name, setName] = useState('')
  const [type, setType] = useState<StopType>('activity')
  const [subtype, setSubtype] = useState('')
  const [section, setSection] = useState<RouteSection>(
    target.kind === 'after' ? (after?.section ?? 'exploration') : 'exploration',
  )
  const [keepOn, setKeepOn] = useState<'first' | 'second'>('first')
  const [nameError, setNameError] = useState<string | undefined>()
  const [error, setError] = useState<string | null>(null)
  const [saving, setSaving] = useState(false)

  const hasInfo = !!leg && legHasInfo(leg)

  async function submit(e: FormEvent) {
    e.preventDefault()
    const parsed = stopNameSchema.safeParse(name)
    if (!parsed.success) {
      setNameError(parsed.error.issues[0]?.message)
      return
    }
    setNameError(undefined)
    setError(null)
    setSaving(true)
    const result = await route.insertStop({
      name: parsed.data,
      type,
      subtype: subtype || null,
      section,
      afterStopId: target.kind === 'after' ? target.stopId : null,
      keepLegInfoOn: keepOn,
    })
    setSaving(false)
    if (result.ok) {
      onClose()
      onInserted(result.value)
    } else {
      setError(result.error)
    }
  }

  if (target.kind === 'after' && (!after || !next)) {
    return (
      <div className="flex flex-col gap-4">
        <Alert variant="error">That connection no longer exists. The route was just updated.</Alert>
        <Button variant="secondary" onClick={onClose}>
          Close
        </Button>
      </div>
    )
  }

  return (
    <form onSubmit={submit} noValidate className="flex flex-col gap-4">
      {after && next && (
        <p className="rounded-md bg-paper-deep px-3 py-2 text-sm text-ink">
          <strong>{after.name}</strong> → <em>new stop</em> → <strong>{next.name}</strong>
        </p>
      )}
      <TextField
        label="Name"
        value={name}
        onChange={(e) => setName(e.target.value)}
        error={nameError}
        placeholder="e.g. Delhi Railway Station"
        maxLength={120}
        autoComplete="off"
        data-autofocus
      />
      <SelectField
        label="Category"
        value={type}
        onChange={(e) => {
          setType(e.target.value as StopType)
          setSubtype('')
        }}
        hint={STOP_TYPES.find((t) => t.type === type)?.hint}
      >
        {STOP_TYPES.map((t) => (
          <option key={t.type} value={t.type}>
            {t.label}
          </option>
        ))}
      </SelectField>
      {SUBTYPES[type].length > 0 && (
        <SelectField label="Kind (optional)" value={subtype} onChange={(e) => setSubtype(e.target.value)} hint="Only changes the icon.">
          <option value="">—</option>
          {SUBTYPES[type].map((s) => (
            <option key={s.value} value={s.value}>
              {s.label}
            </option>
          ))}
        </SelectField>
      )}
      {sectionOptions.length > 1 ? (
        <SelectField
          label="Chapter"
          value={section}
          onChange={(e) => setSection(e.target.value as RouteSection)}
          hint={target.kind === 'section' ? 'The stop is added at the end of this chapter.' : 'Chapters must stay in order.'}
        >
          {sectionOptions.map((s) => (
            <option key={s} value={s}>
              {SECTION_LABEL[s].title}
            </option>
          ))}
        </SelectField>
      ) : null}

      {hasInfo && leg && after && next && (
        <fieldset className="rounded-md border border-mustard/60 bg-info-soft px-3 py-3">
          <legend className="px-1 text-sm font-semibold">This connection already has details</legend>
          <p className="mb-2 text-sm">
            {modeLabel(leg.mode)}
            {leg.notes ? ` · “${leg.notes}”` : ''}. Which new connection should keep them? The other starts with no mode chosen.
          </p>
          <label className="flex min-h-11 items-center gap-2 text-sm">
            <input type="radio" name="keep" checked={keepOn === 'first'} onChange={() => setKeepOn('first')} />
            {after.name} → new stop
          </label>
          <label className="flex min-h-11 items-center gap-2 text-sm">
            <input type="radio" name="keep" checked={keepOn === 'second'} onChange={() => setKeepOn('second')} />
            New stop → {next.name}
          </label>
        </fieldset>
      )}

      {error && <Alert variant="error">{error}</Alert>}
      <div className="flex flex-wrap justify-end gap-2">
        <Button type="button" variant="ghost" onClick={onClose}>
          Cancel
        </Button>
        <Button type="submit" loading={saving}>
          {target.kind === 'after' ? 'Insert stop' : 'Add stop'}
        </Button>
      </div>
    </form>
  )
}
