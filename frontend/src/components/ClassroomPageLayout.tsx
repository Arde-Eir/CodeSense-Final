import type { ReactElement, ReactNode } from 'react'
import { Link, useLocation } from 'react-router-dom'
import { ClassroomEnvironment } from './ClassroomEnvironment'
import { ClassroomTeachingControls } from './ClassroomTeachingControls'

export function ClassroomPageLayout({ title, description, children }: { title: string; description: string; children: ReactNode }): ReactElement {
  const { pathname } = useLocation()
  return <main className="classroom-page classroom-workspace">
    <div className="classroom-content">
      <header className="classroom-workspace-header">
        <Link className="classroom-brand" to="/home" data-testid="classroom-dashboard">🧠 CodeSense</Link>
        <nav aria-label="Classroom navigation">
          <Link to="/home" data-testid="classroom-nav-home">Home</Link>
          <Link to="/sandbox" data-testid="classroom-nav-sandbox" aria-current={pathname === '/sandbox' ? 'page' : undefined}>Sandbox</Link>
          <Link to="/campaign" data-testid="classroom-nav-campaign" aria-current={pathname.startsWith('/campaign') || pathname.startsWith('/lesson/') ? 'page' : undefined}>Campaign</Link>
          <Link to="/leaderboard" data-testid="classroom-nav-leaderboard" aria-current={pathname === '/leaderboard' ? 'page' : undefined}>Leaderboard</Link>
          <Link to="/progress" data-testid="classroom-nav-progress" aria-current={pathname === '/progress' ? 'page' : undefined}>Progress</Link>
          <Link to="/classrooms" data-testid="classroom-nav-sections">Classrooms</Link>
          <Link to="/classroom/teaching" data-testid="classroom-nav-teaching" aria-current={pathname === '/classroom/teaching' ? 'page' : undefined}>Teaching</Link>
        </nav>
      </header>
      <ClassroomEnvironment />
      <ClassroomTeachingControls />
      <div className="classroom-workspace-title"><h1>{title}</h1><p>{description}</p></div>
      {children}
    </div>
  </main>
}
