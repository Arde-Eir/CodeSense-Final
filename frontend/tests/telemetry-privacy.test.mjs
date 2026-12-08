import assert from 'node:assert/strict'
import { after, test } from 'node:test'
import { fileURLToPath } from 'node:url'
import { createServer } from './helpers/viteTestServer.mjs'

const server = await createServer({ root: fileURLToPath(new URL('../', import.meta.url)), server: { middlewareMode: true, hmr: false, ws: false }, optimizeDeps: { noDiscovery: true }, appType: 'custom' })
after(() => server.close())
const { redactTelemetryRequest } = await server.ssrLoadModule('/src/services/telemetryPrivacy.ts')

test('telemetry removes recovery fragments, signed-link queries and private request fields without changing the original event', () => {
  for (const url of [
    'https://example.invalid/reset-password#token_hash=synthetic-recovery-value&type=recovery',
    'https://example.invalid/reset-password?token=synthetic-query-value#token_hash=synthetic-recovery-value',
    'https://example.invalid/video.webm?token=synthetic-signed-link',
  ]) {
    const original = {
      message: 'A request failed', user: { email: 'private@example.invalid' },
      request: { url, data: 'private request body', cookies: { session: 'synthetic-session' }, headers: { Authorization: 'Bearer synthetic-value' }, query_string: 'token=synthetic-query-value' },
    }
    const sanitized = redactTelemetryRequest(original)
    assert.equal(sanitized.message, original.message)
    assert.ok(!sanitized.request.url.includes('?'))
    assert.ok(!sanitized.request.url.includes('#'))
    assert.equal(sanitized.request.data, undefined)
    assert.equal(sanitized.request.cookies, undefined)
    assert.equal(sanitized.request.headers, undefined)
    assert.equal(sanitized.request.query_string, undefined)
    assert.equal(sanitized.user, undefined)
    assert.ok(!JSON.stringify(sanitized).includes('synthetic-'))
    assert.equal(original.request.url, url)
    assert.equal(original.request.data, 'private request body')
  }
})
