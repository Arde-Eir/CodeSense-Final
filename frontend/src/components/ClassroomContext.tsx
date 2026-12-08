import { useCallback, useEffect, useState, type ReactElement, type ReactNode } from 'react'
import { Link, useLocation } from 'react-router-dom'
import { useAuth } from './AuthContext'
import { CLASSROOMS_ENABLED, readClassroomWorkspace, requireSectionId, type ClassroomWorkspace } from '@/services/classrooms'
import { ClassroomContext, useClassroom } from './ClassroomState'

function ClassroomProvider({ userId, children }: { userId: string | null; children: ReactNode }): ReactElement {
  const [workspace, setWorkspace] = useState<ClassroomWorkspace>({ isProfessor: false, section: null })
  const [loading, setLoading] = useState(CLASSROOMS_ENABLED && userId !== null)
  const [error, setError] = useState<string | null>(null)
  const key = `codesense-classroom:${userId}`

  useEffect(() => {
    if (!CLASSROOMS_ENABLED || userId === null) return
    let cancelled = false
    async function load(): Promise<void> {
      try {
        const saved = localStorage.getItem(key)
        const result = await readClassroomWorkspace(saved === null ? null : requireSectionId(saved))
        if (!cancelled) setWorkspace(result)
      } catch (caught) { if (!cancelled) setError(caught instanceof Error ? caught.message : String(caught)) }
      finally { if (!cancelled) setLoading(false) }
    }
    void load()
    return () => { cancelled = true }
  }, [key, userId])

  const selectSection = useCallback(async (id: string | null): Promise<void> => {
    setLoading(true)
    try {
      const result = await readClassroomWorkspace(id)
      if (id === null) localStorage.removeItem(key)
      else localStorage.setItem(key, id)
      setWorkspace(result); setError(null)
    } catch (caught) {
      setError(caught instanceof Error ? caught.message : String(caught))
      throw caught
    } finally { setLoading(false) }
  }, [key])
  const activeId = workspace.section?.id ?? null
  const clearSection = useCallback((): void => {
    localStorage.removeItem(key)
    setWorkspace(previous => ({ ...previous, section: null }))
    setError(null)
  }, [key])
  const refreshSection = useCallback(async (): Promise<void> => {
    setWorkspace(await readClassroomWorkspace(activeId))
  }, [activeId])

  if (loading) return <main aria-busy="true" style={{ padding: 32 }}>Loading classroom workspace…</main>
  if (error) return <main style={{ padding: 32 }}><p role="alert">Classroom workspace could not load: {error}</p>
    <button type="button" data-testid="classroom-recover-personal" onClick={() => void selectSection(null).catch(caught => setError(caught instanceof Error ? caught.message : String(caught)))}>Open personal practice</button>
  </main>
  return <ClassroomContext.Provider value={{ ...workspace, enabled: CLASSROOMS_ENABLED, selectSection, clearSection, refreshSection }}>
    <div key={workspace.section?.id ?? 'personal'}>
      {children}
    </div>
  </ClassroomContext.Provider>
}

/** Remount account-bound selection before a different signed-in account can see it. */
export function ClassroomBoundary({ children }: { children: ReactNode }): ReactElement {
  const { user } = useAuth()
  const location = useLocation()
  if (location.pathname === '/forgot-password' || location.pathname === '/reset-password' || location.pathname === '/sandbox/preview') return <>{children}</>
  return <ClassroomProvider key={user?.id ?? 'guest'} userId={user?.id ?? null}>{children}</ClassroomProvider>
}

/** Managers can demonstrate lessons; learner writes still require active enrollment. */
export function ClassroomActivityGate({ children }: { children: ReactElement }): ReactElement {
  const { section } = useClassroom()
  if (section && !section.can_manage && (section.archived_at !== null || section.removed_at !== null || !section.enrolled)) return <main className="classroom-page">
    <h1>Section records are available for review</h1>
    <p>Playing and saving activities requires active enrollment in an open section. You can review standings and saved student records in the section workspace.</p>
    <Link to="/classrooms">Open section records</Link>
  </main>
  return children
}
