import { uploadTeachingRecording, type TeachingLesson } from './classroomTeaching'
import type { TeachingCapture } from './classroomTeachingCapture'

export interface TeachingRecorder { stop: () => Promise<void> }
const MIME = 'video/webm;codecs=vp8,opus'

export async function addTeachingMicrophone(capture: TeachingCapture): Promise<TeachingCapture> {
  const microphone = await navigator.mediaDevices.getUserMedia({ audio: true })
  const audio = new AudioContext()
  try {
    const destination = audio.createMediaStreamDestination()
    audio.createMediaStreamSource(microphone).connect(destination)
    if (capture.stream.getAudioTracks().length > 0) audio.createMediaStreamSource(capture.stream).connect(destination)
    await audio.resume()
    const stream = new MediaStream([...capture.stream.getVideoTracks(), ...destination.stream.getAudioTracks()])
    return { stream, sourceWidth: capture.sourceWidth, sourceHeight: capture.sourceHeight, release: async () => { microphone.getTracks().forEach(track => track.stop()); destination.stream.getTracks().forEach(track => track.stop()); await capture.release(); await audio.close() } }
  } catch (error) { microphone.getTracks().forEach(track => track.stop()); await audio.close(); throw error }
}

/** Independently playable one-minute parts bound memory and fit the free-plan per-file limit. */
export function recordTeachingLesson(lesson: TeachingLesson, stream: MediaStream, onSaved: (parts: number) => void, onError: (error: Error) => void): TeachingRecorder {
  let recorder: MediaRecorder | null = null
  let rotation: number | null = null
  let stopped = false
  let failed: Error | null = null
  let sequence = 0
  let saved = 0
  let currentFinished: Promise<void> = Promise.resolve()
  const uploads = new Set<Promise<void>>()
  const failures: Error[] = []
  const fail = (error: Error): void => { if (failed === null) { failed = error; onError(error) } }
  const begin = (): void => {
    if (stopped || failed !== null) return
    if (sequence >= 1000) { fail(new Error('This lesson reached its 1,000-part recording limit. Stop this lesson and start a new one to continue.')); return }
    const parts: Blob[] = []
    const started = performance.now()
    let bytes = 0
    const current = new MediaRecorder(stream, { mimeType: MIME, videoBitsPerSecond: 4_000_000, audioBitsPerSecond: 128000 })
    recorder = current
    const index = ++sequence
    currentFinished = new Promise<void>(resolve => {
      current.ondataavailable = event => {
        if (event.data.size === 0) return
        parts.push(event.data); bytes += event.data.size
        if (bytes > 45 * 1024 * 1024) fail(new Error('A recording part exceeded 45 MiB. Recording has stopped; previously uploaded parts remain in the lesson library.'))
      }
      current.onerror = () => fail(new Error(`The browser could not encode recording part ${index}. The lesson has stopped; check browser resource usage before restarting.`))
      current.onstop = () => {
        if (rotation !== null) window.clearTimeout(rotation)
        const duration = Math.max(1, Math.round(performance.now() - started))
        if (bytes === 0) fail(new Error(`Recording part ${index} contains no encoded video data. No recording was saved for this part. Keep the shared screen active and check browser resource usage before starting another lesson.`))
        if (uploads.size >= 2) fail(new Error('Recording uploads cannot keep up with capture. The lesson has stopped. Check upload bandwidth and available classroom storage.'))
        if (failed === null && bytes > 0) {
          const upload = uploadTeachingRecording(lesson, index, duration, new Blob(parts, { type: 'video/webm' }))
            .then(() => { onSaved(++saved) })
            .catch((error: Error) => { failures.push(error); fail(error) })
            .finally(() => { uploads.delete(upload) })
          uploads.add(upload)
        }
        resolve()
        if (stream.getVideoTracks().some(track => track.readyState === 'live')) begin()
      }
    })
    current.start(1000)
    rotation = window.setTimeout(() => { if (current.state !== 'inactive') current.stop() }, 60000)
  }
  begin()
  return { stop: async () => {
    stopped = true
    if (rotation !== null) window.clearTimeout(rotation)
    if (recorder?.state !== 'inactive') recorder?.stop()
    await currentFinished
    await Promise.all(uploads)
    if (failed !== null || failures.length > 0) throw failed ?? new AggregateError(failures, 'The classroom recording could not be completed.')
  } }
}
