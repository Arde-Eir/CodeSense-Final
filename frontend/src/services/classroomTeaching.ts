import { supabase } from './supabase'
import { Upload } from 'tus-js-client'
import { readDatabase, request, requireSectionId } from './classrooms'
import { parseTeachingTheory, type TeachingTheory } from './teachingTheory'

export interface TeachingLesson {
  id: string; sectionId: string; professorId: string; title: string; startedAt: string; heartbeatAt: string; endedAt: string | null
  width: number; height: number; frameRate: number; recordingState: 'recording' | 'ready' | 'interrupted'
}
export interface TeachingMaterial { id: string; kind: 'sandbox' | 'campaign'; title: string; source: string | null; questId: string | null; createdAt: string; theory: TeachingTheory | null }
export interface TeachingRecording { sequence: number; durationMs: number; bytes: number; objectPath: string }
export interface TeachingViewer { id: string; userId: string; seenAt: string }
export interface TeachingStorage { budgetBytes: number; usedBytes: number; availableBytes: number; classroomBytes: number }

function object(value: unknown): Record<string, unknown> {
  if (!value || typeof value !== 'object' || Array.isArray(value)) throw new TypeError('The classroom teaching service returned an invalid record.')
  return value as Record<string, unknown>
}
function text(value: unknown, name: string): string {
  if (typeof value !== 'string') throw new TypeError(`Teaching field ${name} must be text.`)
  return value
}
function number(value: unknown, name: string): number {
  if (typeof value !== 'number' || !Number.isFinite(value) || value < 0) throw new TypeError(`Teaching field ${name} must be a nonnegative number.`)
  return value
}
function date(value: unknown, name: string): string {
  const result = text(value, name)
  if (!Number.isFinite(Date.parse(result))) throw new TypeError(`Teaching field ${name} must contain a valid timestamp.`)
  return result
}
function rows(value: unknown): unknown[] {
  if (!Array.isArray(value)) throw new TypeError('The classroom teaching service must return a list of records.')
  return value
}
async function storageRequest<Value>(operation: string, execute: () => Promise<{ data: Value | null; error: Error | null }>): Promise<Value> {
  for (let attempt = 1; attempt <= 2; attempt++) {
    try {
      const response = await execute()
      if (response.error) {
        const status = 'statusCode' in response.error ? Number(response.error.statusCode) : 0
        throw Object.assign(new Error(`${operation} failed (HTTP ${status}): ${response.error.message}`, { cause: response.error }), { status })
      }
      if (response.data === null) throw new TypeError(`${operation} returned no storage data.`)
      return response.data
    } catch (error) {
      console.warn('Classroom recording storage request failed', { operation, attempt, error })
      if (attempt === 2 || (error instanceof Error && 'status' in error && typeof error.status === 'number' && error.status > 0 && error.status < 500)) throw error
    }
  }
  throw new Error(`${operation} exhausted its storage connection attempts.`)
}
function lesson(value: unknown): TeachingLesson {
  const row = object(value)
  if (!['recording', 'ready', 'interrupted'].includes(text(row.recording_state, 'recording_state'))) throw new TypeError('The lesson has an invalid recording state.')
  return { id: requireSectionId(row.id), sectionId: requireSectionId(row.section_id), professorId: requireSectionId(row.professor_id), title: text(row.title, 'title'), startedAt: date(row.started_at, 'started_at'), heartbeatAt: date(row.heartbeat_at, 'heartbeat_at'), endedAt: row.ended_at === null ? null : date(row.ended_at, 'ended_at'), width: number(row.width, 'width'), height: number(row.height, 'height'), frameRate: number(row.frame_rate, 'frame_rate'), recordingState: row.recording_state as TeachingLesson['recordingState'] }
}
export function isTeachingLive(value: TeachingLesson): boolean { return value.endedAt === null && Date.now() - Date.parse(value.heartbeatAt) < 30_000 }

export async function readTeachingStorage(sectionId: string): Promise<TeachingStorage> {
  const row = object(await request('classroom_teaching_storage', { p_section_id: sectionId }))
  const result: TeachingStorage = { budgetBytes: number(row.budget_bytes, 'budget_bytes'), usedBytes: number(row.used_bytes, 'used_bytes'), availableBytes: number(row.available_bytes, 'available_bytes'), classroomBytes: number(row.classroom_bytes, 'classroom_bytes') }
  if (!Object.values(result).every(Number.isSafeInteger) || result.budgetBytes === 0 || result.classroomBytes > result.usedBytes || result.availableBytes !== Math.max(result.budgetBytes - result.usedBytes, 0)) throw new TypeError('The classroom storage service returned inconsistent byte counts.')
  return result
}

