import type { ReactElement } from 'react'
import { Link } from 'react-router-dom'
import { useClassroom } from './ClassroomState'
import { ClassroomProfessor } from './ClassroomProfessor'
import { ClassroomDisclosure } from './ClassroomDisclosure'

export function ClassroomEnvironment(): ReactElement | null {
  const { section } = useClassroom()
  if (section === null) return null
  return <section className="classroom-environment" data-testid="classroom-environment" aria-label="Active classroom">
    <ClassroomDisclosure id="classroom-environment-details" initiallyExpanded={false} title={<span className="classroom-environment-summary">
      <span><span className="classroom-eyebrow">Classroom environment</span><strong data-testid="classroom-environment-name">{section.name}</strong></span>
      <span className="classroom-environment-professor">Professor · {section.professor_name}</span>
    </span>} actions={<Link to="/classrooms" data-testid="classroom-environment-open">Open classroom <span aria-hidden="true">→</span></Link>}>
      <div className="classroom-environment-details">
        <div className="classroom-environment-heading"><span className="classroom-eyebrow">Academic term</span><p>{section.term}</p></div>
        <ClassroomProfessor section={section} />
        <span className="classroom-role">{section.can_manage ? 'Professor workspace' : 'Student workspace'}{section.archived_at !== null ? ' · Archived' : section.removed_at !== null ? ' · Removed' : ''}</span>
      </div>
    </ClassroomDisclosure>
  </section>
}
