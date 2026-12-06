import { useLayoutEffect, useRef, type ReactElement, type ReactNode } from 'react'
import { gsap } from 'gsap'
import { ScrollSmoother } from 'gsap/ScrollSmoother'
import { ScrollToPlugin } from 'gsap/ScrollToPlugin'
import { ScrollTrigger } from 'gsap/ScrollTrigger'

gsap.registerPlugin(ScrollSmoother, ScrollToPlugin, ScrollTrigger)

function smoothLanding(wrapper: HTMLDivElement, content: HTMLDivElement): () => void {
  const position = window.scrollY
  const header = content.querySelector<HTMLElement>('.cs-header')
  const headerStyles = header?.style.cssText
  const smoother = ScrollSmoother.create({
    wrapper, content, smooth: 1.8, smoothTouch: false,
    onFocusIn: (_self: ScrollSmoother, event: Event): boolean => event.target instanceof Node && content.contains(event.target),
  })
  if (header) {
    gsap.set(header, { position: 'relative' })
    ScrollTrigger.create({ trigger: header, start: 'top top', end: 'max', pin: true, pinSpacing: false })
  }
  ScrollTrigger.refresh()
  smoother.scrollTop(position)
  return () => {
    smoother.kill()
    if (header && headerStyles !== undefined) header.style.cssText = headerStyles
  }
}

function revealLanding(content: HTMLDivElement): void {
  gsap.fromTo(content.querySelectorAll('.cs-hero > *, .cs-classic-content > *'), { opacity: 0, y: 24 }, {
    opacity: 1, y: 0, duration: 0.9, stagger: 0.08, ease: 'power3.out', clearProps: 'opacity,transform',
  })
  for (const section of content.querySelectorAll<HTMLElement>('.cs-section')) {
    if (section.getBoundingClientRect().top < window.innerHeight) continue
    gsap.fromTo(section.children, { opacity: 0, y: 32 }, {
      opacity: 1, y: 0, duration: 0.9, stagger: 0.08, ease: 'power3.out', clearProps: 'opacity,transform',
      scrollTrigger: { trigger: section, start: 'top 90%', once: true },
    })
  }
}

function scrollToLandingTarget(target: HTMLElement, content: HTMLDivElement): void {
  const header = content.querySelector<HTMLElement>('.cs-header')
  const smoother = ScrollSmoother.get()
  const top = smoother ? smoother.offset(target, 'top top') : target.getBoundingClientRect().top + window.scrollY
  if (target.id === 'cs-main') target.focus({ preventScroll: true })
  gsap.to(window, {
    scrollTo: { y: Math.max(0, top - (header?.offsetHeight ?? 0) - 12), autoKill: true },
    duration: window.matchMedia('(prefers-reduced-motion: reduce)').matches ? 0 : 0.8,
    ease: 'power2.inOut', overwrite: 'auto',
  })
}

/** Keep portfolio-style motion local to the landing page and revert it when leaving or changing designs. */
export function LandingMotion({ children }: { children: ReactNode }): ReactElement {
  const wrapperRef = useRef<HTMLDivElement>(null)
  const contentRef = useRef<HTMLDivElement>(null)
  const skipRef = useRef<HTMLAnchorElement>(null)

  useLayoutEffect(() => {
    const wrapper = wrapperRef.current
    const content = contentRef.current
    const skip = skipRef.current
    if (!wrapper || !content || !skip) throw new Error('Cannot initialize landing motion: its scroll wrapper, content or skip link is missing.')
    const saved = [document.documentElement, document.body, document.getElementById('root')].flatMap(element => element ? [{
      element, overflow: element.style.overflow, height: element.style.height, minHeight: element.style.minHeight,
    }] : [])
    for (const { element } of saved) {
      element.style.overflow = element === document.documentElement ? 'auto' : 'visible'
      element.style.height = 'auto'
      element.style.minHeight = '100%'
    }
    const media = gsap.matchMedia()
    media.add('(min-width: 851px) and (hover: hover) and (pointer: fine) and (prefers-reduced-motion: no-preference)', () => smoothLanding(wrapper, content))
    media.add('(prefers-reduced-motion: no-preference)', () => revealLanding(content))
    let anchorFrame: number | null = null
    const scheduleAnchor = (target: HTMLElement): void => {
      if (anchorFrame !== null) window.cancelAnimationFrame(anchorFrame)
      // Wait for the mobile menu to close before measuring the section and header.
      anchorFrame = window.requestAnimationFrame(() => {
        ScrollTrigger.refresh()
        scrollToLandingTarget(target, content)
      })
    }
    const restoreAnchor = (): void => {
      if (!window.location.hash) return
      const target = document.getElementById(decodeURIComponent(window.location.hash.slice(1)))
      if (target && content.contains(target)) scheduleAnchor(target)
    }
    const followAnchor = (event: MouseEvent): void => {
      if (event.defaultPrevented || event.button !== 0 || event.ctrlKey || event.metaKey || event.shiftKey || event.altKey) return
      const anchor = event.target instanceof Element ? event.target.closest<HTMLAnchorElement>('a[href^="#"]') : null
      if (!anchor || anchor.target === '_blank' || anchor.hasAttribute('download')) return
      const target = document.getElementById(decodeURIComponent(anchor.hash.slice(1)))
      if (!target || !content.contains(target)) throw new Error(`Cannot scroll to landing section: ${anchor.hash} does not exist.`)
      event.preventDefault()
      if (window.location.hash !== anchor.hash) window.history.pushState(window.history.state, '', anchor.hash)
      scheduleAnchor(target)
    }
    const refresh = (): void => { ScrollTrigger.refresh() }
    content.addEventListener('click', followAnchor)
    skip.addEventListener('click', followAnchor)
    content.addEventListener('toggle', refresh, true)
    window.addEventListener('hashchange', restoreAnchor)
    window.addEventListener('popstate', restoreAnchor)
    document.fonts?.addEventListener('loadingdone', refresh)
    restoreAnchor()
    return () => {
      if (anchorFrame !== null) window.cancelAnimationFrame(anchorFrame)
      content.removeEventListener('click', followAnchor)
      skip.removeEventListener('click', followAnchor)
      content.removeEventListener('toggle', refresh, true)
      window.removeEventListener('hashchange', restoreAnchor)
      window.removeEventListener('popstate', restoreAnchor)
      document.fonts?.removeEventListener('loadingdone', refresh)
      gsap.killTweensOf(window, 'scrollTo')
      media.revert()
      for (const entry of saved) {
        entry.element.style.overflow = entry.overflow
        entry.element.style.height = entry.height
        entry.element.style.minHeight = entry.minHeight
      }
    }
  }, [])

  return <><a ref={skipRef} className="cs-skip-link" data-testid="landing-skip-content" href="#cs-main">Skip to content</a>
    <div ref={wrapperRef} data-testid="landing-scroll-wrapper"><div ref={contentRef} data-testid="landing-scroll-content">{children}</div></div></>
}
