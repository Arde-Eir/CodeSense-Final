import { supabase } from './supabase'
import type { SupabaseClient } from '@supabase/supabase-js'
import type { PostgrestError } from '@supabase/supabase-js'
import { isCampaignPhase, type MissionProgress, type Phase } from '@/types/campaign'

export const CLASSROOMS_ENABLED = import.meta.env.VITE_CLASSROOMS_ENABLED === 'true'
export const CLASSROOM_PAGE_SIZE = 20

export interface ClassroomSection {
  id: string
  name: string
  term: string
  owner_id: string
  professor_name: string
  professor_email: string | null
  archived_at: string | null
  can_manage: boolean
}
export interface ClassroomWorkspaceSection extends ClassroomSection {
  join_code: string | null
  removed_at: string | null
  enrolled: boolean
  totalxp: number
  currentlevel: number
  sandbox_runs: number
  quests_completed: number
}
export interface ClassroomWorkspace { isProfessor: boolean; section: ClassroomWorkspaceSection | null }
export interface ClassroomSummary extends ClassroomSection { created_at: string; students: number }
export interface SectionStudent {
  id: string
  playername: string
  totalxp: number
  currentlevel: number
  sandbox_runs: number
  quests_completed: number
  joined_at: string
  lastactive: string | null
  removed_at: string | null
  leaderboard_visible: boolean
  rank: number | null
}
export interface StudentAdjustment { totalxp: number; leaderboardVisible: boolean; reason: string; requestId: string }
export interface StudentAdjustmentRecord { request_id: string; previous_xp: number; totalxp: number; leaderboard_visible: boolean; reason: string; created_at: string }
export const MAX_SECTION_XP = 2_000_000_000
export interface SectionStandings { rows: SectionStudent[]; total: number; myRank: number | null }
export interface ClassroomQuestInsight { id: string; title: string; phase: Phase; started: number; completed: number; averageAttempts: number | null; averageHints: number | null }
export interface ClassroomInsightLevel { phase: Phase; total: number }
export interface ClassroomLearningInsights { students: number; total: number; filteredTotal: number; levels: ClassroomInsightLevel[]; completions: number; weeklyAnalyses: number; rows: ClassroomQuestInsight[] }
export interface SectionCompletion {
  levelled_up: boolean
  new_level: number
  xp_delta: number
  xp_gained: number
  section_totalxp: number
}
export interface SectionProgressRecord { id: string; questid: string; quest_title: string; status: string; xp_gained: number; attempts: number; first_completed_at: string | null }
export interface SectionAnalysisRecord { id: string; cognitive_complexity: number; createdat: string }
interface DatabaseRead { data: unknown; error: PostgrestError | null; status: number; count: number | null }

export async function readDatabase(operation: string, execute: () => PromiseLike<DatabaseRead>): Promise<DatabaseRead> {
  for (let attempt = 1; attempt <= 2; attempt++) {
    try {
      const result = await execute()
      if (!result.error) return result
      const failure = Object.assign(new Error(`${operation} failed (HTTP ${result.status}, ${result.error.code}): ${result.error.message}. ${result.error.details} ${result.error.hint}`), { statusCode: result.status })
      if (result.status < 500) throw failure
      console.warn('Classroom record read failed', { operation, attempt, status: result.status })
      if (attempt === 2) throw failure
    } catch (error) {
      if (error instanceof Error && 'statusCode' in error && typeof error.statusCode === 'number' && error.statusCode < 500) throw error
      console.warn('Classroom record connection failed', { operation, attempt, error })
      if (attempt === 2) throw error
    }
  }
  throw new Error(`${operation} exhausted its request attempts.`)
}

