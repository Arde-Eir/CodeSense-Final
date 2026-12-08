import { useEffect, useState, type ReactElement } from 'react'
import { Link } from 'react-router-dom'
import { useClassroom } from '@/components/ClassroomState'
import { ClassroomPageLayout } from '@/components/ClassroomPageLayout'
import { readClassroomLearningInsights, type ClassroomLearningInsights } from '@/services/classrooms'
import { SupabaseQuotaWarning } from '@/components/SupabaseQuotaWarning'
import { classroomInsightsQuota } from '@/services/supabaseQuotaNotices'
import { levelForPhase, type Phase } from '@/types/campaign'

function levelLabel(phase: Phase): string {
  const name = phase === 'beginner' ? 'Beginner' : phase === 'intermediate' ? 'Intermediate' : phase === 'advanced' ? 'Advanced' : null
  return `Level ${levelForPhase(phase)}${name === null ? '' : ` · ${name}`}`
}

/** Topic completion and practice demand complement the individual records in the roster. */
export function ClassroomProgressPage(): ReactElement {
  const { section } = useClassroom()
  const sectionId = section?.id ?? null
  const [data, setData] = useState<ClassroomLearningInsights | null>(null)
  const [page, setPage] = useState(0)
  const [phase, setPhase] = useState<Phase | null>(null)
  const [refresh, setRefresh] = useState(0)
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState<string | null>(null)

  useEffect(() => {
    if (sectionId === null) return
    let cancelled = false
    async function load(id: string): Promise<void> {
      setLoading(true); setError(null)
      try {
        const result = await readClassroomLearningInsights(id, page * 20, phase)
        if (!cancelled) setData(result)
      } catch (caught) { if (!cancelled) setError(caught instanceof Error ? caught.message : String(caught)) }
      finally { if (!cancelled) setLoading(false) }
    }
    void load(sectionId)
    return () => { cancelled = true }
  }, [sectionId, page, phase, refresh])

  const possibleCompletions = data === null ? 0 : data.students * data.total
  return <ClassroomPageLayout title="Learning insights" description="Find Campaign topics to revisit and see how your class is practicing.">
    {data && <div className="classroom-insight-grid">
      <article className="classroom-card"><span className="classroom-eyebrow">Campaign coverage</span><strong>{possibleCompletions === 0 ? 0 : Math.round(data.completions * 100 / possibleCompletions)}%</strong><p>{data.completions} of {possibleCompletions} possible learner completions</p></article>
      <article className="classroom-card"><span className="classroom-eyebrow">Practice this week</span><strong>{data.weeklyAnalyses}</strong><p>Student Sandbox analyses in the last 7 days</p></article>
      <article className="classroom-card"><span className="classroom-eyebrow">Teaching focus</span><strong>{data.total}</strong><p>Active quests, organized by Campaign level</p></article>
    </div>}
    <section className="classroom-card" data-testid="classroom-progress" aria-busy={loading}>
      <div className="classroom-toolbar"><div><h2>Campaign topics to review <SupabaseQuotaWarning id="classroom-insights-quota" notice={classroomInsightsQuota} /></h2><p>Completion and attempt counts reflect {data?.students ?? 0} active learners.</p></div>
        <button type="button" data-testid="classroom-progress-refresh" disabled={loading} onClick={() => setRefresh(value => value + 1)}>Refresh insights</button></div>
      {data && <nav className="classroom-level-navigation" aria-label="Campaign levels">
        <button type="button" data-testid="classroom-level-all" aria-pressed={phase === null} onClick={() => { setPhase(null); setPage(0) }}>All levels ({data.total})</button>
        {data.levels.map(level => <button key={level.phase} type="button" data-testid={`classroom-level-${level.phase}`} aria-pressed={phase === level.phase} onClick={() => { setPhase(level.phase); setPage(0) }}>{levelLabel(level.phase)} ({level.total})</button>)}
      </nav>}
      {error && <p role="alert" className="classroom-error">{error}</p>}
      {loading && <p role="status">Loading learning insights…</p>}
      {!loading && !error && data && <>
        <div className="classroom-table-wrap"><table>
          <thead><tr><th>Topic</th><th>Completed</th><th>Started</th><th>Average attempts</th><th>Average hints</th><th>Teach</th></tr></thead>
          {data.levels.filter(level => data.rows.some(row => row.phase === level.phase)).map(level => <tbody key={level.phase} data-testid={`classroom-level-topics-${level.phase}`}>
            <tr className="classroom-level-heading"><th colSpan={6} scope="rowgroup">{levelLabel(level.phase)}</th></tr>
            {data.rows.filter(row => row.phase === level.phase).map(row => <tr key={row.id}>
              <td><strong>{row.title}</strong></td>
              <td><progress max={Math.max(data.students, 1)} value={row.completed} aria-label={`${row.title} learner completions`} /> {row.completed}/{data.students}</td><td>{row.started}</td><td>{row.averageAttempts ?? '—'}</td><td>{row.averageHints ?? '—'}</td>
              <td><Link data-testid={`classroom-teach-quest-${row.id}`} to={`/classroom/theory/${row.id}`}>Open teaching example →</Link></td>
            </tr>)}
          </tbody>)}
        </table></div>
        {data.rows.length === 0 && <p>No active Campaign quests are available{phase === null ? '' : ' in this level'}.</p>}
      </>}
      <div className="classroom-pagination">
        <button type="button" data-testid="classroom-progress-previous" disabled={loading || page === 0} onClick={() => setPage(value => value - 1)}>Previous</button>
        <span>Page {page + 1}</span>
        <button type="button" data-testid="classroom-progress-next" disabled={loading || data === null || (page + 1) * 20 >= data.filteredTotal} onClick={() => setPage(value => value + 1)}>Next</button>
      </div>
    </section>
  </ClassroomPageLayout>
}
