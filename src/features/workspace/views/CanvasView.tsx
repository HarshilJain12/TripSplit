import { useCallback, useState } from 'react'
import { X } from 'lucide-react'
import { DetailsPanel } from '@/features/route/DetailsPanel'
import { InsertStopDialog, type InsertTarget } from '@/features/route/InsertStopDialog'
import { useRoute } from '@/features/route/routeContext'
import { TravelCanvas, type Selection } from '@/features/route/TravelCanvas'
import { useCollapsedGroups } from '@/features/route/useCollapsedGroups'
import { Alert } from '@/ui/Alert'
import { useCanvasOrientation } from '@/lib/canvasOrientation'

/**
 * The interactive journey canvas. All data comes from the shared route
 * (RouteProvider, mounted by RouteLayout); this component only holds UI state:
 * what is selected, which dialog is open, which groups THIS viewer collapsed,
 * and a transient notice.
 */
export default function CanvasView() {
  const route = useRoute()
  const [selection, setSelection] = useState<Selection>(null)
  const [insertTarget, setInsertTarget] = useState<InsertTarget>(null)
  const [notice, setNotice] = useState<string | null>(null)
  const [focus, setFocus] = useState<{ stopId: string; nonce: number } | null>(null)
  const { collapsed, toggle, setAll } = useCollapsedGroups(route.tripId)

  const select = useCallback((s: Selection) => {
    setNotice(null)
    setSelection(s)
  }, [])
  const insertAfter = useCallback((stopId: string) => setInsertTarget({ kind: 'after', stopId }), [])
  const addStop = useCallback(() => setInsertTarget({ kind: 'section' }), [])
  const addGroup = useCallback(() => setInsertTarget({ kind: 'new-group' }), [])
  const addToGroup = useCallback((groupId: string) => setInsertTarget({ kind: 'group-end', groupId }), [])
  const closeInsert = useCallback(() => setInsertTarget(null), [])
  const inserted = useCallback((stopId: string) => {
    setSelection({ kind: 'stop', id: stopId })
    setFocus((f) => ({ stopId, nonce: (f?.nonce ?? 0) + 1 }))
  }, [])
  const setAllGroups = useCallback(
    (shut: boolean) => setAll([...(route.model?.groupById.keys() ?? [])], shut),
    [route.model, setAll],
  )

  const vertical = useCanvasOrientation() === 'vertical'
  const hint = !route.canEdit
    ? 'You can view this trip but not change it.'
    : vertical
      ? 'Your journey runs top to bottom. Tap + on a connection to insert a stop, or a card to open it.'
      : 'Use + on a connection to insert a stop. Drag a card or a group’s header to tidy the layout — it never changes the itinerary order.'

  return (
    <div className="flex h-full min-h-0 flex-col">
      <p className="shrink-0 border-b border-line bg-info-soft/70 px-4 py-1.5 text-xs text-ink sm:text-sm">{hint}</p>
      {notice && (
        <div className="relative shrink-0 border-b border-line px-3 py-2">
          <Alert variant="error">
            <div className="flex items-start justify-between gap-2">
              <span>{notice}</span>
              <button
                type="button"
                onClick={() => setNotice(null)}
                aria-label="Dismiss"
                className="-my-2 -mr-2 inline-flex size-11 shrink-0 items-center justify-center rounded-md hover:bg-danger/10"
              >
                <X className="size-4" aria-hidden="true" />
              </button>
            </div>
          </Alert>
        </div>
      )}
      <div className="relative flex min-h-0 flex-1">
        <div className="min-w-0 flex-1">
          <TravelCanvas
            selection={selection}
            onSelect={select}
            onInsertAfter={insertAfter}
            onAddStop={addStop}
            onAddGroup={addGroup}
            onAddToGroup={addToGroup}
            onNotice={setNotice}
            collapsed={collapsed}
            onToggleGroup={toggle}
            onSetAllGroups={setAllGroups}
            focus={focus}
          />
        </div>
        {selection && (
          <aside
            aria-label="Details"
            className={
              'absolute inset-x-0 bottom-0 z-20 max-h-[68%] overflow-hidden rounded-t-lg border-t border-line-strong bg-paper shadow-pop ' +
              'md:static md:z-auto md:max-h-none md:w-[22rem] md:shrink-0 md:rounded-none md:border-l md:border-t-0 md:shadow-none'
            }
          >
            <DetailsPanel
              selection={selection}
              onSelect={select}
              onClose={() => setSelection(null)}
              collapsed={collapsed}
              onToggleGroup={toggle}
              onAddToGroup={addToGroup}
            />
          </aside>
        )}
      </div>
      <InsertStopDialog target={insertTarget} onClose={closeInsert} onInserted={inserted} />
    </div>
  )
}
