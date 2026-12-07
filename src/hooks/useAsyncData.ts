import { useCallback, useEffect, useState } from 'react'

type State<T> = { data: T | null; error: string | null; loading: boolean }

export function errorText(e: unknown): string {
  if (e instanceof Error && e.message) return e.message
  if (typeof e === 'object' && e !== null && 'message' in e && typeof e.message === 'string') return e.message
  return 'Something went wrong. Please try again.'
}

/**
 * Minimal loader for one async read with loading / error / retry.
 * `load` must be referentially stable (wrap in useCallback). To load for a
 * different input, remount the component with a `key`.
 */
export function useAsyncData<T>(load: () => Promise<T>) {
  const [state, setState] = useState<State<T>>({ data: null, error: null, loading: true })
  const [attempt, setAttempt] = useState(0)

  useEffect(() => {
    let active = true
    load()
      .then((data) => {
        if (active) setState({ data, error: null, loading: false })
      })
      .catch((e: unknown) => {
        if (active) setState({ data: null, error: errorText(e), loading: false })
      })
    return () => {
      active = false
    }
  }, [load, attempt])

  const reload = useCallback(() => {
    setState({ data: null, error: null, loading: true })
    setAttempt((n) => n + 1)
  }, [])

  return { ...state, reload }
}
