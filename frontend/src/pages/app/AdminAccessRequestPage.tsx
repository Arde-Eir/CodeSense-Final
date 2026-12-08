import { SupabaseQuotaWarning } from '@/components/SupabaseQuotaWarning'
import { adminAccessRequestQuota } from '@/services/supabaseQuotaNotices'
import { useEffect, useRef, useState, type ReactElement } from 'react'
import { Link } from 'react-router-dom'
import { useAuth } from '@/components/AuthContext'
import { listMyAdminAccessRequests, requestAdminAccess, type AdminAccessRequest } from '@/services/adminAccessRequests'
import '@/components/AdminAccessRequests.css'

function ProfessionalAccessRequest(): ReactElement {
  const [requests, setRequests] = useState<AdminAccessRequest[] | null>(null)
  const [reason, setReason] = useState('')
  const [refresh, setRefresh] = useState(0)
  const [loading, setLoading] = useState(true)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [submitError, setSubmitError] = useState<string | null>(null)
  const requestId = useRef(crypto.randomUUID())
  const submitting = useRef(false)
  useEffect(() => {
    let cancelled = false
    void listMyAdminAccessRequests(0).then(result => { if (!cancelled) setRequests(result.rows) })
      .catch(caught => { if (!cancelled) setError(caught instanceof Error ? caught.message : String(caught)) })
      .finally(() => { if (!cancelled) setLoading(false) })
    return () => { cancelled = true }
  }, [refresh])
  const latest = requests?.[0]
  function refreshStatus(): void { setLoading(true); setError(null); setSubmitError(null); setRefresh(value => value + 1) }

  return <>
    <p>Explain why you need full administrator access. An existing administrator must approve your request before your permissions change.</p>
    <button type="button" data-testid="admin-access-refresh" disabled={busy || loading} onClick={refreshStatus}>Refresh status</button>
    {loading && <p role="status">Loading your request status…</p>}
    {(error || submitError) && <p role="alert" data-testid="admin-access-error">{error ?? submitError}</p>}
    {latest && <section className="access-request-status" data-testid="admin-access-status" data-status={latest.status}>
      <h2>Request {latest.status}</h2><p>Submitted {new Date(latest.created_at).toLocaleString()}</p><p>{latest.reason}</p>
      {latest.review_note && <p><strong>Administrator’s note:</strong> {latest.review_note}</p>}
      {latest.reviewed_at && <p>Reviewed {new Date(latest.reviewed_at).toLocaleString()}</p>}
      {latest.status === 'approved' && <a href="/admin" data-testid="admin-access-open-panel">Open Admin Panel with updated permissions</a>}
      {latest.status === 'pending' && <p>Your current access stays the same while an administrator reviews this request.</p>}
    </section>}
    {requests !== null && !loading && !error && latest?.status !== 'pending' && <form data-testid="admin-access-form" onSubmit={event => {
      event.preventDefault()
      if (submitting.current) return
      submitting.current = true; setBusy(true); setSubmitError(null)
      void requestAdminAccess(requestId.current, reason).then(() => { setReason(''); refreshStatus() })
        .catch(caught => setSubmitError(caught instanceof Error ? caught.message : String(caught)))
        .finally(() => { submitting.current = false; setBusy(false) })
    }}>
      <label htmlFor="admin-access-reason">Why do you need administrator access?</label>
      <textarea id="admin-access-reason" data-testid="admin-access-reason" required minLength={20} maxLength={1000} rows={5} disabled={busy} value={reason}
        onChange={event => { setReason(event.target.value); setSubmitError(null); requestId.current = crypto.randomUUID() }} />
      <p>Use 20–1000 characters. Include what you intend to manage or help maintain.</p>
      <button type="submit" data-testid="admin-access-submit" disabled={busy || reason.trim().length < 20}>{busy ? 'Submitting…' : latest ? 'Submit a new request' : 'Submit request'}</button>
    </form>}
  </>
}

export default function AdminAccessRequestPage(): ReactElement {
  const { user, isAdmin } = useAuth()
  return <main className="access-request-page"><div className="access-request-card"><Link to="/home">← Dashboard</Link><h1>Request administrator access <SupabaseQuotaWarning id="access-request-quota" notice={adminAccessRequestQuota} /></h1>
    {isAdmin ? <p>You already have administrator access. <Link to="/admin">Open Admin Panel</Link></p>
      : user?.userType === 'professional' ? <ProfessionalAccessRequest key={user.id} />
        : <p>Administrator-access requests are available to Professional accounts. <Link to="/profile">Open Profile Settings</Link></p>}
  </div></main>
}
