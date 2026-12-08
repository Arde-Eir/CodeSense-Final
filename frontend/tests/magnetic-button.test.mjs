import assert from 'node:assert/strict'
import { after, test } from 'node:test'
import { readFile } from 'node:fs/promises'
import { fileURLToPath } from 'node:url'
import React, { act, useState } from 'react'
import { MemoryRouter, Route, Routes } from 'react-router-dom'
import { JSDOM } from 'jsdom'
import { createServer } from './helpers/viteTestServer.mjs'

const server = await createServer({ root: fileURLToPath(new URL('../', import.meta.url)), server: { middlewareMode: true, hmr: false, ws: false }, optimizeDeps: { noDiscovery: true }, appType: 'custom' })
const dom = new JSDOM('<div id="root"></div>', { url: 'http://localhost/', pretendToBeVisual: true })
// JSDOM supplies the DOM; only native media-query and scrolling APIs need a browser boundary here.
const queries = new Map()
dom.window.matchMedia = query => {
  if (!queries.has(query)) {
    const target = new dom.window.EventTarget()
    queries.set(query, {
      media: query, matches: query === '(prefers-reduced-motion: reduce)', onchange: null,
      addListener: listener => target.addEventListener('change', listener),
      removeListener: listener => target.removeEventListener('change', listener),
      addEventListener: target.addEventListener.bind(target), removeEventListener: target.removeEventListener.bind(target),
      dispatchEvent: target.dispatchEvent.bind(target),
    })
  }
  return queries.get(query)
}
dom.window.scrollTo = (x, y) => {
  dom.window.scrollX = x
  dom.window.scrollY = y
  dom.window.dispatchEvent(new dom.window.Event('scroll'))
}
const globals = {
  window: dom.window, document: dom.window.document, navigator: dom.window.navigator, Node: dom.window.Node, Element: dom.window.Element,
  requestAnimationFrame: dom.window.requestAnimationFrame.bind(dom.window), cancelAnimationFrame: dom.window.cancelAnimationFrame.bind(dom.window),
  setInterval: dom.window.setInterval.bind(dom.window), clearInterval: dom.window.clearInterval.bind(dom.window),
  getComputedStyle: dom.window.getComputedStyle.bind(dom.window), IS_REACT_ACT_ENVIRONMENT: true,
}
const previousGlobals = new Map(Object.keys(globals).map(key => [key, Object.getOwnPropertyDescriptor(globalThis, key)]))
for (const [key, value] of Object.entries(globals)) Object.defineProperty(globalThis, key, { configurable: true, writable: true, value })
const { gsap } = await import('gsap')
const { ScrollTrigger } = await import('gsap/ScrollTrigger')
const { ScrollSmoother } = await import('gsap/ScrollSmoother')
after(async () => {
  try {
    ScrollTrigger.killAll()
    gsap.ticker.sleep()
  } finally {
    dom.window.close()
    await server.close()
    for (const [key, descriptor] of previousGlobals) {
      if (descriptor) Object.defineProperty(globalThis, key, descriptor)
      else delete globalThis[key]
    }
  }
})
const { MagneticButton } = await server.ssrLoadModule('/src/components/MagneticButton.tsx')
const { LandingPage } = await server.ssrLoadModule('/src/pages/public/Landingpage.tsx')
const { WelcomePage } = await server.ssrLoadModule('/src/pages/public/WelcomePage.tsx')
const { AuthContext } = await server.ssrLoadModule('/src/components/AuthContext.ts')
const magneticCss = await readFile(new URL('../src/components/MagneticButton.css', import.meta.url), 'utf8')

async function createEnvironment() {
  dom.window.document.body.innerHTML = '<div id="root"></div>'
  dom.window.localStorage.clear()
  dom.window.history.replaceState(null, '', '/')
  const style = dom.window.document.createElement('style')
  style.textContent = magneticCss
  dom.window.document.head.append(style)
  const { createRoot } = await import('react-dom/client')
  const root = createRoot(document.getElementById('root'))
  const select = id => document.querySelector(`[data-testid="${id}"]`)
  const click = async id => {
    const element = select(id)
    assert.ok(element, `Expected ${id} to be available`)
    await act(async () => element.click())
  }
  const destroy = async () => {
    await act(async () => root.unmount())
    style.remove()
  }
  return { dom, root, select, click, destroy }
}

