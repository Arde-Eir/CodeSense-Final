import type { ReactElement } from 'react'
import { ANALYZER_EXAMPLES, GUIDED_GRAMMAR_OPTIONS, applyGrammarOption, grammarOptionStatus, removeGrammarOption } from '@/admin/analyzerStudioModel'
import type { GrammarDraft } from '@/services/analyzerStudio'
import './AnalyzerStudio.css'

/** Translate checkbox choices into the prepared grammar changes without exposing implementation syntax. */
export function AnalyzerGuidedTools({ draft, busy, onEdit }: { draft: GrammarDraft; busy: boolean; onEdit: (patch: Partial<GrammarDraft>) => void }): ReactElement {
  return <div className="analyzer-guided" data-testid="analyzer-guided-tools">
    <div className="card mb-3"><div className="card-body">
      <h4>What wording may students use?</h4>
      <p>Turn a choice on or off. CodeSense prepares the change and an example for you. Your students keep using the current settings until you apply your changes.</p>
      <div className="analyzer-option-grid">{GUIDED_GRAMMAR_OPTIONS.map(option => {
        const status = grammarOptionStatus(draft.grammar, option)
        return <label className="analyzer-option analyzer-choice" key={option.id}>
          <input type="checkbox" data-testid={`analyzer-option-${option.id}`} checked={status === 'added'} disabled={busy || status === 'custom'} onChange={event => onEdit(event.target.checked
            ? { grammar: applyGrammarOption(draft.grammar, option), testSource: option.example }
            : { grammar: removeGrammarOption(draft.grammar, option), testSource: ANALYZER_EXAMPLES[0].source })} />
          <span><strong>{option.title}</strong><span>{option.explanation}</span><small>{status === 'added' ? 'Allowed in your draft' : status === 'custom' ? 'This choice uses a custom rule. Review it in Advanced.' : 'Not enabled in your draft'}</small></span>
        </label>
      })}</div>
      <p className="mt-3 mb-0">These choices change accepted wording for existing checks. See “What CodeSense can check” for the installed analysis scope.</p>
    </div></div>
  </div>
}

export function AnalyzerExamplePicker({ busy, onEdit }: { busy: boolean; onEdit: (patch: Partial<GrammarDraft>) => void }): ReactElement {
  return <div className="card mb-3"><div className="card-body"><h4>Choose an example to try</h4><p>CodeSense supplies the complete program. You do not need to write any code.</p>
      <div className="analyzer-example-grid">{ANALYZER_EXAMPLES.map(example => <button key={example.id} type="button" data-testid={`analyzer-example-${example.id}`} className="analyzer-example-button" disabled={busy} onClick={() => onEdit({ testSource: example.source })}><strong>{example.title}</strong><span>{example.explanation}</span></button>)}</div>
    </div></div>
}
