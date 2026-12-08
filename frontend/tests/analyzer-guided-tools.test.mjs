import assert from 'node:assert/strict'
import { after, test } from 'node:test'
import { readFile } from 'node:fs/promises'
import { createRequire } from 'node:module'
import { fileURLToPath } from 'node:url'
import { createServer } from './helpers/viteTestServer.mjs'

const server = await createServer({ root: fileURLToPath(new URL('../', import.meta.url)), server: { middlewareMode: true, hmr: false, ws: false }, optimizeDeps: { noDiscovery: true }, appType: 'custom' })
after(() => server.close())
const { GUIDED_GRAMMAR_OPTIONS, ANALYZER_EXAMPLES, applyGrammarOption, grammarOptionStatus, removeGrammarOption } = await server.ssrLoadModule('/src/admin/analyzerStudioModel.ts')
const { createAnalyzerBackup, readAnalyzerBackup } = await server.ssrLoadModule('/src/services/analyzerBackups.ts')
const backendRequire = createRequire(new URL('../../backend/package.json', import.meta.url))
const { validateGrammar } = backendRequire('./dist/analysis/grammarRuntime')
const { tokenize } = backendRequire('./dist/analysis/lexer')
const builtin = await readFile(new URL('../../backend/grammar/cpp.pegjs', import.meta.url), 'utf8')

test('guided choices produce compatible real grammar and the ready-made programs parse', async () => {
  let grammar = builtin
  for (const option of GUIDED_GRAMMAR_OPTIONS) {
    assert.equal(grammarOptionStatus(grammar, option), 'available')
    grammar = applyGrammarOption(grammar, option)
    assert.equal(grammarOptionStatus(grammar, option), 'added')
    const result = await validateGrammar(grammar, option.example)
    assert.equal(result.checks, 5)
    assert.equal(result.ast.body[0].body[0].value.operator, option.id === 'and' ? '&&' : '||')
    assert.equal(tokenize(option.example).tokens.find(token => token.value === option.id).type, 'Operator')
  }
  for (const example of ANALYZER_EXAMPLES) assert.equal((await validateGrammar(grammar, example.source)).ast.type, 'Program')
  await validateGrammar(grammar, 'int main() { int android = 1; int order = 2; return android + order; }')
  const draft = { title: 'Professor configuration', notes: 'Word operators', grammar, testSource: GUIDED_GRAMMAR_OPTIONS[0].example, expectedRevisionId: '10000000-0000-0000-0000-000000000001' }
  const restored = readAnalyzerBackup(createAnalyzerBackup(draft), null)
  assert.equal(restored.grammar, grammar)
  assert.equal(restored.expectedRevisionId, null)
  assert.equal((await validateGrammar(restored.grammar, restored.testSource)).checks, 5)
  assert.equal(grammarOptionStatus(builtin, GUIDED_GRAMMAR_OPTIONS[0]), 'available')
  const reset = GUIDED_GRAMMAR_OPTIONS.reduce((current, option) => removeGrammarOption(current, option), grammar)
  assert.equal(reset, builtin)
  assert.equal((await validateGrammar(reset, ANALYZER_EXAMPLES[0].source)).checks, 5)
})

test('guided editing explicitly refuses duplicate or unfamiliar operator rules', () => {
  const option = GUIDED_GRAMMAR_OPTIONS[0]
  assert.throws(() => applyGrammarOption(applyGrammarOption(builtin, option), option), /already in this draft/)
  assert.throws(() => applyGrammarOption('Program = "custom"', option), /customized operator rule/)
  assert.throws(() => readAnalyzerBackup('{"format":"unrelated"}', null), /CodeSense analyzer backup/)
})
