import { useState, type FormEvent } from 'react'
import { Link, useNavigate, useSearchParams } from 'react-router'
import { supabase } from '@/lib/supabase'
import { authErrorMessage } from '@/features/auth/messages'
import { safeNext } from '@/features/auth/redirect'
import { loginSchema, validate, type FieldErrors } from '@/features/auth/schemas'
import { Alert } from '@/ui/Alert'
import { Button } from '@/ui/Button'
import { TextField } from '@/ui/TextField'

export default function LoginPage() {
  const navigate = useNavigate()
  const [params] = useSearchParams()
  const next = params.get('next')

  const [email, setEmail] = useState('')
  const [password, setPassword] = useState('')
  const [errors, setErrors] = useState<FieldErrors<'email' | 'password'>>({})
  const [formError, setFormError] = useState<string | null>(null)
  const [submitting, setSubmitting] = useState(false)

  async function onSubmit(e: FormEvent<HTMLFormElement>) {
    e.preventDefault()
    const form = e.currentTarget
    setFormError(null)

    const result = validate<typeof loginSchema, 'email' | 'password'>(loginSchema, { email, password })
    if (!result.ok) {
      setErrors(result.errors)
      const first = result.errors.email ? 'email' : 'password'
      ;(form.elements.namedItem(first) as HTMLInputElement | null)?.focus()
      return
    }
    setErrors({})

    setSubmitting(true)
    const { data, error } = await supabase.auth.signInWithPassword(result.data)
    setSubmitting(false)

    if (error) {
      setFormError(authErrorMessage(error))
      return
    }
    // Only navigate once Supabase has actually issued a session.
    if (!data.session) {
      setFormError('Sign-in did not complete. Please try again.')
      return
    }
    navigate(safeNext(next), { replace: true })
  }

  const signupLink = next ? `/signup?next=${encodeURIComponent(next)}` : '/signup'

  return (
    <>
      <p className="chapter text-sm">Welcome back</p>
      <h1 className="mt-1 text-3xl">Log in</h1>
      <p className="mt-2 text-ink-muted">Pick up your trips where you left off.</p>

      <form onSubmit={onSubmit} noValidate className="mt-6 flex flex-col gap-4">
        {formError && <Alert variant="error">{formError}</Alert>}
        <TextField
          label="Email"
          name="email"
          type="email"
          autoComplete="email"
          inputMode="email"
          value={email}
          onChange={(e) => setEmail(e.target.value)}
          error={errors.email}
        />
        <TextField
          label="Password"
          name="password"
          type="password"
          autoComplete="current-password"
          value={password}
          onChange={(e) => setPassword(e.target.value)}
          error={errors.password}
        />
        <Button type="submit" loading={submitting} className="mt-1 w-full">
          {submitting ? 'Logging in…' : 'Log in'}
        </Button>
      </form>

      <p className="mt-6 text-center text-sm text-ink-muted">
        New to TripSplit?{' '}
        <Link to={signupLink} className="font-semibold text-forest underline underline-offset-2">
          Create an account
        </Link>
      </p>
    </>
  )
}
