import assert from 'node:assert/strict'
import { after, test } from 'node:test'
import { once } from 'node:events'
import { randomBytes, randomUUID } from 'node:crypto'
import { readFile } from 'node:fs/promises'
import { createRequire } from 'node:module'
import { fileURLToPath } from 'node:url'
import { createServer as createHttpServer } from 'node:http'
import { PGlite } from '@electric-sql/pglite'
import { JSDOM } from 'jsdom'
import { createServer } from './helpers/viteTestServer.mjs'

const learner = '10000000-0000-0000-0000-000000000001'
const admin = '10000000-0000-0000-0000-000000000002'
const banned = '10000000-0000-0000-0000-000000000003'
const database = new PGlite()
await database.exec(`
  create role anon; create role authenticated; create role service_role bypassrls;
  create schema auth; create schema codesense_private;
  grant usage on schema auth, codesense_private to authenticated, anon, service_role;
  create function auth.uid() returns uuid language sql stable as $$select nullif(current_setting('request.jwt.claim.sub',true),'')::uuid$$;
  create table public.users(id uuid primary key, playername text, email text, user_type text, is_admin boolean, is_banned boolean);
  create table auth.users(id uuid primary key, email text);
  insert into public.users values('${learner}','Learner','learner@example.invalid','professional',false,false),
    ('${admin}','Administrator','admin@example.invalid','professional',true,false),('${banned}','Banned admin','banned@example.invalid','professional',true,true);
  insert into auth.users select id,email from public.users;
  create function codesense_private.is_admin() returns boolean language sql stable security definer set search_path='' as $$
    select exists(select 1 from public.users where id=auth.uid() and is_admin and not is_banned)$$;
  grant select on public.users to authenticated;
  alter table public.users enable row level security;
  create policy users_read on public.users for select to authenticated using(id=auth.uid() or codesense_private.is_admin());
`)
await database.exec(await readFile(new URL('../../backend/database/admin_access_requests.sql', import.meta.url), 'utf8'))
const recoverySql = await readFile(new URL('../../backend/database/password_recovery_requests.sql', import.meta.url), 'utf8')
await database.exec(recoverySql)
await database.exec(recoverySql)

async function queryAs(role, actor, sql, values) {
  return database.transaction(async tx => {
    await tx.query("select set_config('role',$1,true),set_config('request.jwt.claim.sub',$2,true)", [role, actor])
    return tx.query(sql, values)
  })
}

const generated = []
let tokenHash = randomBytes(32).toString('hex')
let otpUsed = false
let verificationCalls = 0
let changedPassword = null
let globalSignout = false
const sessions = { admin, learner, banned }
const user = id => ({ id, aud: 'authenticated', role: 'authenticated', email: id === admin ? 'admin@example.invalid' : 'learner@example.invalid', created_at: new Date().toISOString(), app_metadata: {}, user_metadata: {} })
const accessToken = id => `${Buffer.from(JSON.stringify({ alg: 'HS256' })).toString('base64url')}.${Buffer.from(JSON.stringify({ sub: id, exp: Math.floor(Date.now() / 1000) + 3600 })).toString('base64url')}.test-signature`
const session = id => ({ access_token: accessToken(id), refresh_token: randomUUID(), token_type: 'bearer', expires_in: 3600, user: user(id) })

