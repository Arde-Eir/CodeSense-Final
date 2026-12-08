import { SupabaseQuotaWarning } from '@/components/SupabaseQuotaWarning'
import { classroomQuota } from '@/services/supabaseQuotaNotices'
import { useEffect, useState, type ReactElement } from 'react'
import { Link } from 'react-router-dom'
import { useAuth } from '@/components/AuthContext'
import { useClassroom } from '@/components/ClassroomState'
import { ClassroomProfessor } from '@/components/ClassroomProfessor'
import { ClassroomTeachingControls } from '@/components/ClassroomTeachingControls'
import { ProfessorModeToggle } from '@/components/ProfessorModeToggle'
import { archiveClassroom, createClassroom, deleteClassroom, grantClassroomProfessor, joinClassroom, listClassrooms, revokeClassroomProfessor, type ClassroomSummary } from '@/services/classrooms'
import { DeleteSectionDialog } from './DeleteSectionDialog'
import { SectionStandings } from './SectionStandings'
import { SectionStudentRecords } from './SectionStudentRecords'

export default function ClassroomsPage(): ReactElement {
  const { isAdmin, user } = useAuth()
  const { enabled, isProfessor, section, selectSection, clearSection, refreshSection } = useClassroom()
  const [rows, setRows] = useState<ClassroomSummary[]>([])
  const [total, setTotal] = useState(0)
  const [page, setPage] = useState(0)
  const [refresh, setRefresh] = useState(0)
  const [name, setName] = useState('')
  const [term, setTerm] = useState('')
  const [code, setCode] = useState('')
  const [professor, setProfessor] = useState('')
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [message, setMessage] = useState<string | null>(null)
  const [ownRecords, setOwnRecords] = useState(false)
  const [deleteTarget, setDeleteTarget] = useState<ClassroomSummary | null>(null)

  useEffect(() => {
    if (!enabled) return
    let cancelled = false
    setBusy(true)
    void listClassrooms(page * 20).then(result => { if (!cancelled) { setRows(result.rows); setTotal(result.total) } })
      .catch(caught => { if (!cancelled) setError(caught instanceof Error ? caught.message : String(caught)) })
      .finally(() => { if (!cancelled) setBusy(false) })
    return () => { cancelled = true }
  }, [enabled, isProfessor, page, refresh])

  async function perform(operation: () => Promise<void>): Promise<void> {
    setBusy(true); setError(null); setMessage(null)
    try { await operation(); setRefresh(value => value + 1) }
    catch (caught) { setError(caught instanceof Error ? caught.message : String(caught)) }
    finally { setBusy(false) }
  }

  async function removeSection(target: ClassroomSummary, confirmation: string): Promise<void> {
    setBusy(true); setError(null); setMessage(null)
    try {
      await deleteClassroom(target.id, confirmation)
      if (section?.id === target.id) clearSection()
      setDeleteTarget(null)
      setRows(previous => previous.filter(row => row.id !== target.id))
      setPage(0); setRefresh(value => value + 1)
      setMessage(`Deleted ${target.name} and its section records.`)
    } finally { setBusy(false) }
  }

  if (!enabled) return <main className="classroom-page"><h1>Classrooms are not enabled</h1><p>The deployment requires the classroom database setup before section workspaces can be enabled.</p><Link to="/home">Home</Link></main>
  return <main className="classroom-page" data-testid="classrooms-page"><div className="classroom-content">
    <Link to="/home">← Home</Link><h1>Sections &amp; student records <SupabaseQuotaWarning id="classrooms-quota" notice={classroomQuota} /></h1>
    <p>Each section has its own enrollment, campaign progress, XP, analyses and leaderboard. Preserved sections are archived: their records remain available, and they cannot accept new work.</p>
    <ProfessorModeToggle />
    {error && <p role="alert" className="classroom-error">{error}</p>}{message && <p role="status">{message}</p>}
    <div className="classroom-grid">
      <form className="classroom-card" onSubmit={event => { event.preventDefault(); void perform(async () => { const id = await joinClassroom(code); await selectSection(id) }) }}>
        <h2>Join a section</h2><label htmlFor="classroom-invite">Professor's invitation code</label><input id="classroom-invite" data-testid="classroom-invite" required minLength={6} maxLength={32} pattern="([A-Za-z0-9]{6}|[A-Fa-f0-9]{32})" placeholder="e.g. K7M2P9" autoCapitalize="characters" spellCheck={false} value={code} onChange={event => setCode(event.target.value)} />
        <button type="submit" data-testid="classroom-join" disabled={busy}>Join section</button>
      </form>
      {isProfessor && <form className="classroom-card" onSubmit={event => { event.preventDefault(); void perform(async () => { const id = await createClassroom(name, term); await selectSection(id) }) }}>
        <h2>Create a new section</h2><label htmlFor="classroom-name">Block / section name</label><input id="classroom-name" data-testid="classroom-name" required maxLength={120} placeholder="BSIT 1-A" value={name} onChange={event => setName(event.target.value)} />
        <label htmlFor="classroom-term">Academic year / semester</label><input id="classroom-term" data-testid="classroom-term" required maxLength={120} placeholder="2026–2027 · First semester" value={term} onChange={event => setTerm(event.target.value)} />
        <button type="submit" data-testid="classroom-create" disabled={busy}>Create fresh section</button>
      </form>}
      {isAdmin && <div className="classroom-card"><h2>Professor access</h2><p>Professor access allows section management without global administrator privileges.</p>
        <label htmlFor="classroom-professor">Existing account player name</label><input id="classroom-professor" data-testid="classroom-professor" maxLength={120} value={professor} onChange={event => setProfessor(event.target.value)} />
        <button type="button" data-testid="classroom-grant-professor" disabled={busy || !professor.trim()} onClick={() => void perform(async () => { await grantClassroomProfessor(professor.trim()); await refreshSection(); setMessage('Professor access granted.') })}>Grant professor access</button>
        <button type="button" data-testid="classroom-revoke-professor" disabled={busy || !professor.trim()} onClick={() => void perform(async () => { await revokeClassroomProfessor(professor.trim()); await refreshSection(); setMessage('Professor access revoked.') })}>Revoke professor access</button>
      </div>}
    </div>
    <section className="classroom-card"><div className="classroom-toolbar"><h2>Your sections</h2><button type="button" data-testid="classroom-refresh" disabled={busy} onClick={() => setRefresh(value => value + 1)}>Refresh sections</button></div>
      <div className="classroom-grid">{rows.map(row => <article key={row.id} className="classroom-card"><h3>{row.name}</h3><p>{row.term} · {row.students} students · {row.archived_at ? 'Preserved (read-only)' : 'Open'}</p>
        <ClassroomProfessor section={row} />
        <button type="button" data-testid={`classroom-select-${row.id}`} disabled={busy} onClick={() => void perform(async () => { await selectSection(row.id) })}>Open section</button>
        {row.can_manage && <>
          <button type="button" data-testid={`classroom-preserve-${row.id}`} disabled={busy || row.archived_at !== null} onClick={() => {
            if (window.confirm(`Preserve ${row.name}? Its student records and standings will remain available. New enrollment and activity saves will stop.`)) void perform(async () => {
              await archiveClassroom(row.id)
              if (section?.id === row.id) await refreshSection()
              setMessage(`${row.name} is preserved. Its records are available for review.`)
            })
          }}>{row.archived_at ? 'Preserved' : 'Preserve'}</button>
          <button type="button" data-testid={`classroom-delete-${row.id}`} className="classroom-delete-action" disabled={busy} onClick={() => setDeleteTarget(row)}>Delete</button>
        </>}
      </article>)}</div>
      {!busy && rows.length === 0 && <p>No sections yet. Join using an invitation code{isProfessor ? ' or create a section' : ''}.</p>}
      <div className="classroom-pagination">
        <button type="button" data-testid="classroom-previous" disabled={busy || page === 0} onClick={() => setPage(value => value - 1)}>Previous sections</button><span>Page {page + 1}</span>
        <button type="button" data-testid="classroom-next" disabled={busy || (page + 1) * 20 >= total} onClick={() => setPage(value => value + 1)}>Next sections</button>
      </div>
    </section>
    {section && <div className="classroom-card" style={{ marginTop: 20 }}>
      <ClassroomTeachingControls />
      {section.enrolled && <button type="button" data-testid="classroom-own-records" onClick={() => setOwnRecords(value => !value)}>My saved section records</button>}
      {ownRecords && section.enrolled && user && <SectionStudentRecords sectionId={section.id} studentId={user.id} studentName={user.playerName} onClose={() => setOwnRecords(false)} />}
      {section.can_manage && !section.archived_at && <div className="classroom-invitation"><div><span className="classroom-eyebrow">Section invitation</span><p>Share this code with your students to join this classroom.</p></div><code data-testid="classroom-join-code">{section.join_code?.toUpperCase()}</code></div>}
      <SectionStandings key={section.id} />
    </div>}
    {deleteTarget && <DeleteSectionDialog key={deleteTarget.id} section={deleteTarget} onDelete={removeSection} onClose={() => setDeleteTarget(null)} />}
  </div></main>
}
