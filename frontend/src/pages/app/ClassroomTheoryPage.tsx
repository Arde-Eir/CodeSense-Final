import { useEffect, useState, type ReactElement } from 'react'
import { Link, useParams } from 'react-router-dom'
import { useClassroom } from '@/components/ClassroomState'
import { useClassroomTeaching } from '@/components/ClassroomTeachingState'
import { ClassroomPageLayout } from '@/components/ClassroomPageLayout'
import TheorySectionBlock from '@/components/TheorySection'
import { TheoryProse } from '@/components/TheoryProse'
import { readDatabase, requireSectionId } from '@/services/classrooms'
import { supabase } from '@/services/supabase'
import { parseTeachingTheory, type TeachingTheory } from '@/services/teachingTheory'

interface TeachingLesson { id: string; title: string; theory: TeachingTheory }

/** Fetch only theory so teaching never loads student questions or answers. */
async function readTeachingLesson(questId: string): Promise<TeachingLesson> {
  const result = await readDatabase(`Reading teaching theory for quest ${questId}`, () => supabase.from('quests')
    .select('id,title,description,tutorial_title,tutorial_body,theory_sections')
    .eq('id', requireSectionId(questId)).eq('mode', 'campaign').eq('isactive', true).single())
  const row = result.data
  if (!row || typeof row !== 'object' || !('id' in row) || !('title' in row) || typeof row.title !== 'string') throw new TypeError(`Teaching quest ${questId} must contain an ID and title.`)
  return { id: requireSectionId(row.id), title: row.title, theory: parseTeachingTheory(row) }
}

function TeachingTheoryLesson({ questId }: { questId: string }): ReactElement {
  const [lesson, setLesson] = useState<TeachingLesson | null>(null)
  const [error, setError] = useState<string | null>(null)
  const teaching = useClassroomTeaching()
  useEffect(() => {
    let cancelled = false
    window.scrollTo({ top: 0, left: 0, behavior: 'instant' })
    void readTeachingLesson(questId).then(result => { if (!cancelled) setLesson(result) })
      .catch(caught => { if (!cancelled) setError(caught instanceof Error ? caught.message : String(caught)) })
    return () => { cancelled = true }
  }, [questId])

  return <ClassroomPageLayout title={lesson?.title ?? 'Teaching theory'} description="Teach the theory here. Students complete the topic activities in their own Campaign.">
    <div className="classroom-toolbar">
      <Link to="/progress" data-testid="teaching-back-progress">← Learning insights</Link>
      <Link to={`/classroom/game-demo?questId=${questId}`} data-testid="teaching-game-demo">Demonstrate mini-games with sample content →</Link>
      {lesson && teaching?.lesson && <button type="button" data-testid="teaching-save-campaign" onClick={() => {
        void teaching.saveQuest(lesson.id, lesson.title).then(() => setError(null)).catch(caught => setError(caught instanceof Error ? caught.message : String(caught)))
      }}>Save this Campaign example</button>}
    </div>
    {error && <p role="alert" className="classroom-error">{error}</p>}
    {!lesson && !error && <p role="status">Loading lesson theory…</p>}
    {lesson && <article className="lesson-reading classroom-teaching-reading" data-testid="teaching-theory">
      <header className="lesson-reading-header">
        <div className="lesson-reading-eyebrow">Lesson theory</div>
        <h2>{lesson.theory.tutorialTitle ?? lesson.title}</h2>
        {lesson.theory.description && <TheoryProse text={lesson.theory.description} />}
        {lesson.theory.tutorialBody && <TheoryProse text={lesson.theory.tutorialBody} />}
        {lesson.theory.sections.length > 1 && <nav className="lesson-contents" aria-label="Theory sections">
          {lesson.theory.sections.map((section, index) => section.heading && <a key={index} href={`#teaching-section-${index}`} data-testid={`teaching-section-link-${index}`}>{section.heading}</a>)}
        </nav>}
      </header>
      {lesson.theory.sections.map((section, index) => <section key={index} id={`teaching-section-${index}`} data-testid={`teaching-section-${index}`}><TheorySectionBlock sec={section} /></section>)}
    </article>}
  </ClassroomPageLayout>
}

export default function ClassroomTheoryPage(): ReactElement {
  const { section } = useClassroom()
  const { questId } = useParams<{ questId: string }>()
  if (!section?.can_manage) return <ClassroomPageLayout title="Teaching theory" description="Open a section you manage to teach its Campaign theory."><Link to="/classrooms">Open classrooms →</Link></ClassroomPageLayout>
  if (!questId) throw new Error('A quest ID is required to open teaching theory.')
  return <TeachingTheoryLesson key={questId} questId={questId} />
}
