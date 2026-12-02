import { useEffect, useRef, useState, type ReactElement } from 'react'
import { MAX_SECTION_XP, adjustClassroomStudent, readStudentAdjustments, type SectionStudent, type StudentAdjustmentRecord } from '@/services/classrooms'

/** A professor can change section points and ranking visibility without editing earned quest records. */
export function AdjustSectionStudentDialog({ sectionId, student, onSaved, onClose }: { sectionId: string; student: SectionStudent; onSaved: () => void; onClose: () => void }): ReactElement {
  const dialogRef = useRef<HTMLDialogElement>(null)
  const submitting = useRef(false)
  const requestId = useRef(crypto.randomUUID())
  const [xp, setXp] = useState(String(student.totalxp))
  const [visible, setVisible] = useState(student.leaderboard_visible)
  const [reason, setReason] = useState('')
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [historyError, setHistoryError] = useState<string | null>(null)
  const [history, setHistory] = useState<StudentAdjustmentRecord[]>([])
  const [historyLoading, setHistoryLoading] = useState(true)
  const changed = Number(xp) !== student.totalxp || visible !== student.leaderboard_visible

  useEffect(() => {
    const dialog = dialogRef.current
    if (dialog === null) throw new Error('The student adjustment dialog could not be opened.')
    dialog.showModal()
    return () => dialog.close()
  }, [])
  useEffect(() => {
    let cancelled = false
    void readStudentAdjustments(sectionId, student.id).then(rows => { if (!cancelled) setHistory(rows) })
      .catch(caught => { if (!cancelled) setHistoryError(caught instanceof Error ? caught.message : String(caught)) })
      .finally(() => { if (!cancelled) setHistoryLoading(false) })
    return () => { cancelled = true }
  }, [sectionId, student.id])

  return <dialog ref={dialogRef} className="classroom-student-dialog" data-testid="section-adjust-dialog" aria-labelledby="section-adjust-title" onCancel={event => { if (submitting.current) event.preventDefault(); else onClose() }}>
    <h2 id="section-adjust-title">Manage {student.playername}</h2>
    <p>Changes apply to this section only. Rank and level update from section XP. Personal practice, other sections and earned quest records stay separate.</p>
    <form onSubmit={event => {
      event.preventDefault()
      if (submitting.current || !changed) return
      submitting.current = true; setBusy(true); setError(null)
      void adjustClassroomStudent(sectionId, student, { totalxp: Number(xp), leaderboardVisible: visible, reason, requestId: requestId.current })
        .then(onSaved)
        .catch(caught => setError(caught instanceof Error ? caught.message : String(caught)))
        .finally(() => { submitting.current = false; setBusy(false) })
    }}>
      <label htmlFor="section-adjust-xp">Section XP <small>(currently {student.totalxp.toLocaleString()})</small></label>
      <input id="section-adjust-xp" data-testid="section-adjust-xp" type="number" inputMode="numeric" min={0} max={MAX_SECTION_XP} step={1} required disabled={busy} value={xp} onChange={event => { setXp(event.target.value); requestId.current = crypto.randomUUID() }} />
      <label className="classroom-checkbox-label"><input data-testid="section-adjust-visible" type="checkbox" checked={visible} disabled={busy} onChange={event => { setVisible(event.target.checked); requestId.current = crypto.randomUUID() }} /> Include in the section leaderboard</label>
      <p>Hidden students keep their enrollment and learning records. Other students cannot see them in the leaderboard.</p>
      <label htmlFor="section-adjust-reason">Reason for the change</label>
      <textarea id="section-adjust-reason" data-testid="section-adjust-reason" rows={3} minLength={5} maxLength={500} required disabled={busy} value={reason} onChange={event => { setReason(event.target.value); requestId.current = crypto.randomUUID() }} />
      {error && <p role="alert" data-testid="section-adjust-error" className="classroom-error">{error}</p>}
      <button type="submit" data-testid="section-adjust-save" disabled={busy || !changed || reason.trim().length < 5}>{busy ? 'Saving…' : 'Save student changes'}</button>
      <button type="button" data-testid="section-adjust-cancel" disabled={busy} onClick={onClose}>Cancel</button>
    </form>
    <h3>Recent adjustments</h3>
    {historyLoading && <p role="status">Loading adjustment history…</p>}
    {historyError && <p role="alert" className="classroom-error">{historyError}</p>}
    {!historyLoading && !historyError && history.length === 0 && <p>No adjustments recorded.</p>}
    <ul>{history.map(row => <li key={row.request_id}>{new Date(row.created_at).toLocaleString()} · {row.previous_xp.toLocaleString()} → {row.totalxp.toLocaleString()} XP · {row.leaderboard_visible ? 'Visible' : 'Hidden'}<p>{row.reason}</p></li>)}</ul>
  </dialog>
}
