import type { ReactNode } from 'react'

/**
 * Shared page frame for the non-canvas views so they all line up: a journal
 * page heading (typewriter eyebrow, serif title, handwritten aside) over a ruled line.
 */
export function ViewFrame({ chapter, title, aside, intro, children }: { chapter: string; title: string; aside?: string; intro?: string; children: ReactNode }) {
  return (
    <div className="mx-auto max-w-4xl px-4 py-6 sm:px-6 sm:py-8">
      <p className="chapter text-[0.8125rem]">{chapter}</p>
      <h2 className="flex flex-wrap items-baseline gap-x-3 text-3xl sm:text-[2.25rem]">
        {title}
        {aside && <span className="hand text-[1.5rem] font-medium leading-none text-terracotta-deep">{aside}</span>}
      </h2>
      <hr aria-hidden="true" className="mt-2 w-48 border-0 border-t border-line-strong" />
      {intro && <p className="mt-2 max-w-2xl text-ink-muted">{intro}</p>}
      <div className="mt-6">{children}</div>
    </div>
  )
}
