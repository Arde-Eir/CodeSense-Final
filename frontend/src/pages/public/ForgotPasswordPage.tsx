import { useRef, useState, type ReactElement } from 'react'
import { Link } from 'react-router-dom'
import { requestPasswordRecovery } from '@/services/passwordRecovery'
import './PasswordRecovery.css'

export default function ForgotPasswordPage(): ReactElement {
  const [email, setEmail] = useState('')
  const [busy, setBusy] = useState(false)
  const [sent, setSent] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const submitting = useRef(false)
  return <main className="recovery-page"><section className="recovery-card">
    <Link to="/login">← Back to sign in</Link><h1>Forgot your secret code?</h1>
    <p>Enter the email address you used to register. We will request a password-reset link for that address.</p>
    <form data-testid="forgot-password-form" onSubmit={event => {
      event.preventDefault()
      if (submitting.current) return
      submitting.current = true; setBusy(true); setError(null)
      void requestPasswordRecovery(email.trim(), window.location.origin).then(() => setSent(true))
        .catch(caught => setError(caught instanceof Error ? caught.message : String(caught)))
        .finally(() => { submitting.current = false; setBusy(false) })
    }}>
      <label htmlFor="recovery-email">Registered email</label><input id="recovery-email" data-testid="recovery-email" type="email" autoComplete="email" required maxLength={254} disabled={busy || sent} value={email} onChange={event => setEmail(event.target.value)} />
      {error && <p role="alert" data-testid="recovery-error">{error}</p>}
      {sent ? <p role="status" data-testid="recovery-sent">If an account uses that address, a reset email has been requested. Check your inbox and spam folder. Use the newest link; it may expire.</p>
        : <button type="submit" data-testid="recovery-send" disabled={busy}>{busy ? 'Requesting reset email…' : 'Send reset link'}</button>}
    </form>
  </section></main>
}
