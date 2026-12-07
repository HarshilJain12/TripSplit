import { useCallback, useState } from 'react'

type Edit<V> = { value: V; from: V }
type Equals<F> = { [K in keyof F]?: (a: F[K], b: F[K]) => boolean }

/**
 * Per-field draft for editing a row that other people may change at the same
 * time (Phase 6 conflict strategy, see docs/DATABASE.md "Migration 0006").
 *
 *  - Untouched fields always show the latest server value, so a collaborator's
 *    change to another field appears immediately and is kept.
 *  - A field the user changed keeps the user's value. If the server value of
 *    THAT field changes while they edit (and differs from theirs) it becomes a
 *    conflict: Save is blocked until they pick "keep mine" or "use theirs".
 *  - `from` remembers the value the user started from; it is what the server
 *    checks against on save, so a race between render and save is still caught.
 */
export function useFieldDraft<F extends Record<string, unknown>>(server: F, equals: Equals<F> = {}) {
  const [edits, setEdits] = useState<{ [K in keyof F]?: Edit<F[K]> }>({})
  const same = <K extends keyof F>(k: K, a: F[K], b: F[K]) => (equals[k] ? equals[k]!(a, b) : Object.is(a, b))

  const keys = Object.keys(server) as (keyof F)[]
  const isDirty = (k: keyof F) => {
    const e = edits[k]
    return !!e && !same(k, e.value, server[k])
  }
  const dirty = keys.filter(isDirty)
  const conflicts = dirty.filter((k) => !same(k, server[k], edits[k]!.from))

  const form = { ...server }
  for (const k of dirty) form[k] = edits[k]!.value

  const set = <K extends keyof F>(k: K, v: F[K]) =>
    setEdits((e) => ({ ...e, [k]: { value: v, from: e[k] && isDirty(k) ? e[k]!.from : server[k] } }))

  /** Overwrite their change with mine (on the next save). */
  const keepMine = (k: keyof F) => setEdits((e) => (e[k] ? { ...e, [k]: { ...e[k]!, from: server[k] } } : e))
  /** Drop my edit of this field and show theirs. */
  const useTheirs = (k: keyof F) =>
    setEdits((e) => {
      const next = { ...e }
      delete next[k]
      return next
    })
  /** Forget edits (all, or the given fields after they were saved). */
  const clear = useCallback((only?: (keyof F)[]) => {
    setEdits((e) => {
      if (!only) return {}
      const next = { ...e }
      for (const k of only) delete next[k]
      return next
    })
  }, [])

  return { form, set, dirty, conflicts, keepMine, useTheirs, clear }
}
