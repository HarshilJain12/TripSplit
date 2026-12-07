import { describe, expect, it } from 'vitest'
import { authErrorMessage } from '@/features/auth/messages'
import { safeNext } from '@/features/auth/redirect'
import { loginSchema, signupSchema, validate } from '@/features/auth/schemas'

describe('signup validation', () => {
  it('accepts valid input and trims name and email', () => {
    const r = validate<typeof signupSchema, 'displayName' | 'email' | 'password'>(signupSchema, {
      displayName: '  Riya  ',
      email: '  riya@example.com ',
      password: 'longenough1',
    })
    expect(r).toEqual({ ok: true, data: { displayName: 'Riya', email: 'riya@example.com', password: 'longenough1' } })
  })

  it('reports one message per invalid field', () => {
    const r = validate<typeof signupSchema, 'displayName' | 'email' | 'password'>(signupSchema, {
      displayName: '   ',
      email: 'not-an-email',
      password: 'short',
    })
    expect(r.ok).toBe(false)
    if (!r.ok) {
      expect(r.errors.displayName).toMatch(/name/i)
      expect(r.errors.email).toBe('Enter a valid email address.')
      expect(r.errors.password).toBe('Use at least 8 characters.')
    }
  })

  it('rejects passwords over the 72-byte bcrypt limit', () => {
    const r = validate<typeof signupSchema, 'password'>(signupSchema, {
      displayName: 'A',
      email: 'a@b.co',
      password: 'x'.repeat(73),
    })
    expect(r.ok).toBe(false)
  })
})

describe('login validation', () => {
  it('requires both fields', () => {
    const r = validate<typeof loginSchema, 'email' | 'password'>(loginSchema, { email: '', password: '' })
    expect(r.ok).toBe(false)
    if (!r.ok) {
      expect(r.errors.email).toBe('Enter your email address.')
      expect(r.errors.password).toBe('Enter your password.')
    }
  })
})

describe('authErrorMessage', () => {
  it('maps known Supabase codes to friendly text', () => {
    expect(authErrorMessage({ code: 'invalid_credentials' })).toBe('Incorrect email or password.')
    expect(authErrorMessage({ code: 'email_not_confirmed' })).toMatch(/confirm your email/i)
    expect(authErrorMessage({ code: 'user_already_exists' })).toMatch(/already exists/i)
    expect(authErrorMessage({ code: 'over_request_rate_limit' })).toMatch(/too many/i)
  })

  it('explains network failures', () => {
    expect(authErrorMessage({ name: 'AuthRetryableFetchError', message: 'Failed to fetch' })).toMatch(/could not reach/i)
  })

  it('falls back to the server message, then a generic one', () => {
    expect(authErrorMessage({ message: 'Custom failure' })).toBe('Custom failure')
    expect(authErrorMessage({})).toBe('Something went wrong. Please try again.')
  })
})

describe('safeNext (open-redirect guard)', () => {
  it('keeps same-site relative paths', () => {
    expect(safeNext('/trip/abc?x=1')).toBe('/trip/abc?x=1')
  })

  it('rejects external and protocol-relative URLs', () => {
    expect(safeNext('https://evil.example')).toBe('/trips')
    expect(safeNext('//evil.example')).toBe('/trips')
    expect(safeNext('/\\evil.example')).toBe('/trips')
    expect(safeNext('javascript:alert(1)')).toBe('/trips')
  })

  it('falls back when missing', () => {
    expect(safeNext(null)).toBe('/trips')
    expect(safeNext('')).toBe('/trips')
  })
})
