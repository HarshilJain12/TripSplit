import type { ReactNode } from 'react'

/** Shared page frame for the non-canvas views so they all line up. */
export function ViewFrame({ chapter, title, intro, children }: { chapter: string; title: string; intro?: string; children: ReactNode }) {
  return (
    <div className="mx-auto max-w-4xl px-4 py-6 sm:px-6 sm:py-8">
      <p className="chapter text-sm">{chapter}</p>
      <h2 className="text-3xl">{title}</h2>
      {intro && <p className="mt-1 max-w-2xl text-ink-muted">{intro}</p>}
      <div className="mt-6">{children}</div>
    </div>
  )
}
