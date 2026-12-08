import { useState } from 'react'
import { CalendarClock, ShieldCheck, UserPlus } from 'lucide-react'
import { presenceStatus, presenceSummary, type PresenceStatus } from '@/domain/eligibility'
import { formatPoint } from '@/domain/timing'
import { useRoute } from '@/features/route/routeContext'
import { InviteDialog } from '@/features/workspace/InviteDialog'
import { ParticipationDialog } from '@/features/workspace/members/ParticipationDialog'
import { TripLifecycle } from '@/features/workspace/TripLifecycle'
import { useTripWorkspace } from '@/features/workspace/workspaceContext'
import { ViewFrame } from '@/features/workspace/views/ViewFrame'
import { errorText } from '@/hooks/useAsyncData'
import { formatInstantDate, initialsOf } from '@/lib/format'
import { setMemberRole, type WorkspaceMember } from '@/services/trips'
import { Alert } from '@/ui/Alert'
import { Button } from '@/ui/Button'
import { Dialog } from '@/ui/Dialog'
import { TicketLabel } from '@/ui/TicketLabel'

const PRESENCE: Record<PresenceStatus, { label: string; className: string }> = {
  unscheduled: { label: 'Travel dates not set', className: 'border-dashed border-line-strong text-ink-muted' },
  scheduled: { label: 'Joins later', className: 'border-mustard text-mustard-deep' },
  travelling: { label: 'Travelling', className: 'border-forest bg-forest/10 text-forest-deep' },
  left: { label: 'Left the trip', className: 'border-line-strong bg-paper-deep text-ink' },
}

function Stat({ value, label }: { value: number; label: string }) {
  return (
    <div className="rounded-md border border-line bg-surface px-3 py-2">
      <p className="font-serif text-2xl leading-tight text-ink">{value}</p>
      <p className="text-xs font-medium uppercase tracking-wide text-ink-muted">{label}</p>
    </div>
  )
}

function MemberCard({
  member,
  isMe,
  presence,
  stopName,
  onEdit,
  onRole,
}: {
  member: WorkspaceMember
  isMe: boolean
  presence: PresenceStatus
  stopName: (id: string | null) => string | null
  onEdit: (() => void) | null
  onRole: (() => void) | null
}) {
  const { trip } = useTripWorkspace()
  const tz = trip.timezone
  const when = (iso: string) => formatPoint({ iso, tbd: false }, tz)
  const isDefault = member.participation_set_by === null
  const joinAt = stopName(member.join_stop_id)
  const leaveAt = stopName(member.leave_stop_id)
  const p = PRESENCE[presence]

  return (
    <li className="journal-sheet relative flex flex-col gap-3 rounded-sm p-4 sm:flex-row sm:items-start">
      <div className="flex min-w-0 flex-1 items-start gap-3">
        <span
          aria-hidden="true"
          className={
            'mini-photo hand flex size-14 shrink-0 items-center justify-center rounded-[2px] text-[1.6rem] leading-none ' +
            (presence === 'travelling' ? 'text-forest' : 'text-ink-muted')
          }
        >
          {initialsOf(member.displayName)}
        </span>
        <div className="min-w-0 flex-1">
          <div className="flex flex-wrap items-center gap-x-2 gap-y-1">
            <p className="break-words font-serif text-lg font-semibold">{member.displayName}</p>
            {isMe && <span className="text-sm text-ink-muted">(you)</span>}
            <TicketLabel>{member.role === 'admin' ? 'Admin' : 'Member'}</TicketLabel>
            <span className={'rounded-sm border px-1.5 py-0.5 text-xs font-semibold ' + p.className}>{p.label}</span>
            {member.status === 'left' && <span className="text-xs font-semibold text-ink-muted">Read-only (no longer editing)</span>}
          </div>
          <dl className="mt-1.5 grid gap-x-6 gap-y-1 text-sm text-ink-muted sm:grid-cols-2">
            <div>
              <dt className="typewriter text-[0.6875rem] uppercase text-ink">Joined the workspace</dt>
              <dd>{formatInstantDate(member.joined_at)}</dd>
            </div>
            <div>
              <dt className="typewriter text-[0.6875rem] uppercase text-ink">Travels with the group</dt>
              <dd>
                From {when(member.participates_from)}
                {joinAt ? ` at ${joinAt}` : ''}
                {isDefault && <span className="italic"> — default{trip.status === 'planning' ? ' (trip start)' : ''}, not yet confirmed</span>}
              </dd>
              <dd>{member.participates_until ? `Until ${when(member.participates_until)}${leaveAt ? ` at ${leaveAt}` : ''}` : 'Until the end of the trip'}</dd>
            </div>
          </dl>
        </div>
      </div>
      {(onEdit || onRole) && (
        <div className="flex shrink-0 flex-wrap gap-2 sm:flex-col sm:items-stretch">
          {onEdit && (
            <Button variant="secondary" onClick={onEdit}>
              <CalendarClock className="size-4" aria-hidden="true" /> Travel dates
            </Button>
          )}
          {onRole && (
            <Button variant="ghost" onClick={onRole}>
              <ShieldCheck className="size-4" aria-hidden="true" /> {member.role === 'admin' ? 'Make member' : 'Make admin'}
            </Button>
          )}
        </div>
      )}
    </li>
  )
}

