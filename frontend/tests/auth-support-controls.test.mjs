import assert from 'node:assert/strict'
import { after, test } from 'node:test'
import { fileURLToPath } from 'node:url'
import { JSDOM } from 'jsdom'
import { createServer } from 'vite'

const dom = new JSDOM('<body></body>', { url: 'http://localhost/' })
const globals = {
  window: dom.window, document: dom.window.document, navigator: dom.window.navigator,
  Node: dom.window.Node, HTMLElement: dom.window.HTMLElement,
  HTMLInputElement: dom.window.HTMLInputElement, HTMLTextAreaElement: dom.window.HTMLTextAreaElement,
  HTMLSelectElement: dom.window.HTMLSelectElement, HTMLLabelElement: dom.window.HTMLLabelElement,
  IS_REACT_ACT_ENVIRONMENT: true,
}
const previous = new Map(Object.keys(globals).map(key => [key, Object.getOwnPropertyDescriptor(globalThis, key)]))
for (const [key, value] of Object.entries(globals)) Object.defineProperty(globalThis, key, { configurable: true, writable: true, value })
const React = await import('react')
const { act } = React
const { createRoot } = await import('react-dom/client')
const { MemoryRouter } = await import('react-router-dom')
const server = await createServer({
  root: fileURLToPath(new URL('../', import.meta.url)),
  server: { middlewareMode: true, hmr: false, ws: false },
  optimizeDeps: { noDiscovery: true }, appType: 'custom',
})
const { LoginPage } = await server.ssrLoadModule('/src/pages/public/Loginpage.tsx')
const { SignupPage } = await server.ssrLoadModule('/src/pages/public/Signuppage.tsx')
const { AuthContext } = await server.ssrLoadModule('/src/components/AuthContext.ts')
const { LearnerSupportChat } = await server.ssrLoadModule('/src/components/SupportChat.tsx')
const { applySupportControl } = await server.ssrLoadModule('/src/services/supportControl.ts')

after(async () => {
  await server.close()
  dom.window.close()
  for (const [key, descriptor] of previous) {
    if (descriptor) Object.defineProperty(globalThis, key, descriptor)
    else delete globalThis[key]
  }
})

const unexpectedAccountAction = () => { throw new Error('Visibility controls must not submit or navigate.') }
const account = {
  login: unexpectedAccountAction, signup: unexpectedAccountAction,
  continueAsGuest: unexpectedAccountAction, goBack: unexpectedAccountAction,
}
const select = id => {
  const element = dom.window.document.querySelector(`[data-testid="${id}"]`)
  assert.ok(element, `Missing control ${id}`)
  return element
}

async function fill(element, value) {
  const prototype = element instanceof dom.window.HTMLTextAreaElement ? dom.window.HTMLTextAreaElement.prototype : dom.window.HTMLInputElement.prototype
  await act(async () => {
    Object.getOwnPropertyDescriptor(prototype, 'value').set.call(element, value)
    element.dispatchEvent(new dom.window.Event('input', { bubbles: true }))
  })
}

for (const [Page, fields] of [[LoginPage, ['login-secret-code']], [SignupPage, ['signup-password', 'signup-confirm-password']]]) {
  test(`${Page.name} reveals and masks each secret independently without losing values or allowing remote edits`, async () => {
    const container = dom.window.document.createElement('div')
    dom.window.document.body.append(container)
    const root = createRoot(container)
    try {
      await act(async () => root.render(React.createElement(MemoryRouter, null,
        React.createElement(AuthContext.Provider, { value: account }, React.createElement(Page)))))
      for (const id of fields) {
        const input = dom.window.document.getElementById(id)
        const toggle = select(`${id}-visibility-toggle`)
        assert.equal(input.type, 'password')
        assert.equal(toggle.type, 'button')
        await fill(input, 'C0deSense!Demo')
        await act(async () => toggle.click())
        assert.equal(input.type, 'text')
        assert.equal(input.value, 'C0deSense!Demo')
        assert.equal(toggle.getAttribute('aria-pressed'), 'true')
        for (const otherId of fields.filter(value => value !== id)) assert.equal(dom.window.document.getElementById(otherId).type, 'password')
        await act(async () => input.focus())
        assert.throws(() => applySupportControl({ kind: 'text', value: 'Remote replacement' }), /non-sensitive text field/)
        assert.equal(input.value, 'C0deSense!Demo')
        await act(async () => toggle.click())
        assert.equal(input.type, 'password')
        assert.equal(input.value, 'C0deSense!Demo')
        assert.equal(toggle.getAttribute('aria-pressed'), 'false')
      }
      assert.equal(container.querySelector('[role="alert"]'), null)
    } finally { await act(async () => root.unmount()); container.remove() }
  })
}

test('signup password requirements react to Unicode length, common passwords and matching passphrases while typing', async () => {
  const container = dom.window.document.createElement('div')
  dom.window.document.body.append(container)
  const root = createRoot(container)
  try {
    await act(async () => root.render(React.createElement(MemoryRouter, null,
      React.createElement(AuthContext.Provider, { value: account }, React.createElement(SignupPage)))))
    const password = dom.window.document.getElementById('signup-password')
    const confirmation = dom.window.document.getElementById('signup-confirm-password')
    await fill(password, '🐈'.repeat(4))
    assert.equal(select('signup-password-length').dataset.met, 'false')
    await fill(password, 'PASSWORD')
    assert.equal(select('signup-password-length').dataset.met, 'true')
    assert.equal(select('signup-password-common').dataset.met, 'false')
    await fill(password, 'a unique space filled passphrase')
    await fill(confirmation, 'a different passphrase')
    assert.equal(select('signup-password-common').dataset.met, 'true')
    assert.equal(select('signup-password-match').dataset.met, 'false')
    await fill(confirmation, 'a unique space filled passphrase')
    assert.equal(select('signup-password-match').dataset.met, 'true')
    assert.equal(password.value, 'a unique space filled passphrase')
  } finally { await act(async () => root.unmount()); container.remove() }
})

test('learner chat keeps its draft and new messages while hidden and can send after reopening', async () => {
  const container = dom.window.document.createElement('div')
  dom.window.document.body.append(container)
  const root = createRoot(container)
  const sent = []
  const props = {
    id: 'learner-support-chat', peerName: 'Professor', userId: 'learner', disabled: false,
    messages: [{ id: 'first', senderId: 'professor', text: 'Please open the Sandbox.' }],
    onSend: async text => { sent.push(text) },
  }
  try {
    await act(async () => root.render(React.createElement(LearnerSupportChat, props)))
    const panel = select('learner-support-chat-panel')
    const input = select('learner-support-chat-input')
    assert.equal(panel.open, true)
    await fill(input, 'I have opened the Sandbox.')
    await act(async () => select('learner-support-chat-toggle').click())
    assert.equal(panel.open, false)
    await act(async () => root.render(React.createElement(LearnerSupportChat, {
      ...props, messages: [...props.messages, { id: 'second', senderId: 'professor', text: 'Now select Analyze.' }],
    })))
    assert.equal(panel.open, false)
    assert.equal(select('learner-support-chat-input'), input)
    assert.equal(input.value, 'I have opened the Sandbox.')
    assert.match(select('learner-support-chat-messages').textContent, /Now select Analyze\./)
    await act(async () => select('learner-support-chat-toggle').click())
    assert.equal(panel.open, true)
    await act(async () => select('learner-support-chat-send').click())
    assert.deepEqual(sent, ['I have opened the Sandbox.'])
    assert.equal(input.value, '')
  } finally { await act(async () => root.unmount()); container.remove() }
})
