/** Join codes: 8 characters from the unambiguous alphabet (no I, L, O, 0, 1). */
const JOIN_CODE = /^[ABCDEFGHJKMNPQRSTUVWXYZ2-9]{8}$/

/**
 * Turn whatever a person pasted or typed into a canonical join code, or null.
 * Accepts the bare code (any case, with spaces or hyphens) or a full invite
 * link such as https://app.example/join/ABCD2345 (query/hash are ignored).
 */
export function parseJoinCode(input: string | null | undefined): string | null {
  if (!input) return null
  let raw = input.trim()
  const marker = raw.toLowerCase().lastIndexOf('/join/')
  if (marker !== -1) raw = raw.slice(marker + '/join/'.length)
  raw = raw.split(/[?#/]/)[0] ?? ''
  const code = raw.replace(/[\s-]/g, '').toUpperCase()
  return JOIN_CODE.test(code) ? code : null
}

/** 'ABCD2345' -> 'ABCD-2345' for easier reading aloud. */
export function formatJoinCode(code: string): string {
  return code.length === 8 ? `${code.slice(0, 4)}-${code.slice(4)}` : code
}

/**
 * Invite URL for a code. The origin is passed in (window.location.origin at the
 * call site) so the same build produces correct links locally and on Vercel.
 */
export function buildInviteUrl(origin: string, code: string): string {
  return `${origin.replace(/\/+$/, '')}/join/${code}`
}
