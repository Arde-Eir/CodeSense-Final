import assert from 'node:assert/strict'
import { after, test } from 'node:test'
import { fileURLToPath } from 'node:url'
import React from 'react'
import { renderToString } from 'react-dom/server'
import { MemoryRouter } from 'react-router-dom'
import { JSDOM } from 'jsdom'
import { createServer } from './helpers/viteTestServer.mjs'

const server = await createServer({ root: fileURLToPath(new URL('../', import.meta.url)), server: { middlewareMode: true, hmr: false, ws: false }, optimizeDeps: { noDiscovery: true }, appType: 'custom' })
after(() => server.close())
const { SupabaseQuotaWarning } = await server.ssrLoadModule('/src/components/SupabaseQuotaWarning.tsx')
const { ClassroomRecordingStorage } = await server.ssrLoadModule('/src/components/ClassroomRecordingStorage.tsx')
const { AuthContext } = await server.ssrLoadModule('/src/components/AuthContext.ts')
const { ClassroomContext } = await server.ssrLoadModule('/src/components/ClassroomState.ts')
const notices = await server.ssrLoadModule('/src/services/supabaseQuotaNotices.ts')
const { ClassroomTeachingControls } = await server.ssrLoadModule('/src/components/ClassroomTeachingControls.tsx')
const { ClassroomTeachingExamples } = await server.ssrLoadModule('/src/components/ClassroomTeachingExamples.tsx')
const { SectionStandings } = await server.ssrLoadModule('/src/pages/app/SectionStandings.tsx')
const { ClassroomProgressPage } = await server.ssrLoadModule('/src/pages/app/ClassroomProgressPage.tsx')
const sectionId = '20000000-0000-0000-0000-000000000001'
const user = { id: '10000000-0000-0000-0000-000000000001', userType: 'student' }

function renderNotice(auth, classroom, content, path) {
  return new JSDOM(renderToString(React.createElement(MemoryRouter, { initialEntries: [path] }, React.createElement(AuthContext.Provider, { value: auth },
    React.createElement(ClassroomContext.Provider, { value: classroom }, content)))))
}

test('students, ordinary Professional accounts, guests and signed-out users receive no warnings or reminders', () => {
  const sessions = [
    { user, isAdmin: false, isGuest: false },
    { user: { ...user, userType: 'professional' }, isAdmin: false, isGuest: false },
    { user, isAdmin: false, isGuest: true },
    { user: null, isAdmin: false, isGuest: false },
    undefined,
  ]
  for (const auth of sessions) {
    const dom = renderNotice(auth, { isProfessor: false, section: { id: sectionId, can_manage: false } },
      React.createElement(React.Fragment, null, ...Object.entries(notices).map(([id, notice]) => React.createElement(SupabaseQuotaWarning, { key: id, id, notice }))), '/classroom/teaching')
    try {
      const document = dom.window.document
      assert.equal(document.querySelector('.supabase-quota-warning'), null)
      assert.equal(document.body.textContent, '')
    } finally { dom.window.close() }
  }
})

test('warnings appear only in authenticated staff workspaces and never in global or public previews', () => {
  for (const [auth, classroom, path, allowed] of [
    [{ user, isAdmin: true, isGuest: false }, null, '/admin', true],
    [{ user, isAdmin: true, isGuest: false }, null, '/home', false],
    [{ user, isAdmin: false, isGuest: false }, { isProfessor: true, section: null }, '/home', false],
    [{ user, isAdmin: false, isGuest: false }, { isProfessor: true, section: { can_manage: true } }, '/sandbox', true],
    [{ user, isAdmin: false, isGuest: false }, { isProfessor: false, section: { can_manage: true } }, '/progress', true],
    [{ user: null, isAdmin: false, isGuest: false }, { isProfessor: true }, '/admin', false],
    [{ user, isAdmin: true, isGuest: true }, { isProfessor: true }, '/admin', false],
    [{ user, isAdmin: true, isGuest: false }, { isProfessor: true, section: { can_manage: true } }, '/sandbox/preview', false],
    [{ user, isAdmin: true, isGuest: false }, { isProfessor: true, section: { can_manage: true } }, '/login', false],
  ]) {
    const dom = renderNotice(auth, classroom, React.createElement(SupabaseQuotaWarning, { id: 'quota', notice: notices.recordingQuota }), path)
    try {
      assert.equal(dom.window.document.querySelector('.supabase-quota-allowance') !== null, allowed)
      assert.equal(dom.window.document.querySelector('a') !== null, allowed)
    } finally { dom.window.close() }
  }
})

test('recording storage polling is mounted only for signed-in managers of the displayed classroom', () => {
  for (const [auth, classroom, allowed] of [
    [{ user, isAdmin: false, isGuest: false }, { isProfessor: false, section: { id: sectionId, can_manage: false } }, false],
    [{ user, isAdmin: false, isGuest: false }, { isProfessor: true, section: { id: sectionId, can_manage: true } }, true],
    [{ user, isAdmin: true, isGuest: false }, { isProfessor: true, section: { id: sectionId, can_manage: true } }, true],
    [{ user, isAdmin: false, isGuest: false }, { isProfessor: true, section: { id: sectionId, can_manage: false } }, false],
    [{ user, isAdmin: true, isGuest: false }, { isProfessor: true, section: { id: 'another-section', can_manage: true } }, false],
    [{ user: null, isAdmin: false, isGuest: false }, { isProfessor: false, section: null }, false],
  ]) {
    const dom = renderNotice(auth, classroom, React.createElement(ClassroomRecordingStorage, { sectionId }), '/classroom/teaching')
    try { assert.equal(dom.window.document.querySelector('[data-testid="teaching-storage-warning"]') !== null, allowed) }
    finally { dom.window.close() }
  }
})

test('classroom controls, examples, standings and insights select different feature notices', () => {
  const section = { id: sectionId, name: 'Class A', term: 'First semester', can_manage: true, archived_at: null, professor_name: 'Professor A', professor_email: 'professor@example.com' }
  const unexpectedAction = () => { throw new Error('Rendering quota notices must not open or save an example.') }
  const dom = renderNotice({ user, isAdmin: false, isGuest: false }, { isProfessor: true, section }, React.createElement(React.Fragment, null,
    React.createElement(ClassroomTeachingControls),
    React.createElement(ClassroomTeachingExamples, { materials: [], onOpenSource: unexpectedAction }),
    React.createElement(SectionStandings),
    React.createElement(ClassroomProgressPage)), '/classroom/teaching')
  try {
    const descriptions = []
    for (const [id, notice] of [
      ['teaching-quota', notices.recordingQuota],
      ['teaching-examples-quota', notices.teachingExamplesQuota],
      ['section-standings-quota', notices.standingsQuota],
      ['classroom-insights-quota', notices.classroomInsightsQuota],
    ]) {
      const details = dom.window.document.querySelector(`[data-testid="${id}-details"]`)
      assert.ok(details, `Missing contextual warning ${id}`)
      assert.equal(details.querySelector('strong').textContent, notice.title)
      assert.ok(details.textContent.includes(notice.description))
      descriptions.push(notice.description)
    }
    assert.equal(new Set(descriptions).size, descriptions.length)
    assert.equal(dom.window.document.querySelector('[data-testid="classroom-records-quota"]'), null)
  } finally { dom.window.close() }
})
