import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { test } from 'node:test';
import { PGlite } from '@electric-sql/pglite';

const sql = await readFile(new URL('../backend/grammar/analyzer_studio.sql', import.meta.url), 'utf8');
const admin = '10000000-0000-0000-0000-000000000001';
const learner = '10000000-0000-0000-0000-000000000002';
const banned = '10000000-0000-0000-0000-000000000003';

test('PostgreSQL enforces immutable revisions, administrator publishing, conflict detection and audited restoration', async () => {
  const db = new PGlite();
  try {
    await db.exec(`
      create role anon; create role authenticated; create role service_role bypassrls;
      create table public.users (id uuid primary key, is_admin boolean not null, is_banned boolean);
      insert into public.users values ('${admin}', true, false), ('${learner}', false, false), ('${banned}', true, true);
    `);
    await db.exec(sql);
    for (const role of ['anon', 'authenticated']) {
      await db.exec(`set role ${role}`);
      await assert.rejects(db.query('select * from public.analyzer_revisions'), /permission denied/);
      await assert.rejects(db.query('select public.restore_analyzer_revision(null, null, $1)', [admin]), /permission denied/);
      await db.exec('reset role');
    }
    await db.exec('set role service_role');
    for (const actor of [learner, banned]) {
      await assert.rejects(db.query('select public.publish_analyzer_revision($1,$2,$3,$4,$5,$6)', ['v1', 'Program = .*', '', 'int main() {}', null, actor]), /active administrator/);
    }
    const { rows } = await db.query('select public.publish_analyzer_revision($1,$2,$3,$4,$5,$6) as id', ['v1', 'Program = .*', 'Syntax extension', 'int main() {}', null, admin]);
    const id = rows[0].id;
    assert.equal((await db.query('select revision_id from public.analyzer_state')).rows[0].revision_id, id);
    await assert.rejects(db.query('select public.publish_analyzer_revision($1,$2,$3,$4,$5,$6)', ['stale', 'Program = .*', '', 'int main() {}', null, admin]), /changed.*Reload/);
    await assert.rejects(db.query('update public.analyzer_revisions set title = $1 where id = $2', ['overwritten', id]), /permission denied/);
    const next = (await db.query('select public.publish_analyzer_revision($1,$2,$3,$4,$5,$6) as id', ['v2', 'Program = .+', 'Updated syntax', 'int main() {}', id, admin])).rows[0].id;
    await db.query('select public.restore_analyzer_revision($1,$2,$3)', [id, next, admin]);
    assert.equal((await db.query('select revision_id from public.analyzer_state')).rows[0].revision_id, id);
    assert.equal((await db.query('select grammar from public.analyzer_revisions where id=$1', [next])).rows[0].grammar, 'Program = .+');
    await assert.rejects(db.query('select public.restore_analyzer_revision($1,$2,$3)', [null, null, admin]), /changed.*Reload/);
    await db.query('select public.restore_analyzer_revision($1,$2,$3)', [null, id, admin]);
    assert.equal((await db.query('select revision_id from public.analyzer_state')).rows[0].revision_id, null);
    assert.equal((await db.query('select count(*)::int as count from public.analyzer_revisions')).rows[0].count, 2);
    assert.deepEqual((await db.query('select action from public.analyzer_events order by id')).rows.map(row => row.action), ['publish', 'publish', 'restore', 'restore']);
  } finally { await db.close(); }
});
