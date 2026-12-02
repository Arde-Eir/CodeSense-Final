import { useState, type ReactElement } from 'react'
import { GUIDED_GRAMMAR_OPTIONS, grammarOptionStatus } from '@/admin/analyzerStudioModel'
import type { AnalyzerStudioState, GrammarDraft, GrammarPreview } from '@/services/analyzerStudio'
import { AnalyzerExamplePicker, AnalyzerGuidedTools } from './AnalyzerGuidedTools'

interface ControlsProps {
  state: AnalyzerStudioState
  draft: GrammarDraft
  preview: GrammarPreview | null
  busy: boolean
  onEdit: (patch: Partial<GrammarDraft>) => void
  onReload: () => Promise<void>
  onSaveDraft: () => void
  onTest: () => Promise<void>
  onPublish: () => Promise<void>
  onDownload: () => void
  onImport: (file: File) => Promise<void>
  onRestore: (id: string | null, title: string) => Promise<void>
}
type Workspace = 'setup' | 'backups' | 'advanced'
const workspaces: readonly { id: Workspace; title: string }[] = [{ id: 'setup', title: 'Simple setup' }, { id: 'backups', title: 'Backups & restore' }, { id: 'advanced', title: 'Advanced' }]
const steps = [{ number: 1, title: 'Choose your options' }, { number: 2, title: 'Try an example' }, { number: 3, title: 'Review & apply' }] as const