export async function readSectionStudentRecords(sectionId: string, userId: string, offset: number): Promise<{ progress: SectionProgressRecord[]; reports: SectionAnalysisRecord[]; total: number }> {
  const [quests, analyses] = await Promise.all([
    readDatabase(`Reading section ${sectionId}, student ${userId} quest records at offset ${offset}`, () => supabase.from('classroom_progress').select('id,questid,status,xp_gained,attempts,first_completed_at,quests(title)', { count: 'exact' }).eq('section_id', sectionId).eq('userid', userId).order('updatedat', { ascending: false }).order('id').range(offset, offset + 19)),
    readDatabase(`Reading section ${sectionId}, student ${userId} analyses at offset ${offset}`, () => supabase.from('classroom_reports').select('id,cognitive_complexity,createdat', { count: 'exact' }).eq('section_id', sectionId).eq('userid', userId).order('createdat', { ascending: false }).order('id').range(offset, offset + 19)),
  ])
  if (!Array.isArray(quests.data) || !Array.isArray(analyses.data)) throw new TypeError('Section records must be arrays.')
  return {
    progress: quests.data.map(value => {
      const row = record(value)
      const title = row.quests === null ? `Quest ${text(row.questid, 'questid')} (details unavailable)` : text(record(row.quests).title, 'quest title')
      return { id: requireSectionId(row.id), questid: requireSectionId(row.questid), quest_title: title, status: text(row.status, 'status'), xp_gained: integer(row.xp_gained, 'xp_gained'), attempts: integer(row.attempts, 'attempts'), first_completed_at: optionalText(row.first_completed_at, 'first_completed_at') }
    }),
    reports: analyses.data.map(value => { const row = record(value); return { id: requireSectionId(row.id), cognitive_complexity: integer(row.cognitive_complexity, 'cognitive_complexity'), createdat: text(row.createdat, 'createdat') } }),
    total: Math.max(integer(quests.count, 'quest record count'), integer(analyses.count, 'analysis record count')),
  }
}

export async function readSectionSource(sectionId: string, userId: string, reportId: string): Promise<string> {
  const result = await readDatabase(`Opening section ${sectionId}, student ${userId}, report ${reportId}`, () => supabase.from('classroom_reports').select('sourcecode').eq('section_id', sectionId).eq('userid', userId).eq('id', reportId).single())
  return text(record(result.data).sourcecode, 'sourcecode')
}

function record(value: unknown): Record<string, unknown> {
  if (!value || typeof value !== 'object' || Array.isArray(value)) throw new TypeError('Classroom service returned an invalid record.')
  return value as Record<string, unknown>
}
function text(value: unknown, field: string): string {
  if (typeof value !== 'string') throw new TypeError(`Classroom field ${field} must be text.`)
  return value
}
function optionalText(value: unknown, field: string): string | null { return value === null ? null : text(value, field) }
function integer(value: unknown, field: string): number {
  if (typeof value !== 'number' || !Number.isSafeInteger(value) || value < 0) throw new TypeError(`Classroom field ${field} must be a nonnegative integer.`)
  return value
}
function boolean(value: unknown, field: string): boolean {
  if (typeof value !== 'boolean') throw new TypeError(`Classroom field ${field} must be boolean.`)
  return value
}
export function requireSectionId(value: unknown): string {
  const id = text(value, 'id')
  if (!/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(id)) throw new TypeError('Classroom ID must be a UUID.')
  return id
}
function section(value: unknown): ClassroomSection {
  const row = record(value)
  if (typeof row.professor_name !== 'string' || !(row.professor_email === null || typeof row.professor_email === 'string')) throw new TypeError('Classroom professor details are not installed. Apply backend/database/classroom_identity.sql in Supabase, then refresh.')
  return { id: requireSectionId(row.id), name: text(row.name, 'name'), term: text(row.term, 'term'), owner_id: requireSectionId(row.owner_id), professor_name: row.professor_name, professor_email: row.professor_email, archived_at: optionalText(row.archived_at, 'archived_at'), can_manage: boolean(row.can_manage, 'can_manage') }
}

/** Optimistic or idempotent database operations may retry transient service failures. */
export async function request(operation: string, parameters: Record<string, string | number | boolean | string[] | null>): Promise<unknown> {
  for (let attempt = 1; attempt <= 2; attempt++) {
    try {
      const response = await supabase.rpc(operation, parameters)
      if (!response.error) return response.data
      const failure = Object.assign(new Error(`${operation} failed (HTTP ${response.status}, ${response.error.code}): ${response.error.message}. ${response.error.details} ${response.error.hint}`.trim()), { statusCode: response.status, code: response.error.code })
      if (response.status < 500) throw failure
      console.warn('Classroom service request failed', { operation, attempt, status: response.status, code: response.error.code })
      if (attempt === 2) throw failure
    } catch (error) {
      if (error instanceof Error && 'statusCode' in error && typeof error.statusCode === 'number' && error.statusCode < 500) throw error
      console.warn('Classroom connection failed', { operation, attempt, error })
      if (attempt === 2) throw error
    }
  }
  throw new Error(`${operation} exhausted its request attempts.`)
}

