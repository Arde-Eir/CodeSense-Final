import assert from 'node:assert/strict'
import { after, test } from 'node:test'
import { fileURLToPath } from 'node:url'
import React, { act } from 'react'
import { createRoot } from 'react-dom/client'
import { MemoryRouter, useLocation } from 'react-router-dom'
import { JSDOM } from 'jsdom'
import { createServer } from './helpers/viteTestServer.mjs'

const server = await createServer({ root: fileURLToPath(new URL('../', import.meta.url)), server: { middlewareMode: true, hmr: false, ws: false }, optimizeDeps: { noDiscovery: true }, appType: 'custom' })
after(() => server.close())
const { default: ClassroomGameDemoPage } = await server.ssrLoadModule('/src/pages/app/ClassroomGameDemoPage.tsx')
const { ProfessorModeToggle } = await server.ssrLoadModule('/src/components/ProfessorModeToggle.tsx')
const { AuthContext } = await server.ssrLoadModule('/src/components/AuthContext.ts')
const { ClassroomContext } = await server.ssrLoadModule('/src/components/ClassroomState.ts')
const { ClassroomTeachingContext } = await server.ssrLoadModule('/src/components/ClassroomTeachingState.ts')
const questId = '40000000-0000-0000-0000-000000000001'
const Location = () => React.createElement('output', { 'data-testid': 'current-route' }, useLocation().pathname)

test('sample games complete and reset locally, and professor switching respects account type and live lessons', async () => {
  const dom = new JSDOM('<div id="root"></div>', { url: 'http://localhost' })
  const globals = { window: dom.window, document: dom.window.document, Node: dom.window.Node, IS_REACT_ACT_ENVIRONMENT: true }
  const previous = new Map(Object.keys(globals).map(key => [key, Object.getOwnPropertyDescriptor(globalThis, key)]))
  for (const [key, value] of Object.entries(globals)) Object.defineProperty(globalThis, key, { configurable: true, writable: true, value })
  const root = createRoot(dom.window.document.getElementById('root'))
  const select = id => dom.window.document.querySelector(`[data-testid="${id}"]`)
  const click = async id => { const target = select(id); assert.ok(target, `Missing ${id}`); await act(async () => target.click()) }
  const workspace = { enabled: true, section: null, isProfessor: false }
  const render = async (content, auth, classroom, teaching) => {
    await act(async () => root.render(React.createElement(MemoryRouter, { initialEntries: [`/classroom/game-demo?questId=${questId}`] },
      React.createElement(AuthContext.Provider, { value: auth },
        React.createElement(ClassroomContext.Provider, { value: classroom },
          React.createElement(ClassroomTeachingContext.Provider, { value: teaching }, content))), React.createElement(Location))))
  }
  const professional = { user: { userType: 'professional' }, isAdmin: false, isGuest: false }
  try {
    await render(React.createElement(ClassroomGameDemoPage), professional, workspace, null)
    assert.equal(select('demo-back-theory').getAttribute('href'), `/classroom/theory/${questId}`)
    await click('drag-item-apple'); await click('drop-zone-fruit')
    await click('drag-item-carrot'); await click('drop-zone-vegetable')
    await click('drag-check')
    await act(async () => new Promise(resolve => setTimeout(resolve, 750)))
    assert.ok(select('demo-result').textContent.includes('2/2'))
    await click('demo-reset')
    assert.equal(select('demo-result'), null)
    assert.equal(select('drag-check').disabled, true)

    await click('demo-tab-mc')
    await click('mc-option-0'); await click('mc-finish')
    await act(async () => new Promise(resolve => setTimeout(resolve, 450)))
    assert.ok(select('demo-result').textContent.includes('1/1'))
    await click('demo-tab-ordering')
    assert.equal(select('demo-result'), null)
    const order = () => [...dom.window.document.querySelectorAll('[data-testid^="ordering-row-"]')].map(row => row.dataset.testid.replace('ordering-row-', ''))
    for (const [position, id] of ['wash', 'pack', 'enjoy'].entries()) {
      while (order().indexOf(id) > position) await click(`ordering-up-${id}`)
    }
    await click('ordering-check')
    await act(async () => new Promise(resolve => setTimeout(resolve, 750)))
    assert.ok(select('demo-result').textContent.includes('1/1'))
    await click('demo-tab-code_fill')
    assert.ok(select('code-fill-input-0'))
    assert.equal(select('code-fill-check').disabled, true)
    await click('demo-back-theory')
    assert.equal(select('current-route').textContent, `/classroom/theory/${questId}`)

    const toggle = React.createElement(ProfessorModeToggle)
    await render(toggle, professional, workspace, null)
    assert.equal(select('professor-mode-toggle').getAttribute('aria-pressed'), 'false')
    await render(toggle, professional, { ...workspace, isProfessor: true }, null)
    assert.equal(select('professor-mode-toggle').getAttribute('aria-pressed'), 'true')
    await render(toggle, professional, { ...workspace, isProfessor: true }, { lesson: { id: 'live' } })
    assert.equal(select('professor-mode-toggle').disabled, true)
    await render(toggle, { ...professional, user: { userType: 'student' } }, workspace, null)
    assert.equal(select('professor-mode-toggle'), null)
    await render(toggle, { ...professional, isAdmin: true }, workspace, null)
    assert.equal(select('professor-mode-toggle'), null)
  } finally {
    await act(async () => root.unmount())
    dom.window.close()
    for (const [key, descriptor] of previous) {
      if (descriptor) Object.defineProperty(globalThis, key, descriptor)
      else delete globalThis[key]
    }
  }
})