/** Keep the professor's everyday workflow separate from optional technical editors. */
export function AnalyzerStudioControls({ state, draft, preview, busy, onEdit, onReload, onSaveDraft, onTest, onPublish, onDownload, onImport, onRestore }: ControlsProps): ReactElement {
  const [workspace, setWorkspace] = useState<Workspace>('setup')
  const [step, setStep] = useState<1 | 2 | 3>(1)
  const outdated = draft.expectedRevisionId !== state.activeRevisionId
  const changed = draft.grammar !== state.grammar || draft.testSource !== state.testSource || draft.title !== state.title || draft.notes !== state.notes

  return <div className="analyzer-studio-controls">
    <div className="analyzer-current card mb-3"><div className="card-body">
      <div><span className="analyzer-small-label">Students are currently using</span><strong data-testid="analyzer-active-title">{state.title}</strong></div>
      <span className="analyzer-draft-status" role="status">{preview ? 'Draft checked' : changed ? 'Changes in draft' : 'Current settings loaded'}</span>
    </div></div>
    <nav className="analyzer-workspace-nav" aria-label="Analyzer Studio tools">{workspaces.map(item => <button key={item.id} id={`analyzer-workspace-${item.id}`} data-testid={`analyzer-workspace-${item.id}`} type="button" aria-pressed={workspace === item.id} disabled={busy} onClick={() => setWorkspace(item.id)}>{item.title}</button>)}</nav>

    <section hidden={workspace !== 'setup'} aria-labelledby="analyzer-workspace-setup">
      <ol className="analyzer-workflow">{steps.map(item => <li key={item.number}><button type="button" data-testid={`analyzer-step-${item.number}`} aria-current={step === item.number ? 'step' : undefined} disabled={busy} onClick={() => setStep(item.number)}><span>{item.number}</span><strong>{item.title}</strong></button></li>)}</ol>
      <div hidden={step !== 1} data-testid="analyzer-choose-panel"><AnalyzerGuidedTools draft={draft} busy={busy} onEdit={onEdit} /></div>
      <div hidden={step !== 2} data-testid="analyzer-try-panel">
        <AnalyzerExamplePicker busy={busy} onEdit={onEdit} />
        <details className="analyzer-advanced"><summary>View the example CodeSense will check</summary><pre>{draft.testSource}</pre><p>Use Advanced if you want to write your own test program.</p></details>
        <button type="button" data-testid="analyzer-test" className="btn btn-primary" disabled={busy || !draft.grammar.trim() || !draft.testSource.trim()} onClick={() => void onTest()}>{busy ? 'Checking…' : 'Check my settings'}</button>
        <p className="mt-2">This checks your example and the required foundation examples. Your students’ settings are unchanged.</p>
        {preview && <div className="alert alert-success" data-testid="analyzer-preview"><p role="status">Your example was understood and all {preview.checks} foundation checks passed. You can review and apply this draft.</p><details><summary>Technical test details</summary><p>This checks grammar compatibility. It does not certify new safety checks.</p><pre>{preview.astJson}</pre></details></div>}
      </div>
      <div hidden={step !== 3} data-testid="analyzer-review-panel" className="card mb-3"><div className="card-body">
        <h4>Review your setup</h4>
        <ul>{GUIDED_GRAMMAR_OPTIONS.map(option => <li key={option.id}>{option.title}: <strong>{grammarOptionStatus(draft.grammar, option) === 'added' ? 'Allowed' : grammarOptionStatus(draft.grammar, option) === 'custom' ? 'Custom rule' : 'Not enabled'}</strong></li>)}</ul>
        <label className="form-label" htmlFor="analyzer-title">Give this setup a name</label>
        <input id="analyzer-title" data-testid="analyzer-title" className="form-control mb-3" placeholder="For example: First-year C++ — Semester 1" maxLength={120} value={draft.title} disabled={busy} onChange={event => onEdit({ title: event.target.value })} />
        <label className="form-label" htmlFor="analyzer-notes">What did you change? <span className="text-muted">(optional)</span></label>
        <textarea id="analyzer-notes" data-testid="analyzer-notes" className="form-control mb-3" placeholder="A short note to help you recognize this version later." maxLength={4000} rows={3} value={draft.notes} disabled={busy} onChange={event => onEdit({ notes: event.target.value })} />
        <p>Applying this setup affects new Sandbox analyses for all students. The current published version remains available in Backups &amp; restore.</p>
        {!preview && <p role="status">Choose “Try an example” and check your settings before applying them.</p>}
        {!state.enabled && <p role="status">Applying changes is not enabled on this installation yet. You can still save and test drafts.</p>}
      </div></div>
      {outdated && <p role="alert" className="alert alert-warning">A newer setup is active. Save your draft, then load the current settings before applying your changes.</p>}
      <div className="analyzer-actions">
        <button type="button" data-testid="analyzer-save-draft" className="btn btn-outline-secondary" disabled={busy} onClick={onSaveDraft}>Save for later</button>
        {step !== 1 && <button type="button" data-testid="analyzer-back" className="btn btn-outline-secondary" disabled={busy} onClick={() => setStep(step === 3 ? 2 : 1)}>Back</button>}
        {step === 1 && <button type="button" data-testid="analyzer-next-test" className="btn btn-primary" disabled={busy} onClick={() => setStep(2)}>Continue to example</button>}
        {step === 2 && <button type="button" data-testid="analyzer-next-review" className="btn btn-primary" disabled={busy || !preview} onClick={() => setStep(3)}>Review my changes</button>}
        {step === 3 && <button type="button" data-testid="analyzer-publish" className="btn btn-primary" disabled={busy || !state.enabled || !preview || !draft.title.trim() || outdated} onClick={() => void onPublish()}>{busy ? 'Applying…' : 'Apply to Sandbox'}</button>}
      </div>
    </section>

    <section hidden={workspace !== 'backups'} aria-labelledby="analyzer-workspace-backups" className="card mb-3"><div className="card-body">
      <h4>Go back to a previous setup</h4><p>Every published version is kept automatically. Restoring a setup keeps existing student records and your other published versions.</p>
      <div className="analyzer-backup-actions"><button type="button" data-testid="analyzer-download-backup" className="btn btn-outline-primary" disabled={busy} onClick={onDownload}>Download current setup</button><button type="button" data-testid="analyzer-restore-builtin" className="btn btn-outline-secondary" disabled={busy || !state.enabled || state.activeRevisionId === null} onClick={() => void onRestore(null, 'CodeSense built-in default')}>Restore CodeSense default</button></div>
      {state.activeRevisionId === null && <p>The CodeSense default is currently active.</p>}
      <details className="analyzer-advanced"><summary>Load a setup from a backup file</summary><label className="form-label" htmlFor="analyzer-import-backup">Choose your CodeSense backup file</label><input id="analyzer-import-backup" data-testid="analyzer-import-backup" type="file" accept="application/json,.json" className="form-control" disabled={busy} onChange={event => {
        const file = event.target.files?.item(0)
        if (file) { void onImport(file); setWorkspace('setup'); setStep(2) }
        event.target.value = ''
      }} /><p>The file is loaded as a draft for you to check before applying.</p></details>
      <h5>Previous published setups</h5>
      {state.history.length === 0 && <p>No custom setups have been published yet.</p>}
      <ul className="list-unstyled mb-0">{state.history.map(revision => <li key={revision.id} className="border-top py-3"><strong>{revision.title}</strong>{revision.id === state.activeRevisionId && ' · Currently active'}<div className="text-muted">{new Date(revision.created_at).toLocaleString()}</div><p className="analyzer-notes">{revision.notes}</p><button type="button" data-testid={`analyzer-restore-${revision.id}`} className="btn btn-outline-secondary" disabled={busy || !state.enabled || revision.id === state.activeRevisionId} onClick={() => void onRestore(revision.id, revision.title)}>Use this setup again</button></li>)}</ul>
    </div></section>

    <section hidden={workspace !== 'advanced'} aria-labelledby="analyzer-workspace-advanced" className="card mb-3"><div className="card-body">
      <h4>Advanced editing</h4><p>The simple setup handles the prepared choices for you. Use these editors when you need to work directly with grammar or a custom example.</p>
      <label className="form-label" htmlFor="analyzer-grammar">Peggy grammar</label><p>Use the Program start rule and preserve the existing analysis tree fields.</p>
      <textarea id="analyzer-grammar" data-testid="analyzer-grammar" className="form-control analyzer-code mb-3" rows={20} spellCheck={false} value={draft.grammar} disabled={busy} onChange={event => onEdit({ grammar: event.target.value })} />
      <button type="button" data-testid="analyzer-use-builtin" className="btn btn-outline-secondary mb-3" disabled={busy} onClick={() => onEdit({ grammar: state.builtinGrammar })}>Copy default grammar into draft</button>
      <label className="form-label" htmlFor="analyzer-example">Custom test program</label><textarea id="analyzer-example" data-testid="analyzer-example" className="form-control analyzer-code mb-3" rows={8} spellCheck={false} value={draft.testSource} disabled={busy} onChange={event => onEdit({ testSource: event.target.value })} />
      <button type="button" data-testid="analyzer-advanced-test" className="btn btn-primary" disabled={busy || !draft.grammar.trim() || !draft.testSource.trim()} onClick={() => { setWorkspace('setup'); setStep(2); void onTest() }}>Check this draft</button>
    </div></section>

    <details className="analyzer-advanced" data-testid="analyzer-scope"><summary>What CodeSense can check</summary><p>{state.scope.title}</p><ul>{state.scope.supportedTopics.map(topic => <li key={topic}>{topic}</li>)}</ul><details><summary>Current analysis limits</summary><ul>{state.scope.limitations.map(limitation => <li key={limitation}>{limitation}</li>)}</ul></details></details>
    <button type="button" data-testid="analyzer-reload" className="btn btn-link" disabled={busy} onClick={() => {
      if (changed && !window.confirm('Discard this draft and load the settings students are currently using?')) return
      void onReload(); setWorkspace('setup'); setStep(1)
    }}>Discard draft and load current settings</button>
  </div>
}
