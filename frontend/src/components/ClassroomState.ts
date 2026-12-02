import { createContext, useContext, useMemo } from 'react'
import { CLASSROOMS_ENABLED, type ClassroomWorkspace } from '@/services/classrooms'
import type { ExplorerProfile } from '@/types'

interface ClassroomContextValue extends ClassroomWorkspace {
  enabled: boolean
  selectSection: (id: string | null) => Promise<void>
  clearSection: () => void
  refreshSection: () => Promise<void>
}
export const ClassroomContext = createContext<ClassroomContextValue | null>(null)

export function useClassroom(): ClassroomContextValue {
  const value = useContext(ClassroomContext)
  if (value) return value
  if (CLASSROOMS_ENABLED) throw new Error('Classroom components require ClassroomBoundary.')
  const unavailable = async (): Promise<void> => { throw new Error('Classrooms are not enabled for this deployment.') }
  const unavailableSelection = (): void => { throw new Error('Classrooms are not enabled for this deployment.') }
  return { enabled: false, isProfessor: false, section: null, selectSection: unavailable, clearSection: unavailableSelection, refreshSection: unavailable }
}

export function useLearningProfile(user: ExplorerProfile | null): ExplorerProfile | null {
  const { section } = useClassroom()
  return useMemo(() => user === null || section === null ? user : { ...user, totalXP: section.totalxp, currentLevel: section.currentlevel as ExplorerProfile['currentLevel'] }, [user, section])
}

