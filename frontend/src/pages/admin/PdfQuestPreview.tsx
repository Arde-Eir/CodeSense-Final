import { useRef, useState, type JSX } from 'react'
import type { GeneratedQuestDraft } from '@/admin/questAutoGenerator'
import type { QFormTheory } from '@/admin/adminPanelModel'
import { extractLessonConcepts } from '@/admin/questPractice'
import type { ActivityTab, TheorySection } from '@/types/campaign'
import { TheorySectionBlock } from '@/components/TheorySection'
import { PdfQuestGamePreview } from './PdfQuestGamePreview'

type PreviewTab = 'theory' | ActivityTab | 'objectives'

const theoryForPreview = (section: QFormTheory): TheorySection => {
  const type = section.type
  if (type !== 'default' && type !== 'code' && type !== 'tip' && type !== 'summary') {
    throw new TypeError(`Cannot preview section "${section.heading}": unsupported theory type "${type}".`)
  }
  return { ...section, type }
}

/** Mount one section or game at a time, with direct navigation through long imports. */
export const PdfQuestPreview = ({ draft }: { draft: GeneratedQuestDraft }): JSX.Element => {
  const [active, setActive] = useState<PreviewTab>('theory')
  const [positions, setPositions] = useState<Record<PreviewTab, number>>({ theory: 0, mc: 0, balloon: 0, drag: 0, ordering: 0, code_fill: 0, objectives: 0 })
  const [showAnswers, setShowAnswers] = useState(false)
  const readingRef = useRef<HTMLDivElement>(null)
  const tabs: { id: PreviewTab; label: string; count: number; requirement: string }[] = [
    { id: 'theory', label: 'Theory', count: draft.theory_sections.length, requirement: 'Include lesson sections to preview theory.' },
    { id: 'mc', label: 'Multiple Choice', count: draft.mc_questions.length, requirement: 'Needs distinct definitions or code examples with answerable blanks.' },
    { id: 'balloon', label: 'Balloon Pop', count: draft.balloon_questions.length, requirement: 'Needs questions with short answer labels.' },
    { id: 'drag', label: 'Drag & Drop', count: draft.drag_problems.length, requirement: 'Needs at least two distinct definitions.' },
    { id: 'ordering', label: 'Ordering', count: draft.ordering_problems.length, requirement: 'Needs a numbered sequence or at least three topics or definitions.' },
    { id: 'code_fill', label: 'Code Fill', count: draft.code_fill_items.length, requirement: 'Needs a C++ declaration, statement, or complete function.' },
    { id: 'objectives', label: 'Objectives', count: draft.objectives.length, requirement: 'No objectives were recognized.' },
  ]
  const tab = tabs.find(item => item.id === active)
  if (!tab) throw new Error(`The PDF preview tab "${active}" is unavailable.`)
  const index = positions[active]
  const theory = draft.theory_sections[index]
  const choice = active === 'mc' ? draft.mc_questions[index] : draft.balloon_questions[index]
  const drag = draft.drag_problems[index]
  const ordering = draft.ordering_problems[index]
  const code = draft.code_fill_items[index]
  const labels: Record<PreviewTab, string[]> = {
    theory: draft.theory_sections.map(section => section.heading),
    mc: draft.mc_questions.map(question => question.question),
    balloon: draft.balloon_questions.map(question => question.question),
    drag: draft.drag_problems.map(problem => problem.question),
    ordering: draft.ordering_problems.map(problem => problem.question),
    code_fill: draft.code_fill_items.map(item => item.caption),
    objectives: draft.objectives,
  }
  const selectItem = (nextIndex: number): void => {
    setPositions(previous => ({ ...previous, [active]: nextIndex }))
    setShowAnswers(false)
    if (readingRef.current) readingRef.current.scrollTop = 0
  }

  return <section className="pdf-quest-preview" data-testid="pdf-quest-preview" aria-label="Generated quest preview">
    <nav className="pdf-preview-tabs" aria-label="Preview theory and mini-games">
      {tabs.map(item => <button key={item.id} type="button" className="btn btn-outline-secondary" data-testid={`pdf-preview-tab-${item.id}`} aria-pressed={active === item.id} onClick={() => {
        setActive(item.id); setShowAnswers(false)
        if (readingRef.current) readingRef.current.scrollTop = 0
      }}>{item.label} <span>{item.count}</span></button>)}
    </nav>
    <div className="pdf-preview-pagination">
      <button type="button" className="btn btn-outline-secondary" data-testid="pdf-preview-previous" disabled={index === 0 || !tab.count} onClick={() => selectItem(index - 1)}>← Previous</button>
      <label htmlFor="pdf-preview-jump">{tab.label} · {tab.count ? index + 1 : 0} of {tab.count}</label>
      <select id="pdf-preview-jump" className="form-select" data-testid="pdf-preview-jump" aria-label={`Jump to ${tab.label} item`} value={index} disabled={!tab.count} onChange={event => selectItem(Number(event.target.value))}>
        {labels[active].map((label, itemIndex) => <option key={itemIndex} value={itemIndex}>{itemIndex + 1}. {label.slice(0, 100)}</option>)}
      </select>
      <button type="button" className="btn btn-outline-secondary" data-testid="pdf-preview-next" disabled={index >= tab.count - 1} onClick={() => selectItem(index + 1)}>Next →</button>
    </div>
    <div className="pdf-preview-reading" ref={readingRef}>
      {!tab.count ? <p className="alert alert-info" data-testid="pdf-preview-empty">{tab.requirement}</p> : <>
        {active === 'theory' && <>
          <div className="pdf-learner-stage pdf-theory-stage" data-testid={`pdf-preview-theory-${index}`}><TheorySectionBlock sec={theoryForPreview(theory)} /></div>
          <details className="pdf-review-details"><summary>How this section was understood</summary>
            <p>Detected as {theory.type === 'code' ? 'a C++ example for code exercises' : `a ${theory.type === 'default' ? 'theory' : theory.type} section`}. Section order is used for the lesson outline.</p>
            <p>{extractLessonConcepts([theory]).length} definition statements recognized. Numbered lists with at least three steps can produce ordering puzzles.</p>
            <ul>{extractLessonConcepts([theory]).map(concept => <li key={`${concept.term}:${concept.sentence}`}>{concept.sentence}</li>)}</ul>
          </details>
        </>}
        {active === 'objectives' && <article className="pdf-objective-card"><h3>Objective {index + 1}</h3><p>{draft.objectives[index]}</p></article>}
        {active !== 'theory' && active !== 'objectives' && <>
          <PdfQuestGamePreview key={`${active}:${index}`} draft={draft} activity={active} index={index} />
          <button type="button" className="btn btn-outline-secondary pdf-answer-toggle" data-testid="pdf-preview-answers" aria-expanded={showAnswers} aria-controls="pdf-preview-answer-key" onClick={() => setShowAnswers(value => !value)}>{showAnswers ? 'Hide answer key' : 'Show answer key and source'}</button>
          {showAnswers && <aside id="pdf-preview-answer-key" className="pdf-answer-key" data-testid="pdf-preview-answer-key" aria-label="Answer key">
            {(active === 'mc' || active === 'balloon') && <>
              <h4>Correct answer</h4><ul>{(choice.correctAnswers ?? [choice.correct]).map(answer => <li key={answer}>{choice.options[answer]}</li>)}</ul>
              <h4>Source explanation</h4><pre>{choice.explanation}</pre><p>{choice.hint}</p>
            </>}
            {active === 'drag' && <><h4>Correct matches</h4><ul>{drag.drop_zones.map(zone => <li key={zone.id}>{zone.label} → <strong>{drag.items.find(item => item.id === zone.accepted)?.label}</strong></li>)}</ul></>}
            {active === 'ordering' && <><h4>Answer sequence</h4><ol>{ordering.items.map(item => <li key={item.id}>{item.label}</li>)}</ol></>}
            {active === 'code_fill' && <><h4>Correct answer</h4><code>{code.answers}</code><p>{code.hint}</p></>}
          </aside>}
        </>}
      </>}
    </div>
    <p className="pdf-preview-caption">{draft.title} · {draft.hints.length} question-specific hints included. Showing one item at a time.</p>
  </section>
}
