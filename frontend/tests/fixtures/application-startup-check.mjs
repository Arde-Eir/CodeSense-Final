const check = (condition, message) => { if (!condition) throw new Error(message) }
const byId = id => document.querySelector(`[data-testid="${id}"]`)
const until = async (condition, message) => {
  const deadline = performance.now() + 30000
  while (!condition()) {
    check(performance.now() < deadline, `${message} at ${location.pathname}`)
    await new Promise(resolve => requestAnimationFrame(resolve))
  }
}
const click = async id => {
  const target = byId(id)
  check(target && !target.disabled, `Missing or disabled ${id}`)
  target.click()
  await new Promise(resolve => requestAnimationFrame(resolve))
}
const navigate = async (path, ready) => {
  history.pushState(null, '', path)
  dispatchEvent(new PopStateEvent('popstate'))
  await until(ready, `Page did not become ready: ${path}`)
}

async function run() {
  await until(() => document.querySelector('[data-testid="source-code-editor"] .monaco-editor'), 'The real Sandbox editor did not mount')
  const editor = byId('source-code-editor').getBoundingClientRect()
  check(editor.width > 200 && editor.height > 100, 'The real editor has no usable layout')
  await click('sandbox-mode-build')
  await until(() => byId('flow-add-process'), 'The real flowchart controls did not mount')
  await click('flow-add-process')
  await until(() => byId('flow-node-label'), 'The flowchart node editor did not open')
  await click('flow-node-save')
  await click('sandbox-mode-analyze')
  await until(() => byId('source-code-editor'), 'Returning from Build lost the editor')
  await click('sandbox-exit')
  await until(() => byId('home-explore-sandbox'), 'Sandbox Exit did not open Home')
  await click('home-explore-sandbox')
  await until(() => byId('source-code-editor'), 'Home could not reopen Sandbox')

  const pages = [
    { path: '/', id: 'landing-page' }, { path: '/login', id: 'login-form' },
    { path: '/signup', selector: '#signup-form' }, { path: '/forgot-password', id: 'forgot-password-form' },
    { path: '/manual', id: 'manual-page' }, { path: '/tutorials', id: 'tutorials-page' },
    { path: '/patch-notes', id: 'patch-notes-page' }, { path: '/leaderboard', id: 'global-leaderboard' },
    { path: '/welcome', id: 'welcome-start' }, { path: '/sandbox/preview', id: 'sandbox-preview' },
  ]
  for (const page of pages) await navigate(page.path, () => page.id ? byId(page.id) : document.querySelector(page.selector))
  const protectedPages = ['/campaign', '/progress', '/profile', '/classrooms', '/classroom/teaching', '/admin-access-request']
  for (const path of protectedPages) await navigate(path, () => location.pathname === '/signup' && document.getElementById('signup-form'))
  await navigate('/admin', () => location.pathname === '/login' && byId('login-form'))
  await navigate('/sandbox', () => byId('source-code-editor'))
  check(document.getElementById('root').childElementCount > 0, 'Navigation left an empty application root')
  return { publicPages: pages.length, protectedPages: protectedPages.length + 1, editor: true, flowchart: true }
}

run().then(result => fetch('/__startup-result', { method: 'POST', body: JSON.stringify({ ok: true, ...result }) }))
  .catch(error => fetch('/__startup-result', { method: 'POST', body: JSON.stringify({ ok: false, error: error.stack }) }))
