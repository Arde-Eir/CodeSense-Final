import { supabase } from './supabase'
import { validateNewPassword } from './passwordPolicy'

export async function saveRecoveredPassword(password: string, confirmation: string): Promise<void> {
  if (password !== confirmation) throw new TypeError('The new secret codes do not match.')
  await validateNewPassword(password)
  const verified = await supabase.auth.getUser()
  if (verified.error || !verified.data.user) throw new Error(`Your recovery session is invalid or expired: ${verified.error?.message ?? 'No authenticated account was returned.'} Ask an administrator for a new reset link.`)
  for (let attempt = 1; attempt <= 2; attempt++) {
    const result = await supabase.auth.updateUser({ password })
    if (!result.error) {
      const signedOut = await supabase.auth.signOut({ scope: 'global' })
      if (signedOut.error) throw new Error(`Your password was updated, but the recovery session could not be closed: ${signedOut.error.message}. Sign out before signing in again.`)
      return
    }
    console.warn('Recovery password update failed', { attempt, status: result.error.status, code: result.error.code })
    if ((result.error.status !== undefined && result.error.status < 500) || attempt === 2) throw new Error(`Updating the secret code failed (HTTP ${result.error.status ?? 'unavailable'}, ${result.error.code ?? result.error.name}): ${result.error.message}. If the connection was interrupted, try signing in with your new secret code before requesting another reset.`)
  }
}
