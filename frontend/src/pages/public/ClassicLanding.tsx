import type { ReactElement } from 'react'
import { useNavigate } from 'react-router-dom'
import { MagneticButton } from '@/components/MagneticButton'

const features = [
  { icon: '🔬', title: 'Sandbox Mode', description: 'Experiment freely with code analysis' },
  { icon: '🎯', title: 'Campaign Mode', description: 'Complete missions and level up' },
  { icon: '📊', title: 'Track Progress', description: 'Monitor your learning journey' },
] as const

export function ClassicLanding(): ReactElement {
  const navigate = useNavigate()

  return <main id="cs-main" tabIndex={-1} className="cs-classic" data-testid="landing-classic" aria-labelledby="cs-classic-title">
    <span className="cs-classic-decoration cs-classic-computer" aria-hidden="true">💻</span>
    <span className="cs-classic-decoration cs-classic-brain" aria-hidden="true">🧠</span>
    <div className="cs-classic-content">
      <div className="cs-classic-icon" aria-hidden="true">🧠</div>
      <h1 id="cs-classic-title">CodeSense</h1>
      <p className="cs-classic-introduction">Learn C++ security and best practices through interactive code analysis. Master safe coding with real-time feedback.</p>
      <div className="cs-classic-features">
        {features.map(feature => <article className="cs-classic-card" key={feature.title}>
          <span aria-hidden="true">{feature.icon}</span>
          <h2>{feature.title}</h2>
          <p>{feature.description}</p>
        </article>)}
      </div>
      <div className="cs-classic-actions">
        <MagneticButton faceClassName="cs-classic-primary" data-testid="landing-create-account" onClick={() => navigate('/signup')}>Create an Account</MagneticButton>
        <MagneticButton faceClassName="cs-classic-secondary" data-testid="landing-sign-in" onClick={() => navigate('/login')}>Sign In</MagneticButton>
      </div>
    </div>
  </main>
}
