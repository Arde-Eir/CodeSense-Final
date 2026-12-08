import { useState, type ReactElement } from 'react'
import { Link, useSearchParams } from 'react-router-dom'
import { ClassroomPageLayout } from '@/components/ClassroomPageLayout'
import { DragDropGame } from '@/games/DragDropGame'
import { CodeFillGame } from '@/games/CodeFillGame'
import { OrderingGame } from '@/games/OrderingGame'
import { MCGame } from '@/games/MCGame'
import { BalloonPopGame } from '@/games/BalloonPopGame'
import { demoBalloons, demoFill, demoMatches, demoOrder, demoQuiz, demoZones } from '@/campaign/gameDemoContent'
import type { ActivityTab } from '@/types/campaign'
import { requireSectionId } from '@/services/classrooms'

const games: { id: ActivityTab; label: string }[] = [
  { id: 'drag', label: 'Drag & Drop' }, { id: 'code_fill', label: 'Code Fill' },
  { id: 'ordering', label: 'Ordering' }, { id: 'mc', label: 'Quiz' }, { id: 'balloon', label: 'Balloon Pop' },
]

/** Demo completion stays local and never calls learner progress or reward services. */
export default function ClassroomGameDemoPage(): ReactElement {
  const [searchParams] = useSearchParams()
  const questId = searchParams.get('questId')
  const [active, setActive] = useState<ActivityTab>('drag')
  const [reset, setReset] = useState(0)
  const [result, setResult] = useState<string | null>(null)
  const complete = (score: number, total: number): void => setResult(`Demo complete: ${score}/${total}. Try again or choose another mini-game.`)
  return <ClassroomPageLayout title="Mini-game demonstration" description="Practice the controls with food, weather and picnic samples, separate from every Campaign topic. No XP, attempts or student progress are saved.">
    <div className="classroom-toolbar">
      {questId !== null && <Link className="classroom-back-button" to={`/classroom/theory/${requireSectionId(questId)}`} data-testid="demo-back-theory">← Back to theory</Link>}
      <Link to="/progress" data-testid="demo-back-progress">← Learning insights</Link>
    </div>
    <section className="classroom-card" data-testid="classroom-game-demo">
      <div className="classroom-toolbar" role="group" aria-label="Choose a demonstration">
        {games.map(game => <button key={game.id} type="button" data-testid={`demo-tab-${game.id}`} aria-pressed={active === game.id} onClick={() => { setActive(game.id); setResult(null); setReset(value => value + 1) }}>{game.label}</button>)}
        <button type="button" data-testid="demo-reset" onClick={() => { setResult(null); setReset(value => value + 1) }}>Try again</button>
      </div>
      {result && <p role="status" data-testid="demo-result">{result}</p>}
      <div key={active} className="classroom-demo-game">
        {active === 'drag' && <DragDropGame items={demoMatches} zones={demoZones} onComplete={complete} resetSignal={reset} />}
        {active === 'code_fill' && <CodeFillGame items={demoFill} onComplete={complete} resetSignal={reset} />}
        {active === 'ordering' && <OrderingGame items={demoOrder} onComplete={complete} resetSignal={reset} />}
        {active === 'mc' && <MCGame questions={demoQuiz} onComplete={complete} resetSignal={reset} />}
        {active === 'balloon' && <BalloonPopGame questions={demoBalloons} onComplete={complete} resetSignal={reset} />}
      </div>
    </section>
  </ClassroomPageLayout>
}
