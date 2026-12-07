import { useCallback, useEffect, useState } from 'react'

/**
 * Which location groups THIS viewer has collapsed. Personal presentation state
 * (PROJECT_PLAN §4, G10): kept in this browser's localStorage per trip and never
 * written to the database, so one person collapsing Delhi does not collapse it
 * for everyone else. Groups default to expanded.
 */
function read(key: string): Set<string> {
  try {
    const raw = window.localStorage.getItem(key)
    const parsed: unknown = raw ? JSON.parse(raw) : []
    return new Set(Array.isArray(parsed) ? parsed.filter((x): x is string => typeof x === 'string') : [])
  } catch {
    return new Set()
  }
}

export function useCollapsedGroups(tripId: string) {
  const key = `tripsplit:collapsed-groups:${tripId}`
  const [collapsed, setCollapsed] = useState<Set<string>>(() => read(key))

  useEffect(() => {
    try {
      window.localStorage.setItem(key, JSON.stringify([...collapsed]))
    } catch {
      /* private mode / quota: the state still works for this session */
    }
  }, [key, collapsed])

  const toggle = useCallback((groupId: string, value?: boolean) => {
    setCollapsed((prev) => {
      const next = new Set(prev)
      const shut = value ?? !prev.has(groupId)
      if (shut) next.add(groupId)
      else next.delete(groupId)
      return next
    })
  }, [])

  const setAll = useCallback((groupIds: string[], shut: boolean) => {
    setCollapsed(shut ? new Set(groupIds) : new Set())
  }, [])

  return { collapsed, toggle, setAll }
}
