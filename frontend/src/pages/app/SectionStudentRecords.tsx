import { useEffect, useState, type ReactElement } from 'react'
import { readSectionSource, readSectionStudentRecords, type SectionProgressRecord, type SectionAnalysisRecord } from '@/services/classrooms'

/** Read only bounded pages; saved source is requested separately when opened. */
export function SectionStudentRecords({ sectionId, studentId, studentName, onClose }: {
  sectionId: string; studentId: string; studentName: string; onClose: () => void
}): ReactElement {
  const [page, setPage] = useState(0)
  const [progress, setProgress] = useState<SectionProgressRecord[]>([])
  const [reports, setReports] = useState<SectionAnalysisRecord[]>([])
  const [total, setTotal] = useState(0)
  const [source, setSource] = useState<string | null>(null)
  const [error, setError] = useState<string | null>(null)
  const [loading, setLoading] = useState(true)

  useEffect(() => {
    let cancelled = false
    async function load(): Promise<void> {
      setLoading(true); setError(null); setSource(null)
      try {
        const result = await readSectionStudentRecords(sectionId, studentId, page * 20)
        if (!cancelled) { setProgress(result.progress); setReports(result.reports); setTotal(result.total) }
      } catch (caught) { if (!cancelled) setError(caught instanceof Error ? caught.message : String(caught)) }
      finally { if (!cancelled) setLoading(false) }
    }
    void load()
    return () => { cancelled = true }
  }, [sectionId, studentId, page])

  async function openSource(id: string): Promise<void> {
    setError(null)
    try {
      setSource(await readSectionSource(sectionId, studentId, id))
    } catch (caught) { setError(caught instanceof Error ? caught.message : String(caught)) }
  }

  return <section className="classroom-card" data-testid="section-student-records" aria-busy={loading}>
    <div className="classroom-toolbar"><h2>{studentName} — section records</h2><button type="button" data-testid="section-records-close" onClick={onClose}>Close records</button></div>
    {error && <p role="alert" className="classroom-error">{error}</p>}
    <h3>Campaign progress</h3><ul>{progress.map(row => <li key={row.id}>{row.quest_title} · {row.status} · {row.xp_gained} XP · {row.attempts} attempts</li>)}</ul>
    <h3>Saved analyses</h3><ul>{reports.map(row => <li key={row.id}>{new Date(row.createdat).toLocaleString()} · Complexity {row.cognitive_complexity} <button type="button" data-testid={`section-source-${row.id}`} onClick={() => void openSource(row.id)}>Open source</button></li>)}</ul>
    {source !== null && <pre data-testid="section-record-source">{source}</pre>}
    <div className="classroom-pagination">
      <button type="button" data-testid="section-records-previous" disabled={loading || page === 0} onClick={() => setPage(value => value - 1)}>Previous records</button>
      <span>Page {page + 1}</span><button type="button" data-testid="section-records-next" disabled={loading || (page + 1) * 20 >= total} onClick={() => setPage(value => value + 1)}>Next records</button>
    </div>
  </section>
}
