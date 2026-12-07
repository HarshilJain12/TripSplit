/**
 * Client-side environment. Only the Supabase project URL and the PUBLIC
 * (anon / publishable) key are ever read here. Privileged keys must never be
 * used in frontend code.
 */

function clean(value: string | undefined): string {
  return (value ?? '').trim()
}

function isHttpUrl(value: string): boolean {
  try {
    const u = new URL(value)
    return u.protocol === 'https:' || u.protocol === 'http:'
  } catch {
    return false
  }
}

const supabaseUrl = clean(import.meta.env.VITE_SUPABASE_URL)
const supabaseKey = clean(import.meta.env.VITE_SUPABASE_PUBLISHABLE_KEY)

// Values copied verbatim from .env.example are not real credentials.
const looksLikePlaceholder = (v: string) => /YOUR-|YOUR_|placeholder/i.test(v)

export const env = { supabaseUrl, supabaseKey } as const

export const isSupabaseConfigured: boolean =
  isHttpUrl(supabaseUrl) &&
  supabaseKey.length > 0 &&
  !looksLikePlaceholder(supabaseUrl) &&
  !looksLikePlaceholder(supabaseKey)
