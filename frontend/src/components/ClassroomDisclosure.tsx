import { useId, useState, type ReactElement, type ReactNode } from 'react'

/** Keep controls and players mounted so minimizing preserves drafts, playback and connections. */
export function ClassroomDisclosure({ id, title, actions, initiallyExpanded, children }: {
  id: string; title: ReactNode; actions: ReactNode; initiallyExpanded: boolean; children: ReactNode
}): ReactElement {
  const bodyId = useId()
  const [expanded, setExpanded] = useState(initiallyExpanded)
  return <section className="classroom-disclosure" data-testid={id}>
    <div className="classroom-disclosure-header">
      <h3><button type="button" className="classroom-disclosure-toggle" data-testid={`${id}-toggle`} aria-expanded={expanded} aria-controls={bodyId} onClick={() => setExpanded(value => !value)}>
        <span className="classroom-disclosure-title">{title}</span>
        <span className="classroom-disclosure-label">{expanded ? 'Minimize −' : 'Expand +'}</span>
      </button></h3>
      {actions && <div className="classroom-disclosure-actions">{actions}</div>}
    </div>
    <div id={bodyId} className="classroom-disclosure-body" data-testid={`${id}-body`} hidden={!expanded}>{children}</div>
  </section>
}
