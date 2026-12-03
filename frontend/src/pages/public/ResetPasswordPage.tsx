import { useEffect, useRef, useState, type ReactElement } from 'react'
import { Link } from 'react-router-dom'
import { supabase } from '@/services/supabase'
import { saveRecoveredPassword } from '@/services/passwordRecovery'
import { PasswordInput } from '@/components/PasswordInput'
import { PasswordRequirements } from '@/components/PasswordRequirements'
import './PasswordRecovery.css'

export default function ResetPasswordPage(): ReactElement {
  const [linkError] = useState(() => new URLSearchParams(window.location.hash.slice(1)).get('error_description') ?? new URLSearchParams(window.location.search).get('error_description'))
  const [tokenHash] = useState(() => new URLSearchParams(window.location.hash.slice(1)).get('token_hash'))
  const recoverySession = useRef<Promise<void> | null>(null)
  const [ready, setReady] = useState(false)
  const [checking, setChecking] = useState(linkError === null)
  const [password, setPassword] = useState('')
  const [confirmation, setConfirmation] = useState('')
  const [busy, setBusy] = useState(false)
  const [saved, setSaved] = useState(false)
  const [error, setError] = useState<string | null>(linkError === null ? null : `The reset link could not be used: ${linkError}. Ask an administrator for a new reset link.`)
  const submitting = useRef(false)
  useEffect(() => {
    let cancelled = false
    if (linkError !== null) return
    const { data } = supabase.auth.onAuthStateChange(event => { if (!cancelled && event === 'PASSWORD_RECOVERY') setReady(true) })
    if (recoverySession.current === null) recoverySession.current = (async () => {
      if (tokenHash !== null) {
        window.history.replaceState(null, '', window.location.pathname + window.location.search)
        const verified = await supabase.auth.verifyOtp({ token_hash: tokenHash, type: 'recovery' })
        if (verified.error) throw new Error(`This reset link could not be verified: ${verified.error.message}. Ask your administrator for a new link.`)
      }
      const result = await supabase.auth.getSession()
      if (result.error) throw result.error
      if (result.data.session === null) throw new Error('This reset link is invalid or expired. Ask an administrator for a new reset link.')
    })()
    void recoverySession.current.then(() => { if (!cancelled) setReady(true) }).catch(caught => { if (!cancelled) setError(caught instanceof Error ? caught.message : String(caught)) })
      .finally(() => { if (!cancelled) setChecking(false) })
    return () => { cancelled = true; data.subscription.unsubscribe() }
  }, [linkError, tokenHash])
  return <main className="recovery-page"><section className="recovery-card"><h1>Choose a new secret code</h1>
    {checking && <p role="status">Checking your recovery session…</p>}
    {error && <p role="alert" data-testid="reset-password-error">{error}</p>}
    {saved ? <p role="status" data-testid="reset-password-saved">Your secret code was updated. <Link to="/login">Sign in with your player name and new secret code.</Link></p>
      : ready && <form data-testid="reset-password-form" onSubmit={event => {
        event.preventDefault()
        if (submitting.current) return
        submitting.current = true; setBusy(true); setError(null)
        void saveRecoveredPassword(password, confirmation).then(() => { setSaved(true); setReady(false); setPassword(''); setConfirmation('') })
          .catch(caught => setError(caught instanceof Error ? caught.message : String(caught)))
          .finally(() => { submitting.current = false; setBusy(false) })
      }}>
        <label htmlFor="recovery-password">New secret code</label><PasswordInput id="recovery-password" visibilityLabel="new secret code" data-testid="recovery-password" autoComplete="new-password" aria-describedby="recovery-password-requirements" required disabled={busy} value={password} onChange={event => setPassword(event.target.value)} />
        <label htmlFor="recovery-confirmation">Confirm new secret code</label><PasswordInput id="recovery-confirmation" visibilityLabel="confirmation code" data-testid="recovery-confirmation" autoComplete="new-password" aria-describedby="recovery-password-requirements" required disabled={busy} value={confirmation} onChange={event => setConfirmation(event.target.value)} />
        <PasswordRequirements id="recovery-password" password={password} confirmation={confirmation} />
        <button type="submit" data-testid="recovery-save-password" disabled={busy}>{busy ? 'Updating secret code…' : 'Save new secret code'}</button>
      </form>}
    {!saved && <p><Link to="/forgot-password">Request a new reset link</Link></p>}
  </section></main>
}
