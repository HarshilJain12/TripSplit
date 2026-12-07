import { useState } from 'react'
import { UserPlus } from 'lucide-react'
import { InviteDialog } from '@/features/workspace/InviteDialog'
import { useTripWorkspace } from '@/features/workspace/workspaceContext'
import { ViewFrame } from '@/features/workspace/views/ViewFrame'
import type { WorkspaceMember } from '@/services/trips'
import { formatInstantDate, initialsOf } from '@/lib/format'
import { Button } from '@/ui/Button'
import { TicketLabel } from '@/ui/TicketLabel'

function participationText(m: WorkspaceMember): string {
  if (m.status === 'left') {
    return m.participates_until ? `Left the trip on ${formatInstantDate(m.participates_until)}` : 'Left the trip'
  }
  const from = `Travelling from ${formatInstantDate(m.participates_from)}`
  return m.participates_until ? `${from} until ${formatInstantDate(m.participates_until)}` : `${from}`
}

function MemberRow({ member, isMe }: { member: WorkspaceMember; isMe: boolean }) {
  return (
    <li className="flex items-start gap-3 rounded-lg border border-line bg-surface p-4 shadow-card">
      <span
        aria-hidden="true"
        className="flex size-11 shrink-0 items-center justify-center rounded-full bg-forest/10 font-serif text-base font-semibold text-forest"
      >
        {initialsOf(member.displayName)}
      </span>
      <div className="min-w-0 flex-1">
        <div className="flex flex-wrap items-center gap-x-2 gap-y-1">
          <p className="break-words font-semibold">{member.displayName}</p>
          {isMe && <span className="text-sm text-ink-muted">(you)</span>}
          <TicketLabel>{member.role === 'admin' ? 'Admin' : 'Member'}</TicketLabel>
        </div>
        <dl className="mt-1 grid gap-x-6 gap-y-0.5 text-sm text-ink-muted sm:grid-cols-2">
          <div>
            <dt className="inline font-medium text-ink">Joined the workspace: </dt>
            <dd className="inline">{formatInstantDate(member.joined_at)}</dd>
          </div>
          <div>
            <dt className="inline font-medium text-ink">Participation: </dt>
            <dd className="inline">{participationText(member)}</dd>
          </div>
        </dl>
      </div>
    </li>
  )
}

export default function MembersView() {
  const { members, me } = useTripWorkspace()
  const [inviteOpen, setInviteOpen] = useState(false)
  const active = members.filter((m) => m.status === 'active').length

  return (
    <ViewFrame
      chapter="Fellow travellers"
      title={`Members (${active})`}
      intro="Everyone who can see and edit this trip. Joining the planning workspace isn’t the same as travelling — each person’s travel dates are tracked separately."
    >
      <div className="mb-4">
        <Button onClick={() => setInviteOpen(true)}>
          <UserPlus className="size-4" aria-hidden="true" />
          Invite friends
        </Button>
      </div>

      <ul className="flex flex-col gap-3">
        {members.map((m) => (
          <MemberRow key={m.id} member={m} isMe={m.id === me?.id} />
        ))}
      </ul>

      <p className="mt-6 text-sm text-ink-muted">
        Right now each person is assumed to travel from the day they joined. Adjusting arrival and departure dates for
        individual travellers comes in a later update.
      </p>

      <InviteDialog open={inviteOpen} onClose={() => setInviteOpen(false)} />
    </ViewFrame>
  )
}
