import { useContext, useId, type ReactElement } from 'react'
import { useInRouterContext, useLocation } from 'react-router-dom'
import type { SupabaseQuotaNotice } from '@/services/supabaseQuotaNotices'
import { useResourceUsageAccess } from './useResourceUsageAccess'
import { ClassroomContext } from './ClassroomState'
import './SupabaseQuotaWarning.css'

export function SupabaseQuotaWarning({ id, notice }: { id: string; notice: SupabaseQuotaNotice }): ReactElement | null {
  const canViewUsage = useResourceUsageAccess()
  const hasRouter = useInRouterContext()
  if (!canViewUsage || !hasRouter) return null
  return <StaffQuotaWarning id={id} notice={notice} />
}

function StaffQuotaWarning({ id, notice }: { id: string; notice: SupabaseQuotaNotice }): ReactElement | null {
  const detailsId = useId()
  const { pathname } = useLocation()
  const classroom = useContext(ClassroomContext)
  const adminPage = pathname === '/admin' || pathname.startsWith('/admin/')
  const managedClassroomPage = classroom?.section?.can_manage === true && pathname !== '/sandbox/preview'
    && /^\/(home|sandbox|campaign|lesson|leaderboard|progress|classrooms|classroom)(\/|$)/.test(pathname)
  if (!adminPage && !managedClassroomPage) return null
  return <span className="supabase-quota-warning">
    <button type="button" className="supabase-quota-trigger" data-testid={id} popoverTarget={detailsId} aria-label={`${notice.title}: Supabase free tier limits`}>
      <span aria-hidden="true">⚠</span> Free tier
    </button>
    <span id={detailsId} popover="auto" role="note" className="supabase-quota-popover" data-testid={`${id}-details`}>
      <strong>{notice.title}</strong>
      <span>{notice.description}</span>
      <span className="supabase-quota-allowance">{notice.allowance}</span>
      <span>{notice.guidance}</span>
      <small>Plan allowances are shared. Check actual usage in Supabase; these are not live remaining balances.</small>
      <span className="supabase-quota-actions"><a href={notice.source} target="_blank" rel="noopener noreferrer">Official limits ↗</a><button type="button" popoverTarget={detailsId} popoverTargetAction="hide" data-testid={`${id}-close`}>Close</button></span>
    </span>
  </span>
}
