export type ButtonVariant = 'primary' | 'secondary' | 'ghost'

const base =
  'inline-flex min-h-11 items-center justify-center gap-2 rounded-md px-4 text-sm font-semibold ' +
  'transition-colors disabled:cursor-not-allowed disabled:opacity-60 aria-disabled:cursor-not-allowed aria-disabled:opacity-60'

const variants: Record<ButtonVariant, string> = {
  primary: 'bg-forest text-paper hover:bg-forest-deep active:bg-forest-deep',
  secondary: 'border border-forest bg-transparent text-forest hover:bg-forest/10',
  ghost: 'bg-transparent text-forest hover:bg-forest/10',
}

/** Shared class builder so <button> and <Link> render identically. */
export function buttonClass(variant: ButtonVariant = 'primary', extra = ''): string {
  return `${base} ${variants[variant]} ${extra}`.trim()
}
