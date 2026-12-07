import type { ReactNode } from 'react'

/** Small ticket-stub style label: a deliberate journal detail, used sparingly. */
export function TicketLabel({ children }: { children: ReactNode }) {
  return (
    <span className="inline-flex items-center gap-2 rounded-sm border border-dashed border-terracotta-deep/60 bg-surface px-2.5 py-1 text-[0.7rem] font-semibold uppercase tracking-[0.14em] text-terracotta-deep">
      {children}
    </span>
  )
}
