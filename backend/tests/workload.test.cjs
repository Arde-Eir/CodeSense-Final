const assert = require('node:assert/strict');
const { test } = require('node:test');
const { AnalysisWorkers } = require('../dist/analysis/analysisWorkers');

test('bounded real workers reject overload, cancel queued work, and recover their capacity', async () => {
  const workers = new AnalysisWorkers({ concurrent: 1, queued: 1, timeoutMs: 10000, queueTimeoutMs: 10000 });
  const input = { sourceCode: 'int main() { int x = 1; return x; }', hintsUsed: 0, currentLevel: 1, grammar: null };
  const first = workers.run(input, new AbortController().signal);
  const controller = new AbortController();
  const cancelled = assert.rejects(workers.run(input, controller.signal), error => error.statusCode === 499);
  await assert.rejects(workers.run(input, new AbortController().signal), error => error.statusCode === 503 && /busy/.test(error.message));
  controller.abort();
  await cancelled;
  const next = workers.run(input, new AbortController().signal);
  assert.equal((await first).body.success, true);
  assert.equal((await next).body.success, true);
});

test('a stalled parser is terminated without poisoning the next analysis', async () => {
  const workers = new AnalysisWorkers({ concurrent: 1, queued: 1, timeoutMs: 10000, queueTimeoutMs: 10000 });
  const bad = await workers.run({ sourceCode: 'int main() {}', hintsUsed: 0, currentLevel: 1, grammar: 'Program = .* { while (true) {} }' }, new AbortController().signal);
  assert.equal(bad.body.success, false);
  assert.match(bad.body.errors[0].message, /500 ms|execution|limit/);
  const good = await workers.run({ sourceCode: 'int main() { return 0; }', hintsUsed: 0, currentLevel: 1, grammar: null }, new AbortController().signal);
  assert.equal(good.body.success, true);
});
