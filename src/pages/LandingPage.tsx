import { Link } from 'react-router'
import { useAuth } from '@/features/auth/useAuth'
import { buttonClass } from '@/ui/buttonStyles'
import { TicketLabel } from '@/ui/TicketLabel'

const chapters = [
  { no: 'I', title: 'Departure', text: 'From your front door to the first big stop: every train, cab and layover.' },
  { no: 'II', title: 'Exploration', text: 'The heart of the trip: stays, sights, meals and detours, planned together.' },
  { no: 'III', title: 'Return', text: 'The way home, wherever home is, with the costs settled fairly at the end.' },
]

export default function LandingPage() {
  const { user, loading } = useAuth()

  return (
    <>
      <section className="bg-dots border-b border-line">
        <div className="mx-auto max-w-4xl px-4 py-14 text-center sm:px-6 sm:py-24">
          <TicketLabel>Group trips · planned together</TicketLabel>
          <h1 className="mt-6 text-4xl sm:text-6xl">Plan the route. Split the trip. Settle up fairly.</h1>
          <p className="mx-auto mt-5 max-w-2xl text-lg text-ink-muted">
            TripSplit is a shared journal for group travel: lay out your stops on one canvas, keep track of who paid for what,
            and finish with the fewest payments between friends.
          </p>
          <div className="mt-8 flex flex-col items-stretch justify-center gap-3 sm:flex-row sm:items-center">
            {loading ? null : user ? (
              <Link to="/trips" className={buttonClass('primary', 'px-6')}>
                Go to my trips
              </Link>
            ) : (
              <>
                <Link to="/signup" className={buttonClass('primary', 'px-6')}>
                  Create an account
                </Link>
                <Link to="/login" className={buttonClass('secondary', 'px-6')}>
                  Log in
                </Link>
              </>
            )}
          </div>
        </div>
      </section>

      <section className="mx-auto max-w-5xl px-4 py-12 sm:px-6 sm:py-16" aria-labelledby="chapters-heading">
        <h2 id="chapters-heading" className="text-center text-2xl sm:text-3xl">
          Every trip is a story in three chapters
        </h2>
        <ol className="mt-8 grid gap-4 sm:grid-cols-3">
          {chapters.map((c) => (
            <li key={c.no} className="rounded-lg border border-line bg-surface p-5 shadow-card">
              <p className="chapter text-sm">Chapter {c.no}</p>
              <h3 className="mt-1 text-xl">{c.title}</h3>
              <p className="mt-2 text-ink-muted">{c.text}</p>
            </li>
          ))}
        </ol>
      </section>
    </>
  )
}
