import type { ReactNode } from 'react'
import { AlertCircle, CheckCircle2, Info } from 'lucide-react'

type Variant = 'error' | 'success' | 'info'

const styles: Record<Variant, string> = {
  error: 'border-danger/40 bg-danger-soft text-danger',
  success: 'border-forest/30 bg-success-soft text-forest-deep',
  info: 'border-mustard/60 bg-info-soft text-ink',
}

const icons = { error: AlertCircle, success: CheckCircle2, info: Info } as const

export function Alert({ variant = 'info', title, children }: { variant?: Variant; title?: string; children?: ReactNode }) {
  const Icon = icons[variant]
  return (
    <div
      role={variant === 'error' ? 'alert' : 'status'}
      className={`flex gap-3 rounded-md border px-4 py-3 text-sm ${styles[variant]}`}
    >
      <Icon className="mt-0.5 size-5 shrink-0" aria-hidden="true" />
      <div className="min-w-0">
        {title && <p className="font-semibold">{title}</p>}
        {children && <div className={title ? 'mt-0.5' : ''}>{children}</div>}
      </div>
    </div>
  )
}
