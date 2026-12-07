import type { ReactNode } from 'react'

export function EmptyState({ icon, title, children }: { icon: ReactNode; title: string; children?: ReactNode }) {
  return (
    <div className="mx-auto flex max-w-md flex-col items-center gap-3 rounded-lg border border-dashed border-line-strong bg-surface px-6 py-12 text-center">
      <div className="text-forest" aria-hidden="true">
        {icon}
      </div>
      <h2 className="text-xl">{title}</h2>
      {children && <div className="text-ink-muted">{children}</div>}
    </div>
  )
}