// Real HTTP and SQL boundaries; hosted Auth responses are isolated fixtures, with no real accounts touched.
const authApi = createHttpServer(async (request, response) => {
  response.setHeader('Content-Type', 'application/json')
  const url = new URL(request.url, 'http://localhost')
  const chunks = []
  for await (const chunk of request) chunks.push(chunk)
  const body = chunks.length ? JSON.parse(Buffer.concat(chunks).toString()) : {}
  const bearer = request.headers.authorization?.slice(7)
  let caller = sessions[bearer]
  if (!caller && bearer?.split('.')[2] === 'test-signature') caller = JSON.parse(Buffer.from(bearer.split('.')[1], 'base64url').toString()).sub
  try {
    if (url.pathname === '/auth/v1/user' && request.method === 'GET') {
      if (![learner, admin, banned].includes(caller)) { response.writeHead(401).end(JSON.stringify({ message: 'Invalid fixture session' })); return }
      response.end(JSON.stringify(user(caller))); return
    }
    if (url.pathname === '/auth/v1/user' && request.method === 'PUT') { changedPassword = body.password; response.end(JSON.stringify(user(learner))); return }
    if (url.pathname === '/auth/v1/logout') { globalSignout = url.searchParams.get('scope') === 'global'; response.writeHead(204).end(); return }
    if (url.pathname === `/auth/v1/admin/users/${learner}`) { response.end(JSON.stringify({ user: user(learner) })); return }
    if (url.pathname === '/auth/v1/admin/generate_link') {
      generated.push(body)
      tokenHash = randomBytes(32).toString('hex'); otpUsed = false
      response.end(JSON.stringify({ ...user(learner), hashed_token: tokenHash, action_link: 'unused', email_otp: 'unused', verification_type: 'recovery', redirect_to: process.env.PASSWORD_RECOVERY_REDIRECT_URL })); return
    }
    if (url.pathname === '/auth/v1/verify') {
      verificationCalls++
      if (otpUsed || body.token_hash !== tokenHash || body.type !== 'recovery') { response.writeHead(403).end(JSON.stringify({ code: 'otp_expired', message: 'Token expired or already used' })); return }
      otpUsed = true; response.end(JSON.stringify(session(learner))); return
    }
    if (url.pathname === '/rest/v1/users') {
      const id = url.searchParams.get('id').replace('eq.', '')
      const result = await database.query('select is_admin,is_banned from public.users where id=$1', [id])
      response.end(JSON.stringify(result.rows[0])); return
    }
    const operation = url.pathname.split('/').at(-1)
    const operations = {
      submit_password_recovery_request: ['select public.submit_password_recovery_request($1,$2,$3,$4,$5)', [body.p_request_id, body.p_player_name, body.p_email, body.p_ip_bucket, body.p_account_bucket]],
      approve_password_recovery_request: ['select public.approve_password_recovery_request($1,$2,$3) as value', [body.p_request_id, body.p_actor, body.p_note]],
      reject_password_recovery_request: ['select public.reject_password_recovery_request($1,$2,$3)', [body.p_request_id, body.p_actor, body.p_note]],
      list_password_recovery_requests: ['select public.list_password_recovery_requests($1) as value', [body.p_offset]],
      admin_notification_counts: ['select public.admin_notification_counts() as value', []],
    }
    if (!Object.hasOwn(operations, operation)) throw new Error(`Unexpected test request: ${request.method} ${url.pathname}`)
    const [sql, values] = operations[operation]
    const result = await queryAs(request.headers.apikey?.startsWith('sb_secret_') ? 'service_role' : 'authenticated', caller ?? '', sql, values)
    response.end(JSON.stringify(result.rows[0]?.value ?? null))
  } catch (error) { response.writeHead(error.code === '42501' ? 403 : 400).end(JSON.stringify({ code: error.code ?? 'fixture_error', message: error.message, details: '', hint: '' })) }
})
authApi.listen(0, '127.0.0.1'); await once(authApi, 'listening')
const authUrl = `http://127.0.0.1:${authApi.address().port}`
Object.assign(process.env, { SUPABASE_URL: authUrl, SUPABASE_SECRET_KEY: 'sb_secret_test', PASSWORD_RECOVERY_REDIRECT_URL: 'https://codesense.example.invalid/reset-password', RATE_LIMIT_MAX_REQUESTS: '1000', SENTRY_DSN: '', VITE_SUPABASE_URL: authUrl, VITE_SUPABASE_ANON_KEY: 'recovery-public-fixture', VITE_SENTRY_DSN: '' })
const backendRequire = createRequire(new URL('../../backend/package.json', import.meta.url))
const backend = backendRequire('./dist/server.js').default.listen(0, '127.0.0.1')
await once(backend, 'listening')
process.env.VITE_API_BASE_URL = `http://127.0.0.1:${backend.address().port}`
const dom = new JSDOM('<div id="root"></div>', { url: 'https://codesense.example.invalid/forgot-password' })
const globals = { window: dom.window, document: dom.window.document, navigator: dom.window.navigator, Node: dom.window.Node, HTMLElement: dom.window.HTMLElement, HTMLInputElement: dom.window.HTMLInputElement, HTMLTextAreaElement: dom.window.HTMLTextAreaElement, IS_REACT_ACT_ENVIRONMENT: true }
const previous = new Map(Object.keys(globals).map(key => [key, Object.getOwnPropertyDescriptor(globalThis, key)]))
for (const [key, value] of Object.entries(globals)) Object.defineProperty(globalThis, key, { configurable: true, writable: true, value })
dom.window.HTMLDialogElement.prototype.showModal = function () { this.open = true }
dom.window.HTMLDialogElement.prototype.close = function () { this.open = false }
const React = await import('react')
const { act } = React
const { createRoot } = await import('react-dom/client')
const { MemoryRouter } = await import('react-router-dom')
const vite = await createServer({ root: fileURLToPath(new URL('../', import.meta.url)), server: { middlewareMode: true, hmr: false, ws: false }, optimizeDeps: { noDiscovery: true }, appType: 'custom' })
const { default: ForgotPasswordPage } = await vite.ssrLoadModule('/src/pages/public/ForgotPasswordPage.tsx')
const { default: ResetPasswordPage } = await vite.ssrLoadModule('/src/pages/public/ResetPasswordPage.tsx')
const { AdminRecoveryRequests } = await vite.ssrLoadModule('/src/pages/admin/AdminRecoveryRequests.tsx')
const { AdminNotificationNotice } = await vite.ssrLoadModule('/src/pages/admin/AdminNotificationNotice.tsx')
const { supabase } = await vite.ssrLoadModule('/src/services/supabase.ts')
const root = createRoot(document.getElementById('root'))
const select = id => document.querySelector(`[data-testid="${id}"]`)
async function click(id) { assert.ok(select(id), id); await act(async () => select(id).click()) }
async function fill(id, value) {
  const field = select(id); assert.ok(field, id)
  await act(async () => {
    Object.getOwnPropertyDescriptor(field instanceof dom.window.HTMLTextAreaElement ? dom.window.HTMLTextAreaElement.prototype : dom.window.HTMLInputElement.prototype, 'value').set.call(field, value)
    field.dispatchEvent(new dom.window.Event('input', { bubbles: true }))
  })
}
async function waitFor(condition) {
  for (let attempt = 0; attempt < 200; attempt++) {
    if (condition()) return
    await act(async () => new Promise(resolve => setTimeout(resolve, 20)))
  }
  assert.fail('Recovery workflow did not reach the expected state.')
}
async function render(element) { await act(async () => root.render(React.createElement(MemoryRouter, null, element))) }
async function post(path, body, actor) {
  return fetch(`${process.env.VITE_API_BASE_URL}${path}`, { method: 'POST', headers: { 'Content-Type': 'application/json', ...(actor ? { Authorization: `Bearer ${actor}` } : {}) }, body: JSON.stringify(body) })
}
after(async () => {
  await act(async () => root.unmount()); await supabase.auth.dispose(); await vite.close()
  backend.closeAllConnections(); authApi.closeAllConnections()
  await Promise.all([new Promise(resolve => backend.close(resolve)), new Promise(resolve => authApi.close(resolve))])
  await database.close(); dom.window.close()
  for (const [key, descriptor] of previous) { if (descriptor) Object.defineProperty(globalThis, key, descriptor); else delete globalThis[key] }
})

