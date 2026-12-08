import { SupabaseQuotaWarning } from '@/components/SupabaseQuotaWarning'
import { recoveryRequestQuota } from '@/services/supabaseQuotaNotices'
import { useRef, useState, type ReactElement } from 'react'
import { Link } from 'react-router-dom'
import { requestAdminPasswordRecovery } from '@/services/adminPasswordRecovery'
import './PasswordRecovery.css'

export default function ForgotPasswordPage(): ReactElement {
  const [email, setEmail] = useState('')
  const [playerName, setPlayerName] = useState('')
  const [requestId] = useState(() => crypto.randomUUID())
  const [busy, setBusy] = useState(false)
  const [sent, setSent] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const submitting = useRef(false)
  return <main className="recovery-page"><section className="recovery-card">
    <Link to="/login">← Back to sign in</Link><h1>Forgot your secret code?</h1>
    <p>Enter your player name and registered email to request help from an administrator. No reset email will be sent.</p>
    <SupabaseQuotaWarning id="recovery-request-quota" notice={recoveryRequestQuota} />
    <form data-testid="forgot-password-form" onSubmit={event => {
      event.preventDefault()
      if (submitting.current) return
      submitting.current = true; setBusy(true); setError(null)
      void requestAdminPasswordRecovery(requestId, playerName, email).then(() => setSent(true))
        .catch(caught => setError(caught instanceof Error ? caught.message : String(caught)))
        .finally(() => { submitting.current = false; setBusy(false) })
    }}>
      <label htmlFor="recovery-player-name">Player name</label><input id="recovery-player-name" data-testid="recovery-player-name" autoComplete="username" required minLength={3} maxLength={50} disabled={busy || sent} value={playerName} onChange={event => setPlayerName(event.target.value)} />
      <label htmlFor="recovery-email">Registered email</label><input id="recovery-email" data-testid="recovery-email" type="email" autoComplete="email" required maxLength={254} disabled={busy || sent} value={email} onChange={event => setEmail(event.target.value)} />
      {error && <p role="alert" data-testid="recovery-error">{error}</p>}
      {sent ? <div role="status" data-testid="recovery-sent"><p>If these details match an eligible account, the request is available on the Admin Notifications board.</p><p>Contact your administrator through your existing school or support channel and provide your player name. They must verify your identity before privately giving you a reset link.</p></div>
        : <button type="submit" data-testid="recovery-send" disabled={busy}>{busy ? 'Submitting request…' : 'Request administrator help'}</button>}
    </form>
  </section></main>
}
