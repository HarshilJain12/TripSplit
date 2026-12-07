import { createContext } from 'react'
import type { Session, User } from '@supabase/supabase-js'

export type AuthState = {
  session: Session | null
  user: User | null
  /** True until the persisted session has been read from storage. */
  loading: boolean
  /** Set if the persisted session could not be read at all. */
  error: string | null
  signOut: () => Promise<void>
}

export const AuthContext = createContext<AuthState | null>(null)
