import { useState, type ReactElement } from 'react'

const previewViews = [{ id: 'source', label: 'Source code' }, { id: 'flow', label: 'Control flow' }, { id: 'feedback', label: 'Feedback' }] as const
type PreviewView = typeof previewViews[number]['id']

function PreviewCode({ divisor }: { divisor: number }): ReactElement {
  return <pre className="cs-code"><code><span><i>1</i><b>int</b> main() {'{'}</span><span><i>2</i>  <b>int</b> total = <em>12</em>;</span><span><i>3</i>  <b>int</b> divisor = <em>{divisor}</em>;</span><span className={divisor === 0 ? 'cs-code-warning' : 'cs-code-safe'}><i>4</i>  <b>int</b> result = total / divisor;</span><span><i>5</i>  <b>return</b> result;</span><span><i>6</i>{'}'}</span></code></pre>
}

export function LandingHeroPreview(): ReactElement {
  return <div className="cs-hero-preview" aria-label="Illustrative CodeSense workspace preview">
    <div className="cs-preview-glow" aria-hidden="true" />
    <div className="cs-hero-graph cs-preview-window"><div className="cs-window-bar"><span className="cs-window-dots">● ● ●</span><span>CONTROL FLOW</span><span className="cs-pill">C++</span></div><div className="cs-hero-nodes" aria-hidden="true"><span>Start</span><i>↓</i><span className="cs-node-active">Read your source</span><i>↓</i><div><span>Trace the logic</span><span>Review findings</span></div></div><div className="cs-graph-caption"><span className="cs-status-dot" /> See how your statements connect</div></div>
    <div className="cs-hero-panels"><div className="cs-preview-window cs-hero-code"><div className="cs-window-bar"><span>〈/〉 &nbsp; SOURCE.CPP</span></div><PreviewCode divisor={0} /></div><div className="cs-preview-window cs-hero-findings"><div className="cs-window-bar"><span>◇ &nbsp; FINDINGS</span></div><div className="cs-hero-finding-body"><span className="cs-finding-icon">!</span><span className="cs-status-warning">DIV_BY_ZERO</span><p>Understand the risk.<br />Find the reason.</p><span className="cs-line-reference">Line 4 · Example finding</span></div></div></div>
    <span className="cs-hero-preview-caption">Illustrative workspace preview</span>
  </div>
}

/** Demonstrate a fixed teaching example without presenting it as a live analysis response. */
export function LandingDemo(): ReactElement {
  const [view, setView] = useState<PreviewView>('source')
  const [fixed, setFixed] = useState(false)
  return <div className="cs-demo" data-testid="landing-demo">
    <div className="cs-demo-header"><div><span className="cs-status-dot" /><strong>Follow the example</strong><span className="cs-demo-example-label">Illustrative preview</span></div><nav aria-label="Example views">{previewViews.map(item => <button key={item.id} type="button" data-testid={`landing-demo-${item.id}`} aria-pressed={view === item.id} aria-controls="cs-example-panel" onClick={() => setView(item.id)}>{item.label}</button>)}</nav></div>
    <div className="cs-demo-body" id="cs-example-panel" data-testid="landing-demo-panel" data-view={view}>
      <div className="cs-demo-main">
        {view === 'source' && <><div className="cs-example-file"><span>〈/〉 &nbsp; main.cpp</span><span>C++</span></div><PreviewCode divisor={fixed ? 2 : 0} /></>}
        {view === 'flow' && <div className="cs-example-flow"><span>Start</span><i aria-hidden="true">↓</i><span>total = 12 &nbsp;·&nbsp; divisor = {fixed ? 2 : 0}</span><i aria-hidden="true">↓</i><span className={fixed ? 'cs-flow-safe' : 'cs-flow-warning'}>result = total / divisor</span><i aria-hidden="true">↓</i><span>Return result</span></div>}
        {view === 'feedback' && <div className="cs-example-feedback" aria-live="polite"><span className={fixed ? 'cs-feedback-symbol cs-feedback-safe' : 'cs-feedback-symbol'}>{fixed ? '✓' : '!'}</span><h3>{fixed ? 'A nonzero divisor makes the difference.' : 'Look at the value before the operation.'}</h3><p>{fixed ? 'With divisor set to 2, this expression produces 6. The division-by-zero issue in this example is removed.' : 'The divisor is 0 when line 4 is reached. Dividing by zero is unsafe; assign an appropriate nonzero value or check the divisor before dividing.'}</p></div>}
      </div>
      <aside className="cs-demo-explanation"><span className="cs-eyebrow">Example finding</span><span className={fixed ? 'cs-status-safe' : 'cs-status-warning'} data-testid="landing-demo-finding">{fixed ? 'DIVISOR IS NONZERO' : 'DIV_BY_ZERO · LINE 4'}</span><h3>{fixed ? 'Read the change.' : 'More than a red underline.'}</h3><p>{fixed ? 'Compare the source and flow again. One value changed, and the operation now has a defined result for this input.' : 'Connect a finding to the source line and the value that caused it. Then decide how to improve the program.'}</p><button type="button" className="cs-button cs-button-outline" data-testid="landing-demo-fix" aria-pressed={fixed} onClick={() => setFixed(previous => !previous)}>{fixed ? 'Reset the example' : 'Show the fix'} <span aria-hidden="true">↗</span></button><small>This is a fixed teaching example. Open the Sandbox to analyze your own supported C++.</small></aside>
    </div>
  </div>
}
