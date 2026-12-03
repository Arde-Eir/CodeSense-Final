import { useEffect, useState, type ReactElement } from 'react'
import { getAdminNotificationCounts, type AdminNotificationCounts } from '@/services/adminPasswordRecovery'

export function AdminNotificationNotice({ revision, onOpen }: { revision: number; onOpen: () => void }): ReactElement {
  const [counts, setCounts] = useState<AdminNotificationCounts | null>(null)
  const [error, setError] = useState<string | null>(null)
  useEffect(() => {
    let cancelled = false
    async function refresh(): Promise<void> {
      try { const result = await getAdminNotificationCounts(); if (!cancelled) { setCounts(result); setError(null) } }
      catch (caught) { if (!cancelled) setError(caught instanceof Error ? caught.message : String(caught)) }
    }
    void refresh()
    const timer = window.setInterval(() => { void refresh() }, 60_000)
    const onFocus = (): void => { void refresh() }
    window.addEventListener('focus', onFocus)
    return () => { cancelled = true; window.clearInterval(timer); window.removeEventListener('focus', onFocus) }
  }, [revision])
  return <div className="mb-3" data-testid="admin-notification-notice">
    <button type="button" className="btn" data-testid="admin-open-notifications" onClick={onOpen}>Admin Notifications{counts && ` · ${counts.password_recovery + counts.admin_access} pending (${counts.password_recovery} password recovery, ${counts.admin_access} admin access)`}</button>
    {error && <p role="alert">{error}</p>}
  </div>
}
