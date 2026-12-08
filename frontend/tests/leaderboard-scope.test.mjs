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
const { LeaderboardPage } = await server.ssrLoadModule('/src/pages/app/LeaderboardPage.tsx')
const { HomeDashboard } = await server.ssrLoadModule('/src/pages/app/HomeDashboard.tsx')
const { ProgressPage } = await server.ssrLoadModule('/src/pages/app/Progresspage.tsx')
const { ClassroomActivityGate } = await server.ssrLoadModule('/src/components/ClassroomContext.tsx')
const { AuthContext } = await server.ssrLoadModule('/src/components/AuthContext.ts')
const { ClassroomContext } = await server.ssrLoadModule('/src/components/ClassroomState.ts')

const user = {
  id: '10000000-0000-0000-0000-000000000001', playerName: 'Learner', secretCode: '',
  totalXP: 500, currentLevel: 1, characterType: 'squire', userType: 'student',
  createdAt: new Date('2026-01-01'), lastActive: new Date('2026-01-01'),
}
const section = {
  id: '20000000-0000-0000-0000-000000000001', name: 'IT 1-A', term: 'Semester 1',
  owner_id: '10000000-0000-0000-0000-000000000002', archived_at: null, can_manage: false,
  professor_name: 'Professor A', professor_email: 'professor-a@example.com',
  join_code: null, removed_at: null, enrolled: true, totalxp: 0, currentlevel: 1,
  sandbox_runs: 0, quests_completed: 0,
}
const unexpectedAction = async () => { throw new Error('Rendering leaderboard scope must not change the selected environment.') }

test('professors can demonstrate Sandbox and Campaign without enrollment while student access checks remain enforced', () => {
  const professor = { ...section, can_manage: true, enrolled: false }
  for (const [selected, allowed] of [
    [null, true], [section, true], [professor, true],
    [{ ...professor, archived_at: '2026-12-01' }, true],
    [{ ...section, enrolled: false }, false],
    [{ ...section, removed_at: '2026-12-01' }, false],
    [{ ...section, archived_at: '2026-12-01' }, false],
  ]) {
      const markup = renderToString(React.createElement(MemoryRouter, null,
        React.createElement(ClassroomContext.Provider, { value: { section: selected } },
          React.createElement(ClassroomActivityGate, null, React.createElement('div', { 'data-testid': 'learning-content' })))))
      const dom = new JSDOM(markup)
      try { assert.equal(dom.window.document.querySelector('[data-testid="learning-content"]') !== null, allowed) }
      finally { dom.window.close() }
  }
})

test('progress selects learning insights for managers and the learner report for students and personal practice', () => {
  for (const selected of [null, section, { ...section, can_manage: true, enrolled: false }]) {
    const markup = renderToString(React.createElement(MemoryRouter, { initialEntries: ['/progress'] },
      React.createElement(AuthContext.Provider, { value: { user } },
        React.createElement(ClassroomContext.Provider, { value: { section: selected } }, React.createElement(ProgressPage)))))
    const dom = new JSDOM(markup)
    try {
      assert.equal(dom.window.document.querySelector('[data-testid="classroom-progress"]') !== null, selected?.can_manage === true)
      if (selected?.can_manage) {
        assert.equal(dom.window.document.querySelector('[data-testid="classroom-nav-progress"]').getAttribute('aria-current'), 'page')
        assert.equal(dom.window.document.querySelector('[data-testid="classroom-environment-name"]').textContent, selected.name)
        assert.equal(dom.window.document.querySelector('[data-testid="classroom-nav-campaign"]').getAttribute('href'), '/campaign')
        assert.equal(dom.window.document.querySelector('[data-testid="classroom-nav-teaching"]').getAttribute('href'), '/classroom/teaching')
        assert.equal(dom.window.document.querySelector('[data-testid^="classroom-progress-records-"]'), null)
      }
    } finally { dom.window.close() }
  }
})

test('dashboard follows the active classroom for students and professors and clears it in personal practice', () => {
  for (const canManage of [false, true]) {
    for (const selected of [null, { ...section, can_manage: canManage }, null]) {
      const markup = renderToString(React.createElement(MemoryRouter, null,
        React.createElement(AuthContext.Provider, { value: { user, isGuest: false, isAdmin: false } },
          React.createElement(ClassroomContext.Provider, { value: {
            enabled: true, isProfessor: canManage, section: selected,
            selectSection: unexpectedAction, refreshSection: unexpectedAction,
          } }, React.createElement(HomeDashboard)))))
      const dom = new JSDOM(markup)
      try {
        const environment = dom.window.document.querySelector('[data-testid="classroom-environment"]')
        assert.equal(environment !== null, selected !== null)
        if (selected !== null) {
          assert.equal(environment.querySelector('[data-testid="classroom-environment-name"]').textContent, selected.name)
          assert.ok(environment.textContent.includes(selected.professor_name))
          assert.ok(environment.textContent.includes(selected.professor_email))
          assert.ok(environment.textContent.includes(canManage ? 'Professor workspace' : 'Student workspace'))
          assert.equal(environment.querySelector('[data-testid="classroom-environment-open"]').getAttribute('href'), '/classrooms')
        }
      } finally { dom.window.close() }
    }
  }
})

test('both profile categories can choose either learning mode from the dashboard', () => {
  for (const userType of ['student', 'professional']) {
    const markup = renderToString(React.createElement(MemoryRouter, null,
      React.createElement(AuthContext.Provider, { value: { user: { ...user, userType }, isGuest: false, isAdmin: false } },
        React.createElement(ClassroomContext.Provider, { value: {
          enabled: true, isProfessor: false, section: null,
          selectSection: unexpectedAction, refreshSection: unexpectedAction,
        } }, React.createElement(HomeDashboard)))))
    const dom = new JSDOM(markup)
    try {
      assert.equal(dom.window.document.querySelector('[data-testid="home-explore-sandbox"]').disabled, false)
      assert.equal(dom.window.document.querySelector('[data-testid="home-learn-campaign"]').disabled, false)
    } finally { dom.window.close() }
  }
})

test('personal practice keeps the global leaderboard with classrooms enabled and restores it after leaving a section', () => {
  for (const selected of [null, section, null]) {
    const markup = renderToString(React.createElement(MemoryRouter, null,
      React.createElement(AuthContext.Provider, { value: { user } },
        React.createElement(ClassroomContext.Provider, { value: {
          enabled: true, isProfessor: false, section: selected,
          selectSection: unexpectedAction, refreshSection: unexpectedAction,
        } }, React.createElement(LeaderboardPage)))))
    const dom = new JSDOM(markup)
    try {
      assert.equal(dom.window.document.querySelector('[data-testid="global-leaderboard"]') !== null, selected === null)
      assert.equal(dom.window.document.querySelector('[data-testid="section-standings"]') !== null, selected !== null)
    } finally { dom.window.close() }
  }
})
