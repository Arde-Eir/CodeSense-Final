import assert from 'node:assert/strict'
import { after, test } from 'node:test'
import { fileURLToPath } from 'node:url'
import React, { act } from 'react'
import { createRoot } from 'react-dom/client'
import { MemoryRouter } from 'react-router-dom'
import { JSDOM } from 'jsdom'
import { createServer } from './helpers/viteTestServer.mjs'

const server = await createServer({ root: fileURLToPath(new URL('../', import.meta.url)), server: { middlewareMode: true, hmr: false, ws: false }, optimizeDeps: { noDiscovery: true }, appType: 'custom' })
after(() => server.close())
const { ClassroomDisclosure } = await server.ssrLoadModule('/src/components/ClassroomDisclosure.tsx')
const { ClassroomEnvironment } = await server.ssrLoadModule('/src/components/ClassroomEnvironment.tsx')
const { ClassroomTeachingControls } = await server.ssrLoadModule('/src/components/ClassroomTeachingControls.tsx')
const { ClassroomTeachingExamples } = await server.ssrLoadModule('/src/components/ClassroomTeachingExamples.tsx')
const { ClassroomContext } = await server.ssrLoadModule('/src/components/ClassroomState.ts')
const { ClassroomTeachingContext } = await server.ssrLoadModule('/src/components/ClassroomTeachingState.ts')
const section = { id: 'class-a', name: 'Class A', term: 'First semester', can_manage: true, archived_at: null, removed_at: null, professor_name: 'Professor A', professor_email: 'professor@example.com' }

function environment() {
  const dom = new JSDOM('<div id="root"></div>', { url: 'http://localhost' })
  const globals = { window: dom.window, document: dom.window.document, Node: dom.window.Node, IS_REACT_ACT_ENVIRONMENT: true }
  const previous = new Map(Object.keys(globals).map(key => [key, Object.getOwnPropertyDescriptor(globalThis, key)]))
  for (const [key, value] of Object.entries(globals)) Object.defineProperty(globalThis, key, { configurable: true, writable: true, value })
  const root = createRoot(dom.window.document.getElementById('root'))
  const select = id => dom.window.document.querySelector(`[data-testid="${id}"]`)
  const click = async id => { const target = select(id); assert.ok(target, `Missing ${id}`); await act(async () => target.click()) }
  const render = async content => { await act(async () => root.render(React.createElement(MemoryRouter, null, React.createElement(ClassroomContext.Provider, { value: { isProfessor: true, section } }, content)))) }
  const close = async () => {
    await act(async () => root.unmount())
    dom.window.close()
    for (const [key, descriptor] of previous) {
      if (descriptor) Object.defineProperty(globalThis, key, descriptor)
      else delete globalThis[key]
    }
  }
  return { dom, select, click, render, close }
}

test('classroom details start compact while keeping classroom and professor identity visible', async () => {
  const env = environment()
  try {
    await env.render(React.createElement(ClassroomEnvironment))
    assert.equal(env.select('classroom-environment-details-body').hidden, true)
    assert.equal(env.select('classroom-environment-name').closest('[hidden]'), null)
    assert.equal(env.select('classroom-environment-open').closest('[hidden]'), null)
    assert.ok(env.select('classroom-environment-details-toggle').textContent.includes(section.professor_name))
    await env.click('classroom-environment-details-toggle')
    assert.equal(env.select('classroom-environment-details-body').hidden, false)
    assert.equal(env.select('classroom-environment-details-toggle').getAttribute('aria-expanded'), 'true')
    await env.click('classroom-environment-details-toggle')
    assert.equal(env.select('classroom-environment-details-body').hidden, true)
  } finally { await env.close() }
})

test('minimizing a player preserves its mounted DOM and current playback position', async () => {
  const env = environment()
  try {
    await env.render(React.createElement(ClassroomDisclosure, { id: 'player', title: 'Live video', actions: null, initiallyExpanded: true }, React.createElement('video', { 'data-testid': 'video' })))
    const video = env.select('video')
    video.currentTime = 42
    await env.click('player-toggle')
    assert.equal(env.select('player-body').hidden, true)
    assert.equal(env.select('video'), video)
    assert.equal(video.currentTime, 42)
    await env.click('player-toggle')
    assert.equal(env.select('player-body').hidden, false)
    assert.equal(env.select('video'), video)
    assert.equal(video.currentTime, 42)
  } finally { await env.close() }
})

test('recording controls preserve microphone selection and keep Stop available while minimized', async () => {
  const env = environment()
  let stopped = 0
  const idle = { lesson: null, busy: false, error: null, warning: null, stop: async () => { stopped++ } }
  try {
    await env.render(React.createElement(ClassroomTeachingContext.Provider, { value: idle }, React.createElement(ClassroomTeachingControls)))
    assert.equal(env.select('teaching-controls-body').hidden, true)
    await env.click('teaching-controls-toggle')
    await env.click('teaching-microphone')
    assert.equal(env.select('teaching-microphone').checked, true)
    await env.click('teaching-controls-toggle')
    await env.click('teaching-controls-toggle')
    assert.equal(env.select('teaching-microphone').checked, true)
    await env.click('teaching-controls-toggle')
    await env.render(React.createElement(ClassroomTeachingContext.Provider, { value: { ...idle, lesson: { title: 'Loops' }, viewers: 12, savedParts: 2, sourceSize: '1920×1080' } }, React.createElement(ClassroomTeachingControls)))
    assert.equal(env.select('teaching-controls-body').hidden, true)
    assert.equal(env.select('teaching-stop').closest('[hidden]'), null)
    assert.equal(stopped, 0)
    await env.click('teaching-stop')
    assert.equal(stopped, 1)
  } finally { await env.close() }
})

test('large example libraries show ten collapsed rows per page and preserve open rows on refresh', async () => {
  const env = environment()
  const materials = Array.from({ length: 25 }, (_, index) => ({ id: `example-${index}`, kind: 'sandbox', title: `Example ${index}`, source: `int value = ${index};`, questId: null, theory: null, createdAt: '2026-12-07T00:00:00Z' }))
  let opened = null
  const onOpenSource = material => { opened = material.id }
  const rows = () => env.dom.window.document.querySelectorAll('[data-testid^="teaching-example-example-"][data-testid$="-toggle"]')
  try {
    await env.render(React.createElement(ClassroomTeachingExamples, { materials, onOpenSource }))
    assert.equal(env.select('teaching-examples-body').hidden, true)
    await env.click('teaching-examples-toggle')
    assert.equal(rows().length, 10)
    assert.equal(env.select('teaching-example-example-0-body').hidden, true)
    await env.click('teaching-example-example-0-toggle')
    await env.click('teaching-open-source-example-0')
    assert.equal(opened, 'example-0')
    await env.render(React.createElement(ClassroomTeachingExamples, { materials: materials.map(material => ({ ...material })), onOpenSource }))
    assert.equal(env.select('teaching-example-example-0-body').hidden, false)
    await env.click('teaching-examples-next')
    assert.equal(rows().length, 10)
    assert.equal(env.select('teaching-example-example-0-toggle'), null)
    await env.click('teaching-examples-next')
    assert.equal(rows().length, 5)
    assert.equal(env.select('teaching-examples-next').disabled, true)
    await env.click('teaching-examples-previous')
    assert.equal(rows().length, 10)
  } finally { await env.close() }
})
