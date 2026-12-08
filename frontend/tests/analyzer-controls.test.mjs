import assert from 'node:assert/strict'
import { after, test } from 'node:test'
import { readFile } from 'node:fs/promises'
import { createRequire } from 'node:module'
import { fileURLToPath } from 'node:url'
import { JSDOM } from 'jsdom'
import { createServer } from './helpers/viteTestServer.mjs'

const dom = new JSDOM('<div id="root"></div>', { url: 'http://localhost/admin' })
const globals = { window: dom.window, document: dom.window.document, navigator: dom.window.navigator, Node: dom.window.Node, HTMLElement: dom.window.HTMLElement, IS_REACT_ACT_ENVIRONMENT: true }
const saved = new Map(Object.keys(globals).map(key => [key, Object.getOwnPropertyDescriptor(globalThis, key)]))
for (const [key, value] of Object.entries(globals)) Object.defineProperty(globalThis, key, { configurable: true, writable: true, value })
const React = await import('react')
const { act } = React
const { createRoot } = await import('react-dom/client')
const server = await createServer({ root: fileURLToPath(new URL('../', import.meta.url)), server: { middlewareMode: true, hmr: false, ws: false }, optimizeDeps: { noDiscovery: true }, appType: 'custom' })
const { AnalyzerStudioControls } = await server.ssrLoadModule('/src/pages/admin/AnalyzerStudioControls.tsx')
const { validateGrammar } = createRequire(new URL('../../backend/package.json', import.meta.url))('./dist/analysis/grammarRuntime')
const grammar = await readFile(new URL('../../backend/grammar/cpp.pegjs', import.meta.url), 'utf8')
after(async () => {
  await server.close(); dom.window.close()
  for (const [key, descriptor] of saved) { if (descriptor) Object.defineProperty(globalThis, key, descriptor); else delete globalThis[key] }
})

test('professor controls support choosing, real validation, review, and separate backup and advanced tools', async () => {
  const root = createRoot(dom.window.document.getElementById('root'))
  let draft = { title: 'Teaching setup', notes: '', grammar, testSource: 'int main() { return 0; }', expectedRevisionId: null }
  let preview = null
  let testRun = null
  let applied = 0
  const select = id => {
    const element = dom.window.document.querySelector(`[data-testid="${id}"]`)
    assert.ok(element, `Expected ${id}`)
    return element
  }
  const render = () => root.render(React.createElement(AnalyzerStudioControls, {
    state: { ...draft, activeRevisionId: null, builtinGrammar: grammar, enabled: true, history: [], scope: { title: 'Foundations', supportedTopics: [], limitations: [] } },
    draft, preview, busy: false,
    onEdit: patch => { draft = { ...draft, ...patch }; render() },
    onTest: () => { testRun = validateGrammar(draft.grammar, draft.testSource).then(result => { preview = { checks: result.checks, astJson: JSON.stringify(result.ast) }; render() }); return testRun },
    onPublish: async () => { applied++ }, onReload: async () => {}, onSaveDraft: () => {}, onDownload: () => {}, onImport: async () => {}, onRestore: async () => {},
  }))
  try {
    await act(async () => render())
    assert.equal(select('analyzer-grammar').closest('section').hidden, true)
    await act(async () => select('analyzer-option-and').click())
    assert.equal(select('analyzer-option-and').checked, true)
    await act(async () => select('analyzer-option-and').click())
    assert.equal(draft.grammar, grammar)
    await act(async () => select('analyzer-next-test').click())
    assert.equal(select('analyzer-try-panel').hidden, false)
    assert.equal(select('analyzer-next-review').disabled, true)
    await act(async () => select('analyzer-test').click())
    assert.ok(testRun)
    await act(async () => { await testRun })
    assert.ok(preview)
    assert.equal(select('analyzer-next-review').disabled, false)
    await act(async () => select('analyzer-next-review').click())
    assert.equal(select('analyzer-review-panel').hidden, false)
    await act(async () => select('analyzer-publish').click())
    assert.equal(applied, 1)
    await act(async () => select('analyzer-workspace-backups').click())
    assert.equal(select('analyzer-download-backup').closest('section').hidden, false)
    await act(async () => select('analyzer-workspace-advanced').click())
    assert.equal(select('analyzer-grammar').closest('section').hidden, false)
  } finally { await act(async () => root.unmount()) }
})
