const assert = require('node:assert/strict');
const { once } = require('node:events');
const { createServer } = require('node:http');
const { createHmac } = require('node:crypto');
const { after, test } = require('node:test');

const admin = '10000000-0000-0000-0000-000000000001';
const learner = '10000000-0000-0000-0000-000000000002';
const outsider = '10000000-0000-0000-0000-000000000003';
const active = '20000000-0000-0000-0000-000000000001';
const expired = '20000000-0000-0000-0000-000000000002';
const requested = '20000000-0000-0000-0000-000000000003';
const missing = '20000000-0000-0000-0000-000000000004';
const expiresAt = new Date(Date.now() + 600000).toISOString();
const actors = { admin, learner, outsider };
const forwarded = [];

// Local Auth/PostgREST protocol fixtures exercise the real HTTP middleware without touching hosted accounts.
// Even an over-permissive row response must not issue credentials to another participant or an expired session.
const store = createServer((request, response) => {
  response.setHeader('Content-Type', 'application/json');
  const url = new URL(request.url, 'http://localhost');
  const actor = actors[request.headers.authorization?.slice(7)];
  if (url.pathname === '/auth/v1/user') {
    if (!actor) { response.writeHead(401).end(JSON.stringify({ message: 'Invalid fixture session' })); return; }
    response.end(JSON.stringify({ id: actor, aud: 'authenticated', role: 'authenticated', created_at: new Date().toISOString(), app_metadata: {}, user_metadata: {} })); return;
  }
  if (url.pathname === '/rest/v1/support_sessions') {
    forwarded.push(request.headers.authorization);
    const id = url.searchParams.get('id')?.slice(3);
    response.end(JSON.stringify(id === missing ? [] : [{ admin_id: admin, learner_id: learner,
      status: id === requested ? 'requested' : 'active',
      expires_at: id === expired ? new Date(Date.now() - 60000).toISOString() : expiresAt }])); return;
  }
  response.writeHead(404).end(JSON.stringify({ message: 'Unexpected fixture route' }));
});
store.listen(0, '127.0.0.1');
let server;
const origin = once(store, 'listening').then(async () => {
  process.env.SUPABASE_URL = `http://127.0.0.1:${store.address().port}`;
  process.env.SUPABASE_SECRET_KEY = 'sb_secret_test';
  process.env.CLASSROOM_TURN_URLS = 'turn:relay.example.invalid:3478';
  process.env.CLASSROOM_TURN_SECRET = 'synthetic-relay-secret';
  process.env.SENTRY_DSN = '';
  const app = require('../dist/server.js').default;
  server = app.listen(0, '127.0.0.1');
  await once(server, 'listening');
  return `http://127.0.0.1:${server.address().port}`;
});
after(async () => {
  await origin;
  for (const current of [server, store]) {
    current.closeAllConnections();
    await new Promise((resolve, reject) => current.close(error => error ? reject(error) : resolve()));
  }
});

test('only active help participants receive relay credentials, limited to the session lifetime', async () => {
  for (const actor of ['admin', 'learner']) {
    const response = await fetch(`${await origin}/api/live-support/${active}/ice`, { headers: { Authorization: `Bearer ${actor}` } });
    assert.equal(response.status, 200);
    assert.equal(response.headers.get('cache-control'), 'no-store');
    const body = await response.json();
    const relay = body.iceServers.find(server => server.urls[0].startsWith('turn:'));
    assert.equal(relay.username, `${Math.floor(Date.parse(expiresAt) / 1000)}:${actors[actor]}`);
    assert.equal(relay.credential, createHmac('sha1', 'synthetic-relay-secret').update(relay.username).digest('base64'));
    assert.ok(!JSON.stringify(body).includes('synthetic-relay-secret'));
    assert.equal(forwarded.at(-1), `Bearer ${actor}`);
  }
  for (const [actor, id, status] of [['outsider', active, 403], ['learner', expired, 403], ['admin', requested, 403], ['admin', missing, 403], ['admin', 'invalid', 400], ['invalid', active, 401]]) {
    const response = await fetch(`${await origin}/api/live-support/${id}/ice`, { headers: { Authorization: `Bearer ${actor}` } });
    assert.equal(response.status, status, `${actor}/${id}`);
    assert.equal(response.headers.get('cache-control'), 'no-store');
    assert.equal((await response.json()).iceServers, undefined);
  }
});
