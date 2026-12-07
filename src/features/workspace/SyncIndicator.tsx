import { AlertTriangle, CheckCircle2, CloudOff, Loader2, RefreshCw } from 'lucide-react'
import { useSyncStatus, type SyncStatus } from '@/lib/syncStatus'

const VIEW: Record<SyncStatus, { label: string; detail: string; icon: typeof CheckCircle2; className: string; spin?: boolean }> = {
  synced: { label: 'Synced', detail: 'Everything you see is saved and up to date.', icon: CheckCircle2, className: 'text-forest' },
  saving: { label: 'Saving…', detail: 'Saving your change.', icon: Loader2, className: 'text-ink-muted', spin: true },
  connecting: { label: 'Connecting…', detail: 'Connecting to live updates.', icon: Loader2, className: 'text-ink-muted', spin: true },
  reconnecting: {
    label: 'Reconnecting…',
    detail: 'Live updates dropped; reconnecting. Your changes still save, and the latest data is loaded when the connection returns.',
    icon: RefreshCw,
    className: 'text-mustard-deep',
    spin: true,
  },
  offline: {
    label: 'Connection interrupted',
    detail: 'You are offline. Changes can’t be saved until the connection returns; the page refreshes itself then.',
    icon: CloudOff,
    className: 'text-terracotta-deep',
  },
  failed: { label: 'Couldn’t save', detail: 'Your last change wasn’t saved. See the message next to it and try again.', icon: AlertTriangle, className: 'text-danger' },
}

/** Compact sync state for the workspace header: icon + word (word hidden on phones, still announced). */
export function SyncIndicator() {
  const status = useSyncStatus()
  const v = VIEW[status]
  const Icon = v.icon
  return (
    <span role="status" aria-live="polite" title={v.detail} className={'inline-flex shrink-0 items-center gap-1 text-xs font-semibold sm:text-sm ' + v.className}>
      <Icon className={'size-4' + (v.spin ? ' motion-safe:animate-spin' : '')} aria-hidden="true" />
      <span className={status === 'synced' ? 'sr-only lg:not-sr-only' : 'sr-only sm:not-sr-only'}>{v.label}</span>
    </span>
  )
}