test('SQL denies public queue access and unauthorized approval; submission deduplicates and throttles without exposing account existence', async () => {
  const limitsSecurity = await database.query("select relrowsecurity from pg_class where oid = 'codesense_private.password_recovery_limits'::regclass")
  assert.equal(limitsSecurity.rows[0].relrowsecurity, true)
  for (const [role, actor] of [['anon', ''], ['authenticated', learner], ['authenticated', banned]]) {
    await assert.rejects(queryAs(role, actor, 'select * from codesense_private.password_recovery_limits', []), { code: '42501' })
    await assert.rejects(queryAs(role, actor, 'select public.admin_notification_counts()', []), { code: '42501' })
    await assert.rejects(queryAs(role, actor, 'select public.approve_password_recovery_request($1,$2,$3)', [randomUUID(), admin, 'I verified the owner through the existing school records.']), { code: '42501' })
    const query = queryAs(role, actor, 'select * from public.password_recovery_requests', [])
    if (role === 'anon') await assert.rejects(query, { code: '42501' }); else assert.deepEqual((await query).rows, [])
  }
  for (const email of ['wrong@example.invalid', 'learner@example.invalid', 'learner@example.invalid']) {
    const result = await post('/api/auth/recovery-request', { requestId: randomUUID(), playerName: 'Learner', email }, '')
    assert.equal(result.status, 202); assert.equal(result.headers.get('cache-control'), 'no-store')
    assert.deepEqual(Object.keys(await result.json()), ['requestId'])
  }
  assert.equal((await database.query('select count(*)::integer as total from public.password_recovery_requests')).rows[0].total, 1)
  await database.exec('delete from public.password_recovery_requests; delete from codesense_private.password_recovery_limits;')
  const values = [randomUUID(), 'Missing', 'missing@example.invalid', `ip:${'a'.repeat(64)}`, `account:${'b'.repeat(64)}`]
  for (let attempt = 0; attempt < 6; attempt++) await queryAs('service_role', '', 'select public.submit_password_recovery_request($1,$2,$3,$4,$5)', values)
  values[0] = randomUUID(); values[1] = 'Learner'; values[2] = 'learner@example.invalid'
  await queryAs('service_role', '', 'select public.submit_password_recovery_request($1,$2,$3,$4,$5)', values)
  assert.equal((await database.query('select count(*)::integer as total from public.password_recovery_requests')).rows[0].total, 0)
  await database.exec('delete from codesense_private.password_recovery_limits;')
})

