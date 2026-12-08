import assert from 'node:assert/strict'
import { after, test } from 'node:test'
import { once } from 'node:events'
import { createServer as createHttpServer } from 'node:http'
import { fileURLToPath } from 'node:url'
import { createServer } from './helpers/viteTestServer.mjs'
import { randomUUID } from 'node:crypto'

// Exercise the real Supabase client over HTTP without creating hosted accounts.
const requests = []
const submittedPasswords = []
const password = ` ${randomUUID()} blue clouds `
const auth = createHttpServer(async (request, response) => {
  requests.push({ method: request.method, path: request.url })
  const chunks = []
  for await (const chunk of request) chunks.push(chunk)
  response.setHeader('Content-Type', 'application/json')
  response.setHeader('X-Supabase-Api-Version', '2024-01-01')
  if (request.url === '/pwned-unavailable') {
    response.writeHead(503).end('Password check temporarily unavailable')
    return
  }
  if (request.method !== 'POST' || request.url !== '/auth/v1/signup') {
    response.writeHead(500).end(JSON.stringify({ message: 'Unexpected account operation' }))
    return
  }
  const { email, password } = JSON.parse(Buffer.concat(chunks).toString('utf8'))
  submittedPasswords.push(password)
  if (email === 'server-error@example.invalid') {
    response.writeHead(500).end(JSON.stringify({ code: 'unexpected_failure', msg: 'Registration hook could not be reached' }))
    return
  }
  if (email === 'gateway-error@example.invalid') {
    response.writeHead(502).end('Registration upstream unavailable')
    return
  }
  if (email === 'existing@example.invalid') {
    response.writeHead(422).end(JSON.stringify({ code: 'user_already_exists', msg: 'User already registered' }))
    return
  }
  if (email === 'email-code@example.invalid') {
    response.writeHead(422).end(JSON.stringify({ code: 'email_exists', msg: 'Email in use' }))
    return
  }
  const user = {
    id: '11111111-1111-4111-8111-111111111111', aud: 'authenticated', role: 'authenticated',
    email, created_at: '2026-11-23T00:00:00Z', app_metadata: {}, user_metadata: {},
    identities: email === 'hidden-existing@example.invalid' ? [] : [{
      id: '22222222-2222-4222-8222-222222222222', user_id: '11111111-1111-4111-8111-111111111111',
      identity_id: '33333333-3333-4333-8333-333333333333', provider: 'email', identity_data: { email },
      created_at: '2026-11-23T00:00:00Z', updated_at: '2026-11-23T00:00:00Z',
    }],
  }
  response.end(JSON.stringify(user))
})
auth.listen(0, '127.0.0.1')
await once(auth, 'listening')
process.env.VITE_SUPABASE_URL = `http://127.0.0.1:${auth.address().port}`
process.env.VITE_SUPABASE_ANON_KEY = 'signup-test-public-placeholder'
process.env.VITE_SENTRY_DSN = ''
const server = await createServer({
  root: fileURLToPath(new URL('../', import.meta.url)),
  server: { middlewareMode: true, hmr: false, ws: false },
  optimizeDeps: { noDiscovery: true }, appType: 'custom',
})
const { DatabaseService } = await server.ssrLoadModule('/src/services/DatabaseService.ts')
const { supabase } = await server.ssrLoadModule('/src/services/supabase.ts')
const { saveRecoveredPassword } = await server.ssrLoadModule('/src/services/passwordRecovery.ts')
const { isPasswordBreached } = await server.ssrLoadModule('/src/services/passwordPolicy.ts')

after(async () => {
  await server.close()
  auth.closeAllConnections()
  await new Promise(resolve => auth.close(resolve))
})

for (const email of ['existing@example.invalid', 'email-code@example.invalid', 'hidden-existing@example.invalid']) {
  test(`signup rejects ${email} without signing in or writing profile data`, async () => {
    requests.length = 0
    await assert.rejects(
      DatabaseService.signUp('NewPlayer', password, email, 'student', 'local-test-token'),
      { message: 'EMAIL_TAKEN' },
    )
    assert.deepEqual(requests, [{ method: 'POST', path: '/auth/v1/signup' }])
    assert.equal((await supabase.auth.getSession()).data.session, null)
  })
}

