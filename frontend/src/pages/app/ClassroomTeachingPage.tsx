import { SupabaseQuotaWarning } from '@/components/SupabaseQuotaWarning'
import { playbackQuota, teachingLibraryQuota } from '@/services/supabaseQuotaNotices'
import { useEffect, useState, type ReactElement } from 'react'
import { Link, useNavigate, useSearchParams } from 'react-router-dom'
import { useAuth } from '@/components/AuthContext'
import { useClassroom } from '@/components/ClassroomState'
import { useClassroomTeaching } from '@/components/ClassroomTeachingState'
import { ClassroomPageLayout } from '@/components/ClassroomPageLayout'
import { ClassroomRecordingStorage } from '@/components/ClassroomRecordingStorage'
import { ClassroomLiveVideo, ClassroomRecordingVideo, ClassroomProfessorMonitor } from '@/components/ClassroomTeachingVideo'
import { ClassroomDisclosure } from '@/components/ClassroomDisclosure'
import { ClassroomTeachingExamples } from '@/components/ClassroomTeachingExamples'
import { deleteTeachingLesson, isTeachingLive, readTeachingLesson, readTeachingLessons, readTeachingMaterials, readTeachingRecordings, type TeachingLesson, type TeachingMaterial, type TeachingRecording } from '@/services/classroomTeaching'

