import { useMemo, useState, type JSX } from 'react'
import { defaultQF, questPreviewFromForm } from '@/admin/adminPanelModel'
import type { GeneratedQuestDraft } from '@/admin/questAutoGenerator'
import type { ActivityTab } from '@/types/campaign'
import { MCGame } from '@/games/MCGame'
import { BalloonPopGame } from '@/games/BalloonPopGame'
import { DragDropGame } from '@/games/DragDropGame'
import { OrderingGame } from '@/games/OrderingGame'
import { CodeFillGame } from '@/games/CodeFillGame'

/** Play the selected generated item with the learner's components; completion stays local. */
export const PdfQuestGamePreview = ({ draft, activity, index }: {
  draft: GeneratedQuestDraft
  activity: ActivityTab
  index: number
}): JSX.Element => {
  const [reset, setReset] = useState(0)
  const [result, setResult] = useState<string | null>(null)
  const quest = useMemo(() => questPreviewFromForm({
    ...defaultQF(), ...draft,
    mc_questions: draft.mc_questions.slice(index, index + 1),
    balloon_questions: draft.balloon_questions.slice(index, index + 1),
    drag_problems: draft.drag_problems.slice(index, index + 1),
    ordering_problems: draft.ordering_problems.slice(index, index + 1),
    code_fill_items: draft.code_fill_items.slice(index, index + 1),
  }), [draft, index])
  const complete = (score: number, total: number): void => setResult(`Preview complete: ${score}/${total}.`)

  return <section className="pdf-playable-preview" aria-label="Playable learner preview">
    <div className="pdf-playable-toolbar">
      <span>Try the learner controls · preview only</span>
      <button type="button" className="btn btn-outline-secondary" data-testid="pdf-game-restart" onClick={() => { setResult(null); setReset(value => value + 1) }}>Restart item</button>
    </div>
    <p>No XP, attempts, or student progress are saved.</p>
    <div className="pdf-learner-stage" data-testid={`pdf-game-${activity}`}>
      {activity === 'mc' && <MCGame questions={quest.mc_questions?.filter(question => question.mode === 'mc') ?? []} resetSignal={reset} onComplete={complete} />}
      {activity === 'balloon' && <BalloonPopGame questions={quest.mc_questions?.filter(question => question.mode === 'balloon') ?? []} resetSignal={reset} onComplete={complete} />}
      {activity === 'drag' && <DragDropGame items={quest.game_items ?? []} zones={quest.drop_zones ?? []} resetSignal={reset} onComplete={complete} />}
      {activity === 'ordering' && <OrderingGame items={quest.ordering_items ?? []} resetSignal={reset} onComplete={complete} />}
      {activity === 'code_fill' && <CodeFillGame key={reset} items={quest.code_fill_items ?? []} resetSignal={reset} onComplete={complete} />}
    </div>
    {result && <p role="status" data-testid="pdf-game-result">{result}</p>}
  </section>
}
