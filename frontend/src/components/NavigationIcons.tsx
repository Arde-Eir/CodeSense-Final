import type { ReactElement } from 'react'
import './NavigationButtons.css'

export function BackIcon(): ReactElement {
  return <svg className="cs-nav-icon cs-nav-icon-back" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true" focusable="false">
    <path d="M19 12H5m6 6-6-6 6-6" />
  </svg>
}

export function ExitIcon(): ReactElement {
  return <svg className="cs-nav-icon cs-nav-icon-exit" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true" focusable="false">
    <path d="M10 4H5a2 2 0 0 0-2 2v12a2 2 0 0 0 2 2h5m5-12 4 4-4 4m-6-4h10" />
  </svg>
}
