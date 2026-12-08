import { useCallback, useContext, useEffect, useRef, useState, type ReactElement, type ReactNode } from 'react'
import { ClassroomContext } from './ClassroomState'
import { ClassroomTeachingContext } from './ClassroomTeachingState'
import { startTeachingLesson, stopTeachingBroadcast, finishTeachingLesson, interruptTeachingLesson, saveTeachingSource, saveTeachingQuest, type TeachingLesson } from '@/services/classroomTeaching'
import { publishTeaching, type TeachingConnection } from '@/services/classroomTeachingConnection'
import { addTeachingMicrophone, recordTeachingLesson, type TeachingRecorder } from '@/services/classroomTeachingMedia'
import { captureTeachingScreen, type TeachingCapture } from '@/services/classroomTeachingCapture'

interface TeachingRun { lesson: TeachingLesson; capture: TeachingCapture; recorder: TeachingRecorder; connection: TeachingConnection }

function TeachingProvider({ sectionId, children }: { sectionId: string; children: ReactNode }): ReactElement {
  const [lesson, setLesson] = useState<TeachingLesson | null>(null)
  const [stream, setStream] = useState<MediaStream | null>(null)
  const [viewers, setViewers] = useState(0)
  const [savedParts, setSavedParts] = useState(0)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [warning, setWarning] = useState<string | null>(null)
  const [sourceSize, setSourceSize] = useState<string | null>(null)
  const runRef = useRef<TeachingRun | null>(null)
  const startingRef = useRef(false)
  const finishingRef = useRef(false)
  const mountedRef = useRef(true)
  const fail = useCallback((caught: Error): void => { if (mountedRef.current) setError(caught.message); console.error('Classroom teaching failed', { sectionId, error: caught }) }, [sectionId])

  const stop = useCallback(async (): Promise<void> => {
    const run = runRef.current
    if (!run) return
    runRef.current = null
    finishingRef.current = true
    if (mountedRef.current) setBusy(true)
    const recording = run.recorder.stop()
    // Attach the rejection handler before releasing media or closing network channels.
    const settled = Promise.allSettled([recording, run.capture.release(), run.connection.close(), stopTeachingBroadcast(run.lesson.id)])
    try {
      const results = await settled
      const failures = results.flatMap(result => result.status === 'rejected' ? [result.reason] : [])
      if (failures.length > 0) throw new AggregateError(failures, `The lesson stopped with an incomplete recording: ${failures.map(value => value instanceof Error ? value.message : String(value)).join('; ')}. Saved parts remain available.`)
      await finishTeachingLesson(run.lesson.id)
    } catch (caught) {
      try { await interruptTeachingLesson(run.lesson.id) } catch (endingError) { throw new AggregateError([caught, endingError], 'The lesson stopped, but its recording and final session state could not be saved.') }
      throw caught
    } finally {
      finishingRef.current = false
      if (mountedRef.current) { setLesson(null); setStream(null); setSourceSize(null); setViewers(0); setBusy(false) }
    }
  }, [])

  const start = useCallback(async (title: string, capturePromise: Promise<TeachingCapture>): Promise<void> => {
    if (startingRef.current || finishingRef.current || runRef.current) throw new Error('A teaching lesson is already starting, saving, or running. Wait for it to finish before starting another.')
    startingRef.current = true; setBusy(true); setError(null); setWarning(null); setSavedParts(0)
    let capture: TeachingCapture | null = null
    let created: TeachingLesson | null = null
    let connection: TeachingConnection | null = null
    try {
      capture = await capturePromise
      if (!mountedRef.current) throw new Error('The classroom changed while screen capture was opening. Start the lesson again in the selected classroom.')
      created = await startTeachingLesson(sectionId, title, capture.stream.getVideoTracks()[0].getSettings())
      const terminal = (caught: Error): void => { fail(caught); void stop().catch(fail) }
      connection = await publishTeaching(created.id, capture.stream, count => { if (mountedRef.current) setViewers(count) }, caught => { if (mountedRef.current) setWarning(caught.message) }, terminal)
      if (!mountedRef.current) throw new Error('The classroom changed during teaching setup. Capture has stopped.')
      if (capture.stream.getVideoTracks()[0].readyState !== 'live') throw new Error('Screen sharing stopped during lesson setup. Start the lesson again and keep sharing enabled.')
      const recorder = recordTeachingLesson(created, capture.stream, count => { if (mountedRef.current) setSavedParts(count) }, terminal)
      runRef.current = { lesson: created, capture, connection, recorder }
      capture.stream.getVideoTracks()[0].addEventListener('ended', () => { void stop().catch(fail) }, { once: true })
      setLesson(created); setStream(capture.stream); setSourceSize(`${capture.sourceWidth}×${capture.sourceHeight}`)
    } catch (caught) {
      const cleanup = await Promise.allSettled([capture?.release(), connection?.close(), created ? interruptTeachingLesson(created.id) : Promise.resolve()])
      for (const result of cleanup) if (result.status === 'rejected') console.error('Teaching setup cleanup failed', { sectionId, error: result.reason })
      fail(caught instanceof Error ? caught : new Error(String(caught)))
      throw caught
    } finally { startingRef.current = false; if (mountedRef.current) setBusy(false) }
  }, [sectionId, fail, stop])

  const startScreenLesson = useCallback(async (title: string): Promise<void> => {
    if (!title.trim() || startingRef.current || finishingRef.current || runRef.current) throw new Error('Enter a lesson title and wait for any current lesson to finish before sharing.')
    await start(title.trim(), captureTeachingScreen())
  }, [start])
  const startNarratedLesson = useCallback(async (title: string): Promise<void> => {
    if (!title.trim() || startingRef.current || finishingRef.current || runRef.current) throw new Error('Enter a lesson title and wait for any current lesson to finish before sharing.')
    const capture = captureTeachingScreen().then(async screen => {
      try { return await addTeachingMicrophone(screen) } catch (caught) { await screen.release(); throw caught }
    })
    await start(title.trim(), capture)
  }, [start])
  const saveSource = useCallback(async (source: string): Promise<void> => {
    const current = runRef.current
    if (!current) throw new Error('Start a recorded live lesson before sharing a Sandbox example with students.')
    await saveTeachingSource(current.lesson.id, source)
  }, [])
  const saveQuest = useCallback(async (questId: string, title: string): Promise<void> => {
    const current = runRef.current
    if (!current) throw new Error('Start a recorded live lesson before saving a Campaign teaching example.')
    await saveTeachingQuest(current.lesson.id, questId, title)
  }, [])
  useEffect(() => {
    mountedRef.current = true
    return () => { mountedRef.current = false; void stop().catch(fail) }
  }, [stop, fail])
  useEffect(() => {
    const leaving = (event: BeforeUnloadEvent): void => { if (runRef.current || startingRef.current || finishingRef.current) { event.preventDefault(); event.returnValue = '' } }
    window.addEventListener('beforeunload', leaving)
    return () => window.removeEventListener('beforeunload', leaving)
  }, [])
  return <ClassroomTeachingContext.Provider value={{ lesson, stream, sourceSize, viewers, savedParts, busy, error, warning, startScreenLesson, startNarratedLesson, stop, saveSource, saveQuest }}>{children}</ClassroomTeachingContext.Provider>
}

/** Route navigation retains the broadcast; switching classrooms stops capture and finalizes uploads. */
export function ClassroomTeachingBoundary({ children }: { children: ReactNode }): ReactElement {
  const classroom = useContext(ClassroomContext)
  const section = classroom?.section ?? null
  return section === null ? <>{children}</> : <TeachingProvider key={section.id} sectionId={section.id}>{children}</TeachingProvider>
}
