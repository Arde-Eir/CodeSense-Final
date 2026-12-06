import { useEffect } from 'react'
import { useLocation } from 'react-router-dom'
import Lenis from 'lenis'
import 'lenis/dist/lenis.css'

function keepNativeScroll(element: HTMLElement): boolean {
  return element.closest('input, textarea, select, [contenteditable="true"], .monaco-editor, .react-flow, canvas, dialog, [role="dialog"], [data-native-scroll]') !== null
}

/** Smooth page and nested-panel wheels without transforming fixed toolbars or overriding editor gestures. */
export function SystemScroll(): null {
  const { pathname } = useLocation()

  useEffect(() => {
    // The landing page owns its portfolio-style GSAP scroller.
    if (pathname === '/') return
    const preference = window.matchMedia('(prefers-reduced-motion: reduce)')
    let scroll: Lenis | null = null
    const updateMotion = (): void => {
      scroll?.destroy()
      scroll = null
      if (preference.matches) return
      scroll = new Lenis({
        autoRaf: true,
        autoToggle: true,
        smoothWheel: true,
        syncTouch: false,
        duration: 1.8,
        allowNestedScroll: 'smooth',
        respectReducedMotion: true,
        stopInertiaOnNavigate: true,
        prevent: keepNativeScroll,
        virtualScroll: ({ event }): boolean => !event.defaultPrevented,
      })
    }
    updateMotion()
    preference.addEventListener('change', updateMotion)
    return () => {
      preference.removeEventListener('change', updateMotion)
      scroll?.destroy()
    }
  }, [pathname])

  return null
}