function ActionsFixture() {
  const [runs, setRuns] = useState(0)
  const [busy, setBusy] = useState(false)
  const [submissions, setSubmissions] = useState(0)
  const [moves, setMoves] = useState(0)
  return React.createElement('form', { onSubmit: event => { event.preventDefault(); setSubmissions(value => value + 1) } },
    React.createElement('output', { 'data-testid': 'analysis-count' }, runs),
    React.createElement('output', { 'data-testid': 'form-submit-count' }, submissions),
    React.createElement('output', { 'data-testid': 'pointer-move-count' }, moves),
    React.createElement(MagneticButton, {
      'data-testid': 'analysis-action', 'aria-label': 'Analyze code', 'aria-busy': busy, disabled: busy,
      faceClassName: 'analyze-btn', onPointerMove: () => setMoves(value => value + 1),
      onClick: () => { setRuns(value => value + 1); setBusy(true) },
    }, busy ? 'Analyzing' : 'Analyze code'),
    React.createElement('button', { type: 'button', 'data-testid': 'analysis-complete', onClick: () => setBusy(false) }, 'Complete'),
    React.createElement(MagneticButton, { type: 'submit', 'data-testid': 'submit-action' }, 'Submit'))
}

test('magnetic actions preserve native touch activation, focus, disabled states, event callbacks, and explicit form submission', async () => {
  const env = await createEnvironment()
  try {
    await act(async () => env.root.render(React.createElement(ActionsFixture)))
    const button = env.select('analysis-action')
    assert.equal(button.tagName, 'BUTTON')
    assert.equal(button.type, 'button')
    assert.equal(button.getAttribute('aria-label'), 'Analyze code')
    for (const pointerType of ['touch', 'pen', 'mouse']) {
      await act(async () => {
        button.dispatchEvent(new env.dom.window.PointerEvent('pointermove', { pointerType, clientX: 50, clientY: 30, bubbles: true }))
      })
    }
    assert.equal(env.select('pointer-move-count').textContent, '3')
    assert.equal(env.select('analysis-count').textContent, '0', 'Pointer motion must never activate an action')
    await act(async () => button.focus())
    assert.equal(document.activeElement, button)
    await act(async () => {
      button.dispatchEvent(new env.dom.window.PointerEvent('pointerdown', { pointerType: 'touch', bubbles: true }))
      button.dispatchEvent(new env.dom.window.PointerEvent('pointerup', { pointerType: 'touch', bubbles: true }))
      button.click()
    })
    assert.equal(env.select('analysis-count').textContent, '1')
    assert.equal(button.disabled, true)
    assert.equal(button.getAttribute('aria-busy'), 'true')
    await env.click('analysis-action')
    assert.equal(env.select('analysis-count').textContent, '1')
    assert.equal(env.select('form-submit-count').textContent, '0')
    await env.click('analysis-complete')
    await env.click('analysis-action')
    assert.equal(env.select('analysis-count').textContent, '2')
    await env.click('submit-action')
    assert.equal(env.select('form-submit-count').textContent, '1')
  } finally {
    await env.destroy()
  }
})

test('the selected public-page buttons retain account, sign-in, and welcome navigation', async () => {
  const env = await createEnvironment()
  const auth = { isAuthenticated: false, isGuest: true, user: null }
  const renderPage = async path => {
    await act(async () => env.root.render(React.createElement(MemoryRouter, { key: path, initialEntries: [path] },
      React.createElement(AuthContext.Provider, { value: auth },
        React.createElement(Routes, null,
          React.createElement(Route, { path: '/', element: React.createElement(LandingPage) }),
          React.createElement(Route, { path: '/welcome', element: React.createElement(WelcomePage) }),
          ...['/signup', '/login', '/home'].map(destination => React.createElement(Route, { key: destination, path: destination,
            element: React.createElement('main', { 'data-testid': `destination-${destination.slice(1)}` }) })))))))
  }
  try {
    await renderPage('/')
    await env.click('landing-create-account')
    assert.ok(env.select('destination-signup'))
    await act(async () => env.root.render(null))
    await renderPage('/')
    await env.click('landing-sign-in')
    assert.ok(env.select('destination-login'))
    await renderPage('/welcome')
    await env.click('welcome-start')
    await act(async () => new Promise(resolve => setTimeout(resolve, 550)))
    assert.ok(env.select('destination-home'))
  } finally {
    await env.destroy()
  }
})

