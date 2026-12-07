import { useState, type FormEvent } from 'react'
import {
  insertGroupChoice,
  insertSectionOptions,
  legHasInfo,
  neighbours,
  type RouteModel,
  type RouteSection,
  type StopType,
} from '@/domain/route'
import { modeLabel, PHYSICAL_STOP_TYPES, SECTION_LABEL, SUBTYPES } from '@/domain/transport'
import { useExpenses } from '@/features/expenses/expensesContext'
import { Alert } from '@/ui/Alert'
import { Button } from '@/ui/Button'
import { Dialog } from '@/ui/Dialog'
import { SelectField } from '@/ui/SelectField'
import { TextField } from '@/ui/TextField'
import { useRoute } from './routeContext'
import { groupNameSchema, stopNameSchema } from './schemas'

/**
 * `after`: the "+" on a connection (A -> B becomes A -> X -> B).
 * `section`: the toolbar's Add stop (end of a chapter).
 * `group-end`: "+" in a group's header (after the group's last stop, inside the group).
 * `new-group`: "Add location group" — a group is born with its first stop, never empty.
 */
export type InsertTarget =
  | { kind: 'after'; stopId: string }
  | { kind: 'section' }
  | { kind: 'group-end'; groupId: string }
  | { kind: 'new-group' }
  | null

type Props = {
  target: InsertTarget
  onClose: () => void
  onInserted: (stopId: string) => void
}

const TITLE = { after: 'Insert a stop', section: 'Add a stop', 'group-end': 'Add a stop to the group', 'new-group': 'Add a location group' } as const

export function InsertStopDialog({ target, onClose, onInserted }: Props) {
  return (
    <Dialog open={target !== null} onClose={onClose} title={target ? TITLE[target.kind] : ''}>
      {target && <InsertStopForm target={target} onClose={onClose} onInserted={onInserted} />}
    </Dialog>
  )
}

/** Positions where a new group could start: after any stop that has a next stop and is not inside a group's middle. */
function groupPositions(model: RouteModel): { afterId: string; label: string }[] {
  return model.stops.flatMap((s, i) => {
    const next = model.stops[i + 1]
    if (!next) return []
    if (s.group_id && s.group_id === next.group_id) return [] // would land inside another group
    const a = s.group_id ? model.groupById.get(s.group_id)?.name ?? s.name : s.name
    const b = next.group_id ? model.groupById.get(next.group_id)?.name ?? next.name : next.name
    return [{ afterId: s.id, label: `Between ${a} and ${b}` }]
  })
}

