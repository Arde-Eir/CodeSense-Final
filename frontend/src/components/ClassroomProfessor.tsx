import type { ReactElement } from 'react'
import type { ClassroomSection } from '@/services/classrooms'

export function ClassroomProfessor({ section }: { section: ClassroomSection }): ReactElement {
  return <div className="classroom-professor" data-testid={`classroom-professor-${section.id}`}>
    <span className="classroom-professor-avatar" aria-hidden="true">🎓</span>
    <div>
      <span className="classroom-eyebrow">Professor</span>
      <strong>{section.professor_name}</strong>
      <span className="classroom-professor-account">{section.professor_email === null ? 'No email on this account' : section.professor_email}</span>
    </div>
  </div>
}
