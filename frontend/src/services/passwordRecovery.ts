import { supabase } from './supabase'

/** Recovery email uses the public Auth API; it does not require a backend secret key. */
export async function requestPasswordRecovery(email: string, origin: string): Promise<void> {
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email) || email.length > 254) throw new TypeError('Enter the email address registered to your account.')
  const redirect = new URL('/reset-password', origin)
  if (redirect.protocol !== 'https:' && !['localhost', '127.0.0.1', '[::1]'].includes(redirect.hostname)) throw new TypeError('Password recovery requires HTTPS outside localhost.')
  for (let attempt = 1; attempt <= 2; attempt++) {
    const result = await supabase.auth.resetPasswordForEmail(email.trim(), { redirectTo: redirect.href })
    if (!result.error) return
    const failure = new Error(`Password reset email could not be requested (HTTP ${result.error.status ?? 'unavailable'}, ${result.error.code ?? result.error.name}): ${result.error.message}`)
    console.warn('Password recovery request failed', { attempt, status: result.error.status, code: result.error.code })
    if ((result.error.status !== undefined && result.error.status < 500) || attempt === 2) throw failure
  }
}

export async function saveRecoveredPassword(password: string, confirmation: string): Promise<void> {
  if (password.length < 8 || password.length > 128) throw new RangeError('The new secret code must contain 8–128 characters.')
  if (password !== confirmation) throw new TypeError('The new secret codes do not match.')
  const verified = await supabase.auth.getUser()
  if (verified.error || !verified.data.user) throw new Error(`Your recovery session is invalid or expired: ${verified.error?.message ?? 'No authenticated account was returned.'} Request a new reset email.`)
  for (let attempt = 1; attempt <= 2; attempt++) {
    const result = await supabase.auth.updateUser({ password })
    if (!result.error) {
      const signedOut = await supabase.auth.signOut({ scope: 'local' })
      if (signedOut.error) throw new Error(`Your password was updated, but the recovery session could not be closed: ${signedOut.error.message}. Sign out before signing in again.`)
      return
    }
    console.warn('Recovery password update failed', { attempt, status: result.error.status, code: result.error.code })
    if ((result.error.status !== undefined && result.error.status < 500) || attempt === 2) throw new Error(`Updating the secret code failed (HTTP ${result.error.status ?? 'unavailable'}, ${result.error.code ?? result.error.name}): ${result.error.message}. If the connection was interrupted, try signing in with your new secret code before requesting another reset.`)
  }
}
