import { useState, type ReactElement } from 'react'
import { Link } from 'react-router-dom'
import type { TeachingMaterial } from '@/services/classroomTeaching'
import { teachingExamplesQuota } from '@/services/supabaseQuotaNotices'
import { ClassroomDisclosure } from './ClassroomDisclosure'
import { SupabaseQuotaWarning } from './SupabaseQuotaWarning'
import { TheoryProse } from './TheoryProse'
import TheorySectionBlock from './TheorySection'

export function ClassroomTeachingExamples({ materials, onOpenSource }: { materials: readonly TeachingMaterial[]; onOpenSource: (material: TeachingMaterial) => void }): ReactElement {
  const [page, setPage] = useState(0)
  return <ClassroomDisclosure id="teaching-examples" title={`Saved teaching examples · ${materials.length}`} initiallyExpanded={false} actions={<SupabaseQuotaWarning id="teaching-examples-quota" notice={teachingExamplesQuota} />}>
    {materials.length === 0 && <p>The professor's Sandbox analyses and Campaign lesson examples will appear here as they are shared.</p>}
    <div className="classroom-teaching-examples-list">
      {materials.slice(page * 10, (page + 1) * 10).map(material => <ClassroomDisclosure key={material.id} id={`teaching-example-${material.id}`} initiallyExpanded={false} actions={null}
        title={<span className="classroom-example-summary"><span className="classroom-eyebrow">{material.kind} · {new Date(material.createdAt).toLocaleTimeString()}</span><strong>{material.title}</strong></span>}>
        <div className="classroom-teaching-example-content">
          {material.source !== null && <><pre>{material.source}</pre><button type="button" data-testid={`teaching-open-source-${material.id}`} onClick={() => onOpenSource(material)}>Open a copy in Sandbox</button></>}
          {material.theory && <div className="classroom-teaching-theory">
            {material.theory.description && <TheoryProse text={material.theory.description} />}
            {material.theory.tutorialTitle && <h4>{material.theory.tutorialTitle}</h4>}
            {material.theory.tutorialBody && <TheoryProse text={material.theory.tutorialBody} />}
            {material.theory.sections.map((section, index) => <TheorySectionBlock key={index} sec={section} />)}
            {material.questId && <Link to={`/lesson/${material.questId}`} data-testid={`teaching-open-quest-${material.id}`}>Open Campaign activity →</Link>}
          </div>}
        </div>
      </ClassroomDisclosure>)}
    </div>
    {materials.length > 10 && <nav className="classroom-pagination" aria-label="Teaching examples pages">
      <button type="button" data-testid="teaching-examples-previous" disabled={page === 0} onClick={() => setPage(value => value - 1)}>Previous examples</button>
      <span data-testid="teaching-examples-page">Page {page + 1} of {Math.ceil(materials.length / 10)}</span>
      <button type="button" data-testid="teaching-examples-next" disabled={(page + 1) * 10 >= materials.length} onClick={() => setPage(value => value + 1)}>Next examples</button>
    </nav>}
  </ClassroomDisclosure>
}
