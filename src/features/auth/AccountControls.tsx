import { useState } from 'react'
import { useNavigate } from 'react-router'
import { LogOut } from 'lucide-react'
import { useAuth } from '@/features/auth/useAuth'
import { buttonClass } from '@/ui/buttonStyles'

/** Signed-in user's name + log out. `compact` hides the label on small screens. */
export function AccountControls({ compact = false }: { compact?: boolean }) {
  const { user, signOut } = useAuth()
  const navigate = useNavigate()
  const [signingOut, setSigningOut] = useState(false)
  const [error, setError] = useState<string | null>(null)

  const name =
    (typeof user?.user_metadata?.display_name === 'string' && user.user_metadata.display_name) || user?.email || 'Traveller'

  async function handleSignOut() {
    setSigningOut(true)
    setError(null)
    try {
      await signOut()
      navigate('/', { replace: true })
    } catch {
      setError('Could not log out. Check your connection and try again.')
    } finally {
      setSigningOut(false)
    }
  }

  return (
    <>
      <span className="hidden max-w-[12rem] truncate px-2 text-sm text-ink-muted md:inline" title={name}>
        {name}
      </span>
      <button
        type="button"
        onClick={handleSignOut}
        disabled={signingOut}
        aria-label={compact ? 'Log out' : undefined}
        className={buttonClass('secondary', compact ? 'px-3 max-sm:w-11 max-sm:px-0!' : 'px-3')}
      >
        <LogOut className="size-4" aria-hidden="true" />
        <span className={compact ? 'hidden lg:inline' : ''}>{signingOut ? 'Logging out…' : 'Log out'}</span>
      </button>
      {error && (
        <p role="alert" className="basis-full text-right text-sm font-medium text-danger">
          {error}
        </p>
      )}
    </>
  )
}