export async function readClassroomWorkspace(sectionId: string | null): Promise<ClassroomWorkspace> {
  const result = record(await request('classroom_workspace', { p_section_id: sectionId }))
  const raw = result.section === null ? null : record(result.section)
  return {
    isProfessor: boolean(result.isProfessor, 'isProfessor'),
    section: raw === null ? null : { ...section(raw), join_code: optionalText(raw.join_code, 'join_code'), removed_at: optionalText(raw.removed_at, 'removed_at'), enrolled: boolean(raw.enrolled, 'enrolled'), totalxp: integer(raw.totalxp, 'totalxp'), currentlevel: integer(raw.currentlevel, 'currentlevel'), sandbox_runs: integer(raw.sandbox_runs, 'sandbox_runs'), quests_completed: integer(raw.quests_completed, 'quests_completed') },
  }
}
export async function listClassrooms(offset: number): Promise<{ rows: ClassroomSummary[]; total: number }> {
  const result = record(await request('list_classroom_sections', { p_offset: offset }))
  if (!Array.isArray(result.rows)) throw new TypeError('Classroom list is not an array.')
  return { total: integer(result.total, 'total'), rows: result.rows.map(value => { const raw = record(value); return { ...section(raw), created_at: text(raw.created_at, 'created_at'), students: integer(raw.students, 'students') } }) }
}
export async function readClassroomLearningInsights(sectionId: string, offset: number, phase: Phase | null): Promise<ClassroomLearningInsights> {
  const result = record(await request('classroom_learning_insights', { p_section_id: sectionId, p_offset: offset, p_phase: phase }))
  if (!Array.isArray(result.rows)) throw new TypeError('Classroom learning insights must contain quest rows.')
  if (!Array.isArray(result.levels)) throw new TypeError('Classroom level navigation is not installed. Reapply backend/database/classroom_learning_insights.sql, then refresh.')
  const parsePhase = (value: unknown): Phase => {
    const phase = text(value, 'phase')
    if (!isCampaignPhase(phase)) throw new TypeError(`Classroom insight phase ${phase} is not a valid Campaign level.`)
    return phase
  }
  const average = (value: unknown, field: string): number | null => {
    if (value === null) return null
    if (typeof value !== 'number' || !Number.isFinite(value) || value < 0) throw new TypeError(`Classroom insight ${field} must be a nonnegative number or null.`)
    return value
  }
  return {
    students: integer(result.students, 'students'), total: integer(result.total, 'total'), filteredTotal: integer(result.filtered_total, 'filtered_total'), levels: result.levels.map(value => { const row = record(value); return { phase: parsePhase(row.phase), total: integer(row.total, 'level total') } }), completions: integer(result.completions, 'completions'), weeklyAnalyses: integer(result.weekly_analyses, 'weekly_analyses'),
    rows: result.rows.map(value => { const row = record(value); return { id: requireSectionId(row.id), title: text(row.title, 'title'), phase: parsePhase(row.phase), started: integer(row.started, 'started'), completed: integer(row.completed, 'completed'), averageAttempts: average(row.average_attempts, 'average_attempts'), averageHints: average(row.average_hints, 'average_hints') } }),
  }
}
export async function readSectionStandings(sectionId: string, offset: number, search: string): Promise<SectionStandings> {
  const result = record(await request('classroom_standings', { p_section_id: sectionId, p_offset: offset, p_search: search }))
  if (!Array.isArray(result.rows)) throw new TypeError('Classroom standings are not an array.')
  return {
    total: integer(result.total, 'total'), myRank: result.myRank === null ? null : integer(result.myRank, 'myRank'),
    rows: result.rows.map(value => {
      const row = record(value)
      if (typeof row.leaderboard_visible !== 'boolean') throw new Error('Classroom student controls are not installed. Apply backend/database/classroom_student_controls.sql in Supabase, then refresh standings.')
      return { id: requireSectionId(row.id), playername: text(row.playername, 'playername'), totalxp: integer(row.totalxp, 'totalxp'), currentlevel: integer(row.currentlevel, 'currentlevel'), sandbox_runs: integer(row.sandbox_runs, 'sandbox_runs'), quests_completed: integer(row.quests_completed, 'quests_completed'), joined_at: text(row.joined_at, 'joined_at'), lastactive: optionalText(row.lastactive, 'lastactive'), removed_at: optionalText(row.removed_at, 'removed_at'), leaderboard_visible: boolean(row.leaderboard_visible, 'leaderboard_visible'), rank: row.rank === null ? null : integer(row.rank, 'rank') }
    }),
  }
}
export async function createClassroom(name: string, term: string): Promise<string> {
  return requireSectionId(await request('create_classroom_section', { p_name: name, p_term: term, p_request_id: crypto.randomUUID() }))
}
export async function joinClassroom(code: string): Promise<string> { return requireSectionId(await request('join_classroom_section', { p_code: code.trim() })) }
export async function archiveClassroom(sectionId: string): Promise<void> { await request('archive_classroom_section', { p_section_id: sectionId }) }
export async function deleteClassroom(sectionId: string, expectedName: string): Promise<void> {
  try {
    await request('delete_classroom_section', { p_section_id: sectionId, p_expected_name: expectedName, p_request_id: crypto.randomUUID() })
  } catch (error) {
    if (error instanceof Error && 'code' in error && error.code === 'PGRST202') {
      throw new Error(`Section deletion is not installed (PGRST202). Ask your system maintainer to apply backend/database/classroom_section_actions.sql in Supabase, then retry. ${error.message}`, { cause: error })
    }
    throw error
  }
}
export async function removeClassroomStudent(sectionId: string, userId: string): Promise<void> { await request('remove_classroom_student', { p_section_id: sectionId, p_userid: userId }) }
/** Set section points atomically against the displayed record; retries retain the same request ID. */
export async function adjustClassroomStudent(sectionId: string, student: SectionStudent, adjustment: StudentAdjustment): Promise<void> {
  if (!Number.isSafeInteger(adjustment.totalxp) || adjustment.totalxp < 0 || adjustment.totalxp > MAX_SECTION_XP) throw new RangeError(`Section XP must be a whole number from 0 to ${MAX_SECTION_XP}.`)
  if (adjustment.reason.trim().length < 5 || adjustment.reason.trim().length > 500) throw new RangeError('Enter a reason of 5–500 characters for this adjustment.')
  await request('adjust_classroom_student', { p_section_id: requireSectionId(sectionId), p_userid: student.id, p_totalxp: adjustment.totalxp, p_leaderboard_visible: adjustment.leaderboardVisible, p_expected_xp: student.totalxp, p_expected_visible: student.leaderboard_visible, p_reason: adjustment.reason.trim(), p_request_id: requireSectionId(adjustment.requestId) })
}
export async function readStudentAdjustments(sectionId: string, userId: string): Promise<StudentAdjustmentRecord[]> {
  const response = await readDatabase(`Reading section ${sectionId}, student ${userId} adjustments`, () => supabase.from('classroom_student_adjustments').select('request_id,previous_xp,totalxp,leaderboard_visible,reason,created_at').eq('section_id', requireSectionId(sectionId)).eq('userid', requireSectionId(userId)).order('created_at', { ascending: false }).order('request_id').limit(20))
  if (!Array.isArray(response.data)) throw new TypeError('Student adjustment history must be an array.')
  return response.data.map(value => { const row = record(value); return { request_id: requireSectionId(row.request_id), previous_xp: integer(row.previous_xp, 'previous_xp'), totalxp: integer(row.totalxp, 'totalxp'), leaderboard_visible: boolean(row.leaderboard_visible, 'leaderboard_visible'), reason: text(row.reason, 'reason'), created_at: text(row.created_at, 'created_at') } })
}
export async function grantClassroomProfessor(playerName: string): Promise<void> { await request('grant_classroom_professor', { p_playername: playerName }) }
export async function revokeClassroomProfessor(playerName: string): Promise<void> { await request('revoke_classroom_professor', { p_playername: playerName }) }
export async function enableClassroomProfessor(): Promise<void> { await request('enable_classroom_professor', {}) }
export async function disableClassroomProfessor(): Promise<void> { await request('disable_classroom_professor', {}) }
export async function resetSectionQuest(sectionId: string, questId: string): Promise<void> { await request('classroom_reset_quest', { p_section_id: sectionId, p_questid: questId }) }
export async function completeSectionQuest(sectionId: string, questId: string, activities: string[], hints: number, duration: number | null): Promise<SectionCompletion> {
  const row = record(await request('classroom_complete_quest', { p_section_id: sectionId, p_questid: questId, p_completed_activities: activities, p_hintsused: hints, p_completion_time_seconds: duration }))
  return { levelled_up: boolean(row.levelled_up, 'levelled_up'), new_level: integer(row.new_level, 'new_level'), xp_delta: integer(row.xp_delta, 'xp_delta'), xp_gained: integer(row.xp_gained, 'xp_gained'), section_totalxp: integer(row.section_totalxp, 'section_totalxp') }
}

