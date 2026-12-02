import { type ContextType, type ReactElement } from 'react'
import { AuthContext, useAuth } from '@/components/AuthContext'
import { ClassroomContext } from '@/components/ClassroomState'
import { SandboxPage } from '@/pages/app/SandboxPage'

const unavailableSection = (): never => { throw new Error('Classroom navigation is unavailable in the public Sandbox preview.') }
const previewWorkspace: NonNullable<ContextType<typeof ClassroomContext>> = {
  enabled: false, isProfessor: false, section: null,
  selectSection: unavailableSection, clearSection: unavailableSection, refreshSection: unavailableSection,
}

/** Scope anonymous analysis to this page without creating a site-wide guest session. */
export function SandboxPreview(): ReactElement {
  const auth = useAuth()
  return <AuthContext.Provider value={{ ...auth, user: null, isGuest: true, isAuthenticated: false, isAdmin: false }}>
    <ClassroomContext.Provider value={previewWorkspace}>
      <div data-testid="sandbox-preview"><SandboxPage /></div>
    </ClassroomContext.Provider>
  </AuthContext.Provider>
}
