import { z } from 'zod'

const email = z
  .string()
  .trim()
  .min(1, 'Enter your email address.')
  .pipe(z.email('Enter a valid email address.'))

export const loginSchema = z.object({
  email,
  password: z.string().min(1, 'Enter your password.'),
})

export const signupSchema = z.object({
  displayName: z
    .string()
    .trim()
    .min(1, 'Enter the name your travel companions will see.')
    .max(60, 'Use 60 characters or fewer.'),
  email,
  // 72 bytes is bcrypt's limit, which Supabase Auth uses.
  password: z
    .string()
    .min(8, 'Use at least 8 characters.')
    .max(72, 'Use 72 characters or fewer.'),
})

export type FieldErrors<K extends string> = Partial<Record<K, string>>

export type ParseResult<T, K extends string> =
  | { ok: true; data: T }
  | { ok: false; errors: FieldErrors<K> }

/** Validate form input; returns the first message per field. */
export function validate<S extends z.ZodType, K extends string>(
  schema: S,
  input: unknown,
): ParseResult<z.output<S>, K> {
  const result = schema.safeParse(input)
  if (result.success) return { ok: true, data: result.data }
  const errors: FieldErrors<K> = {}
  for (const issue of result.error.issues) {
    const key = String(issue.path[0] ?? '') as K
    if (key && !errors[key]) errors[key] = issue.message
  }
  return { ok: false, errors }
}
