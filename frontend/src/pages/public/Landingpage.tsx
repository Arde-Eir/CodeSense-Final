import { useEffect, useState, type ReactElement } from 'react'
import { Link, useNavigate } from 'react-router-dom'
import { useAuth } from '@/components/AuthContext'
import { MagneticButton } from '@/components/MagneticButton'
import { LandingDemo, LandingHeroPreview } from './LandingPreview'
import { ClassicLanding } from './ClassicLanding'
import { LandingMotion } from './LandingMotion'
import './Landingpage.css'

type LandingStyle = 'current' | 'classic'
const landingStyleKey = 'codesense-landing-style'

function readLandingStyle(): LandingStyle {
  const saved = window.localStorage.getItem(landingStyleKey)
  if (saved === null) return 'current'
  if (saved === 'current' || saved === 'classic') return saved
  throw new Error('The saved landing page style is invalid. Clear this site’s codesense-landing-style storage entry, then reload.')
}

const navigation = [
  { id: 'demo', label: 'Demo' }, { id: 'sandbox', label: 'Sandbox' },
  { id: 'campaign', label: 'Campaign' }, { id: 'classrooms', label: 'Classrooms' },
  { id: 'questions', label: 'Questions' },
] as const

const questions = [
  { title: 'Do I need an account?', answer: 'You can explore the Sandbox as a guest. Create an account to save your learning progress, complete campaign quests and join your professor’s section.' },
  { title: 'Does CodeSense compile or run my C++?', answer: 'CodeSense analyzes supported source code without running a native executable. Its tokens, syntax tree, control-flow graph and findings help you reason about your program.' },
  { title: 'What C++ can I use?', answer: 'CodeSense focuses on a supported procedural teaching subset, including variables, conditions, loops, functions and selected array and pointer patterns. It is not a full C++ compiler. OOP, templates and other unsupported features require further analyzer development.' },
  { title: 'How do classroom sections work?', answer: 'When classrooms are enabled, your professor shares an invitation code. Each section has separate campaign progress, XP, saved analyses and standings. Personal practice keeps its own records and global leaderboard.' },
  { title: 'Can a professor customize the lessons?', answer: 'Authorized administrators can edit lessons and activities in Quest Builder. Professors can manage their own sections after receiving professor access. Analyzer Studio, when enabled, lets administrators test compatible grammar revisions; new semantic capabilities still require development.' },
] as const