function LessonDetails({ id }: { id: string }): ReactElement {
  const { section } = useClassroom()
  const { user } = useAuth()
  const teaching = useClassroomTeaching()
  const navigate = useNavigate()
  const [lesson, setLesson] = useState<TeachingLesson | null>(null)
  const [materials, setMaterials] = useState<TeachingMaterial[]>([])
  const [parts, setParts] = useState<TeachingRecording[]>([])
  const [error, setError] = useState<string | null>(null)
  const [refresh, setRefresh] = useState(0)
  const [deleting, setDeleting] = useState(false)
  useEffect(() => {
    let cancelled = false
    let loading = false
    const load = async (): Promise<void> => {
      if (loading) return
      loading = true
      try {
        const [value, examples, recording] = await Promise.all([readTeachingLesson(id), readTeachingMaterials(id), readTeachingRecordings(id)])
        if (!cancelled) { setLesson(value); setMaterials(examples); setParts(recording); setError(null) }
      } catch (caught) { if (!cancelled) setError(caught instanceof Error ? caught.message : String(caught)) }
      finally { loading = false }
    }
    void load()
    const timer = window.setInterval(() => { void load() }, 5000)
    return () => { cancelled = true; window.clearInterval(timer) }
  }, [id, refresh])
  const openSource = (material: TeachingMaterial): void => {
    if (material.source === null || !user || !section) throw new Error('An authenticated classroom and a saved source example are required.')
    sessionStorage.setItem(`codesense-teaching-example:${user.id}:${section.id}`, material.source)
    navigate('/sandbox')
  }
  return <section className="classroom-card classroom-teaching-detail" data-testid="teaching-lesson-detail">
    {error && <div role="alert" className="classroom-error"><p>{error}</p><button type="button" data-testid="teaching-detail-retry" onClick={() => setRefresh(value => value + 1)}>Reload lesson</button></div>}
    {!lesson && !error && <p role="status">Loading teaching lesson…</p>}
    {lesson && <>
      <div className="classroom-toolbar"><div><span className="classroom-eyebrow">{isTeachingLive(lesson) ? 'Live classroom lesson' : 'Lesson recording & examples'}</span><h2>{lesson.title}</h2><p>{new Date(lesson.startedAt).toLocaleString()} · {lesson.width}×{lesson.height} video output</p></div>
        {section?.can_manage && !isTeachingLive(lesson) && <button type="button" className="classroom-delete-action" data-testid="teaching-delete-lesson" disabled={deleting} onClick={() => {
          if (!window.confirm(`Permanently delete "${lesson.title}", its video recording, and saved examples? This frees classroom storage and cannot be undone.`)) return
          setDeleting(true)
          void deleteTeachingLesson(lesson).then(() => navigate('/classroom/teaching')).catch(caught => setError(caught instanceof Error ? caught.message : String(caught))).finally(() => setDeleting(false))
        }}>Delete lesson &amp; free storage</button>}
        {(lesson.recordingState === 'interrupted' || (lesson.recordingState === 'recording' && lesson.endedAt === null && !isTeachingLive(lesson))) && <span className="classroom-teaching-warning">Recording interrupted · Saved parts are available below</span>}
        {lesson.recordingState === 'recording' && lesson.endedAt !== null && <span className="classroom-teaching-warning">Final recording uploads are still pending. Keep the professor's tab open while saving.</span>}</div>
      {isTeachingLive(lesson) && <ClassroomDisclosure id="teaching-live-video" title="Live lesson video" actions={null} initiallyExpanded={true}>
        <p className="classroom-player-hint">Minimizing hides the player and keeps the live connection running.</p>
        {teaching?.lesson?.id === lesson.id && teaching.stream ? <ClassroomProfessorMonitor stream={teaching.stream} /> : <ClassroomLiveVideo key={lesson.id} lessonId={lesson.id} />}
      </ClassroomDisclosure>}
      <ClassroomDisclosure id="teaching-replay" title={`Video replay · ${parts.length} parts`} initiallyExpanded={false} actions={<SupabaseQuotaWarning id="recording-playback-quota" notice={playbackQuota} />}>
        <p className="classroom-player-hint">Pause the video before minimizing if you want playback to stop.</p>
        <ClassroomRecordingVideo key={lesson.id} parts={parts} />
      </ClassroomDisclosure>
      <ClassroomTeachingExamples materials={materials} onOpenSource={material => { try { openSource(material) } catch (caught) { setError(caught instanceof Error ? caught.message : String(caught)) } }} />
    </>}
  </section>
}

export default function ClassroomTeachingPage(): ReactElement {
  const { section } = useClassroom()
  const [parameters, setParameters] = useSearchParams()
  const selected = parameters.get('lesson')
  const [lessons, setLessons] = useState<TeachingLesson[]>([])
  const [total, setTotal] = useState(0)
  const [page, setPage] = useState(0)
  const [error, setError] = useState<string | null>(null)
  const [refresh, setRefresh] = useState(0)
  const [loading, setLoading] = useState(true)
  const sectionId = section?.id ?? null
  useEffect(() => {
    if (sectionId === null) return
    let cancelled = false
    let reading = false
    const load = async (): Promise<void> => {
      if (reading) return
      reading = true
      try {
        const result = await readTeachingLessons(sectionId, page * 20)
        if (!cancelled) { setLessons(result.lessons); setTotal(result.total); setError(null) }
      } catch (caught) { if (!cancelled) setError(caught instanceof Error ? caught.message : String(caught)) }
      finally { reading = false; if (!cancelled) setLoading(false) }
    }
    setLoading(true); void load()
    const timer = window.setInterval(() => { void load() }, 5000)
    return () => { cancelled = true; window.clearInterval(timer) }
  }, [sectionId, page, refresh])
  if (!section) return <ClassroomPageLayout title="Classroom teaching" description="Select a classroom to watch your professor and revisit saved lessons."><Link to="/classrooms">Open classrooms →</Link></ClassroomPageLayout>
  return <ClassroomPageLayout title="Live lessons & recordings" description="Watch your professor teach Sandbox and Campaign, then replay the video or open saved examples.">
    <ClassroomRecordingStorage key={section.id} sectionId={section.id} />
    <section className="classroom-card" data-testid="teaching-lesson-library" aria-busy={loading}>
      <div className="classroom-toolbar"><h2>Your classroom lessons <SupabaseQuotaWarning id="teaching-library-quota" notice={teachingLibraryQuota} /></h2><button type="button" data-testid="teaching-library-refresh" disabled={loading} onClick={() => setRefresh(value => value + 1)}>Refresh lessons</button></div>
      {error && <p role="alert" className="classroom-error">{error}</p>}
      {loading && <p role="status">Loading classroom lessons…</p>}
      {!loading && lessons.length === 0 && !error && <p>No teaching lessons yet. Your professor can start a live recorded lesson from Sandbox or Campaign.</p>}
      <div className="classroom-teaching-library">{lessons.map(lesson => <button type="button" key={lesson.id} data-testid={`teaching-lesson-${lesson.id}`} className="classroom-teaching-lesson" aria-pressed={selected === lesson.id} onClick={() => setParameters({ lesson: lesson.id })}>
        <span className="classroom-eyebrow">{isTeachingLive(lesson) ? '● LIVE · Watch now' : 'Video replay & examples'}</span><strong>{lesson.title}</strong><span>{new Date(lesson.startedAt).toLocaleString()} · 1080p capture</span>
      </button>)}</div>
      <div className="classroom-pagination"><button type="button" data-testid="teaching-library-previous" disabled={loading || page === 0} onClick={() => setPage(value => value - 1)}>Previous</button><span>Page {page + 1}</span><button type="button" data-testid="teaching-library-next" disabled={loading || (page + 1) * 20 >= total} onClick={() => setPage(value => value + 1)}>Next</button></div>
    </section>
    {selected && <LessonDetails key={selected} id={selected} />}
  </ClassroomPageLayout>
}
