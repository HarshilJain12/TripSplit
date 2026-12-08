import { memo } from 'react'
import { Handle, Position, type Node, type NodeProps } from '@xyflow/react'
import { useCanvasOrientation } from '@/lib/canvasOrientation'
import { ChevronsDownUp, ChevronsUpDown, MoreHorizontal, Plus } from 'lucide-react'
import type { LocationGroup } from '@/domain/route'
import { useCanvasActions } from './canvasActions'
import { SceneArt } from './journalArt'
import { tiltFor, type Scene } from './journalScene'
import type { SpendSummary } from '@/features/expenses/routeSpend'
import { SpendBadge } from '@/features/expenses/SpendBadge'

export type GroupNodeData = {
  group: LocationGroup
  stopCount: number
  /** Derived from the stops' planned dates, e.g. "16–17 Dec · Day 2–3". Null when no stop is dated. */
  rangeText: string | null
  /** Recorded spend of its stops + the journeys between them (never the connectors in/out), or null. */
  spend: SpendSummary | null
  /** Decoration only: generic scene for the Polaroid, and the group's number along the journey. */
  scene: Scene
  index: number
}
/** Expanded group: a container; its stops are child nodes drawn inside it. (Not 'group': React Flow styles that built-in type.) */
export type GroupFlowNode = Node<GroupNodeData, 'groupBox'>
/** Collapsed group: one pinned Polaroid standing in for the whole place. */
export type GroupCardFlowNode = Node<GroupNodeData, 'groupCard'>

const hidden = { opacity: 0, pointerEvents: 'none' as const, width: 1, height: 1, minWidth: 0, minHeight: 0 }

function summary(d: GroupNodeData) {
  return `${d.rangeText ? `${d.rangeText} · ` : ''}${d.stopCount} ${d.stopCount === 1 ? 'stop' : 'stops'}`
}

const iconBtn =
  'nodrag nopan inline-flex size-9 items-center justify-center rounded-sm text-terracotta-deep hover:bg-terracotta/10 focus-visible:outline-2 disabled:opacity-50'

/** Expanded group: an opened journal page; the stops lie on it. */
function GroupContainerView({ data, selected }: NodeProps<GroupFlowNode>) {
  const { canEdit, busy, onToggleGroup, onSelectGroup, onAddToGroup } = useCanvasActions()
  const { group } = data
  return (
    <div
      role="group"
      data-tour="group"
      aria-label={`${group.name}, location group with ${summary(data)}`}
      className={'journal-page relative size-full rounded-sm ' + (selected ? 'outline-2 outline-offset-2 outline-terracotta' : '')}
    >
      {/* The header is the drag handle: dragging it moves the whole group; the body stays pannable. */}
      <div className="group-drag-handle relative flex h-12 cursor-grab items-center gap-2 border-b border-dashed border-leather/30 pl-5 pr-1 active:cursor-grabbing">
        <span className="nail left-[6px] top-[6px]" aria-hidden="true" />
        <div className="min-w-0 flex-1 pt-0.5">
          <p className="hand truncate text-[1.5rem] leading-none text-ink" title={group.name}>
            {data.index > 0 && <span className="text-terracotta-deep">{data.index}. </span>}
            {group.name}
          </p>
          <p className="typewriter truncate text-[0.625rem] uppercase text-ink-muted">{summary(data)}</p>
        </div>
        {data.spend && <SpendBadge spend={data.spend} className="hidden text-[0.6875rem] sm:inline-flex" />}
        {canEdit && (
          <button type="button" className={iconBtn} disabled={busy} onClick={() => onAddToGroup(group.id)} aria-label={`Add a stop to ${group.name}`} title="Add a stop at the end of this group">
            <Plus className="size-4" aria-hidden="true" />
          </button>
        )}
        <button type="button" className={iconBtn} onClick={() => onSelectGroup(group.id)} aria-label={`Details for ${group.name}`} title="Group details and actions">
          <MoreHorizontal className="size-4" aria-hidden="true" />
        </button>
        <button type="button" className={iconBtn} onClick={() => onToggleGroup(group.id)} aria-label={`Collapse ${group.name}`} aria-expanded="true" title="Collapse to a Polaroid (only on your screen)">
          <ChevronsDownUp className="size-4" aria-hidden="true" />
        </button>
      </div>
    </div>
  )
}

