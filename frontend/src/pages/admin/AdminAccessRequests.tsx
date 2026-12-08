import { SupabaseQuotaWarning } from '@/components/SupabaseQuotaWarning'
import { adminAccessRequestQuota } from '@/services/supabaseQuotaNotices'
import { useEffect, useRef, useState, type ReactElement } from 'react'
import { approveAdminAccessRequest, listAdminAccessRequests, rejectAdminAccessRequest, type AdminAccessRequest } from '@/services/adminAccessRequests'
import '@/components/AdminAccessRequests.css'

function AdminAccessReviewDialog({ request, onClose, onReviewed }: { request: AdminAccessRequest; onClose: () => void; onReviewed: () => void }): ReactElement {
  const dialogRef = useRef<HTMLDialogElement>(null)
  const submitting = useRef(false)
  const [note, setNote] = useState('')
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)
  useEffect(() => {
    const dialog = dialogRef.current
    if (dialog === null) throw new Error('The administrator-access review dialog could not be opened.')
    dialog.showModal()
    return () => dialog.close()
  }, [])
  async function review(operation: () => Promise<void>): Promise<void> {
    if (submitting.current) return
    submitting.current = true; setBusy(true); setError(null)
    try { await operation(); onReviewed() }
    catch (caught) { setError(caught instanceof Error ? caught.message : String(caught)) }
    finally { submitting.current = false; setBusy(false) }
  }
  return <dialog ref={dialogRef} className="admin-access-review-dialog" data-testid="admin-access-review-dialog" aria-labelledby="admin-access-review-title"
    onCancel={event => { if (submitting.current) event.preventDefault(); else onClose() }}>
    <h2 id="admin-access-review-title">Review {request.applicant_name}’s request</h2><p>{request.reason}</p>
    <p>Approval grants full administrator access, including user and content management. Rejection leaves the account’s permissions unchanged.</p>
    <label htmlFor="admin-access-review-note">Decision note (5–500 characters)</label>
    <textarea id="admin-access-review-note" data-testid="admin-access-review-note" rows={4} required minLength={5} maxLength={500} disabled={busy} value={note} onChange={event => setNote(event.target.value)} />
    {error && <p role="alert" data-testid="admin-access-review-error">{error}</p>}
    <div className="access-review-actions">
      <button type="button" className="btn btn-primary" data-testid="admin-access-approve" disabled={busy || note.trim().length < 5} onClick={() => void review(() => approveAdminAccessRequest(request.id, note))}>Approve and grant admin access</button>
      <button type="button" className="btn btn-outline-danger" data-testid="admin-access-reject" disabled={busy || note.trim().length < 5} onClick={() => void review(() => rejectAdminAccessRequest(request.id, note))}>Reject request</button>
      <button type="button" className="btn" data-testid="admin-access-review-cancel" disabled={busy} onClick={onClose}>Cancel</button>
    </div>
  </dialog>
}

export function AdminAccessRequests({ onReviewed }: { onReviewed: () => void }): ReactElement {
  const [requests, setRequests] = useState<AdminAccessRequest[]>([])
  const [total, setTotal] = useState(0)
  const [page, setPage] = useState(0)
  const [refresh, setRefresh] = useState(0)
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState<string | null>(null)
  const [selected, setSelected] = useState<AdminAccessRequest | null>(null)
  useEffect(() => {
    let cancelled = false
    void listAdminAccessRequests(page * 20).then(result => { if (!cancelled) { setRequests(result.rows); setTotal(result.total) } })
      .catch(caught => { if (!cancelled) setError(caught instanceof Error ? caught.message : String(caught)) })
      .finally(() => { if (!cancelled) setLoading(false) })
    return () => { cancelled = true }
  }, [page, refresh])
  function refreshRequests(): void { setLoading(true); setError(null); setRefresh(value => value + 1) }
  return <section className="card" data-testid="admin-access-requests"><div className="card-header"><h3 className="card-title">Administrator-access requests <SupabaseQuotaWarning id="admin-access-queue-quota" notice={adminAccessRequestQuota} /></h3>
    <button type="button" className="btn btn-sm ms-auto" data-testid="admin-access-list-refresh" disabled={loading} onClick={refreshRequests}>Refresh requests</button>
  </div><div className="card-body">
    <p>Pending requests appear first. Only an existing administrator can approve or reject a request.</p>
    {loading && <p role="status">Loading requests…</p>}{error && <p role="alert">{error}</p>}
    {!loading && !error && requests.length === 0 && <p>No administrator-access requests.</p>}
    {requests.map(request => <article key={request.id} className="access-request-record" data-testid={`admin-access-record-${request.id}`} data-status={request.status}>
      <h4>{request.applicant_name} · {request.status}</h4><p>{request.reason}</p><p>Submitted {new Date(request.created_at).toLocaleString()}</p>
      {request.review_note && <p><strong>Decision note:</strong> {request.review_note}</p>}
      {request.reviewed_at && <p>Reviewed {new Date(request.reviewed_at).toLocaleString()}</p>}
      {request.status === 'pending' && <button type="button" className="btn btn-primary" data-testid={`admin-access-review-${request.id}`} disabled={loading || error !== null} onClick={() => setSelected(request)}>Review request</button>}
    </article>)}
    <div className="access-review-actions"><button type="button" className="btn" data-testid="admin-access-list-previous" disabled={loading || page === 0} onClick={() => { setLoading(true); setError(null); setPage(value => value - 1) }}>Previous</button>
      <span>Page {page + 1} · {total} requests</span><button type="button" className="btn" data-testid="admin-access-list-next" disabled={loading || (page + 1) * 20 >= total} onClick={() => { setLoading(true); setError(null); setPage(value => value + 1) }}>Next</button>
    </div>
  </div>{selected && <AdminAccessReviewDialog request={selected} onClose={() => setSelected(null)} onReviewed={() => { setSelected(null); refreshRequests(); onReviewed() }} />}</section>
}