test('the welcome action opens the dashboard for both student and professional accounts', async () => {
  for (const userType of ['student', 'professional']) {
    const env = await createEnvironment()
    const auth = { isAuthenticated: true, isGuest: false, user: { id: 'new-player', playerName: 'New Player', userType, totalXP: 0 } }
    const render = async key => {
      await act(async () => env.root.render(React.createElement(MemoryRouter, { key, initialEntries: ['/welcome'] },
        React.createElement(AuthContext.Provider, { value: auth }, React.createElement(Routes, null,
          React.createElement(Route, { path: '/welcome', element: React.createElement(WelcomePage) }),
          ...['/campaign', '/sandbox', '/home'].map(path => React.createElement(Route, { key: path, path,
            element: React.createElement('main', { 'data-testid': `destination-${path.slice(1)}` }) })))))))
    }
    try {
      await render('start')
      await env.click('welcome-start')
      await act(async () => new Promise(resolve => setTimeout(resolve, 550)))
      assert.ok(env.select('destination-home'))
      assert.equal(env.select('destination-campaign'), null)
      assert.equal(env.select('destination-sandbox'), null)
    } finally { await env.destroy() }
  }
})

test('landing example controls and guest Sandbox entry work together', async () => {
  const env = await createEnvironment()
  let guestEntries = 0
  const auth = { isAuthenticated: false, isGuest: false, user: null, continueAsGuest: () => { guestEntries += 1 } }
  try {
    await act(async () => env.root.render(React.createElement(MemoryRouter, null,
      React.createElement(AuthContext.Provider, { value: auth },
        React.createElement(Routes, null,
          React.createElement(Route, { path: '/', element: React.createElement(LandingPage) }),
          React.createElement(Route, { path: '/login', element: React.createElement('main', { 'data-testid': 'login-destination' }) }),
          React.createElement(Route, { path: '/sandbox', element: React.createElement('main', { 'data-testid': 'sandbox-destination' }) }))))))
    await env.click('landing-menu-toggle')
    assert.equal(env.select('landing-menu-toggle').getAttribute('aria-expanded'), 'true')
    await env.click('landing-nav-demo')
    assert.equal(env.select('landing-menu-toggle').getAttribute('aria-expanded'), 'false')
    await env.click('landing-demo-flow')
    assert.equal(env.select('landing-demo-panel').dataset.view, 'flow')
    await env.click('landing-demo-fix')
    assert.equal(env.select('landing-demo-fix').getAttribute('aria-pressed'), 'true')
    await env.click('landing-demo-source')
    assert.match(env.select('landing-demo-panel').textContent, /divisor = 2/)
    await env.click('landing-demo-feedback')
    assert.equal(env.select('landing-demo-panel').dataset.view, 'feedback')
    await env.click('landing-demo-fix')
    assert.equal(env.select('landing-demo-fix').getAttribute('aria-pressed'), 'false')
    await env.click('landing-try-sandbox')
    assert.equal(guestEntries, 1)
    assert.ok(env.select('sandbox-destination'))
    assert.equal(env.select('login-destination'), null)
  } finally { await env.destroy() }
})

