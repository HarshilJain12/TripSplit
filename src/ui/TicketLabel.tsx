import type { ReactNode } from 'react'

/** Small ticket-stub style label: a deliberate journal detail, used sparingly. */
export function TicketLabel({ children }: { children: ReactNode }) {
  return (
    <span className="typewriter inline-flex rotate-[-1.5deg] items-center gap-2 rounded-sm border-[1.5px] border-terracotta-deep/70 bg-surface/80 px-2.5 py-1 text-[0.7rem] uppercase tracking-[0.14em] text-terracotta-deep">
      {children}
    </span>
  )
}
