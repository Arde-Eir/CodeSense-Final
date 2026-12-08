import assert from 'node:assert/strict'
import { after, test } from 'node:test'
import { fileURLToPath } from 'node:url'
import React, { act } from 'react'
import { MemoryRouter, Link, Route, Routes } from 'react-router-dom'
import { JSDOM } from 'jsdom'
import { createServer } from './helpers/viteTestServer.mjs'

const dom = new JSDOM('<div id="root"></div>', { url: 'http://localhost/home', pretendToBeVisual: true })
const browserErrors = []
dom.window.addEventListener('error', event => browserErrors.push(event.error))
const preference = new dom.window.EventTarget()
preference.matches = false
dom.window.matchMedia = () => preference
// Supply native browser measurements and resize notifications; Lenis itself runs unchanged.
const observers = new Set()
const globals = {
  window: dom.window, document: dom.window.document, navigator: dom.window.navigator,
  Window: dom.window.Window, Element: dom.window.Element, HTMLElement: dom.window.HTMLElement, CustomEvent: dom.window.CustomEvent,
  HTMLInputElement: dom.window.HTMLInputElement, HTMLTextAreaElement: dom.window.HTMLTextAreaElement, HTMLSelectElement: dom.window.HTMLSelectElement,
  HTMLAnchorElement: dom.window.HTMLAnchorElement,
  getComputedStyle: dom.window.getComputedStyle.bind(dom.window), IS_REACT_ACT_ENVIRONMENT: true,
  requestAnimationFrame: dom.window.requestAnimationFrame.bind(dom.window), cancelAnimationFrame: dom.window.cancelAnimationFrame.bind(dom.window),
  ResizeObserver: class {
    observe() { observers.add(this) }
    disconnect() { observers.delete(this) }
  },
}
const previousGlobals = new Map(Object.keys(globals).map(key => [key, Object.getOwnPropertyDescriptor(globalThis, key)]))
for (const [key, value] of Object.entries(globals)) Object.defineProperty(globalThis, key, { configurable: true, writable: true, value })
dom.window.scrollTo = ({ top }) => {
  dom.window.scrollY = top
  dom.window.dispatchEvent(new dom.window.Event('scroll'))
}
const html = dom.window.document.documentElement
Object.defineProperties(html, { scrollHeight: { value: 5000 }, scrollWidth: { value: 1024 } })
html.style.overflowY = 'auto'
const { createRoot } = await import('react-dom/client')
const { default: Lenis } = await import('lenis')
const server = await createServer({ root: fileURLToPath(new URL('../', import.meta.url)), server: { middlewareMode: true, hmr: false, ws: false }, optimizeDeps: { noDiscovery: true }, appType: 'custom' })
const { SystemScroll } = await server.ssrLoadModule('/src/components/SystemScroll.tsx')
after(async () => {
  await server.close()
  dom.window.close()
  for (const [key, descriptor] of previousGlobals) {
    if (descriptor) Object.defineProperty(globalThis, key, descriptor)
    else delete globalThis[key]
  }
})

function ScrollWorkspace() {
  return React.createElement('main', { 'data-testid': 'scroll-workspace' },
    React.createElement('header', { 'data-testid': 'scroll-toolbar', style: { position: 'fixed' } }, 'Toolbar'),
    React.createElement('div', { 'data-testid': 'scroll-panel', style: { overflowY: 'auto', height: 100 } }, React.createElement('div', null, 'Panel content')),
    React.createElement('div', { className: 'monaco-editor', 'data-testid': 'scroll-editor' }),
    React.createElement('div', { className: 'react-flow', 'data-testid': 'scroll-flowchart' }),
    React.createElement('textarea', { 'data-testid': 'scroll-textarea' }),
    React.createElement('div', { role: 'dialog', 'data-testid': 'scroll-dialog' }),
    React.createElement(Link, { to: '/profile', 'data-testid': 'scroll-profile-link' }, 'Profile'),
    React.createElement(Link, { to: '/', 'data-testid': 'scroll-landing-link' }, 'Landing'))
}

test('interior smooth scrolling adopts panels, preserves native controls, honors locks and reduced motion, and cleans up between routes', async () => {
  const root = createRoot(document.getElementById('root'))
  const select = id => document.querySelector(`[data-testid="${id}"]`)
  const wheel = async id => {
    const target = select(id)
    assert.ok(target, `Expected ${id} to be available`)
    const event = new dom.window.WheelEvent('wheel', { deltaY: 300, bubbles: true, cancelable: true })
    await act(async () => target.dispatchEvent(event))
    return event
  }
  try {
    await act(async () => root.render(React.createElement(React.StrictMode, null,
      React.createElement(MemoryRouter, { initialEntries: ['/home'] }, React.createElement(SystemScroll),
        React.createElement(Routes, null,
          ...['/home', '/profile', '/'].map(path => React.createElement(Route, { key: path, path, element: React.createElement(ScrollWorkspace) })))))))
    const initial = Lenis.get(html)
    assert.ok(initial)
    assert.equal((await wheel('scroll-workspace')).defaultPrevented, true)
    await act(async () => new Promise(resolve => setTimeout(resolve, 100)))
    assert.ok(dom.window.scrollY > 0)
    assert.equal(select('scroll-toolbar').style.position, 'fixed')
    assert.equal(select('scroll-workspace').style.transform, '')
    const panel = select('scroll-panel')
    Object.defineProperties(panel, { scrollHeight: { value: 900 }, clientHeight: { value: 100 }, scrollWidth: { value: 200 }, clientWidth: { value: 200 } })
    panel.scrollTo = ({ top }) => { panel.scrollTop = top }
    assert.equal((await wheel('scroll-panel')).defaultPrevented, true)
    assert.ok(Lenis.get(panel))
    await act(async () => new Promise(resolve => setTimeout(resolve, 100)))
    assert.ok(panel.scrollTop > 0)
    for (const id of ['scroll-editor', 'scroll-flowchart', 'scroll-textarea', 'scroll-dialog']) assert.equal((await wheel(id)).defaultPrevented, false)
    html.style.overflowY = 'hidden'
    const transition = new dom.window.Event('transitionend')
    Object.defineProperty(transition, 'propertyName', { value: 'overflow-y' })
    await act(async () => html.dispatchEvent(transition))
    assert.equal(initial.isStopped, true)
    assert.equal((await wheel('scroll-dialog')).defaultPrevented, false)
    html.style.overflowY = 'auto'
    await act(async () => html.dispatchEvent(transition))
    assert.equal(initial.isStopped, false)
    preference.matches = true
    await act(async () => preference.dispatchEvent(new dom.window.Event('change')))
    assert.equal(Lenis.get(html), undefined)
    assert.equal(Lenis.get(panel), undefined)
    assert.equal((await wheel('scroll-workspace')).defaultPrevented, false)
    preference.matches = false
    await act(async () => preference.dispatchEvent(new dom.window.Event('change')))
    const resumed = Lenis.get(html)
    assert.ok(resumed)
    await act(async () => select('scroll-profile-link').click())
    assert.ok(Lenis.get(html))
    assert.notEqual(Lenis.get(html), resumed)
    await act(async () => select('scroll-landing-link').click())
    assert.equal(Lenis.get(html), undefined)
    assert.equal(observers.size, 0)
    assert.equal(html.classList.contains('lenis'), false)
    assert.deepEqual(browserErrors, [])
  } finally {
    await act(async () => root.unmount())
  }
})
