import { memo } from 'react'
import { Handle, Position, type Node, type NodeProps } from '@xyflow/react'
import { ChevronsDownUp, ChevronsUpDown, MoreHorizontal, Plus } from 'lucide-react'
import type { LocationGroup } from '@/domain/route'
import { useCanvasActions } from './canvasActions'
import { GroupIcon } from './icons'
import type { SpendSummary } from '@/features/expenses/routeSpend'
import { SpendBadge } from '@/features/expenses/SpendBadge'

export type GroupNodeData = {
  group: LocationGroup
  stopCount: number
  /** Derived from the stops' planned dates, e.g. "16–17 Dec · Day 2–3". Null when no stop is dated. */
  rangeText: string | null
  /** Recorded spend of its stops + the journeys between them (never the connectors in/out), or null. */
  spend: SpendSummary | null
}
/** Expanded group: a container; its stops are child nodes drawn inside it. (Not 'group': React Flow styles that built-in type.) */
export type GroupFlowNode = Node<GroupNodeData, 'groupBox'>
/** Collapsed group: one postcard-like card standing in for the whole city. */
export type GroupCardFlowNode = Node<GroupNodeData, 'groupCard'>

const hidden = { opacity: 0, pointerEvents: 'none' as const, width: 1, height: 1, minWidth: 0, minHeight: 0 }

function summary(d: GroupNodeData) {
  return `${d.rangeText ? `${d.rangeText} · ` : ''}${d.stopCount} ${d.stopCount === 1 ? 'stop' : 'stops'}`
}

const iconBtn =
  'nodrag nopan inline-flex size-9 items-center justify-center rounded-md text-terracotta-deep hover:bg-terracotta/10 focus-visible:outline-2 disabled:opacity-50'

function GroupContainerView({ data, selected }: NodeProps<GroupFlowNode>) {
  const { canEdit, busy, onToggleGroup, onSelectGroup, onAddToGroup } = useCanvasActions()
  const { group } = data
  return (
    <div
      role="group"
      aria-label={`${group.name}, location group with ${summary(data)}`}
      className={
        'size-full rounded-lg border-2 border-dashed bg-surface/55 ' +
        (selected ? 'border-terracotta' : 'border-terracotta/45')
      }
    >
      {/* The header is the drag handle: dragging it moves the whole group; the body stays pannable. */}
      <div className="group-drag-handle flex h-12 cursor-grab items-center gap-2 rounded-t-md border-b border-dashed border-terracotta/30 bg-paper-deep/60 pl-2.5 pr-1 active:cursor-grabbing">
        <span aria-hidden="true" className="inline-flex size-7 shrink-0 items-center justify-center rounded-sm border border-dotted border-terracotta/70 text-terracotta-deep">
          <GroupIcon className="size-4" />
        </span>
        <div className="min-w-0 flex-1">
          <p className="truncate font-serif text-[0.95rem] font-semibold leading-tight text-ink" title={group.name}>
            {group.name}
          </p>
          <p className="truncate text-[0.6875rem] text-ink-muted">{summary(data)}</p>
        </div>
        {canEdit && (
          <button type="button" className={iconBtn} disabled={busy} onClick={() => onAddToGroup(group.id)} aria-label={`Add a stop to ${group.name}`} title="Add a stop at the end of this group">
            <Plus className="size-4" aria-hidden="true" />
          </button>
        )}
        <button type="button" className={iconBtn} onClick={() => onSelectGroup(group.id)} aria-label={`Details for ${group.name}`} title="Group details and actions">
          <MoreHorizontal className="size-4" aria-hidden="true" />
        </button>
        <button type="button" className={iconBtn} onClick={() => onToggleGroup(group.id)} aria-label={`Collapse ${group.name}`} aria-expanded="true" title="Collapse (only on your screen)">
          <ChevronsDownUp className="size-4" aria-hidden="true" />
        </button>
      </div>
    </div>
  )
}

function GroupCardView({ data, selected }: NodeProps<GroupCardFlowNode>) {
  const { onToggleGroup, onSelectGroup } = useCanvasActions()
  const { group } = data
  return (
    <div
      className={
        'relative flex size-full flex-col rounded-md border bg-surface px-3 pb-1.5 pt-2.5 shadow-[3px_4px_0_#d8cdb2] ' +
        (selected ? 'border-terracotta ring-2 ring-terracotta/40' : 'border-line-strong')
      }
      data-group-id={group.id}
    >
      <Handle type="target" position={Position.Left} isConnectable={false} style={hidden} />
      <Handle type="source" position={Position.Right} isConnectable={false} style={hidden} />
      {/* Postcard stamp */}
      <span
        aria-hidden="true"
        className="absolute right-2 top-2 inline-flex size-9 items-center justify-center rounded-[2px] border-2 border-dotted border-terracotta/60 bg-terracotta/5 text-terracotta-deep"
      >
        <GroupIcon className="size-4" />
      </span>
      <p className="text-[0.625rem] font-semibold uppercase tracking-[0.12em] text-terracotta-deep">Location group</p>
      <p className="line-clamp-2 pr-10 font-serif text-[1.05rem] font-semibold leading-tight text-ink" title={group.name}>
        {group.name}
      </p>
      <p className="truncate text-[0.6875rem] text-ink-muted">{summary(data)}</p>
      {data.spend && <SpendBadge spend={data.spend} className="mt-0.5 self-start text-[0.6875rem]" />}
      <div className="mt-auto flex items-center gap-1">
        <button
          type="button"
          onClick={() => onToggleGroup(group.id)}
          aria-label={`Expand ${group.name} (${summary(data)})`}
          aria-expanded="false"
          className="nodrag nopan -ml-1.5 inline-flex min-h-8 items-center gap-1 rounded-md px-1.5 text-xs font-semibold text-forest hover:bg-forest/10"
        >
          <ChevronsUpDown className="size-3.5" aria-hidden="true" /> Expand
        </button>
        <button
          type="button"
          onClick={() => onSelectGroup(group.id)}
          aria-label={`Details for ${group.name}`}
          className="nodrag nopan ml-auto inline-flex size-8 items-center justify-center rounded-md text-ink-muted hover:bg-forest/10 hover:text-forest"
        >
          <MoreHorizontal className="size-4" aria-hidden="true" />
        </button>
      </div>
    </div>
  )
}

export const GroupContainerNode = memo(GroupContainerView)
export const GroupCardNode = memo(GroupCardView)
