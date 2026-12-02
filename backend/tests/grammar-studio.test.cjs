const assert = require('node:assert/strict');
const { test, after } = require('node:test');
const { once } = require('node:events');
const { readBuiltinGrammar, parseWithGrammar, validateGrammar } = require('../dist/analysis/grammarRuntime');
const { TypeChecker } = require('../dist/analysis/typechecker');
const { SymbolicExecutor } = require('../dist/analysis/symbolicexe');
const { CFGGenerator } = require('../dist/analysis/cfgGenerator');
const { requireAnalysisTree } = require('../dist/analysis/grammarContract');
const app = require('../dist/server').default;

const server = app.listen(0, '127.0.0.1');
const baseUrl = once(server, 'listening').then(() => `http://127.0.0.1:${server.address().port}`);
after(() => new Promise((resolve, reject) => server.close(error => error ? reject(error) : resolve())));

test('edited grammar adds the C++ and operator while preserving foundational trees and analysis', async () => {
  const builtin = await readBuiltinGrammar();
  const grammar = builtin.replace('(_ "&&" _ BitwiseOr)*', '(_ ("&&" / "and" !IdentChar) _ BitwiseOr)*');
  assert.notEqual(grammar, builtin);
  const source = 'int main() { bool ok = true and false; return 0; }';
  const [before] = await parseWithGrammar(builtin, [source]);
  assert.equal(before.success, false);
  const result = await validateGrammar(grammar, source);
  assert.equal(result.checks, 5);
  const checked = new TypeChecker().check(result.ast);
  assert.equal(checked.errors.some(error => error.severity === 'error'), false);
  assert.ok(new CFGGenerator().generate(result.ast).nodes.length > 0);
  assert.ok(Array.isArray(new SymbolicExecutor(checked.symbolTable).execute(result.ast)));
});

test('grammar actions have no Node, filesystem, network or environment bindings', async () => {
  const grammar = (await readBuiltinGrammar()).replace('function loc()', `
    if (typeof process !== 'undefined' || typeof require !== 'undefined' || typeof fetch !== 'undefined') {
      throw new Error('Host resources leaked into the grammar VM');
    }
    function loc()`);
  const result = await validateGrammar(grammar, 'int main() { return 0; }');
  assert.equal(result.ast.type, 'Program');
  const [blocked] = await parseWithGrammar('Program = .* { return process.env; }', ['int main() {}']);
  assert.equal(blocked.success, false);
  assert.match(blocked.error.message, /process.*not defined/);
});

test('invalid, incompatible and nonterminating grammar fails explicitly', async () => {
  await assert.rejects(parseWithGrammar('Program = MissingRule', ['int main() {}']), /not defined/);
  await assert.rejects(validateGrammar('Program = .* { return { type: "Program", directives: [], body: [] }; }', 'int main() {}'), /changed the existing analysis tree/);
  await assert.rejects(parseWithGrammar('Program = .* { return { type: "Program", directives: [], body: [{type: "ClassDeclaration"}] }; }', ['class A {};']), /not implemented.*ClassDeclaration/);
  await assert.rejects(parseWithGrammar('Program = .* { while (true) {} }', ['int main() {}']), /500 ms|worker limit/);
  assert.throws(() => requireAnalysisTree({ type: 'Program', body: 'invalid', directives: [] }), /Program/);
});

test('scope is discoverable and all grammar management routes reject anonymous requests', async () => {
  const url = await baseUrl;
  const scopeResponse = await fetch(`${url}/api/analyzer/scope`);
  const scope = await scopeResponse.json();
  assert.equal(scopeResponse.status, 200);
  assert.ok(scope.supportedTopics.length > 0);
  assert.ok(scope.limitations.some(value => value.includes('Grammar edits')));
  for (const [method, path] of [['GET', ''], ['POST', '/preview'], ['POST', '/publish'], ['POST', '/restore']]) {
    const response = await fetch(`${url}/api/admin/analyzer${path}`, { method });
    assert.equal(response.status, 401, `${method} ${path} must require an administrator session`);
  }
  const analysis = await fetch(`${url}/api/analyze`, {
    method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ sourceCode: 'int main() { return 0; }' }),
  });
  assert.equal(analysis.headers.get('x-analyzer-revision'), 'builtin');
  assert.equal((await analysis.json()).success, true);
});
