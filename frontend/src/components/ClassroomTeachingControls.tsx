import { SupabaseQuotaWarning } from '@/components/SupabaseQuotaWarning'
import { recordingQuota } from '@/services/supabaseQuotaNotices'
import { useContext, useEffect, useState, type ReactElement } from 'react'
import { Link, useLocation } from 'react-router-dom'
import { ClassroomContext } from './ClassroomState'
import { useClassroomTeaching } from './ClassroomTeachingState'
import { ClassroomDisclosure } from './ClassroomDisclosure'
import { isTeachingLive, readTeachingLessons, type TeachingLesson } from '@/services/classroomTeaching'

export function ClassroomTeachingControls(): ReactElement | null {
  const classroom = useContext(ClassroomContext)
  const section = classroom?.section ?? null
  const teaching = useClassroomTeaching()
  const [title, setTitle] = useState('')
  const [microphone, setMicrophone] = useState(false)
  const [error, setError] = useState<string | null>(null)
  if (!section) return null
  return <aside className="classroom-teaching-toolbar" data-testid="classroom-teaching-controls">
    <ClassroomDisclosure id="teaching-controls" initiallyExpanded={false} title={teaching?.lesson
      ? <span className="classroom-teaching-summary"><span className="classroom-live-dot" />Live · {teaching.lesson.title}<small>{teaching.viewers} connections · {teaching.savedParts} parts saved</small></span>
      : section.can_manage ? 'Start live lesson & recording' : 'Classroom teaching'} actions={<>
        {section.can_manage && teaching?.lesson && <button type="button" data-testid="teaching-stop" disabled={teaching.busy} onClick={() => { void teaching.stop().catch(caught => setError(String(caught))) }}>Stop &amp; save recording</button>}
        <Link to="/classroom/teaching" data-testid="teaching-library-open">Live lessons &amp; recordings →</Link>
      </>}>
    <div className="classroom-teaching-controls-body">
      <SupabaseQuotaWarning id="teaching-quota" notice={recordingQuota} />
    {section.can_manage && teaching && section.archived_at === null && <>
      {teaching.lesson ? <span>1080p output, target 30 fps · Source {teaching.sourceSize} · Minimizing these controls keeps the lesson recording.</span>
        : <><label className="classroom-teaching-title">Lesson title<input data-testid="teaching-title" maxLength={160} value={title} onChange={event => setTitle(event.target.value)} placeholder="e.g. Loops and safe conditions" /></label>
          <label className="classroom-teaching-microphone"><input data-testid="teaching-microphone" type="checkbox" checked={microphone} onChange={event => setMicrophone(event.target.checked)} />Include microphone</label>
          <button type="button" data-testid="teaching-start" disabled={teaching.busy || !title.trim()} onClick={() => {
            setError(null)
            const operation = microphone ? teaching.startNarratedLesson(title) : teaching.startScreenLesson(title)
            void operation.catch(caught => setError(caught instanceof Error ? caught.message : String(caught)))
          }}>{teaching.busy ? 'Preparing / saving lesson…' : 'Start live lesson & recording'}</button></>}
      {!teaching.lesson && <p className="classroom-teaching-disclosure">Your selected screen and optional microphone will be live and recorded for this class. The recording fits your screen or tab into 1920×1080 without stretching and targets 30 fps. Smaller sources can look softer; share a Full HD screen for the clearest text. Smoothness depends on device performance and upload bandwidth, which is shared across viewers. Recordings use your classroom storage quota.</p>}
    </>}
    </div>
    </ClassroomDisclosure>
    {(error || teaching?.error) && <p role="alert" className="classroom-error">{error ?? teaching?.error}</p>}
    {teaching?.warning && <p role="status" className="classroom-teaching-warning">{teaching.warning}</p>}
  </aside>
}

export function ClassroomLiveLessonNotice(): ReactElement | null {
  const classroom = useContext(ClassroomContext)
  const section = classroom?.section ?? null
  const { pathname } = useLocation()
  const teaching = useClassroomTeaching()
  const [lesson, setLesson] = useState<TeachingLesson | null>(null)
  const [error, setError] = useState<string | null>(null)
  const id = section?.id ?? null
  useEffect(() => {
    if (id === null) return
    let cancelled = false
    let loading = false
    const poll = async (): Promise<void> => {
      if (loading) return
      loading = true
      try {
        const result = await readTeachingLessons(id, 0)
        if (!cancelled) { setLesson(result.lessons.find(isTeachingLive) ?? null); setError(null) }
      } catch (caught) { if (!cancelled) { setLesson(null); setError(caught instanceof Error ? caught.message : String(caught)) } }
      finally { loading = false }
    }
    void poll()
    const timer = window.setInterval(() => { void poll() }, 5000)
    return () => { cancelled = true; window.clearInterval(timer) }
  }, [id])
  if (id === null || pathname === '/classroom/teaching' || teaching?.lesson) return null
  if (error) return <aside className="classroom-live-notice" role="alert"><Link to="/classroom/teaching">Classroom teaching unavailable</Link><p>{error}</p></aside>
  return lesson ? <Link className="classroom-live-notice" data-testid="classroom-live-notice" to={`/classroom/teaching?lesson=${lesson.id}`}><span className="classroom-live-dot" />{lesson.title}<strong>Watch live →</strong></Link> : null
}
