import { Link } from 'react-router'
import { useAuth } from '@/features/auth/useAuth'
import { buttonClass } from '@/ui/buttonStyles'
import { TicketLabel } from '@/ui/TicketLabel'
import heroCanvas from '@/assets/journal/hero-canvas.jpg'

const DEMO_PATH = '/trips?demo=1'

/** The three chapters every trip is laid out in — and what each page of the journal keeps. */
const chapters = [
  {
    no: 'I',
    title: 'Departure',
    note: 'The journey begins.',
    text: 'Lay out the route on one canvas: stations, stays and stops, with the train, cab, flight or walk between them.',
  },
  {
    no: 'II',
    title: 'Exploration',
    note: 'Collecting moments.',
    text: 'Log each cost on the stop or journey where it happened. Travel dates decide who shares it, so late joiners pay fairly.',
  },
  {
    no: 'III',
    title: 'Return',
    note: 'The road back home.',
    text: 'Balances update live for everyone. Closing the trip gives the fewest payments that settle every account to the paisa.',
  },
]

export default function LandingPage() {
  const { user, loading } = useAuth()

  return (
    <>
      <section className="border-b border-line-strong/60">
        <div className="mx-auto max-w-5xl px-4 pb-10 pt-12 text-center sm:px-6 sm:pt-20">
          <TicketLabel>Group trips · planned together</TicketLabel>
          <h1 className="mt-6 text-4xl sm:text-6xl">
            Every journey has a story.
            <span className="hand mt-2 block text-[2.6rem] font-semibold text-terracotta-deep sm:text-[3.6rem]">Plan it together.</span>
          </h1>
          <p className="mx-auto mt-5 max-w-2xl text-lg text-ink-muted">
            An interactive travel journal where your routes, adventures, friends and shared expenses come together.
          </p>
          <div className="mt-8 flex flex-col items-stretch justify-center gap-3 sm:flex-row sm:items-center">
            {loading ? null : user ? (
              <>
                <Link to="/trips" className={buttonClass('primary', 'px-6')}>
                  Go to my trips
                </Link>
                <Link to={DEMO_PATH} className={buttonClass('secondary', 'px-6')}>
                  Try the demo trip
                </Link>
              </>
            ) : (
              <>
                <Link to="/signup" className={buttonClass('primary', 'px-6')}>
                  Get started
                </Link>
                <Link to="/login" className={buttonClass('secondary', 'px-6')}>
                  Sign in
                </Link>
                <Link to={`/signup?next=${encodeURIComponent(DEMO_PATH)}`} className={buttonClass('ghost', 'px-6')}>
                  Try the demo trip
                </Link>
              </>
            )}
          </div>
          {!loading && !user ? (
            <p className="mt-3 text-sm text-ink-muted">The demo needs a free account; it creates a private sample trip only you can see.</p>
          ) : null}
        </div>

        {/* A real screenshot of the trip canvas (the demo trip), pinned into the journal. */}
        <figure className="mx-auto max-w-5xl px-4 pb-12 sm:px-6 sm:pb-16">
          <div className="polaroid relative rotate-[-0.6deg] p-2 sm:p-3">
            <span className="nail nail-lg left-6 top-[-4px]" aria-hidden="true" />
            <span className="nail nail-lg right-6 top-[-4px]" aria-hidden="true" />
            <img
              src={heroCanvas}
              width={1280}
              height={393}
              alt="The TripSplit canvas for the sample trip: pinned photo cards for Delhi and a Lahaul day trip, ticket and hotel cards, and illustrated car, scooter and bus routes between them, grouped into the chapters Exploration and Return."
              className="block h-auto w-full"
            />
          </div>
          <figcaption className="hand mt-3 text-center text-[1.35rem] text-ink-muted">The demo trip, Mumbai → Manali, as it looks on the canvas.</figcaption>
        </figure>
      </section>

      <section className="mx-auto max-w-5xl px-4 py-12 sm:px-6 sm:py-16" aria-labelledby="chapters-heading">
        <p className="chapter text-center text-[0.8125rem]">How a trip is kept</p>
        <h2 id="chapters-heading" className="text-center text-3xl sm:text-4xl">
          Three chapters, one shared journal
        </h2>
        <ol className="mt-10 grid gap-6 sm:grid-cols-3">
          {chapters.map((c, i) => (
            <li key={c.no} className="memo ephemera relative rounded-sm px-5 pb-5 pt-6" style={{ transform: `rotate(${[-0.8, 0.5, -0.4][i]}deg)` }}>
              <span className="nail left-1/2 top-[-4px] -translate-x-1/2" aria-hidden="true" />
              <p className="chapter text-[0.8125rem]">Chapter {c.no}</p>
              <h3 className="mt-1 text-2xl">{c.title}</h3>
              <p className="hand text-[1.3rem] font-medium leading-tight text-terracotta-deep">{c.note}</p>
              <p className="mt-2 text-ink-muted">{c.text}</p>
            </li>
          ))}
        </ol>
      </section>
    </>
  )
}
