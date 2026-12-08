import { useState, type ReactElement } from 'react'
import { useAuth } from './AuthContext'
import { useClassroom } from './ClassroomState'
import { useClassroomTeaching } from './ClassroomTeachingState'
import { disableClassroomProfessor, enableClassroomProfessor } from '@/services/classrooms'

/** Persist the account role before opening its personal workspace. */
export function ProfessorModeToggle(): ReactElement | null {
  const { user, isAdmin, isGuest } = useAuth()
  const { enabled, isProfessor, selectSection } = useClassroom()
  const teaching = useClassroomTeaching()
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)
  if (!enabled || isGuest || isAdmin || user?.userType !== 'professional') return null

  async function toggle(): Promise<void> {
    setBusy(true); setError(null)
    try {
      if (isProfessor) await disableClassroomProfessor()
      else await enableClassroomProfessor()
      await selectSection(null)
    } catch (caught) { setError(caught instanceof Error ? caught.message : String(caught)) }
    finally { setBusy(false) }
  }

  return <div className="classroom-professor-mode">
    <button type="button" data-testid="professor-mode-toggle" aria-pressed={isProfessor} disabled={busy || teaching?.busy === true || teaching?.lesson != null} onClick={() => void toggle()}>
      {busy ? 'Switching mode…' : isProfessor ? 'Switch to Professional mode' : 'Switch to Professor mode'}
    </button>
    {teaching?.lesson && <p>Stop and save your live lesson before switching modes.</p>}
    {error && <p role="alert" className="classroom-error">{error}</p>}
  </div>
}
