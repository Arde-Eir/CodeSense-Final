import { useContext } from 'react'
import { AuthContext } from './AuthContext'
import { ClassroomContext } from './ClassroomState'

/** Professional profile selection alone does not grant professor privileges. */
export function useResourceUsageAccess(): boolean {
  const auth = useContext(AuthContext)
  const classroom = useContext(ClassroomContext)
  return Boolean(auth?.user && !auth.isGuest && (auth.isAdmin === true || classroom?.isProfessor === true || classroom?.section?.can_manage === true))
}
