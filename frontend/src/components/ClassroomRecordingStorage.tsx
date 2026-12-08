import { useContext, useEffect, useState, type ReactElement } from 'react'
import { readTeachingStorage, type TeachingStorage } from '@/services/classroomTeaching'
import { ClassroomContext } from './ClassroomState'
import { useResourceUsageAccess } from './useResourceUsageAccess'

function formatBytes(bytes: number): string {
  if (bytes >= 1_000_000_000) return `${(bytes / 1_000_000_000).toLocaleString(undefined, { maximumFractionDigits: 2 })} GB`
  if (bytes >= 1_000_000) return `${(bytes / 1_000_000).toLocaleString(undefined, { maximumFractionDigits: 2 })} MB`
  if (bytes >= 1_000) return `${(bytes / 1_000).toLocaleString(undefined, { maximumFractionDigits: 2 })} KB`
  return `${bytes} B`
}

/** Mount storage polling only for an authorized manager of this classroom. */
export function ClassroomRecordingStorage({ sectionId }: { sectionId: string }): ReactElement | null {
  const classroom = useContext(ClassroomContext)
  const canViewUsage = useResourceUsageAccess()
  return canViewUsage && classroom?.section?.id === sectionId && classroom.section.can_manage
    ? <RecordingStorageUsage key={sectionId} sectionId={sectionId} /> : null
}

/** Project-wide file usage prevents other uploads from being counted as free recording space. */
function RecordingStorageUsage({ sectionId }: { sectionId: string }): ReactElement {
  const [storage, setStorage] = useState<TeachingStorage | null>(null)
  const [error, setError] = useState<string | null>(null)
  const [attempt, setAttempt] = useState(0)
  useEffect(() => {
    let cancelled = false
    let reading = false
    const load = async (): Promise<void> => {
      if (reading) return
      reading = true
      try {
        const value = await readTeachingStorage(sectionId)
        if (!cancelled) { setStorage(value); setError(null) }
      } catch (caught) { if (!cancelled) { setStorage(null); setError(caught instanceof Error ? caught.message : String(caught)) } }
      finally { reading = false }
    }
    void load()
    const timer = window.setInterval(() => { void load() }, 5000)
    return () => { cancelled = true; window.clearInterval(timer) }
  }, [sectionId, attempt])
  return <aside className="classroom-recording-storage" data-testid="teaching-storage-warning" aria-labelledby="teaching-storage-heading">
    <span className="classroom-recording-storage-icon" aria-hidden="true">⚠</span>
    <div>
      <h2 id="teaching-storage-heading">Keep space available for future recordings</h2>
      <p>Delete recordings when they are no longer used or needed. Classroom managers can delete a lesson to free its recording storage.</p>
      <div aria-live="polite">
        {storage && <>
          <strong data-testid="teaching-storage-available">Estimated free space for preserving recordings: {formatBytes(storage.availableBytes)}</strong>
          <progress data-testid="teaching-storage-meter" max={storage.budgetBytes} value={Math.min(storage.usedBytes, storage.budgetBytes)} aria-label="Project storage budget used" />
          <p className="classroom-recording-storage-usage">{formatBytes(storage.usedBytes)} used of the {formatBytes(storage.budgetBytes)} project budget · This classroom's recordings: {formatBytes(storage.classroomBytes)}</p>
        </>}
        {!storage && !error && <p role="status">Checking remaining recording space…</p>}
      </div>
      {error && <div role="alert" className="classroom-error"><p>Remaining recording space is unavailable: {error}</p><button type="button" data-testid="teaching-storage-retry" onClick={() => setAttempt(value => value + 1)}>Retry storage check</button></div>}
      <p className="classroom-recording-storage-note">Shared across all classrooms and other files in this project. This estimate excludes uploads in progress and usage in other projects; your account's remaining quota may be lower.</p>
    </div>
  </aside>
}