export function LandingPage(): ReactElement {
  const navigate = useNavigate()
  const { isAuthenticated, isGuest, continueAsGuest } = useAuth()
  const [menuOpen, setMenuOpen] = useState(false)
  const [landingStyle, setLandingStyle] = useState<LandingStyle>(readLandingStyle)
  const [styleError, setStyleError] = useState<string | null>(null)

  useEffect(() => {
    if (isAuthenticated) navigate('/home', { replace: true })
  }, [isAuthenticated, navigate])

  const openSandbox = (): void => {
    if (!isAuthenticated && !isGuest) continueAsGuest()
    navigate('/sandbox')
  }

  const chooseLandingStyle = (style: LandingStyle): void => {
    try {
      window.localStorage.setItem(landingStyleKey, style)
    } catch (error) {
      if (!(error instanceof window.DOMException)) throw error
      setStyleError(`The landing style could not be saved: ${error.message}. Allow site storage, then choose the style again.`)
      return
    }
    setLandingStyle(style)
    setMenuOpen(false)
    setStyleError(null)
  }

  return <LandingMotion key={landingStyle}><div className="cs-landing" data-testid="landing-page" data-style={landingStyle}>
    <div className="cs-style-toolbar cs-wrap">
      <span id="cs-style-label">Page style</span>
      <div role="group" aria-labelledby="cs-style-label">
        <button type="button" data-testid="landing-style-current" aria-pressed={landingStyle === 'current'} onClick={() => chooseLandingStyle('current')}>Current</button>
        <button type="button" data-testid="landing-style-classic" aria-pressed={landingStyle === 'classic'} onClick={() => chooseLandingStyle('classic')}>Classic</button>
      </div>
    </div>
    {styleError && <p className="cs-style-error cs-wrap" role="alert">{styleError}</p>}
    {landingStyle === 'classic' ? <ClassicLanding /> : <>
    <header className="cs-header" onKeyDown={event => { if (event.key === 'Escape') setMenuOpen(false) }}>
      <div className="cs-wrap cs-header-inner">
        <a className="cs-brand" href="#cs-top" aria-label="CodeSense home"><span className="cs-brand-mark"><img src="/CodeSense.png" alt="" width="72" height="72" /></span>CodeSense</a>
        <nav id="cs-main-navigation" className="cs-navigation" data-open={menuOpen} aria-label="Main navigation">
          {navigation.map(item => <a key={item.id} data-testid={`landing-nav-${item.id}`} href={`#cs-${item.id}`} onClick={() => setMenuOpen(false)}>{item.label}</a>)}
        </nav>
        <div className="cs-header-actions">
          <MagneticButton faceClassName="cs-text-button" data-testid="landing-sign-in" onClick={() => navigate('/login')}>Sign in</MagneticButton>
          <button className="cs-button cs-button-primary cs-header-try" type="button" onClick={openSandbox}>Try the Sandbox <span aria-hidden="true">↗</span></button>
        </div>
        <button className="cs-menu-button" type="button" data-testid="landing-menu-toggle" aria-label={menuOpen ? 'Close navigation' : 'Open navigation'} aria-expanded={menuOpen} aria-controls="cs-main-navigation" onClick={() => setMenuOpen(previous => !previous)}><span aria-hidden="true">{menuOpen ? '✕' : '☰'}</span></button>
      </div>
    </header>

    <main id="cs-main" tabIndex={-1}>
      <section className="cs-hero cs-wrap" id="cs-top" aria-labelledby="cs-hero-title">
        <div className="cs-hero-copy">
          <p className="cs-eyebrow"><span /> C++ learning, made visible</p>
          <h1 id="cs-hero-title">Make sense<br />of your<br /><em>C++ code.</em></h1>
          <p>See the logic behind every line. Explore your code, understand its risks, and build your skills one quest at a time.</p>
          <a className="cs-inline-link" href="#cs-demo">Take a closer look <span aria-hidden="true">↓</span></a>
        </div>
        <LandingHeroPreview />
        <div className="cs-hero-action">
          <MagneticButton data-testid="landing-try-sandbox" faceClassName="cs-button cs-button-primary" onClick={openSandbox}>Try the Sandbox <span aria-hidden="true">↗</span></MagneticButton>
          <span>No account needed to explore.</span>
        </div>
      </section>

      <section className="cs-section cs-section-raised" id="cs-demo" aria-labelledby="cs-demo-title"><div className="cs-wrap">
        <div className="cs-section-heading"><div><p className="cs-eyebrow">01 / See the logic</p><h2 id="cs-demo-title">A small change.<br />A clearer understanding.</h2></div><p>Follow a simple C++ example from source to finding. Switch the views, inspect the problem, then reveal the fix.</p></div>
        <LandingDemo />
      </div></section>

      <section className="cs-section cs-wrap" id="cs-sandbox" aria-labelledby="cs-sandbox-title">
        <div className="cs-section-heading"><div><p className="cs-eyebrow">02 / Your coding workspace</p><h2 id="cs-sandbox-title">Code, flow and feedback.<br /><span>One connected workspace.</span></h2></div><div><p>Write supported C++, build a flowchart, or inspect how your program is structured. Find the reason behind a warning before changing the code.</p><button className="cs-inline-link" type="button" onClick={openSandbox}>Explore the Sandbox <span aria-hidden="true">↗</span></button></div></div>
        <div className="cs-feature-grid">
          <article className="cs-feature"><div className="cs-feature-visual cs-tokens" aria-hidden="true"><span>int</span><span>total</span><span>=</span><span>12</span><span>;</span><span>return</span><span>total</span><span>;</span></div><p className="cs-eyebrow">Understand the structure</p><h3>Look beneath the source.</h3><p>Explore tokens and the syntax tree to see how your program’s statements fit together.</p></article>
          <article className="cs-feature"><div className="cs-feature-visual cs-mini-flow" aria-hidden="true"><span>Start</span><i>↓</i><span>Check condition</span><i>↙ &nbsp; ↘</i><div><span>True</span><span>False</span></div></div><p className="cs-eyebrow">Follow the decisions</p><h3>Give your logic a shape.</h3><p>Read the control-flow graph, or start with a diagram and generate supported C++.</p></article>
          <article className="cs-feature"><div className="cs-feature-visual cs-finding-preview" aria-hidden="true"><span className="cs-status-warning">! &nbsp; Review this operation</span><code>total / divisor</code><span>Could the divisor be zero?</span></div><p className="cs-eyebrow">Learn from the findings</p><h3>Understand the why.</h3><p>Use line-based diagnostics, explanations and symbolic feedback to review your code.</p></article>
        </div>
      </section>

      <section className="cs-section cs-section-raised" id="cs-campaign" aria-labelledby="cs-campaign-title"><div className="cs-wrap cs-split">
        <div><p className="cs-eyebrow">03 / Practice with a purpose</p><h2 id="cs-campaign-title">Turn the next concept<br />into your next quest.</h2><p className="cs-section-copy">Move from reading to doing. Work through lessons and hands-on activities, use a hint when you need one, and build a record of what you’ve learned.</p><ol className="cs-steps"><li><span>01</span><div><h3>Learn the concept</h3><p>Read focused lessons and C++ examples.</p></div></li><li><span>02</span><div><h3>Put it into practice</h3><p>Try quizzes, matching, ordering, code fill and balloon activities.</p></div></li><li><span>03</span><div><h3>See your progress</h3><p>Complete quests, earn XP and review your saved work.</p></div></li></ol><MagneticButton data-testid="landing-create-account" faceClassName="cs-button cs-button-primary" onClick={() => navigate('/signup')}>Create an Account <span aria-hidden="true">↗</span></MagneticButton></div>
        <div className="cs-campaign-preview" aria-label="Illustrative campaign preview"><div className="cs-window-bar"><span className="cs-window-dots">● ● ●</span><span>YOUR LEARNING PATH</span><span>Example</span></div><div className="cs-campaign-inner"><span className="cs-pill">C++ fundamentals</span><h3>Small steps.<br />Stronger foundations.</h3>{[{ number: '01', title: 'Variables & expressions', status: 'Start here' }, { number: '02', title: 'Conditions & loops', status: 'Keep exploring' }, { number: '03', title: 'Functions & arrays', status: 'Build on what you know' }].map(item => <div className="cs-quest-preview" key={item.number}><span>{item.number}</span><div><strong>{item.title}</strong><small>{item.status}</small></div><span aria-hidden="true">↗</span></div>)}<p className="cs-preview-note">Illustrative learning path. Available lessons depend on the configured curriculum.</p></div></div>
      </div></section>

      <section className="cs-section cs-wrap cs-split" id="cs-classrooms" aria-labelledby="cs-classrooms-title">
        <div className="cs-classroom-preview" aria-label="Illustrative classroom workspace"><div className="cs-window-bar"><span className="cs-window-dots">● ● ●</span><span>SECTION WORKSPACE</span><span>Example</span></div><div className="cs-classroom-inner"><div className="cs-section-badge">CS</div><h3>Your class.<br />Its own learning space.</h3><div className="cs-workspace-row"><span>Campaign progress</span><strong>Fresh for this section</strong></div><div className="cs-workspace-row"><span>Leaderboard</span><strong>Section students</strong></div><div className="cs-workspace-row"><span>Earlier terms</span><strong>Records preserved</strong></div><div className="cs-workspace-footer"><span className="cs-status-dot" /> Personal practice stays separate</div></div></div>
        <div><p className="cs-eyebrow">04 / Built for the classroom</p><h2 id="cs-classrooms-title">A new section.<br />A fresh start.</h2><p className="cs-section-copy">Give each class or semester its own progress, XP and standings. Keep earlier records available when a new group begins.</p><ul className="cs-check-list"><li>Join with your professor’s invitation code.</li><li>Learn with your section’s own leaderboard.</li><li>Return to personal practice whenever you need.</li><li>Professors review authorized student records.</li></ul><p className="cs-preview-note">Classroom workspaces require the classroom feature to be enabled. Professor access is assigned separately.</p><Link className="cs-inline-link" to="/manual">Read how sections work <span aria-hidden="true">↗</span></Link></div>
      </section>

      <section className="cs-section cs-section-raised" id="cs-questions" aria-labelledby="cs-questions-title"><div className="cs-wrap cs-faq-grid"><div><p className="cs-eyebrow">Before you begin</p><h2 id="cs-questions-title">A little clarity<br />goes a long way.</h2><Link className="cs-inline-link" to="/manual">Open the user manual <span aria-hidden="true">↗</span></Link></div><div className="cs-faq-list">{questions.map((question, index) => <details key={question.title} data-testid={`landing-faq-${index}`}><summary>{question.title}<span aria-hidden="true">+</span></summary><p>{question.answer}</p></details>)}</div></div></section>
      <section className="cs-section cs-wrap cs-closing" aria-labelledby="cs-closing-title"><p className="cs-eyebrow">Start with a little curiosity</p><h2 id="cs-closing-title">Your next line of code<br />can teach you something.</h2><button className="cs-button cs-button-primary cs-closing-button" type="button" data-testid="landing-closing-sandbox" onClick={openSandbox}>Open the Sandbox <span aria-hidden="true">↗</span></button></section>
    </main>

    <footer className="cs-footer cs-wrap"><div className="cs-footer-grid"><div><a className="cs-brand" href="#cs-top">CodeSense<span className="cs-status-dot" /></a><p>Learn C++.<br />Understand the logic.</p></div><div><h3>Explore</h3><a href="#cs-demo">Interactive example</a><button type="button" onClick={openSandbox}>Sandbox</button><a href="#cs-campaign">Campaign</a></div><div><h3>Learn</h3><Link to="/tutorials">Tutorials</Link><Link to="/manual">User manual</Link><a href="#cs-questions">Questions</a></div><div><h3>Your account</h3><Link to="/login">Sign in</Link><Link to="/signup">Create an account</Link><Link to="/forgot-password">Reset secret code</Link></div></div><div className="cs-footer-bottom"><span>© {new Date().getFullYear()} CodeSense</span><span>An educational C++ analysis and learning platform.</span></div></footer>
    </>}
  </div></LandingMotion>
}
