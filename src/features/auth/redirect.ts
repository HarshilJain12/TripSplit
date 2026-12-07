/**
 * Only allow same-site relative paths as post-login destinations
 * (prevents open redirects such as ?next=https://evil.example or ?next=//evil.example).
 */
export function safeNext(next: string | null | undefined, fallback = '/trips'): string {
  if (!next) return fallback
  if (!next.startsWith('/') || next.startsWith('//') || next.includes('\\')) return fallback
  return next
}