function RoleDialog({ member, onClose }: { member: WorkspaceMember | null; onClose: () => void }) {
  const { reload } = useTripWorkspace()
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const toAdmin = member?.role !== 'admin'

  async function apply() {
    if (!member) return
    setBusy(true)
    setError(null)
    try {
      await setMemberRole(member.id, toAdmin ? 'admin' : 'member')
      await reload()
      onClose()
    } catch (e) {
      setError(errorText(e))
    } finally {
      setBusy(false)
    }
  }

  return (
    <Dialog open={!!member} onClose={onClose} title={toAdmin ? 'Make admin?' : 'Make a regular member?'}>
      {member && (
        <div className="flex flex-col gap-3">
          <p>
            {toAdmin
              ? `${member.displayName} will be able to change travel dates, roles and trip settings, and start the trip.`
              : `${member.displayName} will keep full access to plan the itinerary, but can no longer change travel dates, roles or settings.`}
          </p>
          <p className="text-sm text-ink-muted">A trip always keeps at least one admin.</p>
          {error && <Alert variant="error">{error}</Alert>}
          <div className="flex flex-wrap justify-end gap-2">
            <Button variant="ghost" onClick={onClose} disabled={busy}>
              Cancel
            </Button>
            <Button onClick={() => void apply()} loading={busy}>
              {toAdmin ? 'Make admin' : 'Make member'}
            </Button>
          </div>
        </div>
      )}
    </Dialog>
  )
}

export default function MembersView() {
  const { members, me, isAdmin, trip } = useTripWorkspace()
  const route = useRoute()
  const [inviteOpen, setInviteOpen] = useState(false)
  const [editing, setEditing] = useState<WorkspaceMember | null>(null)
  const [roleFor, setRoleFor] = useState<WorkspaceMember | null>(null)

  // "Now" for the derived status. Fixed per render; realtime updates re-render anyway.
  const [now] = useState(() => new Date().toISOString())
  const statuses = members.map((m) =>
    presenceStatus({ id: m.id, from: m.participates_from, until: m.participates_until }, now, {
      isDefault: m.participation_set_by === null,
      planning: trip.status === 'planning',
    }),
  )
  const summary = presenceSummary(statuses)
  const allStops = route.snapshot?.stops ?? []
  const stopName = (id: string | null) => (id ? (allStops.find((s) => s.id === id)?.name ?? 'a removed stop') : null)
  const editable = isAdmin && trip.status !== 'completed'

  return (
    <ViewFrame
      chapter="Fellow travellers"
      aside="the travelling party"
      title={`Members (${summary.total})`}
      intro="Everyone in this trip’s workspace. Joining the planning workspace isn’t the same as travelling: each person’s time with the group is tracked separately and decides who is included by default."
    >
      <div className="flex flex-col gap-5">
        <TripLifecycle />

        <div className="grid grid-cols-2 gap-2 sm:grid-cols-4" aria-label="Group summary">
          <Stat value={summary.total} label="Members" />
          <Stat value={summary.travelling} label="Travelling now" />
          <Stat value={summary.later} label="Joining later" />
          <Stat value={summary.left} label="Have left" />
        </div>

        <div className="flex flex-wrap items-center gap-3">
          <Button onClick={() => setInviteOpen(true)}>
            <UserPlus className="size-4" aria-hidden="true" />
            Invite friends
          </Button>
          <p className="text-sm text-ink-muted">
            {isAdmin
              ? 'As an admin you set when each person joins and leaves the group.'
              : 'Only admins change travel dates and roles. Everyone can choose who takes part in each stop and journey.'}
          </p>
        </div>

        <ul className="flex flex-col gap-3">
          {members.map((m, i) => (
            <MemberCard
              key={m.id}
              member={m}
              isMe={m.id === me?.id}
              presence={statuses[i]!}
              stopName={stopName}
              onEdit={editable ? () => setEditing(m) : null}
              onRole={editable ? () => setRoleFor(m) : null}
            />
          ))}
        </ul>
      </div>

      {editing && (
        <ParticipationDialog
          key={editing.id}
          member={members.find((m) => m.id === editing.id) ?? editing}
          stops={allStops}
          open
          onClose={() => setEditing(null)}
        />
      )}
      <RoleDialog member={roleFor} onClose={() => setRoleFor(null)} />
      <InviteDialog open={inviteOpen} onClose={() => setInviteOpen(false)} />
    </ViewFrame>
  )
}
