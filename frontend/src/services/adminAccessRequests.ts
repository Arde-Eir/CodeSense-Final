import { supabase } from './supabase'

export interface AdminAccessRequest {
  id: string
  applicant_id: string
  applicant_name: string
  reason: string
  status: 'pending' | 'approved' | 'rejected'
  created_at: string
  reviewer_id: string | null
  review_note: string | null
  reviewed_at: string | null
}
export interface AdminAccessRequestList { rows: AdminAccessRequest[]; total: number }
type AccessOperation = 'request_admin_access' | 'approve_admin_access_request' | 'reject_admin_access_request' | 'list_admin_access_requests' | 'list_my_admin_access_requests'
type AccessParameters = { p_request_id: string; p_reason: string } | { p_request_id: string; p_note: string } | { p_offset: number }
type AccessResult = AdminAccessRequestList | string | null

function requireRequestId(value: string): string {
  if (typeof value !== 'string' || !/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(value)) throw new TypeError('Administrator-access request IDs must be UUIDs.')
  return value
}

function readRequest(value: AdminAccessRequest): AdminAccessRequest {
  if (!value || typeof value !== 'object' || typeof value.applicant_name !== 'string' || typeof value.reason !== 'string' ||
      !['pending', 'approved', 'rejected'].includes(value.status) || typeof value.created_at !== 'string' || !Number.isFinite(Date.parse(value.created_at)) ||
      (value.review_note !== null && typeof value.review_note !== 'string') ||
      (value.reviewed_at !== null && (typeof value.reviewed_at !== 'string' || !Number.isFinite(Date.parse(value.reviewed_at))))) {
    throw new TypeError('The administrator-access service returned an invalid request record. Refresh and contact the system maintainer if it persists.')
  }
  if (value.reviewer_id !== null) requireRequestId(value.reviewer_id)
  if ((value.status === 'pending' && (value.reviewer_id !== null || value.review_note !== null || value.reviewed_at !== null)) ||
      (value.status !== 'pending' && (value.reviewer_id === null || value.review_note === null || value.reviewed_at === null))) {
    throw new TypeError('The administrator-access request has inconsistent review details. Contact the system maintainer.')
  }
  return {
    id: requireRequestId(value.id), applicant_id: requireRequestId(value.applicant_id), applicant_name: value.applicant_name,
    reason: value.reason, status: value.status, created_at: value.created_at,
    reviewer_id: value.reviewer_id, review_note: value.review_note, reviewed_at: value.reviewed_at,
  }
}

/** Request IDs and final decisions make transient-failure retries idempotent. */
async function accessRequest(operation: AccessOperation, parameters: AccessParameters): Promise<AccessResult> {
  for (let attempt = 1; attempt <= 2; attempt++) {
    try {
      const result = await supabase.rpc(operation, parameters)
      if (!result.error) return result.data as AccessResult
      const setup = ['PGRST202', '42P01', '42883'].includes(result.error.code)
        ? ' Apply backend/database/admin_access_requests.sql in Supabase before using access requests.' : ''
      throw Object.assign(new Error(`${operation} failed (HTTP ${result.status}, ${result.error.code}): ${result.error.message}. ${result.error.details} ${result.error.hint}${setup}`.trim()), { statusCode: result.status })
    } catch (error) {
      if (error instanceof Error && 'statusCode' in error && typeof error.statusCode === 'number' && error.statusCode > 0 && error.statusCode < 500) throw error
      console.warn('Administrator-access request failed', { operation, attempt, errorType: error instanceof Error ? error.name : typeof error })
      if (attempt === 2) throw error
    }
  }
  throw new Error('The administrator-access service exhausted its request attempts. Refresh the request status before submitting again.')
}

function readRequestList(result: AccessResult): AdminAccessRequestList {
  if (!result || typeof result !== 'object' || !Array.isArray(result.rows) || !Number.isSafeInteger(result.total) || result.total < 0) throw new TypeError('The administrator-access service returned an invalid request list.')
  return { rows: result.rows.map(readRequest), total: result.total }
}

function requireRequestOffset(offset: number): number {
  if (!Number.isSafeInteger(offset) || offset < 0 || offset > 100000) throw new RangeError('Request offset must be between 0 and 100000.')
  return offset
}

export async function listAdminAccessRequests(offset: number): Promise<AdminAccessRequestList> {
  return readRequestList(await accessRequest('list_admin_access_requests', { p_offset: requireRequestOffset(offset) }))
}

export async function listMyAdminAccessRequests(offset: number): Promise<AdminAccessRequestList> {
  return readRequestList(await accessRequest('list_my_admin_access_requests', { p_offset: requireRequestOffset(offset) }))
}

export async function requestAdminAccess(requestId: string, reason: string): Promise<void> {
  if (reason.trim().length < 20 || reason.trim().length > 1000) throw new RangeError('Explain why you need administrator access in 20–1000 characters.')
  const id = requireRequestId(requestId)
  const result = await accessRequest('request_admin_access', { p_request_id: id, p_reason: reason.trim() })
  if (result !== id) throw new TypeError('The service did not confirm your administrator-access request. Refresh its status before trying again.')
}

function requireReviewNote(note: string): string {
  if (note.trim().length < 5 || note.trim().length > 500) throw new RangeError('Enter a review note of 5–500 characters.')
  return note.trim()
}

export async function approveAdminAccessRequest(requestId: string, note: string): Promise<void> {
  const id = requireRequestId(requestId)
  const result = await accessRequest('approve_admin_access_request', { p_request_id: id, p_note: requireReviewNote(note) })
  if (result !== id) throw new TypeError('Approval was not confirmed. Refresh the request list before trying again.')
}

export async function rejectAdminAccessRequest(requestId: string, note: string): Promise<void> {
  const id = requireRequestId(requestId)
  const result = await accessRequest('reject_admin_access_request', { p_request_id: id, p_note: requireReviewNote(note) })
  if (result !== id) throw new TypeError('Rejection was not confirmed. Refresh the request list before trying again.')
}
