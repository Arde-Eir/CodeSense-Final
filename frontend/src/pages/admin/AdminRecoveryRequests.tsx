import { SupabaseQuotaWarning } from '@/components/SupabaseQuotaWarning'
import { recoveryRequestQuota } from '@/services/supabaseQuotaNotices'
import { useEffect, useRef, useState, type ReactElement } from 'react'
import { issueAdminRecoveryLink, listPasswordRecoveryRequests, rejectAdminPasswordRecovery, type RecoveryRequest } from '@/services/adminPasswordRecovery'
import '@/components/AdminAccessRequests.css'

function RecoveryReview({ request, onClose, onReviewed }: { request: RecoveryRequest; onClose: () => void; onReviewed: () => void }): ReactElement {
  const dialogRef = useRef<HTMLDialogElement>(null)
  const submitting = useRef(false)
  const [note, setNote] = useState(request.review_note ?? '')
  const [identityVerified, setIdentityVerified] = useState(false)
  const [busy, setBusy] = useState(false)
  const [link, setLink] = useState<string | null>(null)
  const [error, setError] = useState<string | null>(null)
  useEffect(() => {
    const dialog = dialogRef.current
    if (dialog === null) throw new Error('The recovery review dialog is unavailable.')
    dialog.showModal()
    return () => dialog.close()
  }, [])
  async function issue(): Promise<void> {
    if (submitting.current) return
    submitting.current = true; setBusy(true); setError(null); setLink(null)
    try { setLink(await issueAdminRecoveryLink(request.id, note.trim(), identityVerified)); onReviewed() }
    catch (caught) { setError(caught instanceof Error ? caught.message : String(caught)); onReviewed() }
    finally { submitting.current = false; setBusy(false) }
  }
  async function reject(): Promise<void> {
    if (submitting.current) return
    submitting.current = true; setBusy(true); setError(null)
    try { await rejectAdminPasswordRecovery(request.id, note.trim()); onReviewed(); onClose() }
    catch (caught) { setError(caught instanceof Error ? caught.message : String(caught)) }
    finally { submitting.current = false; setBusy(false) }
  }
  return <dialog ref={dialogRef} className="admin-access-review-dialog" data-testid="recovery-review-dialog" aria-labelledby="recovery-review-title" onCancel={event => { if (submitting.current) event.preventDefault(); else onClose() }}>
    <h2 id="recovery-review-title">Password recovery · {request.playername}</h2><p>Registered email: {request.email}</p>
    <p>Verify the person using your existing school records or a trusted contact channel. Knowing a player name and an unverified email alone does not establish account ownership.</p>
    <label htmlFor="recovery-review-note">Verification details or rejection reason (20–500 characters)</label>
    <textarea id="recovery-review-note" data-testid="recovery-review-note" rows={4} minLength={20} maxLength={500} disabled={busy || request.status === 'approved' || link !== null} value={note} onChange={event => setNote(event.target.value)} />
    <p>Record the verification method without passwords, identification numbers or other sensitive evidence.</p>
    <label><input data-testid="recovery-identity-verified" type="checkbox" disabled={busy || link !== null} checked={identityVerified} onChange={event => setIdentityVerified(event.target.checked)} /> I verified this person owns the account.</label>
    {error && <p role="alert" data-testid="recovery-review-error">{error}</p>}
    {link && <div role="status"><p>Share this single-use link privately with the verified owner. Do not open it yourself. It expires according to the Supabase Auth recovery-token setting.</p>
      <label htmlFor="issued-recovery-link">Reset link (shown only in this dialog)</label><textarea id="issued-recovery-link" data-testid="issued-recovery-link" rows={4} readOnly value={link} onFocus={event => event.currentTarget.select()} />
    </div>}
    <div className="access-review-actions">
      {!link && <button type="button" className="btn btn-primary" data-testid="recovery-issue-link" disabled={busy || !identityVerified || note.trim().length < 20} onClick={() => void issue()}>{busy ? 'Generating…' : 'Approve and generate reset link'}</button>}
      {request.status === 'pending' && !link && <button type="button" className="btn btn-outline-danger" data-testid="recovery-reject" disabled={busy || note.trim().length < 20} onClick={() => void reject()}>Reject request</button>}
      <button type="button" className="btn" data-testid="recovery-review-close" disabled={busy} onClick={onClose}>Close</button>
    </div>
  </dialog>
}

export function AdminRecoveryRequests({ onReviewed }: { onReviewed: () => void }): ReactElement {
  const [rows, setRows] = useState<RecoveryRequest[]>([])
  const [total, setTotal] = useState(0)
  const [page, setPage] = useState(0)
  const [refresh, setRefresh] = useState(0)
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState<string | null>(null)
  const [selected, setSelected] = useState<RecoveryRequest | null>(null)
  useEffect(() => {
    let cancelled = false
    void listPasswordRecoveryRequests(page * 20).then(result => { if (!cancelled) { setRows(result.rows); setTotal(result.total) } })
      .catch(caught => { if (!cancelled) setError(caught instanceof Error ? caught.message : String(caught)) })
      .finally(() => { if (!cancelled) setLoading(false) })
    return () => { cancelled = true }
  }, [page, refresh])
  function reload(): void { setLoading(true); setError(null); setRefresh(value => value + 1) }
  return <section className="card" data-testid="admin-recovery-requests"><div className="card-header"><h3 className="card-title">Password-recovery requests <SupabaseQuotaWarning id="admin-recovery-queue-quota" notice={recoveryRequestQuota} /></h3>
    <button type="button" className="btn btn-sm ms-auto" data-testid="recovery-list-refresh" disabled={loading} onClick={reload}>Refresh recovery requests</button>
  </div><div className="card-body"><p>Review identity before granting recovery. Approved means an administrator authorized link generation; the user must still choose their own password.</p>
    {loading && <p role="status">Loading recovery requests…</p>}{error && <p role="alert">{error}</p>}
    {!loading && !error && rows.length === 0 && <p>No password-recovery requests.</p>}
    {rows.map(row => <article key={row.id} className="access-request-record" data-testid={`recovery-record-${row.id}`}><h4>{row.playername} · {row.status}</h4>
      <p>{row.email}</p><p>Reference: {row.id}</p><p>Requested {new Date(row.created_at).toLocaleString()}</p>
      {row.review_note && <p><strong>Review note:</strong> {row.review_note}</p>}{row.reviewed_at && <p>Reviewed {new Date(row.reviewed_at).toLocaleString()}</p>}
      {row.status !== 'rejected' && <button type="button" className="btn btn-primary" data-testid={`recovery-review-${row.id}`} disabled={loading || error !== null} onClick={() => setSelected(row)}>{row.status === 'pending' ? 'Review recovery' : 'Regenerate link as original reviewer'}</button>}
    </article>)}
    <div className="access-review-actions"><button type="button" className="btn" data-testid="recovery-list-previous" disabled={loading || page === 0} onClick={() => { setLoading(true); setError(null); setPage(value => value - 1) }}>Previous</button>
      <span>Page {page + 1} · {total} requests</span><button type="button" className="btn" data-testid="recovery-list-next" disabled={loading || (page + 1) * 20 >= total} onClick={() => { setLoading(true); setError(null); setPage(value => value + 1) }}>Next</button>
    </div>
  </div>{selected && <RecoveryReview request={selected} onClose={() => setSelected(null)} onReviewed={() => { reload(); onReviewed() }} />}</section>
}
