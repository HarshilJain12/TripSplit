import { useState } from 'react'
import { Link, NavLink, Outlet, useNavigate } from 'react-router'
import { LogOut } from 'lucide-react'
import { useAuth } from '@/features/auth/useAuth'
import { LogoMark } from '@/ui/LogoMark'
import { buttonClass } from '@/ui/buttonStyles'

function Brand() {
  return (
    <Link to="/" className="flex items-center gap-2.5 rounded-md">
      <LogoMark />
      <span className="font-serif text-xl font-semibold tracking-tight text-ink">TripSplit</span>
    </Link>
  )
}

function SiteHeader() {
  const { user, signOut } = useAuth()
  const navigate = useNavigate()
  const [signingOut, setSigningOut] = useState(false)
  const [signOutError, setSignOutError] = useState<string | null>(null)

  const name =
    (typeof user?.user_metadata?.display_name === 'string' && user.user_metadata.display_name) || user?.email || 'Traveller'

  async function handleSignOut() {
    setSigningOut(true)
    setSignOutError(null)
    try {
      await signOut()
      navigate('/', { replace: true })
    } catch {
      setSignOutError('Could not log out. Check your connection and try again.')
    } finally {
      setSigningOut(false)
    }
  }

  return (
    <header className="border-b border-line bg-paper/90">
      <div className="mx-auto flex max-w-6xl flex-wrap items-center justify-between gap-x-4 gap-y-2 px-4 py-3 sm:px-6">
        <Brand />
        <nav aria-label="Main" className="flex flex-wrap items-center gap-1 sm:gap-2">
          {user ? (
            <>
              <NavLink
                to="/trips"
                className={({ isActive }) =>
                  `inline-flex min-h-11 items-center rounded-md px-3 text-sm font-semibold ${
                    isActive ? 'bg-forest/10 text-forest' : 'text-forest hover:bg-forest/10'
                  }`
                }
              >
                My trips
              </NavLink>
              <span className="hidden max-w-[12rem] truncate px-2 text-sm text-ink-muted sm:inline" title={name}>
                {name}
              </span>
              <button
                type="button"
                onClick={handleSignOut}
                disabled={signingOut}
                className={buttonClass('secondary', 'px-3')}
              >
                <LogOut className="size-4" aria-hidden="true" />
                {signingOut ? 'Logging out…' : 'Log out'}
              </button>
            </>
          ) : (
            <>
              <Link to="/login" className={buttonClass('ghost')}>
                Log in
              </Link>
              <Link to="/signup" className={buttonClass('primary')}>
                Sign up
              </Link>
            </>
          )}
        </nav>
      </div>
      {signOutError && (
        <p role="alert" className="mx-auto max-w-6xl px-4 pb-2 text-sm font-medium text-danger sm:px-6">
          {signOutError}
        </p>
      )}
    </header>
  )
}

export function AppLayout() {
  return (
    <div className="flex min-h-screen flex-col">
      <SiteHeader />
      <main className="flex-1">
        <Outlet />
      </main>
      <footer className="border-t border-line px-4 py-5 text-center text-sm text-ink-muted">
        TripSplit · a shared journal for group trips
      </footer>
    </div>
  )
}
