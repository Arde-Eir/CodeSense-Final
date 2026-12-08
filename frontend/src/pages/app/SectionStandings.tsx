import { SupabaseQuotaWarning } from '@/components/SupabaseQuotaWarning'
import { standingsQuota } from '@/services/supabaseQuotaNotices'
import { useCallback, useEffect, useState, type ReactElement } from 'react'
import { Link } from 'react-router-dom'
import { useAuth } from '@/components/AuthContext'
import { useClassroom } from '@/components/ClassroomState'
import { ClassroomProfessor } from '@/components/ClassroomProfessor'
import { ClassroomPageLayout } from '@/components/ClassroomPageLayout'
import { readSectionStandings, removeClassroomStudent, type SectionStandings as Standings, type SectionStudent } from '@/services/classrooms'
import { SectionStudentRecords } from './SectionStudentRecords'
import { AdjustSectionStudentDialog } from './AdjustSectionStudentDialog'

export function SectionStandings(): ReactElement {
  const { user } = useAuth()
  const { section } = useClassroom()
  const [data, setData] = useState<Standings>({ rows: [], total: 0, myRank: null })
  const [page, setPage] = useState(0)
  const [search, setSearch] = useState('')
  const [appliedSearch, setAppliedSearch] = useState('')
  const [refresh, setRefresh] = useState(0)
  const [loading, setLoading] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [student, setStudent] = useState<SectionStudent | null>(null)
  const [removing, setRemoving] = useState(false)
  const [adjusting, setAdjusting] = useState<SectionStudent | null>(null)
  const sectionId = section?.id ?? null

  useEffect(() => {
    if (sectionId === null) return
    let cancelled = false
    setLoading(true); setError(null)
    void readSectionStandings(sectionId, page * 20, appliedSearch).then(result => { if (!cancelled) setData(result) })
      .catch(caught => { if (!cancelled) setError(caught instanceof Error ? caught.message : String(caught)) })
      .finally(() => { if (!cancelled) setLoading(false) })
    return () => { cancelled = true }
  }, [sectionId, page, appliedSearch, refresh])

  const remove = useCallback(async (target: SectionStudent): Promise<void> => {
    if (sectionId === null || !window.confirm(`Remove ${target.playername} from this section? Their existing records will be preserved.`)) return
    setRemoving(true); setError(null)
    try { await removeClassroomStudent(sectionId, target.id); setRefresh(value => value + 1) }
    catch (caught) { setError(caught instanceof Error ? caught.message : String(caught)) }
    finally { setRemoving(false) }
  }, [sectionId])

  if (!section) return <section className="classroom-card"><h2>Choose your section</h2><p>Section standings are visible only to enrolled students and the responsible professor.</p><Link to="/classrooms">Open sections</Link></section>
  return <section data-testid="section-standings" aria-busy={loading}>
    <div className="classroom-toolbar"><div><h2>{section.name} standings <SupabaseQuotaWarning id="section-standings-quota" notice={standingsQuota} /></h2><p>{section.term} · {section.archived_at ? 'Archived — records are read-only' : 'Section XP starts fresh for this enrollment'}</p></div>
      <button type="button" data-testid="section-refresh" disabled={loading} onClick={() => setRefresh(value => value + 1)}>Refresh standings</button></div>
    <ClassroomProfessor section={section} />
    <form onSubmit={event => { event.preventDefault(); setPage(0); setAppliedSearch(search.trim()) }}>
      <label htmlFor="section-student-search">Find a student in this section</label>
      <input id="section-student-search" data-testid="section-student-search" maxLength={80} value={search} onChange={event => setSearch(event.target.value)} />
      <button type="submit" data-testid="section-search" disabled={loading}>Search</button>
    </form>
    {error && <p role="alert" className="classroom-error">{error}</p>}
    {!error && <><p>{data.total} {section.can_manage ? 'student records' : 'students'}{data.myRank !== null ? ` · Your section rank: #${data.myRank}` : ''}</p>
      {section.can_manage && <p>Manage section XP and leaderboard visibility below. Removed and hidden students remain in your records with no current rank.</p>}
      <div className="classroom-table-wrap"><table><thead><tr><th>Rank</th><th>Student</th><th>Section XP</th><th>Quests completed</th><th>Sandbox runs</th><th>Records &amp; controls</th></tr></thead>
        <tbody>{data.rows.map(row => <tr key={row.id}><td>{row.rank === null ? '—' : `#${row.rank}`}</td><td>{row.playername}{row.removed_at ? ' · Removed' : !row.leaderboard_visible ? ' · Hidden from leaderboard' : ''}</td><td>{row.totalxp.toLocaleString()}</td><td>{row.quests_completed}</td><td>{row.sandbox_runs}</td><td>
          {(section.can_manage || row.id === user?.id) && <button type="button" data-testid={`section-records-${row.id}`} onClick={() => setStudent(row)}>View records</button>}
          {section.can_manage && !section.archived_at && !row.removed_at && <button type="button" data-testid={`section-remove-${row.id}`} disabled={removing} onClick={() => void remove(row)}>Remove student</button>}
          {section.can_manage && !section.archived_at && !row.removed_at && <button type="button" data-testid={`section-manage-${row.id}`} disabled={removing} onClick={() => setAdjusting(row)}>Manage XP &amp; leaderboard</button>}
        </td></tr>)}</tbody>
      </table></div>
      {!loading && data.rows.length === 0 && <p>No students match this section search.</p>}
      <div className="classroom-pagination"><button type="button" data-testid="section-previous" disabled={loading || page === 0} onClick={() => setPage(value => value - 1)}>Previous</button>
        <span>Page {page + 1}</span><button type="button" data-testid="section-next" disabled={loading || (page + 1) * 20 >= data.total} onClick={() => setPage(value => value + 1)}>Next</button></div>
    </>}
    {student && <SectionStudentRecords key={student.id} sectionId={section.id} studentId={student.id} studentName={student.playername} onClose={() => setStudent(null)} />}
    {adjusting && <AdjustSectionStudentDialog key={adjusting.id} sectionId={section.id} student={adjusting} onClose={() => setAdjusting(null)} onSaved={() => { setAdjusting(null); setRefresh(value => value + 1) }} />}
  </section>
}

export function ClassroomLeaderboardPage(): ReactElement {
  return <ClassroomPageLayout title="Classroom leaderboard" description="Section rankings and learning activity for your selected classroom.">
    <div className="classroom-card"><SectionStandings /></div>
  </ClassroomPageLayout>
}
