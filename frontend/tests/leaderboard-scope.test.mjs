import assert from 'node:assert/strict'
import { after, test } from 'node:test'
import { fileURLToPath } from 'node:url'
import React from 'react'
import { renderToString } from 'react-dom/server'
import { MemoryRouter } from 'react-router-dom'
import { JSDOM } from 'jsdom'
import { createServer } from 'vite'

const server = await createServer({ root: fileURLToPath(new URL('../', import.meta.url)), server: { middlewareMode: true, hmr: false, ws: false }, optimizeDeps: { noDiscovery: true }, appType: 'custom' })
after(() => server.close())
const { LeaderboardPage } = await server.ssrLoadModule('/src/pages/app/LeaderboardPage.tsx')
const { HomeDashboard } = await server.ssrLoadModule('/src/pages/app/HomeDashboard.tsx')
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
  join_code: null, removed_at: null, enrolled: true, totalxp: 0, currentlevel: 1,
  sandbox_runs: 0, quests_completed: 0,
}
const unexpectedAction = async () => { throw new Error('Rendering leaderboard scope must not change the selected environment.') }

test('dashboard starting links follow the profile category while both learning modes remain available', () => {
  for (const [userType, primary, secondary] of [['student', '/campaign', '/tutorials'], ['professional', '/sandbox', '/campaign']]) {
    const markup = renderToString(React.createElement(MemoryRouter, null,
      React.createElement(AuthContext.Provider, { value: { user: { ...user, userType }, isGuest: false, isAdmin: false } },
        React.createElement(ClassroomContext.Provider, { value: {
          enabled: true, isProfessor: false, section: null,
          selectSection: unexpectedAction, refreshSection: unexpectedAction,
        } }, React.createElement(HomeDashboard)))))
    const dom = new JSDOM(markup)
    try {
      assert.equal(dom.window.document.querySelector('[data-testid="home-recommended-start"]').getAttribute('href'), primary)
      assert.equal(dom.window.document.querySelector('[data-testid="home-recommended-secondary"]').getAttribute('href'), secondary)
      assert.equal(dom.window.document.querySelector('[data-testid="home-starting-profile"]').getAttribute('href'), '/profile')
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