export async function readTeachingLessons(sectionId: string, offset: number): Promise<{ lessons: TeachingLesson[]; total: number }> {
  const response = await readDatabase(`Listing classroom ${sectionId} lessons at offset ${offset}`, () => supabase.from('classroom_teaching_lessons').select('*', { count: 'exact' }).eq('section_id', sectionId).order('started_at', { ascending: false }).order('id').range(offset, offset + 19))
  return { lessons: rows(response.data).map(lesson), total: number(response.count, 'lesson count') }
}
export async function readTeachingLesson(id: string): Promise<TeachingLesson> {
  const response = await readDatabase(`Opening classroom lesson ${id}`, () => supabase.from('classroom_teaching_lessons').select('*').eq('id', id).single())
  return lesson(response.data)
}
export async function startTeachingLesson(sectionId: string, title: string, settings: MediaTrackSettings): Promise<TeachingLesson> {
  if (settings.width !== 1920 || settings.height !== 1080 || typeof settings.frameRate !== 'number' || settings.frameRate < 24) throw new RangeError('The browser could not prepare the 1920×1080 recording stream at 24–30 fps. Update Chrome or Edge and check graphics acceleration before retrying.')
  const id = crypto.randomUUID()
  await request('start_classroom_teaching', { p_section_id: sectionId, p_id: id, p_title: title, p_width: settings.width, p_height: settings.height, p_frame_rate: settings.frameRate })
  return readTeachingLesson(id)
}
export async function heartbeatTeachingLesson(id: string): Promise<void> { await request('heartbeat_classroom_teaching', { p_id: id }) }
export async function stopTeachingBroadcast(id: string): Promise<void> { await request('stop_classroom_teaching', { p_id: id }) }
export async function finishTeachingLesson(id: string): Promise<void> { await request('end_classroom_teaching', { p_id: id, p_recording_state: 'ready' }) }
export async function interruptTeachingLesson(id: string): Promise<void> { await request('end_classroom_teaching', { p_id: id, p_recording_state: 'interrupted' }) }
export async function joinTeachingLesson(lessonId: string): Promise<string> {
  const viewerId = crypto.randomUUID()
  return requireSectionId(await request('join_classroom_teaching', { p_lesson_id: lessonId, p_viewer_id: viewerId }))
}
export async function heartbeatTeachingViewer(viewerId: string): Promise<void> { await request('heartbeat_classroom_teaching_viewer', { p_viewer_id: viewerId }) }
export async function readTeachingViewers(lessonId: string): Promise<TeachingViewer[]> {
  const response = await readDatabase(`Reading lesson ${lessonId} viewers`, () => supabase.from('classroom_teaching_viewers').select('id,userid,seen_at').eq('lesson_id', lessonId).gte('seen_at', new Date(Date.now() - 20_000).toISOString()).limit(500))
  return rows(response.data).map(value => { const row = object(value); return { id: requireSectionId(row.id), userId: requireSectionId(row.userid), seenAt: date(row.seen_at, 'seen_at') } })
}
export async function saveTeachingSource(lessonId: string, source: string): Promise<void> {
  await request('save_classroom_teaching_material', { p_id: crypto.randomUUID(), p_lesson_id: lessonId, p_kind: 'sandbox', p_title: `Sandbox example · ${new Date().toLocaleTimeString()}`, p_source: source, p_quest_id: null })
}
export async function saveTeachingQuest(lessonId: string, questId: string, title: string): Promise<void> {
  await request('save_classroom_teaching_material', { p_id: crypto.randomUUID(), p_lesson_id: lessonId, p_kind: 'campaign', p_title: title, p_source: null, p_quest_id: questId })
}
export async function readTeachingMaterials(lessonId: string): Promise<TeachingMaterial[]> {
  const response = await readDatabase(`Reading lesson ${lessonId} examples`, () => supabase.from('classroom_teaching_materials').select('id,kind,title,sourcecode,quest_id,created_at,campaign_snapshot').eq('lesson_id', lessonId).order('created_at').limit(1000))
  return rows(response.data).map(value => {
    const row = object(value)
    if (row.kind !== 'sandbox' && row.kind !== 'campaign') throw new TypeError('A teaching example must be Sandbox or Campaign.')
    return { id: requireSectionId(row.id), kind: row.kind, title: text(row.title, 'title'), source: row.sourcecode === null ? null : text(row.sourcecode, 'sourcecode'), questId: row.quest_id === null ? null : requireSectionId(row.quest_id), createdAt: date(row.created_at, 'created_at'), theory: row.kind === 'campaign' ? parseTeachingTheory(row.campaign_snapshot) : null }
  })
}
export async function uploadTeachingRecording(value: TeachingLesson, sequence: number, durationMs: number, video: Blob): Promise<void> {
  if (video.size === 0 || video.size > 45 * 1024 * 1024) throw new RangeError(`Recording part ${sequence} has ${video.size} bytes; each private video part must be 1–47185920 bytes.`)
  const path = `${value.sectionId}/${value.id}/${String(sequence).padStart(6, '0')}.webm`
  const session = await supabase.auth.getSession()
  if (session.error || !session.data.session) throw new Error(`Recording upload requires an active professor session: ${session.error?.message ?? 'Sign in again.'}`)
  const accessToken = session.data.session.access_token
  const storage = new URL(import.meta.env.VITE_SUPABASE_URL)
  if (storage.hostname.endsWith('.supabase.co') && !storage.hostname.endsWith('.storage.supabase.co')) storage.hostname = storage.hostname.replace('.supabase.co', '.storage.supabase.co')
  await new Promise<void>((resolve, reject) => {
    const upload = new Upload(video, {
      endpoint: `${storage.origin}/storage/v1/upload/resumable`,
      headers: { authorization: `Bearer ${accessToken}` },
      metadata: { bucketName: 'classroom-teaching', objectName: path, contentType: 'video/webm', cacheControl: '3600' },
      chunkSize: 6 * 1024 * 1024, uploadDataDuringCreation: true, storeFingerprintForResuming: false,
      retryDelays: [1000, 3000],
      onShouldRetry: (error, attempt) => {
        const status = error.originalResponse?.getStatus() ?? 0
        console.warn('Classroom recording upload failed', { lessonId: value.id, sequence, attempt, status, error: error.message })
        return status === 0 || status >= 500 || status === 429
      },
      onError: error => { window.clearTimeout(deadline); reject(new Error(`Recording part ${sequence} could not be uploaded: ${error.message}. Check the private bucket, free storage capacity, and upload connection.`, { cause: error })) },
      onSuccess: () => { window.clearTimeout(deadline); resolve() },
    })
    const deadline = window.setTimeout(() => { void upload.abort(false).then(() => reject(new Error(`Recording part ${sequence} upload exceeded 120 seconds. Check upload bandwidth and free classroom storage.`))).catch(reject) }, 120000)
    try { upload.start() } catch (error) { window.clearTimeout(deadline); reject(error) }
  })
  await request('commit_classroom_teaching_recording', { p_lesson_id: value.id, p_sequence: sequence, p_duration_ms: durationMs, p_bytes: video.size })
}
export async function readTeachingRecordings(lessonId: string): Promise<TeachingRecording[]> {
  const response = await readDatabase(`Reading lesson ${lessonId} recording parts`, () => supabase.from('classroom_teaching_recordings').select('sequence,duration_ms,bytes,object_path').eq('lesson_id', lessonId).order('sequence').limit(1000))
  return rows(response.data).map(value => { const row = object(value); return { sequence: number(row.sequence, 'sequence'), durationMs: number(row.duration_ms, 'duration_ms'), bytes: number(row.bytes, 'bytes'), objectPath: text(row.object_path, 'object_path') } })
}
export async function teachingRecordingUrl(path: string): Promise<string> {
  const result = await storageRequest(`Authorizing recording playback for ${path}`, () => supabase.storage.from('classroom-teaching').createSignedUrl(path, 900))
  return result.signedUrl
}
export async function deleteTeachingLesson(value: TeachingLesson): Promise<void> {
  if (isTeachingLive(value)) throw new Error('Stop the live lesson before deleting its recording and examples.')
  const prefix = `${value.sectionId}/${value.id}`
  const files = await storageRequest(`Listing lesson ${value.id} recording files for deletion`, () => supabase.storage.from('classroom-teaching').list(prefix, { limit: 1000 }))
  const paths = files.map(file => { if (!/^[0-9]{6}\.webm$/.test(file.name)) throw new TypeError(`Unexpected recording filename ${file.name}; lesson deletion stopped.`); return `${prefix}/${file.name}` })
  if (paths.length > 0) {
    const removed = await storageRequest(`Deleting lesson ${value.id} recording files`, () => supabase.storage.from('classroom-teaching').remove(paths))
    if (removed.length !== paths.length) throw new Error(`Only ${removed.length} of ${paths.length} recording files were deleted for lesson ${value.id}. Refresh the library and retry before removing the lesson.`)
  }
  await request('delete_classroom_teaching', { p_id: value.id })
}
