import assert from 'node:assert/strict'
import { after, test } from 'node:test'
import { once } from 'node:events'
import { readFile } from 'node:fs/promises'
import { createServer as createHttpServer } from 'node:http'
import { fileURLToPath } from 'node:url'
import { PGlite } from '@electric-sql/pglite'
import { JSDOM } from 'jsdom'
import { createServer } from './helpers/viteTestServer.mjs'

const professional = '10000000-0000-0000-0000-000000000001'
const administrator = '10000000-0000-0000-0000-000000000002'
const student = '10000000-0000-0000-0000-000000000003'
const otherProfessional = '10000000-0000-0000-0000-000000000004'
const otherRequest = '90000000-0000-0000-0000-000000000001'
let actor = professional
const database = new PGlite()
await database.exec(`
  create role anon; create role authenticated; create schema auth; create schema codesense_private;
  grant usage on schema auth, codesense_private to authenticated;
  create function auth.uid() returns uuid language sql stable as $$select nullif(current_setting('request.jwt.claim.sub', true), '')::uuid$$;
  create table public.users(id uuid primary key, playername text not null, user_type text not null, is_admin boolean not null, is_banned boolean not null);
  insert into public.users values('${professional}','Professional','professional',false,false),('${administrator}','Administrator','professional',true,false),
    ('${student}','Student','student',false,false),('${otherProfessional}','Other Professional','professional',false,false);
  create function codesense_private.is_admin() returns boolean language sql stable security definer set search_path='' as $$
    select exists(select 1 from public.users where id=auth.uid() and is_admin and not is_banned)$$;
  alter table public.users enable row level security;
  grant select on public.users to authenticated;
  create policy users_read on public.users for select to authenticated using(id=auth.uid() or codesense_private.is_admin());
`)
await database.exec(await readFile(new URL('../../backend/database/admin_access_requests.sql', import.meta.url), 'utf8'))

// Exercise the real Supabase client, HTTP and PostgreSQL functions with a local authenticated-request boundary.
const api = createHttpServer(async (request, response) => {
  const caller = actor
  const chunks = []
  for await (const chunk of request) chunks.push(chunk)
  const parameters = JSON.parse(Buffer.concat(chunks).toString('utf8'))
  const operation = request.url.split('/').at(-1)
  const queries = {
    request_admin_access: ['select public.request_admin_access($1,$2) as value', [parameters.p_request_id, parameters.p_reason]],
    approve_admin_access_request: ['select public.approve_admin_access_request($1,$2) as value', [parameters.p_request_id, parameters.p_note]],
    reject_admin_access_request: ['select public.reject_admin_access_request($1,$2) as value', [parameters.p_request_id, parameters.p_note]],
    list_admin_access_requests: ['select public.list_admin_access_requests($1) as value', [parameters.p_offset]],
    list_my_admin_access_requests: ['select public.list_my_admin_access_requests($1) as value', [parameters.p_offset]],
  }
  response.setHeader('Content-Type', 'application/json')
  if (request.method !== 'POST' || !Object.hasOwn(queries, operation)) {
    response.writeHead(404).end(JSON.stringify({ message: 'Unexpected integration-test request' }))
    return
  }
  await database.exec('begin')
  try {
    await database.exec('set local role authenticated')
    await database.query("select set_config('request.jwt.claim.sub',$1,true)", [caller])
    const [sql, values] = queries[operation]
    const result = await database.query(sql, values)
    await database.exec('commit')
    response.end(JSON.stringify(result.rows[0].value))
  } catch (error) {
    await database.exec('rollback')
    response.writeHead(error.code === '42501' ? 403 : 400).end(JSON.stringify({ code: error.code, message: error.message, details: '', hint: '' }))
  }
})
api.listen(0, '127.0.0.1')
await once(api, 'listening')
process.env.VITE_SUPABASE_URL = `http://127.0.0.1:${api.address().port}`
process.env.VITE_SUPABASE_ANON_KEY = 'admin-access-test-public-placeholder'
process.env.VITE_SENTRY_DSN = ''
const dom = new JSDOM('<div id="root"></div>', { url: 'http://localhost/admin-access-request' })
const globals = {
  window: dom.window, document: dom.window.document, navigator: dom.window.navigator, Node: dom.window.Node,
  HTMLElement: dom.window.HTMLElement, HTMLTextAreaElement: dom.window.HTMLTextAreaElement, IS_REACT_ACT_ENVIRONMENT: true,
}
const previous = new Map(Object.keys(globals).map(key => [key, Object.getOwnPropertyDescriptor(globalThis, key)]))
for (const [key, value] of Object.entries(globals)) Object.defineProperty(globalThis, key, { configurable: true, writable: true, value })
// JSDOM lacks native dialog methods; only the browser open/close state needs a platform shim.
dom.window.HTMLDialogElement.prototype.showModal = function () { this.open = true }
dom.window.HTMLDialogElement.prototype.close = function () { this.open = false }
const React = await import('react')
const { act } = React
const { createRoot } = await import('react-dom/client')
const { MemoryRouter } = await import('react-router-dom')
const server = await createServer({ root: fileURLToPath(new URL('../', import.meta.url)), server: { middlewareMode: true, hmr: false, ws: false }, optimizeDeps: { noDiscovery: true }, appType: 'custom' })
const { default: AdminAccessRequestPage } = await server.ssrLoadModule('/src/pages/app/AdminAccessRequestPage.tsx')
const { AdminAccessRequests } = await server.ssrLoadModule('/src/pages/admin/AdminAccessRequests.tsx')
const { AuthContext } = await server.ssrLoadModule('/src/components/AuthContext.ts')
const { listAdminAccessRequests, listMyAdminAccessRequests } = await server.ssrLoadModule('/src/services/adminAccessRequests.ts')
const { supabase } = await server.ssrLoadModule('/src/services/supabase.ts')
const root = createRoot(document.getElementById('root'))
after(async () => {
  await act(async () => root.unmount())
  await supabase.auth.dispose()
  await server.close(); api.closeAllConnections(); await new Promise(resolve => api.close(resolve)); await database.close(); dom.window.close()
  for (const [key, descriptor] of previous) {
    if (descriptor) Object.defineProperty(globalThis, key, descriptor)
    else delete globalThis[key]
  }
})
const select = id => document.querySelector(`[data-testid="${id}"]`)
async function click(id) { assert.ok(select(id), `Missing control ${id}`); await act(async () => select(id).click()) }
async function fill(id, value) {
  const input = select(id)
  assert.ok(input, `Missing field ${id}`)
  await act(async () => {
    Object.getOwnPropertyDescriptor(dom.window.HTMLTextAreaElement.prototype, 'value').set.call(input, value)
    input.dispatchEvent(new dom.window.Event('input', { bubbles: true }))
  })
}
async function waitFor(condition) {
  for (let attempt = 0; attempt < 100; attempt++) {
    if (condition()) return
    await act(async () => new Promise(resolve => setTimeout(resolve, 20)))
  }
  assert.fail('The administrator-access UI did not reach the expected state.')
}
async function renderApplicant() {
  await act(async () => root.render(React.createElement(MemoryRouter, null,
    React.createElement(AuthContext.Provider, { value: { user: { id: actor, userType: 'professional' }, isAdmin: false } }, React.createElement(AdminAccessRequestPage)))))
  await waitFor(() => select('admin-access-form') !== null || select('admin-access-status') !== null)
}

