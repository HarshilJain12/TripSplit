/** Turn Supabase Auth errors into messages a traveller can act on. */
export function authErrorMessage(error: { code?: string | undefined; message?: string | undefined; status?: number | undefined; name?: string | undefined }): string {
  switch (error.code) {
    case 'invalid_credentials':
      return 'Incorrect email or password.'
    case 'email_not_confirmed':
      return 'Please confirm your email address first. Check your inbox for the confirmation link.'
    case 'user_already_exists':
    case 'email_exists':
      return 'An account with this email already exists. Try logging in instead.'
    case 'weak_password':
      return 'That password is too weak. Use at least 8 characters with a mix of letters and numbers.'
    case 'over_request_rate_limit':
    case 'over_email_send_rate_limit':
      return 'Too many attempts. Please wait a minute and try again.'
    case 'signup_disabled':
    case 'email_provider_disabled':
      return 'Email sign-up is currently turned off for this project.'
    case 'validation_failed':
    case 'email_address_invalid':
      return 'That email address was not accepted. Check it and try again.'
  }
  if (error.name === 'AuthRetryableFetchError' || error.status === 0) {
    return 'Could not reach the server. Check your connection and try again.'
  }
  return error.message?.trim() || 'Something went wrong. Please try again.'
}