/**
 * Collapsed group: a pinned Polaroid. Only the inner print is tilted; the node
 * box and its connection handles stay square so routes and hit-testing are exact.
 */
function GroupCardView({ data, selected }: NodeProps<GroupCardFlowNode>) {
  const { onToggleGroup, onSelectGroup } = useCanvasActions()
  const vertical = useCanvasOrientation() === 'vertical'
  const { group } = data
  const tilt = tiltFor(group.id, 2.4)
  return (
    <div className="relative size-full" data-group-id={group.id} data-tour="group">
      <Handle type="target" position={vertical ? Position.Top : Position.Left} isConnectable={false} style={hidden} />
      <Handle type="source" position={vertical ? Position.Bottom : Position.Right} isConnectable={false} style={hidden} />
      <div
        className={'polaroid polaroid-print absolute inset-0 flex flex-col px-2.5 pb-1 pt-2.5 ' + (selected ? 'outline-2 outline-offset-2 outline-terracotta' : '')}
        style={{ transform: `rotate(${tilt}deg)` }}
      >
        {/* Nailed through the top border, just above the print, like a photo fixed to a map. */}
        <span className="nail nail-lg left-1/2 top-[-3px] -translate-x-1/2" aria-hidden="true" />
        <div className="polaroid-photo relative h-[124px] shrink-0">
          <SceneArt scene={data.scene} className="size-full" />
          <span
            aria-hidden="true"
            className="ink-stamp absolute bottom-1.5 right-1.5 rotate-[-6deg] px-1 text-[0.5625rem] leading-tight text-terracotta-deep"
          >
            {data.stopCount} {data.stopCount === 1 ? 'stop' : 'stops'}
          </span>
          {data.spend && <SpendBadge spend={data.spend} className="absolute left-1.5 top-1.5 rounded-sm bg-surface/90 text-[0.6875rem]" />}
        </div>
        {/* Caption written on the bottom margin: "2. Lahaul day trip / 6 Dec · Day 5". */}
        <p className="hand mt-1.5 truncate text-center text-[1.45rem] leading-[1.05] text-ink" title={group.name}>
          {data.index > 0 && <span>{data.index}. </span>}
          {group.name}
        </p>
        <p className={'hand truncate text-center text-[1.1rem] font-medium leading-tight ' + (data.rangeText ? 'text-ink-muted' : 'italic text-ink-muted/80')}>
          {data.rangeText ?? 'Dates to be planned'}
        </p>
        <div className="mt-auto flex items-center gap-1">
          <button
            type="button"
            onClick={() => onToggleGroup(group.id)}
            aria-label={`Expand ${group.name} (${summary(data)})`}
            aria-expanded="false"
            className="nodrag nopan -ml-1 inline-flex min-h-8 items-center gap-1 rounded-sm px-1.5 text-xs font-semibold text-forest hover:bg-forest/10"
          >
            <ChevronsUpDown className="size-3.5" aria-hidden="true" /> Open page
          </button>
          <button
            type="button"
            onClick={() => onSelectGroup(group.id)}
            aria-label={`Details for ${group.name}`}
            className="nodrag nopan ml-auto inline-flex size-8 items-center justify-center rounded-sm text-ink-muted hover:bg-forest/10 hover:text-forest"
          >
            <MoreHorizontal className="size-4" aria-hidden="true" />
          </button>
        </div>
      </div>
    </div>
  )
}

export const GroupContainerNode = memo(GroupContainerView)
export const GroupCardNode = memo(GroupCardView)
