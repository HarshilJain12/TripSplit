import type { ButtonHTMLAttributes } from 'react'
import { buttonClass, type ButtonVariant } from '@/ui/buttonStyles'
import { Spinner } from '@/ui/Spinner'

type Props = ButtonHTMLAttributes<HTMLButtonElement> & {
  variant?: ButtonVariant
  loading?: boolean
}

export function Button({ variant = 'primary', loading = false, disabled, className = '', children, ...rest }: Props) {
  return (
    <button
      {...rest}
      disabled={disabled || loading}
      aria-busy={loading || undefined}
      className={buttonClass(variant, className)}
    >
      {loading && <Spinner className="size-4" />}
      {children}
    </button>
  )
}
