import { supabase } from '@/lib/supabase'
import type { Profile } from '@/types/database'

/** The signed-in user's profile (created automatically by a database trigger). */
export async function getMyProfile(userId: string): Promise<Profile | null> {
  const { data, error } = await supabase.from('profiles').select('*').eq('id', userId).maybeSingle()
  if (error) throw error
  return data
}
