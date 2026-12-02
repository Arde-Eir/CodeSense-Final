import { useEffect, useState, type ReactElement } from 'react'
import {
  loadAnalyzerStudio, previewGrammar, publishGrammar, readGrammarDraft, restoreGrammar,
  type AnalyzerStudioState, type GrammarDraft, type GrammarPreview,
} from '@/services/analyzerStudio'
import { errorMessage } from '@/admin/adminPanelModel'
import { AnalyzerStudioControls } from './AnalyzerStudioControls'
import { createAnalyzerBackup, readAnalyzerBackup } from '@/services/analyzerBackups'

function activeDraft(state: AnalyzerStudioState): GrammarDraft {
  return { title: state.title, grammar: state.grammar, notes: state.notes, testSource: state.testSource, expectedRevisionId: state.activeRevisionId }
}

/** Guide professors through prepared syntax changes; keep raw grammar in an optional maintainer editor. */
export function AnalyzerStudio({ userId }: { userId: string }): ReactElement {
  const [state, setState] = useState<AnalyzerStudioState | null>(null)
  const [draft, setDraft] = useState<GrammarDraft | null>(null)
  const [preview, setPreview] = useState<GrammarPreview | null>(null)
  const [busy, setBusy] = useState(true)
  const [error, setError] = useState<string | null>(null)
  const [message, setMessage] = useState<string | null>(null)
  const storageKey = `codesense-analyzer-draft:${userId}`

  useEffect(() => {
    let cancelled = false
    async function load(): Promise<void> {
      try {
        const result = await loadAnalyzerStudio()
        if (cancelled) return
        setState(result)
        setDraft(activeDraft(result))
        const saved = localStorage.getItem(storageKey)
        if (saved !== null) {
          setDraft(readGrammarDraft(JSON.parse(saved)))
          setMessage('Loaded your saved local draft. Test it again before publishing.')
        }
      } catch (caught) { if (!cancelled) setError(errorMessage(caught)) }
      finally { if (!cancelled) setBusy(false) }
    }
    void load()
    return () => { cancelled = true }
  }, [storageKey])

  function edit(patch: Partial<GrammarDraft>): void {
    setDraft(previous => previous === null ? null : { ...previous, ...patch })
    if ('grammar' in patch || 'testSource' in patch) setPreview(null)
    setMessage(null)
  }

  async function reloadActive(): Promise<void> {
    setBusy(true); setError(null); setMessage(null); setPreview(null)
    try {
      const result = await loadAnalyzerStudio()
      setState(result); setDraft(activeDraft(result))
      localStorage.removeItem(storageKey)
      setMessage('Loaded the active revision and discarded the local draft.')
    } catch (caught) { setError(errorMessage(caught)) }
    finally { setBusy(false) }
  }

  function saveDraft(): void {
    try {
      localStorage.setItem(storageKey, JSON.stringify(draft))
      setMessage('Draft saved on this device. Learners still use the active revision.')
    } catch (caught) { setError(`Could not save the draft: ${errorMessage(caught)}`) }
  }

  async function test(): Promise<void> {
    if (!draft) return
    setBusy(true); setError(null); setMessage(null); setPreview(null)
    try { setPreview(await previewGrammar(draft)) }
    catch (caught) { setError(errorMessage(caught)) }
    finally { setBusy(false) }
  }

  async function publish(): Promise<void> {
    if (!draft || !preview) return
    setBusy(true); setError(null); setMessage(null)
    try {
      await publishGrammar(draft)
      const result = await loadAnalyzerStudio()
      setState(result); setDraft(activeDraft(result)); setPreview(null)
      localStorage.removeItem(storageKey)
      setMessage('Published. New Sandbox analyses now use this grammar. Edit learning content in Quest Builder separately.')
    } catch (caught) { setError(`${errorMessage(caught)} Reload the active revision to verify its state before retrying.`) }
    finally { setBusy(false) }
  }

  function downloadBackup(): void {
    if (!state) return
    const url = URL.createObjectURL(new Blob([createAnalyzerBackup(activeDraft(state))], { type: 'application/json' }))
    const link = document.createElement('a')
    link.href = url; link.download = 'codesense-analyzer-backup.json'; link.click()
    URL.revokeObjectURL(url)
    setMessage('Downloaded a backup of the active analyzer configuration. Keep it for later import and testing.')
  }

  async function importBackup(file: File): Promise<void> {
    if (!state) return
    setBusy(true); setError(null); setMessage(null); setPreview(null)
    try {
      if (file.size > 1_000_000) throw new RangeError('Analyzer backup files must be no larger than 1 MB.')
      const imported = readAnalyzerBackup(await file.text(), state.activeRevisionId)
      setDraft(imported); setPreview(null)
      setMessage('Backup loaded into your draft. Review and test it before publishing; the active analyzer has not changed.')
    } catch (caught) { setError(`Backup could not be imported: ${errorMessage(caught)}`) }
    finally { setBusy(false) }
  }

  async function restore(id: string | null, title: string): Promise<void> {
    if (!state) return
    if (!window.confirm(`Restore “${title}” for all new Sandbox analyses? Published versions remain in the backup history. This replaces the current local draft.`)) return
    setBusy(true); setError(null); setMessage(null); setPreview(null)
    try {
      await restoreGrammar(id, state.activeRevisionId)
      const result = await loadAnalyzerStudio()
      setState(result); setDraft(activeDraft(result))
      localStorage.removeItem(storageKey)
      setMessage('Restored the selected revision. New Sandbox analyses now use it.')
    } catch (caught) { setError(`${errorMessage(caught)} Reload the active revision to verify its state before retrying.`) }
    finally { setBusy(false) }
  }

  return <section data-testid="analyzer-studio" aria-label="Analyzer Studio" aria-busy={busy}>
    <div className="card mb-3"><div className="card-body">
      <h3 className="card-title">Analyzer Studio</h3>
      <p className="mb-0">Choose the wording students may use, let CodeSense check an example, then review and apply your setup. No grammar editing is needed for the prepared choices.</p>
    </div></div>
    {error && <div role="alert" data-testid="analyzer-error" className="alert alert-danger analyzer-notes">{error}</div>}
    {message && <div role="status" data-testid="analyzer-message" className="alert alert-info">{message}</div>}
    {!state || !draft ? <><p>{busy ? 'Loading your settings…' : 'Your settings could not be loaded. Check the error above, then try again.'}</p><button type="button" data-testid="analyzer-reload" className="btn btn-outline-secondary" disabled={busy} onClick={() => void reloadActive()}>Try loading again</button></> :
      <AnalyzerStudioControls key={state.activeRevisionId ?? 'builtin'} state={state} draft={draft} preview={preview} busy={busy}
        onEdit={edit} onReload={reloadActive} onSaveDraft={saveDraft} onTest={test} onPublish={publish}
        onDownload={downloadBackup} onImport={importBackup} onRestore={restore} />}
  </section>
}