function InsertStopForm({ target, onClose, onInserted }: { target: NonNullable<InsertTarget>; onClose: () => void; onInserted: (id: string) => void }) {
  const route = useRoute()
  const model = route.model!

  const positions = target.kind === 'new-group' ? groupPositions(model) : []
  const groupStops = target.kind === 'group-end' ? model.groupStops.get(target.groupId) : undefined
  const targetGroup = target.kind === 'group-end' ? model.groupById.get(target.groupId) : undefined

  const [newGroupAfter, setNewGroupAfter] = useState(() => {
    // Default: just before the return point's group/stop, i.e. the last available slot.
    return positions[positions.length - 1]?.afterId ?? ''
  })
  const afterId =
    target.kind === 'after'
      ? target.stopId
      : target.kind === 'group-end'
        ? groupStops?.[groupStops.length - 1]?.id
        : target.kind === 'new-group'
          ? newGroupAfter || undefined
          : undefined

  const after = afterId ? model.stopById.get(afterId) : undefined
  const next = afterId ? neighbours(model, afterId).next : undefined
  const leg = afterId ? model.legAfter.get(afterId) : undefined
  const sectionOptions: RouteSection[] =
    target.kind === 'section' ? ['departure', 'exploration', 'return'] : afterId ? insertSectionOptions(model, afterId) : []
  const choice = afterId && target.kind === 'after' ? insertGroupChoice(model, afterId) : { forced: null, optional: [] }

  const [name, setName] = useState('')
  const [groupName, setGroupName] = useState('')
  const [type, setType] = useState<StopType>(target.kind === 'new-group' ? 'transit' : 'activity')
  const [subtype, setSubtype] = useState('')
  const [section, setSection] = useState<RouteSection>(after?.section ?? 'exploration')
  const [joinGroup, setJoinGroup] = useState('') // '' = stay standalone (only when not forced)
  const [keepOn, setKeepOn] = useState<'first' | 'second'>('first')
  const [errors, setErrors] = useState<{ name?: string; group?: string }>({})
  const [error, setError] = useState<string | null>(null)
  const [saving, setSaving] = useState(false)

  // Expenses recorded on this connection stay on the original leg row, i.e. with the half chosen below.
  const { totals } = useExpenses()
  const legExpenses = leg ? (totals.legs.get(leg.id)?.count ?? 0) : 0
  const hasInfo = !!leg && (legHasInfo(leg) || legExpenses > 0)
  // A stop inside a group takes the group's chapter.
  const lockedSection = target.kind === 'group-end' || !!choice.forced || !!joinGroup
  const effectiveSection = lockedSection ? (after?.section ?? section) : sectionOptions.includes(section) ? section : (sectionOptions[0] ?? section)

  async function submit(e: FormEvent) {
    e.preventDefault()
    const parsed = stopNameSchema.safeParse(name)
    const gParsed = target.kind === 'new-group' ? groupNameSchema.safeParse(groupName) : null
    if (!parsed.success || (gParsed && !gParsed.success)) {
      setErrors({
        name: parsed.success ? undefined : parsed.error.issues[0]?.message,
        group: gParsed && !gParsed.success ? gParsed.error.issues[0]?.message : undefined,
      })
      return
    }
    setErrors({})
    setError(null)
    setSaving(true)
    const result = await route.insertStop({
      name: parsed.data,
      type,
      subtype: subtype || null,
      section: effectiveSection,
      afterStopId: target.kind === 'section' ? null : (afterId ?? null),
      keepLegInfoOn: keepOn,
      groupId: target.kind === 'group-end' ? target.groupId : joinGroup || null,
      newGroupName: gParsed?.success ? gParsed.data : null,
    })
    setSaving(false)
    if (result.ok) {
      onClose()
      onInserted(result.value)
    } else {
      setError(result.error)
    }
  }

  const missing =
    (target.kind === 'after' && (!after || !next)) ||
    (target.kind === 'group-end' && (!targetGroup || !after)) ||
    (target.kind === 'new-group' && positions.length === 0)
  if (missing) {
    return (
      <div className="flex flex-col gap-4">
        <Alert variant="error">That place in the route no longer exists. The route was just updated.</Alert>
        <Button variant="secondary" onClick={onClose}>
          Close
        </Button>
      </div>
    )
  }
  if (target.kind === 'group-end' && !next) {
    return (
      <div className="flex flex-col gap-4">
        <Alert variant="info">This group ends at the trip’s return point, so nothing can follow it. Use + on a connection inside the group instead.</Alert>
        <Button variant="secondary" onClick={onClose}>
          Close
        </Button>
      </div>
    )
  }

  return (
    <form onSubmit={submit} noValidate className="flex flex-col gap-4">
      {target.kind === 'new-group' && (
        <>
          <p className="text-sm text-ink-muted">
            A location group gathers the stops in one place — say, everything you do in Delhi. It starts with its first stop; add more stops to it afterwards.
          </p>
          <TextField
            label="Group name"
            value={groupName}
            onChange={(e) => setGroupName(e.target.value)}
            error={errors.group}
            placeholder="e.g. Delhi"
            maxLength={80}
            autoComplete="off"
            data-autofocus
          />
          <SelectField label="Where in the route" value={newGroupAfter} onChange={(e) => setNewGroupAfter(e.target.value)}>
            {positions.map((p) => (
              <option key={p.afterId} value={p.afterId}>
                {p.label}
              </option>
            ))}
          </SelectField>
        </>
      )}
      {after && next && target.kind !== 'new-group' && (
        <p className="rounded-md bg-paper-deep px-3 py-2 text-sm text-ink">
          <strong>{after.name}</strong> → <em>new stop</em> → <strong>{next.name}</strong>
        </p>
      )}
      <TextField
        label={target.kind === 'new-group' ? 'First stop in the group' : 'Name'}
        value={name}
        onChange={(e) => setName(e.target.value)}
        error={errors.name}
        placeholder="e.g. New Delhi Railway Station"
        maxLength={120}
        autoComplete="off"
        {...(target.kind === 'new-group' ? {} : { 'data-autofocus': true })}
      />
      <SelectField
        label="Category"
        value={type}
        onChange={(e) => {
          setType(e.target.value as StopType)
          setSubtype('')
        }}
        hint={PHYSICAL_STOP_TYPES.find((t) => t.type === type)?.hint}
      >
        {PHYSICAL_STOP_TYPES.map((t) => (
          <option key={t.type} value={t.type}>
            {t.label}
          </option>
        ))}
      </SelectField>
      {SUBTYPES[type].length > 0 && (
        <SelectField label="Kind (optional)" value={subtype} onChange={(e) => setSubtype(e.target.value)} hint="Changes the icon and label.">
          <option value="">—</option>
          {SUBTYPES[type].map((s) => (
            <option key={s.value} value={s.value}>
              {s.label}
            </option>
          ))}
        </SelectField>
      )}

      {/* Location group membership (mirrors insert_stop on the server). */}
      {choice.forced && (
        <p className="rounded-md border border-dashed border-terracotta/60 px-3 py-2 text-sm">
          This stop goes inside <strong>{choice.forced.name}</strong>, because it sits between two of its stops.
        </p>
      )}
      {target.kind === 'group-end' && targetGroup && (
        <p className="rounded-md border border-dashed border-terracotta/60 px-3 py-2 text-sm">
          Added as the last stop of <strong>{targetGroup.name}</strong>.
        </p>
      )}
      {!choice.forced && choice.optional.length > 0 && (
        <SelectField label="Location group" value={joinGroup} onChange={(e) => setJoinGroup(e.target.value)} hint="It sits right next to a group. Groups never nest.">
          <option value="">Keep it standalone</option>
          {choice.optional.map((g) => (
            <option key={g.id} value={g.id}>
              Add to {g.name}
            </option>
          ))}
        </SelectField>
      )}

      {!lockedSection && sectionOptions.length > 1 ? (
        <SelectField
          label="Chapter"
          value={effectiveSection}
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
            {leg.notes ? ` · “${leg.notes}”` : ''}
            {legExpenses > 0 ? ` · ${legExpenses} recorded ${legExpenses === 1 ? 'expense' : 'expenses'}` : ''}. Which new connection should keep them? The other starts with no mode
            chosen{legExpenses > 0 ? ' and no expenses — nothing is duplicated or lost' : ''}.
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
          {target.kind === 'after' ? 'Insert stop' : target.kind === 'new-group' ? 'Create group' : 'Add stop'}
        </Button>
      </div>
    </form>
  )
}