type ProgressRow = { [Field in keyof MissionProgress]: MissionProgress[Field] } & { section_id: string; completion_time_seconds: number | null }
type ReportRow = { id: string; section_id: string; userid: string; type: string; sourcecode: string; mode_context: 'sandbox' | 'campaign'; cognitive_complexity: number; createdat: string }
type ProfileRow = { id: string; section_id: string; totalxp: number; currentlevel: number; sandbox_runs: number; quests_completed: number }
type LearningTable<Row> = { Row: Row; Insert: never; Update: never; Relationships: [] }
type LearningDatabase = { public: {
  Tables: { mission_progress: LearningTable<ProgressRow>; classroom_progress: LearningTable<ProgressRow>; reports: LearningTable<ReportRow>; classroom_reports: LearningTable<ReportRow>; users: LearningTable<ProfileRow>; classroom_student_profiles: LearningTable<ProfileRow> }
  Views: Record<never, never>; Functions: Record<never, never>
} }
const learningClient = supabase as SupabaseClient<LearningDatabase>

/** Literal projections preserve the SDK's selected-column return types. */
export function learningProgressQuery<Columns extends string>(sectionId: string | null, columns: Columns) {
  const query = learningClient.from(sectionId === null ? 'mission_progress' : 'classroom_progress').select(columns)
  return sectionId === null ? query : query.eq('section_id', sectionId)
}
export function learningReportsQuery<Columns extends string>(sectionId: string | null, columns: Columns) {
  const query = learningClient.from(sectionId === null ? 'reports' : 'classroom_reports').select(columns)
  return sectionId === null ? query : query.eq('section_id', sectionId)
}
export function learningProfileQuery<Columns extends string>(sectionId: string | null, columns: Columns) {
  const query = learningClient.from(sectionId === null ? 'users' : 'classroom_student_profiles').select(columns)
  return sectionId === null ? query : query.eq('section_id', sectionId)
}

export async function logSectionAnalysis(sectionId: string, requestId: string, source: string, complexity: number, symbols: object): Promise<void> {
  const parameters = { p_section_id: sectionId, p_request_id: requestId, p_source: source, p_complexity: complexity, p_symbols: symbols }
  for (let attempt = 1; attempt <= 2; attempt++) {
    try {
      const result = await supabase.rpc('classroom_log_analysis', parameters)
      if (!result.error) return
      const error = Object.assign(new Error(`Saving section analysis section=${sectionId}, request=${requestId} failed (HTTP ${result.status}, ${result.error.code}): ${result.error.message}`), { statusCode: result.status })
      if (result.status < 500) throw error
      console.warn('Section analysis save failed', { sectionId, requestId, attempt, status: result.status })
      if (attempt === 2) throw error
    } catch (error) {
      if (error instanceof Error && 'statusCode' in error && typeof error.statusCode === 'number' && error.statusCode < 500) throw error
      console.warn('Section analysis connection failed', { sectionId, requestId, attempt, error })
      if (attempt === 2) throw error
    }
  }
}
