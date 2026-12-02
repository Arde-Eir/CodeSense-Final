import { useEffect, useRef, useState, type ReactElement } from 'react'
import type { ClassroomSummary } from '@/services/classrooms'

/** Require the exact section name before submitting an irreversible deletion. */
export function DeleteSectionDialog({ section, onDelete, onClose }: {
  section: ClassroomSummary
  onDelete: (section: ClassroomSummary, confirmation: string) => Promise<void>
  onClose: () => void
}): ReactElement {
  const dialogRef = useRef<HTMLDialogElement>(null)
  const submitting = useRef(false)
  const [confirmation, setConfirmation] = useState('')
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)

  useEffect(() => {
    const dialog = dialogRef.current
    if (dialog === null) throw new Error('The section deletion dialog could not be opened.')
    dialog.showModal()
    return () => dialog.close()
  }, [])

  return <dialog ref={dialogRef} className="classroom-delete-dialog" data-testid="classroom-delete-dialog"
    aria-labelledby="classroom-delete-title" aria-describedby="classroom-delete-description"
    onCancel={event => { if (submitting.current) event.preventDefault(); else onClose() }}>
    <h2 id="classroom-delete-title">Delete {section.name}?</h2>
    <p id="classroom-delete-description">This permanently removes this section’s enrollments, campaign progress, XP, standings and saved analyses. This cannot be undone. Choose Preserve on the section card to retain its records instead.</p>
    <form onSubmit={event => {
      event.preventDefault()
      if (submitting.current || confirmation !== section.name) return
      submitting.current = true; setBusy(true); setError(null)
      void onDelete(section, confirmation)
        .catch(caught => setError(caught instanceof Error ? caught.message : String(caught)))
        .finally(() => { submitting.current = false; setBusy(false) })
    }}>
      <label htmlFor="classroom-delete-name">Type <strong>{section.name}</strong> to confirm</label>
      <input id="classroom-delete-name" data-testid="classroom-delete-name" autoComplete="off" required maxLength={120} value={confirmation} disabled={busy} onChange={event => setConfirmation(event.target.value)} />
      {error && <p role="alert" data-testid="classroom-delete-error" className="classroom-error">{error}</p>}
      <button type="button" data-testid="classroom-delete-cancel" disabled={busy} onClick={onClose}>Cancel</button>
      <button type="submit" data-testid="classroom-delete-confirm" className="classroom-delete-action" disabled={busy || confirmation !== section.name}>{busy ? 'Deleting…' : 'Permanently delete section'}</button>
    </form>
  </dialog>
}