test('landing style choices persist across visits and Classic retains account navigation', async () => {
  const env = await createEnvironment()
  const auth = { isAuthenticated: false, isGuest: false, user: null }
  const renderLanding = async key => {
    await act(async () => env.root.render(React.createElement(MemoryRouter, { key },
      React.createElement(AuthContext.Provider, { value: auth }, React.createElement(Routes, null,
        React.createElement(Route, { path: '/', element: React.createElement(LandingPage) }),
        ...['signup', 'login'].map(path => React.createElement(Route, { key: path, path: `/${path}`,
          element: React.createElement('main', { 'data-testid': `style-destination-${path}` }) })))))))
  }
  try {
    await renderLanding('first-visit')
    assert.equal(env.select('landing-style-current').getAttribute('aria-pressed'), 'true')
    assert.ok(env.select('landing-demo'))
    await env.click('landing-style-classic')
    assert.equal(env.select('landing-style-classic').getAttribute('aria-pressed'), 'true')
    assert.ok(env.select('landing-classic'))
    assert.equal(env.select('landing-demo'), null)
    await env.click('landing-create-account')
    assert.ok(env.select('style-destination-signup'))
    await renderLanding('return-to-classic')
    assert.ok(env.select('landing-classic'))
    await env.click('landing-sign-in')
    assert.ok(env.select('style-destination-login'))
    await renderLanding('switch-back')
    await env.click('landing-style-current')
    assert.equal(env.select('landing-classic'), null)
    await renderLanding('return-to-current')
    assert.ok(env.select('landing-demo'))
    assert.equal(env.select('landing-style-current').getAttribute('aria-pressed'), 'true')
  } finally { await env.destroy() }
})

test('portfolio motion cleans up through Strict Mode, reduced motion, style changes and route navigation', async () => {
  const env = await createEnvironment()
  const desktopQuery = '(min-width: 851px) and (hover: hover) and (pointer: fine) and (prefers-reduced-motion: no-preference)'
  const desktop = dom.window.matchMedia(desktopQuery)
  const motion = dom.window.matchMedia('(prefers-reduced-motion: no-preference)')
  const reduced = dom.window.matchMedia('(prefers-reduced-motion: reduce)')
  desktop.matches = true
  motion.matches = true
  reduced.matches = false
  const rootElement = dom.window.document.getElementById('root')
  rootElement.style.height = '100%'
  try {
    await act(async () => env.root.render(React.createElement(React.StrictMode, null,
      React.createElement(MemoryRouter, null, React.createElement(AuthContext.Provider, {
        value: { isAuthenticated: false, isGuest: false, user: null },
      }, React.createElement(Routes, null,
        React.createElement(Route, { path: '/', element: React.createElement(LandingPage) }),
        React.createElement(Route, { path: '/login', element: React.createElement('main', { 'data-testid': 'motion-login' }) })))))))
    assert.equal(ScrollSmoother.get().smooth(), 1.8)
    assert.equal(env.select('landing-scroll-wrapper').style.position, 'fixed')
    assert.equal(dom.window.document.querySelectorAll('.pin-spacer').length, 1)
    await act(async () => new Promise(resolve => setTimeout(resolve, 10)))
    await act(async () => {
      desktop.matches = false
      motion.matches = false
      reduced.matches = true
      desktop.dispatchEvent(new dom.window.Event('change'))
      await new Promise(resolve => setTimeout(resolve, 40))
    })
    assert.ok(!ScrollSmoother.get())
    assert.equal(env.select('landing-scroll-wrapper').style.position, '')
    assert.equal(dom.window.document.querySelectorAll('.pin-spacer').length, 0)
    assert.equal(dom.window.document.querySelector('.cs-header').style.position, '')
    assert.equal(ScrollTrigger.getAll().length, 0)
    await env.click('landing-skip-content')
    await act(async () => new Promise(resolve => setTimeout(resolve, 40)))
    assert.equal(dom.window.location.hash, '#cs-main')
    assert.equal(dom.window.document.activeElement.id, 'cs-main')
    await act(async () => {
      desktop.matches = true
      motion.matches = true
      reduced.matches = false
      desktop.dispatchEvent(new dom.window.Event('change'))
      await new Promise(resolve => setTimeout(resolve, 40))
    })
    assert.ok(ScrollSmoother.get())
    for (const style of ['classic', 'current', 'classic']) {
      await env.click(`landing-style-${style}`)
      assert.ok(ScrollSmoother.get())
      assert.equal(dom.window.document.querySelectorAll('.pin-spacer').length, style === 'current' ? 1 : 0)
    }
    await env.click('landing-sign-in')
    assert.ok(env.select('motion-login'))
    assert.ok(!ScrollSmoother.get())
    assert.equal(ScrollTrigger.getAll().length, 0)
    assert.equal(rootElement.style.height, '100%')
    assert.equal(dom.window.document.body.style.height, '')
  } finally { await env.destroy() }
})
