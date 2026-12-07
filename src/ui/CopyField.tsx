import { useEffect, useId, useRef, useState } from 'react'
import { Check, Copy } from 'lucide-react'
import { buttonClass } from '@/ui/buttonStyles'

type Props = {
  label: string
  /** What is shown in the box. */
  display: string
  /** What is placed on the clipboard (defaults to `display`). */
  value?: string
  copyLabel: string
  monospace?: boolean
}

/** Read-only value with a Copy button. Falls back to "select it yourself" if the clipboard is blocked. */
export function CopyField({ label, display, value = display, copyLabel, monospace = false }: Props) {
  const id = useId()
  const input = useRef<HTMLInputElement>(null)
  const [state, setState] = useState<'idle' | 'copied' | 'failed'>('idle')

  useEffect(() => {
    if (state === 'idle') return
    const t = window.setTimeout(() => setState('idle'), 2500)
    return () => window.clearTimeout(t)
  }, [state])

  async function copy() {
    try {
      await navigator.clipboard.writeText(value)
      setState('copied')
    } catch {
      input.current?.select()
      setState('failed')
    }
  }

  return (
    <div>
      <label htmlFor={id} className="text-sm font-medium text-ink">
        {label}
      </label>
      <div className="mt-1.5 flex gap-2">
        <input
          ref={input}
          id={id}
          readOnly
          value={display}
          onFocus={(e) => e.currentTarget.select()}
          className={`min-h-11 min-w-0 flex-1 rounded-md border border-line-strong bg-surface px-3 text-base text-ink ${
            monospace ? 'font-mono tracking-widest' : ''
          }`}
        />
        <button type="button" onClick={copy} className={buttonClass('secondary', 'shrink-0')}>
          {state === 'copied' ? <Check className="size-4" aria-hidden="true" /> : <Copy className="size-4" aria-hidden="true" />}
          {state === 'copied' ? 'Copied' : copyLabel}
        </button>
      </div>
      <p role="status" aria-live="polite" className="mt-1 min-h-5 text-sm text-ink-muted">
        {state === 'copied' && 'Copied to your clipboard.'}
        {state === 'failed' && 'Couldn’t copy automatically. The text is selected, so press Ctrl+C (⌘C on Mac).'}
      </p>
    </div>
  )
}
