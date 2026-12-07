import { useCallback, useEffect, useMemo, useState, type ReactNode } from 'react'
import type { Session } from '@supabase/supabase-js'
import { supabase } from '@/lib/supabase'
import { AuthContext, type AuthState } from '@/features/auth/AuthContext'

/**
 * Single source of truth for the signed-in session. Reads the persisted
 * session once, then follows Supabase's auth events (sign-in, sign-out,
 * token refresh, other tabs). `loading` stays true until the first read
 * completes so protected routes never flash or wrongly redirect.
 */
export function AuthProvider({ children }: { children: ReactNode }) {
  const [session, setSession] = useState<Session | null>(null)
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState<string | null>(null)

  useEffect(() => {
    let active = true

    supabase.auth
      .getSession()
      .then(({ data, error: sessionError }) => {
        if (!active) return
        if (sessionError) setError(sessionError.message)
        setSession(data.session)
        setLoading(false)
      })
      .catch((e: unknown) => {
        if (!active) return
        setError(e instanceof Error ? e.message : 'Could not restore your session.')
        setLoading(false)
      })

    // Do not await Supabase calls inside this callback (documented deadlock risk).
    const { data } = supabase.auth.onAuthStateChange((_event, next) => {
      if (!active) return
      setSession(next)
      setLoading(false)
    })

    return () => {
      active = false
      data.subscription.unsubscribe()
    }
  }, [])

  const signOut = useCallback(async () => {
    const { error: signOutError } = await supabase.auth.signOut()
    if (signOutError) throw signOutError
  }, [])

  const value = useMemo<AuthState>(
    () => ({ session, user: session?.user ?? null, loading, error, signOut }),
    [session, loading, error, signOut],
  )

  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>
}
