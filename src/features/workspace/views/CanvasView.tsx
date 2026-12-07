import { Fragment } from 'react'
import { MapPin } from 'lucide-react'
import { journeySections, type JourneySection } from '@/features/trips/display'
import { useTripWorkspace } from '@/features/workspace/workspaceContext'
import { formatDate } from '@/lib/format'

function PlaceCard({ eyebrow, place, note }: { eyebrow: string; place: string; note?: string | undefined }) {
  return (
    <div className="flex items-start gap-3 rounded-md border border-line bg-paper px-3.5 py-3 shadow-card">
      <MapPin className="mt-0.5 size-5 shrink-0 text-terracotta" aria-hidden="true" />
      <div className="min-w-0">
        <p className="text-[0.7rem] font-semibold uppercase tracking-[0.12em] text-terracotta-deep">{eyebrow}</p>
        <p className="break-words font-serif text-lg font-semibold leading-snug">{place}</p>
        {note && <p className="text-sm text-ink-muted">{note}</p>}
      </div>
    </div>
  )
}

/** Neutral, deliberately inert connector: the mode of travel is not modelled yet. */
function NeutralConnector() {
  return (
    <div className="flex items-center gap-3 pl-[1.15rem]" aria-hidden="true">
      <div className="h-10 border-l-2 border-dashed border-line-strong" />
      <p className="text-xs text-ink-muted">Mode of travel not set</p>
    </div>
  )
}

function SectionColumn({ section, startDate, endDate }: { section: JourneySection; startDate: string; endDate: string }) {
  const headingId = `canvas-${section.key}`
  return (
    <section
      aria-labelledby={headingId}
      className="w-[19rem] shrink-0 rounded-lg border border-line bg-surface/90 p-5 shadow-card md:w-[23rem]"
    >
      <p className="chapter text-sm">{section.chapter}</p>
      <h2 id={headingId} className="text-2xl">
        {section.title}
      </h2>
      <p className="text-sm text-ink-muted">{section.blurb}</p>

      <div className="mt-5 flex flex-col gap-1">
        {section.key === 'departure' && (
          <>
            <PlaceCard eyebrow="Starting from" place={section.from} note={`Trip begins ${formatDate(startDate)}`} />
            <NeutralConnector />
            <PlaceCard eyebrow="Arriving at" place={section.to} />
          </>
        )}
        {section.key === 'exploration' && (
          <>
            <PlaceCard eyebrow="Based in" place={section.from} />
            <div className="mt-3 rounded-md border border-dashed border-line-strong px-4 py-6 text-center text-sm text-ink-muted">
              Stops, stays and activities will appear here.
            </div>
          </>
        )}
        {section.key === 'return' && (
          <>
            <PlaceCard eyebrow="Leaving" place={section.from} />
            <NeutralConnector />
            <PlaceCard eyebrow="Returning to" place={section.to} note={`Trip ends ${formatDate(endDate)}`} />
          </>
        )}
      </div>
    </section>
  )
}

/**
 * Phase 2 canvas skeleton: three chapters, derived purely from the trip row.
 * No stops are created and nothing here is editable yet; the interactive
 * canvas (single ordered itinerary, groups, connectors) replaces this body.
 */
export default function CanvasView() {
  const { trip } = useTripWorkspace()
  const sections = journeySections(trip)

  return (
    <div className="flex h-full flex-col">
      <p className="shrink-0 border-b border-line bg-info-soft/70 px-4 py-1.5 text-xs text-ink sm:py-2 sm:text-sm">
        A first look at your journey, drawn from the trip details. Stops, transport and activities come in the next
        update; on a phone the Timeline will be the easier way to follow it.
      </p>
      <div
        role="region"
        aria-label="Trip canvas — scrolls sideways"
        tabIndex={0}
        className="bg-dots min-h-0 flex-1 overflow-auto"
      >
        <div className="flex min-h-full w-max items-start p-5 md:p-10">
          {sections.map((s, i) => (
            <Fragment key={s.key}>
              <SectionColumn section={s} startDate={trip.start_date} endDate={trip.end_date} />
              {i < sections.length - 1 && (
                <div aria-hidden="true" className="mt-32 w-8 shrink-0 border-t-2 border-dashed border-line-strong md:w-12" />
              )}
            </Fragment>
          ))}
        </div>
      </div>
    </div>
  )
}
