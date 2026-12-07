import { useState, type FormEvent } from 'react'
import { Link, useNavigate, useSearchParams } from 'react-router'
import { MailCheck } from 'lucide-react'
import { supabase } from '@/lib/supabase'
import { authErrorMessage } from '@/features/auth/messages'
import { safeNext } from '@/features/auth/redirect'
import { signupSchema, validate, type FieldErrors } from '@/features/auth/schemas'
import { Alert } from '@/ui/Alert'
import { Button } from '@/ui/Button'
import { TextField } from '@/ui/TextField'

type Field = 'displayName' | 'email' | 'password'

export default function SignupPage() {
  const navigate = useNavigate()
  const [params] = useSearchParams()
  const next = params.get('next')

  const [displayName, setDisplayName] = useState('')
  const [email, setEmail] = useState('')
  const [password, setPassword] = useState('')
  const [errors, setErrors] = useState<FieldErrors<Field>>({})
  const [formError, setFormError] = useState<string | null>(null)
  const [submitting, setSubmitting] = useState(false)
  const [confirmEmailFor, setConfirmEmailFor] = useState<string | null>(null)

  async function onSubmit(e: FormEvent<HTMLFormElement>) {
    e.preventDefault()
    const form = e.currentTarget
    setFormError(null)

    const result = validate<typeof signupSchema, Field>(signupSchema, { displayName, email, password })
    if (!result.ok) {
      setErrors(result.errors)
      const first = (['displayName', 'email', 'password'] as const).find((f) => result.errors[f])
      if (first) (form.elements.namedItem(first) as HTMLInputElement | null)?.focus()
      return
    }
    setErrors({})

    setSubmitting(true)
    const { data, error } = await supabase.auth.signUp({
      email: result.data.email,
      password: result.data.password,
      options: {
        data: { display_name: result.data.displayName },
        emailRedirectTo: `${window.location.origin}/login`,
      },
    })
    setSubmitting(false)

    if (error) {
      setFormError(authErrorMessage(error))
      return
    }

    // Email confirmation OFF in the project -> a session exists immediately.
    if (data.session) {
      navigate(safeNext(next), { replace: true })
      return
    }

    // Email confirmation ON and the address is already registered: Supabase returns
    // an obfuscated user with no identities instead of an error.
    if (data.user && (data.user.identities?.length ?? 0) === 0) {
      setFormError('An account with this email already exists. Try logging in instead.')
      return
    }

    // No session yet: do NOT pretend the user is signed in.
    setConfirmEmailFor(result.data.email)
  }

  if (confirmEmailFor) {
    return (
      <div className="flex flex-col items-center gap-3 text-center">
        <MailCheck className="size-10 text-forest" aria-hidden="true" />
        <h1 className="text-3xl">Check your inbox</h1>
        <p className="text-ink-muted">
          We sent a confirmation link to <strong className="text-ink">{confirmEmailFor}</strong>. Open it to activate your
          account, then log in.
        </p>
        <Link to="/login" className="mt-2 font-semibold text-forest underline underline-offset-2">
          Go to log in
        </Link>
      </div>
    )
  }

  const loginLink = next ? `/login?next=${encodeURIComponent(next)}` : '/login'

  return (
    <>
      <p className="chapter text-sm">Chapter one</p>
      <h1 className="mt-1 text-3xl">Create your account</h1>
      <p className="mt-2 text-ink-muted">Start a shared journal for your next group trip.</p>

      <form onSubmit={onSubmit} noValidate className="mt-6 flex flex-col gap-4">
        {formError && <Alert variant="error">{formError}</Alert>}
        <TextField
          label="Your name"
          name="displayName"
          autoComplete="name"
          hint="Shown to the people you travel with."
          value={displayName}
          onChange={(e) => setDisplayName(e.target.value)}
          error={errors.displayName}
        />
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
          autoComplete="new-password"
          hint="At least 8 characters."
          value={password}
          onChange={(e) => setPassword(e.target.value)}
          error={errors.password}
        />
        <Button type="submit" loading={submitting} className="mt-1 w-full">
          {submitting ? 'Creating account…' : 'Create account'}
        </Button>
      </form>

      <p className="mt-6 text-center text-sm text-ink-muted">
        Already have an account?{' '}
        <Link to={loginLink} className="font-semibold text-forest underline underline-offset-2">
          Log in
        </Link>
      </p>
    </>
  )
}
