import { supabase } from './supabase'

const API_BASE_URL = (import.meta.env.VITE_API_BASE_URL ?? import.meta.env.VITE_API_URL ?? '').trim().replace(/\/+$/, '')
export interface RecoveryRequest {
  id: string; user_id: string; playername: string; email: string
  status: 'pending' | 'approved' | 'rejected'; created_at: string
  reviewer_id: string | null; review_note: string | null; reviewed_at: string | null
}
export interface RecoveryRequestList { rows: RecoveryRequest[]; total: number }
export interface AdminNotificationCounts { password_recovery: number; admin_access: number }
interface RecoveryResponse { requestId?: string; link?: string; error?: string }
interface RecoverySubmission { requestId: string; playerName: string; email: string }
interface RecoveryReview { requestId: string; note: string; identityVerified: boolean }

async function postRecovery(path: string, body: RecoverySubmission | RecoveryReview, authorization: string): Promise<RecoveryResponse> {
  if (import.meta.env.PROD && !API_BASE_URL) throw new Error('Account recovery requires VITE_API_BASE_URL in the production build.')
  for (let attempt = 1; attempt <= 2; attempt++) {
    try {
      const response = await fetch(`${API_BASE_URL}${path}`, {
        method: 'POST', headers: { 'Content-Type': 'application/json', ...(authorization ? { Authorization: authorization } : {}) },
        body: JSON.stringify(body), signal: AbortSignal.timeout(60_000), cache: 'no-store',
      })
      const result: RecoveryResponse | null = await response.json()
      if (!response.ok) throw Object.assign(new Error(typeof result?.error === 'string' ? result.error : `Account recovery failed (HTTP ${response.status}). Refresh the request status before retrying.`), { statusCode: response.status })
      if (!result || typeof result !== 'object') throw new TypeError('Account recovery returned an invalid response.')
      return result
    } catch (error) {
      console.warn('Recovery request failed', { path, attempt, errorType: error instanceof Error ? error.name : typeof error })
      if ((error instanceof Error && 'statusCode' in error && typeof error.statusCode === 'number' && error.statusCode < 500) || attempt === 2) throw error
    }
  }
  throw new Error('Account recovery exhausted its request attempts. Contact an administrator.')
}

export async function requestAdminPasswordRecovery(requestId: string, playerName: string, email: string): Promise<void> {
  const result = await postRecovery('/api/auth/recovery-request', { requestId, playerName: playerName.trim(), email: email.trim() }, '')
  if (result.requestId !== requestId) throw new TypeError('Your recovery request was not acknowledged. Contact an administrator before resubmitting.')
}

async function administratorAuthorization(): Promise<string> {
  const session = await supabase.auth.getSession()
  if (session.error || !session.data.session) throw new Error('Sign in as an administrator before reviewing recovery requests.')
  return `Bearer ${session.data.session.access_token}`
}

export async function issueAdminRecoveryLink(requestId: string, note: string, identityVerified: boolean): Promise<string> {
  if (!identityVerified) throw new Error('Verify the account owner before generating a recovery link.')
  const result = await postRecovery('/api/admin/password-recovery/issue-link', { requestId, note, identityVerified }, await administratorAuthorization())
  if (typeof result.link !== 'string' || !URL.canParse(result.link)) throw new TypeError('No valid reset link was returned. Refresh the board before generating another.')
  const link = new URL(result.link)
  if (link.pathname !== '/reset-password' || !new URLSearchParams(link.hash.slice(1)).has('token_hash')) throw new TypeError('The service returned an invalid password-reset destination.')
  return result.link
}

export async function rejectAdminPasswordRecovery(requestId: string, note: string): Promise<void> {
  const result = await postRecovery('/api/admin/password-recovery/reject', { requestId, note, identityVerified: false }, await administratorAuthorization())
  if (result.requestId !== requestId) throw new TypeError('Recovery rejection was not confirmed. Refresh the board.')
}

async function recoveryRpc(operation: 'list_password_recovery_requests' | 'admin_notification_counts', parameters: { p_offset: number } | Record<string, never>): Promise<RecoveryRequestList | AdminNotificationCounts> {
  for (let attempt = 1; attempt <= 2; attempt++) {
    const result = await supabase.rpc(operation, parameters)
    if (!result.error) return result.data as RecoveryRequestList | AdminNotificationCounts
    const setup = ['PGRST202', '42P01', '42883'].includes(result.error.code) ? ' Apply backend/database/password_recovery_requests.sql after admin_access_requests.sql.' : ''
    const failure = new Error(`Admin notifications failed (HTTP ${result.status}, ${result.error.code}): ${result.error.message}.${setup}`)
    console.warn('Admin notification request failed', { operation, attempt, status: result.status, code: result.error.code })
    if ((result.status > 0 && result.status < 500) || attempt === 2) throw failure
  }
  throw new Error('The administrator notification service exhausted its attempts.')
}

export async function getAdminNotificationCounts(): Promise<AdminNotificationCounts> {
  const result = await recoveryRpc('admin_notification_counts', {}) as AdminNotificationCounts
  if (!result || !Number.isSafeInteger(result.password_recovery) || result.password_recovery < 0 || !Number.isSafeInteger(result.admin_access) || result.admin_access < 0) throw new TypeError('Admin notification counts are invalid.')
  return { password_recovery: result.password_recovery, admin_access: result.admin_access }
}

export async function listPasswordRecoveryRequests(offset: number): Promise<RecoveryRequestList> {
  const result = await recoveryRpc('list_password_recovery_requests', { p_offset: offset }) as RecoveryRequestList
  if (!result || !Array.isArray(result.rows) || !Number.isSafeInteger(result.total) || result.total < 0) throw new TypeError('The recovery request list is invalid.')
  const rows = result.rows.map(row => {
    if (!row || typeof row !== 'object' || ![row.id, row.user_id].every(id => typeof id === 'string' && /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(id)) ||
        typeof row.playername !== 'string' || typeof row.email !== 'string' || !['pending', 'approved', 'rejected'].includes(row.status) ||
        typeof row.created_at !== 'string' || !Number.isFinite(Date.parse(row.created_at)) ||
        (row.review_note !== null && typeof row.review_note !== 'string') || (row.reviewer_id !== null && typeof row.reviewer_id !== 'string') ||
        (row.reviewed_at !== null && (typeof row.reviewed_at !== 'string' || !Number.isFinite(Date.parse(row.reviewed_at))))) throw new TypeError('A recovery request record is invalid.')
    return { id: row.id, user_id: row.user_id, playername: row.playername, email: row.email, status: row.status, created_at: row.created_at, review_note: row.review_note, reviewer_id: row.reviewer_id, reviewed_at: row.reviewed_at }
  })
  return { rows, total: result.total }
}
