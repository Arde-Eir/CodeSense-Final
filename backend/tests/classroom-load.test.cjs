const assert = require('node:assert/strict');
const { once } = require('node:events');
const { after, test } = require('node:test');

process.env.RATE_LIMIT_MAX_REQUESTS = '1000';
process.env.RATE_LIMIT_MAX_ANALYZE_REQUESTS = '1000';
const app = require('../dist/server').default;
const server = app.listen(0, '127.0.0.1');
const origin = once(server, 'listening').then(() => `http://127.0.0.1:${server.address().port}`);
after(() => new Promise((resolve, reject) => {
  server.closeAllConnections();
  server.close(error => error ? reject(error) : resolve());
}));

test('60 simultaneous local analysis clients complete with bounded retries while HTTP remains responsive', async () => {
  const url = await origin;
  let busyResponses = 0;
  const started = performance.now();
  async function submit(index) {
    for (let attempt = 1; attempt <= 3; attempt++) {
      const response = await fetch(`${url}/api/analyze`, {
        method: 'POST', headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ sourceCode: `int main() { int score = ${index}; if (score > 20) { score++; } return score; }` }),
        signal: AbortSignal.timeout(30000),
      });
      if (response.status === 503 && attempt < 3) {
        busyResponses++;
        const retrySeconds = Number(response.headers.get('Retry-After'));
        assert.ok(retrySeconds > 0 && retrySeconds <= 5);
        await response.body.cancel();
        await new Promise(resolve => setTimeout(resolve, retrySeconds * 1000));
        continue;
      }
      const body = await response.json();
      assert.equal(response.status, 200, JSON.stringify(body.errors));
      assert.equal(body.success, true, JSON.stringify(body.errors));
      return performance.now() - started;
    }
    throw new Error('The local classroom client exhausted its retries.');
  }
  const requests = Array.from({ length: 60 }, (_, index) => submit(index));
  const healthStarted = performance.now();
  const health = await fetch(`${url}/`, { signal: AbortSignal.timeout(5000) });
  const healthMs = performance.now() - healthStarted;
  assert.equal(health.status, 200);
  const timings = (await Promise.all(requests)).sort((left, right) => left - right);
  console.info('Local classroom smoke result', { clients: timings.length, busyResponses, healthMs: Math.round(healthMs), p95Ms: Math.round(timings[Math.ceil(timings.length * 0.95) - 1]), maxMs: Math.round(timings.at(-1)) });
});