test('Professional submits, an administrator rejects, and a revised request can be approved with persisted permissions', async () => {
  await renderApplicant()
  await fill('admin-access-reason', 'I can maintain learning materials and help manage user support.')
  await act(async () => {
    select('admin-access-form').dispatchEvent(new dom.window.Event('submit', { bubbles: true, cancelable: true }))
    select('admin-access-form').dispatchEvent(new dom.window.Event('submit', { bubbles: true, cancelable: true }))
  })
  await waitFor(() => select('admin-access-status')?.dataset.status === 'pending')
  let rows = (await database.query('select id,status from public.admin_access_requests where applicant_id=$1', [professional])).rows
  assert.equal(rows.length, 1)
  await assert.rejects(listAdminAccessRequests(0), /HTTP 403.*Only an existing active administrator/)
  await act(async () => root.render(null))
  actor = administrator
  let decisions = 0
  const renderReviewer = async () => {
    await act(async () => root.render(React.createElement(AdminAccessRequests, { onReviewed: () => { decisions += 1 } })))
    await waitFor(() => select(`admin-access-review-${rows.find(row => row.status === 'pending').id}`) !== null)
  }
  await renderReviewer()
  await click(`admin-access-review-${rows[0].id}`)
  assert.equal(select('admin-access-approve').disabled, true)
  await fill('admin-access-review-note', 'Please explain which materials you will maintain.')
  await click('admin-access-reject')
  await waitFor(() => select(`admin-access-record-${rows[0].id}`)?.dataset.status === 'rejected')
  assert.equal((await database.query('select is_admin from public.users where id=$1', [professional])).rows[0].is_admin, false)
  await act(async () => root.render(null))
  actor = professional
  await renderApplicant()
  await waitFor(() => select('admin-access-form') !== null)
  await fill('admin-access-reason', 'I will maintain C++ safety lessons and moderate reported learning content.')
  await click('admin-access-submit')
  await waitFor(() => select('admin-access-status')?.dataset.status === 'pending')
  rows = (await database.query('select id,status from public.admin_access_requests where applicant_id=$1 order by created_at desc', [professional])).rows
  assert.equal(rows.length, 2)
  await act(async () => root.render(null))
  actor = administrator
  await renderReviewer()
  await click(`admin-access-review-${rows[0].id}`)
  await fill('admin-access-review-note', 'Approved for maintaining the C++ safety lesson library.')
  await click('admin-access-approve')
  await waitFor(() => select(`admin-access-record-${rows[0].id}`)?.dataset.status === 'approved')
  assert.equal(decisions, 2)
  assert.equal((await database.query('select is_admin from public.users where id=$1', [professional])).rows[0].is_admin, true)
  await database.query('insert into public.admin_access_requests(id,applicant_id,reason) values($1,$2,$3)', [otherRequest, otherProfessional, 'I can help maintain another part of the learning library.'])
  await act(async () => root.render(null))
  actor = professional
  await renderApplicant()
  assert.equal(select('admin-access-status').dataset.status, 'approved')
  assert.equal(select('admin-access-open-panel').getAttribute('href'), '/admin')
  assert.equal((await listMyAdminAccessRequests(0)).total, 2)
})

test('a Student visiting the request page cannot submit an administrator-access request', async () => {
  await act(async () => root.render(null))
  actor = student
  await act(async () => root.render(React.createElement(MemoryRouter, null,
    React.createElement(AuthContext.Provider, { value: { user: { id: student, userType: 'student' }, isAdmin: false } }, React.createElement(AdminAccessRequestPage)))))
  assert.equal(select('admin-access-form'), null)
  assert.equal((await database.query('select count(*)::integer as count from public.admin_access_requests where applicant_id=$1', [student])).rows[0].count, 0)
})
