import { useSyncExternalStore } from 'react'

/**
 * One small store for "is what I see in sync with the server?", shown in the
 * workspace header. Inputs:
 *  - each Realtime channel's state (connecting / live / down),
 *  - writes in flight and whether the last one failed,
 *  - the browser's online/offline signal.
 * Realtime-js re-joins channels by itself; the providers refetch when a
 * channel comes back (events may have been missed while it was down).
 */
export type SyncStatus = 'synced' | 'saving' | 'connecting' | 'reconnecting' | 'offline' | 'failed'

type ChannelState = 'connecting' | 'live' | 'down'

const channels = new Map<string, ChannelState>()
const listeners = new Set<() => void>()
let pending = 0
let failed = false
let failedTimer: ReturnType<typeof setTimeout> | undefined
let online = typeof navigator === 'undefined' ? true : navigator.onLine

function emit() {
  for (const l of listeners) l()
}

if (typeof window !== 'undefined') {
  window.addEventListener('online', () => {
    online = true
    emit()
  })
  window.addEventListener('offline', () => {
    online = false
    emit()
  })
}

export function currentSyncStatus(): SyncStatus {
  const states = [...channels.values()]
  if (!online) return 'offline'
  if (failed) return 'failed'
  if (pending > 0) return 'saving'
  if (states.includes('down')) return 'reconnecting'
  if (states.includes('connecting')) return 'connecting'
  return 'synced'
}

/** Marks one write as in flight; call the returned function with the outcome. */
export function beginWrite(): (ok: boolean) => void {
  pending += 1
  emit()
  let done = false
  return (ok) => {
    if (done) return
    done = true
    pending -= 1
    clearTimeout(failedTimer)
    failed = !ok
    // "Could not save" is a notice about the last attempt, not a permanent state.
    if (failed) failedTimer = setTimeout(() => ((failed = false), emit()), 10_000)
    emit()
  }
}

/**
 * Tracks one Realtime channel. Pass `onStatus` to `channel.subscribe()`;
 * `onRecovered` runs when the channel is live again after being down, so the
 * caller can refetch what it may have missed. Call `dispose` on unmount.
 */
export function trackChannel(key: string, onRecovered: () => void) {
  let disposed = false
  let wasDown = false
  channels.set(key, 'connecting')
  emit()
  return {
    onStatus(status: string) {
      if (disposed) return
      if (status === 'SUBSCRIBED') {
        channels.set(key, 'live')
        if (wasDown) onRecovered()
        wasDown = false
      } else if (status === 'CHANNEL_ERROR' || status === 'TIMED_OUT' || status === 'CLOSED') {
        channels.set(key, 'down')
        wasDown = true
      }
      emit()
    },
    dispose() {
      disposed = true
      channels.delete(key)
      emit()
    },
  }
}

function subscribe(listener: () => void) {
  listeners.add(listener)
  return () => listeners.delete(listener)
}

export function useSyncStatus(): SyncStatus {
  return useSyncExternalStore(subscribe, currentSyncStatus, () => 'synced')
}