test('a new unconfirmed account gets confirmation guidance rather than a duplicate warning', async () => {
  requests.length = 0
  await assert.rejects(
    DatabaseService.signUp('NewPlayer', password, 'new@example.invalid', 'student', 'local-test-token'),
    { message: 'Check your inbox for the confirmation link, then sign in after confirming your email.' },
  )
  assert.deepEqual(requests, [{ method: 'POST', path: '/auth/v1/signup' }])
  assert.equal((await supabase.auth.getSession()).data.session, null)
  assert.equal(submittedPasswords.at(-1), password)
})

for (const [email, status, body] of [
  ['server-error@example.invalid', 500, '{"code":"unexpected_failure","msg":"Registration hook could not be reached"}'],
  ['gateway-error@example.invalid', 502, 'Registration upstream unavailable'],
]) {
  test(`signup preserves HTTP ${status} response details without repeating the registration`, async () => {
    requests.length = 0
    await assert.rejects(
      DatabaseService.signUp('NewPlayer', password, email, 'student', 'local-test-token'),
      { message: `Registration failed: POST /auth/v1/signup returned HTTP ${status}. Response: ${body}` },
    )
    assert.deepEqual(requests, [{ method: 'POST', path: '/auth/v1/signup' }])
    assert.equal((await supabase.auth.getSession()).data.session, null)
  })
}

test('signup and recovery reject weak and breached passwords before any Auth operation', async () => {
  for (const [candidate, message] of [
    ['short12', /at least 8 characters/],
    ['🐈'.repeat(4), /at least 8 characters/],
    ['🐈'.repeat(19), /72-byte limit/],
    ['PASSWORD', /too common/],
    ['        ', /too common/],
    ['correct horse battery staple', /appeared in a data breach/],
  ]) {
    requests.length = 0
    await assert.rejects(DatabaseService.signUp('NewPlayer', candidate, 'new@example.invalid', 'student', 'local-test-token'), message)
    await assert.rejects(saveRecoveredPassword(candidate, candidate), message)
    assert.deepEqual(requests, [])
  }
})

test('the real breached-password lookup finds known passwords and accepts a random eight-character candidate', async () => {
  assert.equal(await isPasswordBreached('password', new AbortController().signal), true)
  const candidate = randomUUID().replaceAll('-', '').slice(0, 8)
  // Use an actual lookup rather than assuming a fixed example will never appear in a breach.
  const breached = await isPasswordBreached(candidate, new AbortController().signal)
  requests.length = 0
  if (breached) {
    await assert.rejects(DatabaseService.signUp('NewPlayer', candidate, 'new@example.invalid', 'student', 'local-test-token'), /appeared in a data breach/)
    assert.deepEqual(requests, [])
  } else {
    await assert.rejects(DatabaseService.signUp('NewPlayer', candidate, 'new@example.invalid', 'student', 'local-test-token'), /Check your inbox/)
    assert.equal(submittedPasswords.at(-1), candidate)
  }
})

test('an unavailable breach service retries and blocks both account creation and password recovery', async () => {
  const originalFetch = globalThis.fetch
  // Keep HTTP processing real while directing only the breach dependency to a failing local service.
  globalThis.fetch = (input, init) => new URL(String(input)).hostname === 'api.pwnedpasswords.com'
    ? originalFetch(`${process.env.VITE_SUPABASE_URL}/pwned-unavailable`, init)
    : originalFetch(input, init)
  try {
    for (const submit of [
      () => DatabaseService.signUp('NewPlayer', password, 'new@example.invalid', 'student', 'local-test-token'),
      () => saveRecoveredPassword(password, password),
    ]) {
      requests.length = 0
      await assert.rejects(submit(), /HTTP 503.*Password check temporarily unavailable/)
      assert.deepEqual(requests, [{ method: 'GET', path: '/pwned-unavailable' }, { method: 'GET', path: '/pwned-unavailable' }])
    }
  } finally { globalThis.fetch = originalFetch }
})