test('a real form request reaches the admin board; verified approval produces a private reset link and no email', async () => {
  await render(React.createElement(ForgotPasswordPage))
  await fill('recovery-player-name', 'Learner'); await fill('recovery-email', 'learner@example.invalid'); await click('recovery-send')
  await waitFor(() => select('recovery-sent'))
  const request = (await database.query('select id from public.password_recovery_requests')).rows[0]
  const review = { requestId: request.id, note: 'Verified with the instructor through the existing class record.', identityVerified: true }
  for (const actor of ['', 'invalid-token', 'learner', 'banned']) {
    const result = await post('/api/admin/password-recovery/issue-link', review, actor)
    assert.equal(result.status, !actor || actor === 'invalid-token' ? 401 : 403)
    assert.equal((await result.json()).link, undefined)
  }
  assert.equal((await post('/api/admin/password-recovery/issue-link', { ...review, identityVerified: false }, 'admin')).status, 400)
  await act(async () => { const current = session(admin); await supabase.auth.setSession(current) })
  await queryAs('authenticated', learner, 'select public.request_admin_access($1,$2)', [randomUUID(), 'I would like to help maintain this learning platform.'])
  await render(React.createElement(AdminNotificationNotice, { revision: 0, onOpen() {} }))
  await waitFor(() => select('admin-open-notifications')?.textContent.includes('2 pending'))
  await render(React.createElement(AdminRecoveryRequests, { onReviewed() {} }))
  await waitFor(() => select(`recovery-review-${request.id}`)); await click(`recovery-review-${request.id}`)
  assert.equal(select('recovery-issue-link').disabled, true)
  await fill('recovery-review-note', review.note); await click('recovery-identity-verified'); await click('recovery-issue-link')
  await waitFor(() => select('issued-recovery-link'))
  const link = new URL(select('issued-recovery-link').value)
  assert.equal(link.origin, 'https://codesense.example.invalid'); assert.equal(link.pathname, '/reset-password'); assert.equal(link.search, '')
  assert.equal(new URLSearchParams(link.hash.slice(1)).get('token_hash'), tokenHash)
  assert.equal(generated.at(-1).type, 'recovery'); assert.equal(generated.at(-1).email, 'learner@example.invalid')
  const row = (await database.query('select * from public.password_recovery_requests where id=$1', [request.id])).rows[0]
  assert.equal(row.status, 'approved'); assert.equal(row.reviewer_id, admin); assert.equal(row.review_note, review.note)
  const counts = await queryAs('authenticated', admin, 'select public.admin_notification_counts() as value', [])
  assert.deepEqual(counts.rows[0].value, { password_recovery: 0, admin_access: 1 })
  assert.equal(JSON.stringify(row).includes(tokenHash), false)
  await click('recovery-review-close')
  await act(async () => { await supabase.auth.signOut({ scope: 'local' }) })
  dom.window.history.replaceState(null, '', `${link.pathname}${link.hash}`)
  await render(React.createElement(React.StrictMode, null, React.createElement(ResetPasswordPage)))
  await waitFor(() => select('reset-password-form'))
  assert.equal(verificationCalls, 1, 'Strict Mode must not consume a one-use token twice')
  assert.equal(dom.window.location.hash, '')
  const password = ` ${randomUUID()} autumn fields `
  await fill('recovery-password', password); await fill('recovery-confirmation', password); await click('recovery-save-password')
  await waitFor(() => select('reset-password-saved'))
  assert.equal(changedPassword, password); assert.equal(globalSignout, true)
  await render(React.createElement('main'))
  dom.window.history.replaceState(null, '', `${link.pathname}${link.hash}`)
  await render(React.createElement(ResetPasswordPage)); await waitFor(() => select('reset-password-error'))
  assert.match(select('reset-password-error').textContent, /already used/)
})

test('rejected recovery cannot produce a link, and an untrusted reset destination is rejected', async () => {
  await database.exec("update public.password_recovery_requests set created_at=now()-interval '1 hour'")
  const id = randomUUID()
  assert.equal((await post('/api/auth/recovery-request', { requestId: id, playerName: 'Learner', email: 'learner@example.invalid' }, '')).status, 202)
  const review = { requestId: id, note: 'The person could not be verified through the existing instructor.', identityVerified: true }
  assert.equal((await post('/api/admin/password-recovery/reject', review, 'admin')).status, 200)
  assert.notEqual((await post('/api/admin/password-recovery/issue-link', review, 'admin')).status, 200)
  const previous = process.env.PASSWORD_RECOVERY_REDIRECT_URL
  process.env.PASSWORD_RECOVERY_REDIRECT_URL = 'http://untrusted.example.invalid/reset-password'
  try { assert.equal((await post('/api/admin/password-recovery/issue-link', review, 'admin')).status, 503) }
  finally { process.env.PASSWORD_RECOVERY_REDIRECT_URL = previous }
})
