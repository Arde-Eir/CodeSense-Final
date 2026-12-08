import { useEffect, useRef, useState, type ReactElement } from 'react'
import { watchTeaching, type TeachingConnection } from '@/services/classroomTeachingConnection'
import { teachingRecordingUrl, type TeachingRecording } from '@/services/classroomTeaching'

export function ClassroomLiveVideo({ lessonId }: { lessonId: string }): ReactElement {
  const videoRef = useRef<HTMLVideoElement>(null)
  const [stream, setStream] = useState<MediaStream | null>(null)
  const [error, setError] = useState<string | null>(null)
  const [quality, setQuality] = useState('Connecting to professor…')
  const [attempt, setAttempt] = useState(0)
  useEffect(() => {
    let cancelled = false
    let connection: TeachingConnection | null = null
    void watchTeaching(lessonId, value => { if (!cancelled) setStream(value) }, caught => { if (!cancelled) setError(caught.message) })
      .then(async value => { if (cancelled) await value.close(); else connection = value })
      .catch(caught => { if (!cancelled) setError(caught instanceof Error ? caught.message : String(caught)) })
    return () => { cancelled = true; void connection?.close().catch(caught => console.error('Teaching viewer cleanup failed', { lessonId, error: caught })) }
  }, [lessonId, attempt])
  useEffect(() => {
    const video = videoRef.current
    if (!video || !stream) return
    video.srcObject = stream
    let frames = video.getVideoPlaybackQuality().totalVideoFrames
    let time = performance.now()
    const timer = window.setInterval(() => {
      const now = performance.now()
      const nextFrames = video.getVideoPlaybackQuality().totalVideoFrames
      const fps = Math.round((nextFrames - frames) * 1000 / (now - time))
      if (video.videoWidth > 0) setQuality(`${video.videoWidth}×${video.videoHeight} · ${fps} fps received`)
      frames = nextFrames; time = now
    }, 2000)
    return () => { window.clearInterval(timer); video.srcObject = null }
  }, [stream])
  return <div className="classroom-teaching-player" data-testid="teaching-live-player">
    <video ref={videoRef} autoPlay controls playsInline aria-label="Professor's live teaching screen" />
    <p role="status">{quality} · Use Play to enable audio if your browser pauses playback.</p>
    {error && <div role="alert" className="classroom-error"><p>{error}</p><button type="button" data-testid="teaching-live-rejoin" onClick={() => { setStream(null); setError(null); setQuality('Connecting to professor…'); setAttempt(value => value + 1) }}>Rejoin live lesson</button></div>}
  </div>
}

export function ClassroomRecordingVideo({ parts }: { parts: TeachingRecording[] }): ReactElement {
  const [index, setIndex] = useState(0)
  const [url, setUrl] = useState<string | null>(null)
  const [error, setError] = useState<string | null>(null)
  const [attempt, setAttempt] = useState(0)
  const part = parts[index]
  const [hasPlayed, setHasPlayed] = useState(false)
  const path = part?.objectPath ?? null
  useEffect(() => {
    if (path === null) return
    let cancelled = false
    void teachingRecordingUrl(path).then(value => { if (!cancelled) setUrl(value) }).catch(caught => { if (!cancelled) setError(caught instanceof Error ? caught.message : String(caught)) })
    return () => { cancelled = true }
  }, [path, attempt])
  const selectPart = (position: number): void => { setUrl(null); setError(null); setIndex(position) }
  if (!part) return <p>No recording parts are available yet. The first part is saved after one minute or when the professor stops.</p>
  const totalMinutes = Math.ceil(parts.reduce((sum, value) => sum + value.durationMs, 0) / 60000)
  return <div className="classroom-teaching-player" data-testid="teaching-recording-player">
    {url ? <video key={url} src={url} controls autoPlay={hasPlayed} preload="metadata" playsInline aria-label="Recorded classroom lesson" onPlay={() => setHasPlayed(true)} onEnded={() => { if (index + 1 < parts.length) selectPart(index + 1) }} onError={() => setError('The recording could not play. Reload this part to refresh its private playback link.')} /> : <p role="status">Loading recording…</p>}
    <div className="classroom-pagination">
      <button type="button" data-testid="teaching-recording-previous" disabled={index === 0} onClick={() => selectPart(index - 1)}>Previous part</button>
      <label>Recording part <select data-testid="teaching-recording-part" value={index} onChange={event => selectPart(Number(event.target.value))}>{parts.map((value, position) => <option key={value.sequence} value={position}>Part {value.sequence} · {Math.ceil(value.durationMs / 1000)} seconds</option>)}</select></label>
      <button type="button" data-testid="teaching-recording-next" disabled={index + 1 >= parts.length} onClick={() => selectPart(index + 1)}>Next part</button>
      <span>{totalMinutes} recorded minutes · All available parts play in order.</span>
    </div>
    {error && <div role="alert" className="classroom-error"><p>{error}</p><button type="button" data-testid="teaching-recording-retry" onClick={() => { setUrl(null); setError(null); setAttempt(value => value + 1) }}>Reload recording part</button></div>}
  </div>
}

export function ClassroomProfessorMonitor({ stream }: { stream: MediaStream }): ReactElement {
  const video = useRef<HTMLVideoElement>(null)
  useEffect(() => { const element = video.current; if (element) element.srcObject = stream; return () => { if (element) element.srcObject = null } }, [stream])
  return <video className="classroom-teaching-monitor" ref={video} muted autoPlay playsInline controls aria-label="Your teaching broadcast preview" />
}
