import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { test } from 'node:test';
import { PGlite } from '@electric-sql/pglite';

const learnerId = '10000000-0000-0000-0000-000000000001';
const otherId = '10000000-0000-0000-0000-000000000002';
const adminId = '10000000-0000-0000-0000-000000000003';
const bannedAdminId = '10000000-0000-0000-0000-000000000004';
const newId = '10000000-0000-0000-0000-000000000005';
const prepareSql = await readFile(new URL('./fixtures/sql/202610220001_prepare_private_profiles.sql', import.meta.url), 'utf8');
const restrictSql = await readFile(new URL('./fixtures/sql/202610220002_restrict_private_profiles.sql', import.meta.url), 'utf8');
const adminAccessSql = await readFile(new URL('../backend/database/admin_access_requests.sql', import.meta.url), 'utf8');
const updateSecuritySql = await readFile(new URL('../backend/database/profile_update_security.sql', import.meta.url), 'utf8');
const learningSecuritySql = await readFile(new URL('../backend/database/learning_data_access_security.sql', import.meta.url), 'utf8');
const contentSecuritySql = await readFile(new URL('../backend/database/content_access_security.sql', import.meta.url), 'utf8');

/** Execute the migrations against PostgreSQL with Supabase's JWT role model. */
async function createDatabase() {
  const database = new PGlite();
  await database.exec(`
    create role anon;
    create role authenticated;
    create role service_role bypassrls;
    create schema auth;
    create schema codesense_private;
    create publication supabase_realtime;
    grant usage on schema auth, codesense_private to anon, authenticated, service_role;
    create function auth.uid() returns uuid language sql stable as $$
      select nullif(current_setting('request.jwt.claim.sub', true), '')::uuid;
    $$;
    create table public.users (
      id uuid primary key, email text unique not null, playername text unique not null,
      is_admin boolean default false, is_banned boolean default false,
      ban_reason text, banned_at timestamptz, isactive boolean default true,
      totalxp integer default 0, currentlevel integer default 1,
      sandbox_runs integer default 0, quests_completed integer default 0,
      createdat timestamptz default now(), lastactive timestamptz default now(),
      charactertype text default 'squire', user_type text default 'student',
      displayed_title text, badges jsonb default '[]', unlocked_titles jsonb default '[]',
      updatedat timestamptz default now()
    );
    create function codesense_private.is_current_user_admin() returns boolean
      language sql stable security definer set search_path = '' as $$
      select exists (select 1 from public.users where id = auth.uid()
        and is_admin and not coalesce(is_banned, false));
    $$;
    create function codesense_private.is_admin() returns boolean
      language sql stable security definer set search_path = '' as $$
      select coalesce((select is_admin from public.users where id = auth.uid()), false);
    $$;
    alter table public.users enable row level security;
    grant all on public.users to anon, authenticated, service_role;
    create policy anon_can_read_login_profiles on public.users for select to anon using (true);
    create policy authenticated_can_read_all on public.users for select to authenticated using (true);
    create policy users_select_by_playername on public.users for select to public using (true);
    create policy users_select_leaderboard on public.users for select to public using (true);
    create policy users_select_own on public.users for select to public using (id = auth.uid() or auth.uid() is null);
    create policy users_insert_own on public.users for insert to authenticated with check (id = auth.uid());
    create policy users_update_own on public.users for update to authenticated
      using (id = auth.uid()) with check (id = auth.uid());
    create policy admins_update_any on public.users for update to authenticated
      using (codesense_private.is_current_user_admin()) with check (codesense_private.is_current_user_admin());
    create policy "block self-admin grant" on public.users as restrictive for update to public using (
      is_admin = (select is_admin from public.users where id = auth.uid())
      or exists (select 1 from public.users where id = auth.uid() and is_admin)
    );
    insert into public.users (id, email, playername, is_admin, is_banned) values
      ('${learnerId}', 'learner@example.invalid', 'Learner', false, false),
      ('${otherId}', 'other@example.invalid', 'Other', false, false),
      ('${adminId}', 'admin@example.invalid', 'Admin', true, false),
      ('${bannedAdminId}', 'banned@example.invalid', 'Banned', true, true);
  `);
  await database.exec(prepareSql);
  await database.exec(restrictSql);
  await database.exec(updateSecuritySql);
  await database.exec(updateSecuritySql);
  return database;
}

async function queryAs(database, role, userId, sql, params) {
  await database.exec('begin');
  try {
    await database.query("select set_config('role', $1, true), set_config('request.jwt.claim.sub', $2, true)", [role, userId]);
    const result = await database.query(sql, params);
    await database.exec('commit');
    return result;
  } catch (error) {
    await database.exec('rollback');
    throw error;
  }
}

test('anonymous and learner queries cannot read other private profiles; public cards remain readable', async () => {
  const database = await createDatabase();
  try {
    await assert.rejects(queryAs(database, 'anon', '', 'select email from public.users', []), { code: '42501' });
    const publicRows = await queryAs(database, 'anon', '', 'select id, playername from public.player_profiles order by id', []);
    assert.deepEqual(publicRows.rows.map(row => row.id), [learnerId, otherId, adminId]);
    await assert.rejects(queryAs(database, 'anon', '', 'select email from public.player_profiles', []), { code: '42703' });
    await assert.rejects(queryAs(database, 'authenticated', learnerId, 'update public.player_profiles set totalxp = 9000', []), { code: '42501' });
    const own = await queryAs(database, 'authenticated', learnerId, 'select id, email from public.users', []);
    assert.deepEqual(own.rows, [{ id: learnerId, email: 'learner@example.invalid' }]);
    const admin = await queryAs(database, 'authenticated', adminId, 'select id from public.users', []);
    assert.equal(admin.rows.length, 4);
    const banned = await queryAs(database, 'authenticated', bannedAdminId, 'select id from public.users', []);
    assert.deepEqual(banned.rows, [{ id: bannedAdminId }]);
    await queryAs(database, 'authenticated', learnerId, 'update public.users set playername = $1 where id = $2', ['Renamed', learnerId]);
    const renamed = await queryAs(database, 'anon', '', 'select playername from public.player_profiles where id = $1', [learnerId]);
    assert.equal(renamed.rows[0].playername, 'Renamed');
    await queryAs(database, 'authenticated', adminId, 'update public.users set is_banned = true where id = $1', [otherId]);
    const hidden = await queryAs(database, 'anon', '', 'select id from public.player_profiles where id = $1', [otherId]);
    assert.equal(hidden.rows.length, 0);
    const published = await database.query("select tablename from pg_publication_tables where pubname = 'supabase_realtime'");
    assert.deepEqual(published.rows, [{ tablename: 'player_profiles' }]);
  } finally {
    await database.close();
  }
});

test('profile creation cannot assign administrator or ban fields, while ordinary creation and existing updates work', async () => {
  const database = await createDatabase();
  try {
    for (const fields of [{ is_admin: true }, { is_banned: true }, { ban_reason: 'forged' }, { banned_at: '2026-01-01T00:00:00Z' }]) {
      const [column, value] = Object.entries(fields)[0];
      await assert.rejects(queryAs(database, 'authenticated', newId,
        `insert into public.users (id, email, playername, ${column}) values ($1, $2, $3, $4)`,
        [newId, 'new@example.invalid', 'New', value]), { code: '42501' });
    }
    await queryAs(database, 'authenticated', newId,
      'insert into public.users (id, email, playername) values ($1, $2, $3)', [newId, 'new@example.invalid', 'New']);
    await assert.rejects(queryAs(database, 'authenticated', learnerId,
      'update public.users set playername = $1 where id = $2', ['nEw', learnerId]), { code: '23505' });
    await assert.rejects(queryAs(database, 'authenticated', newId,
      'update public.users set is_admin = true where id = $1', [newId]), { code: '42501' });
    await queryAs(database, 'authenticated', adminId,
      'update public.users set is_admin = true where id = $1', [newId]);
    const result = await queryAs(database, 'authenticated', newId, 'select is_admin from public.users where id = $1', [newId]);
    assert.equal(result.rows[0].is_admin, true);
  } finally {
    await database.close();
  }
});

test('direct profile updates cannot undo a ban, change account ownership or rewrite the registered email', async () => {
  const database = await createDatabase();
  try {
    for (const [field, value] of [['is_banned', true], ['ban_reason', 'forged'], ['banned_at', '2026-01-01T00:00:00Z'], ['isactive', false], ['email', 'other-address@example.invalid']]) {
      await assert.rejects(queryAs(database, 'authenticated', learnerId,
        `update public.users set ${field}=$1 where id=$2`, [value, learnerId]), { code: '42501' });
    }
    await queryAs(database, 'authenticated', adminId, 'update public.users set is_banned=true where id=$1', [learnerId]);
    await assert.rejects(queryAs(database, 'authenticated', learnerId,
      'update public.users set is_banned=false where id=$1', [learnerId]), { code: '42501' });
    await queryAs(database, 'authenticated', adminId, 'update public.users set is_banned=false where id=$1', [learnerId]);
    await queryAs(database, 'authenticated', learnerId,
      'update public.users set playername=$1 where id=$2', ['Updated learner', learnerId]);
    await assert.rejects(queryAs(database, 'authenticated', learnerId,
      'update public.users set id=$1 where id=$2', [newId, learnerId]), { code: '42501' });
  } finally { await database.close(); }
});

test('learning records remain private despite broad legacy policies and client roles cannot truncate tables', async () => {
  const database = await createDatabase();
  try {
    for (const table of ['reports', 'mission_progress', 'activity_log']) {
      await database.exec(`
        create table public.${table}(id uuid primary key,userid uuid not null,sourcecode text);
        alter table public.${table} enable row level security;
        grant all on public.${table} to anon,authenticated;
        create policy owner_access on public.${table} for all to authenticated using(userid=auth.uid()) with check(userid=auth.uid());
        create policy legacy_broad_read on public.${table} for select to authenticated using(true);
        insert into public.${table} values('${learnerId}','${learnerId}','Learner private code'),('${otherId}','${otherId}','Other private code');
      `);
    }
    await database.exec(learningSecuritySql);
    await database.exec(learningSecuritySql);
    for (const table of ['reports', 'mission_progress', 'activity_log']) {
      await assert.rejects(queryAs(database, 'anon', '', `select * from public.${table}`, []), { code: '42501' });
      const own = await queryAs(database, 'authenticated', learnerId, `select userid from public.${table}`, []);
      assert.deepEqual(own.rows, [{ userid: learnerId }]);
      assert.equal((await queryAs(database, 'authenticated', adminId, `select userid from public.${table}`, [])).rows.length, 2);
      assert.equal((await queryAs(database, 'authenticated', bannedAdminId, `select userid from public.${table}`, [])).rows.length, 0);
      await assert.rejects(queryAs(database, 'authenticated', learnerId, `truncate public.${table}`, []), { code: '42501' });
      await assert.rejects(queryAs(database, 'anon', '', `truncate public.${table}`, []), { code: '42501' });
      await assert.rejects(queryAs(database, 'authenticated', learnerId, `insert into public.${table} values($1,$2,'forged')`, [newId,otherId]), { code: '42501' });
      await queryAs(database, 'authenticated', learnerId, `update public.${table} set sourcecode='Updated own code' where userid=$1`, [learnerId]);
      assert.equal((await database.query(`select count(*)::integer as count from public.${table}`)).rows[0].count, 2);
    }
  } finally { await database.close(); }
});

test('internal settings stay private and content writes require an active administrator despite legacy policies', async () => {
  const database = await createDatabase();
  try {
    for (const table of ['announcements', 'quests', 'level_info', 'patch_notes', 'system_settings']) {
      await database.exec(`
        create table public.${table}(key text primary key,value jsonb);
        alter table public.${table} enable row level security;
        grant all on public.${table} to anon,authenticated;
        create policy legacy_read_all on public.${table} for select to public using(true);
        create policy legacy_admin_write on public.${table} for all to public
          using(exists(select 1 from public.users where id=auth.uid() and is_admin));
      `);
    }
    await database.exec(`
      create view public.classroom_student_profiles with(security_invoker=true) as select id,totalxp from public.users;
      grant all on public.classroom_student_profiles to authenticated;
      insert into public.system_settings values
        ('maintenance_mode','false'),('maintenance_message','"Maintenance notice"'),
        ('campaign_level_xp_cap:beginner','510'),('campaign_level_xp_cap:level_4','700'),
        ('classroom_teaching_storage_budget_bytes','1000000000'),('internal_configuration','"Private setting"');
    `);
    await database.exec(contentSecuritySql);
    await database.exec(contentSecuritySql);
    const publicKeys = ['campaign_level_xp_cap:beginner', 'campaign_level_xp_cap:level_4', 'maintenance_message', 'maintenance_mode'];
    for (const [role, actor] of [['anon', ''], ['authenticated', learnerId], ['authenticated', bannedAdminId]]) {
      const settings = await queryAs(database, role, actor, 'select key from public.system_settings order by key', []);
      assert.deepEqual(settings.rows.map(row => row.key), publicKeys);
    }
    assert.equal((await queryAs(database, 'authenticated', adminId, 'select key from public.system_settings', [])).rows.length, 6);
    for (const table of ['announcements', 'quests', 'level_info', 'patch_notes', 'system_settings']) {
      await assert.rejects(queryAs(database, 'anon', '', `insert into public.${table} values('forged','true')`, []), { code: '42501' });
      for (const actor of [learnerId, bannedAdminId]) {
        await assert.rejects(queryAs(database, 'authenticated', actor, `insert into public.${table} values('forged','true')`, []), { code: '42501' });
      }
      await queryAs(database, 'authenticated', adminId, `insert into public.${table} values('admin_content','true')`, []);
      await queryAs(database, 'authenticated', bannedAdminId, `update public.${table} set value='false' where key='admin_content'`, []);
      await queryAs(database, 'authenticated', bannedAdminId, `delete from public.${table} where key='admin_content'`, []);
      assert.equal((await database.query(`select value from public.${table} where key='admin_content'`)).rows[0].value, true);
      await queryAs(database, 'authenticated', adminId, `update public.${table} set value='false' where key='admin_content'`, []);
      assert.equal((await database.query(`select value from public.${table} where key='admin_content'`)).rows[0].value, false);
      await assert.rejects(queryAs(database, 'authenticated', adminId, `truncate public.${table}`, []), { code: '42501' });
    }
    await assert.rejects(queryAs(database, 'authenticated', learnerId,
      'update public.classroom_student_profiles set totalxp=9000 where id=$1', [learnerId]), { code: '42501' });
    assert.equal((await queryAs(database, 'authenticated', learnerId, 'select id from public.classroom_student_profiles', [])).rows.length, 1);
  } finally { await database.close(); }
});

test('Professional access requests require an existing administrator decision and preserve private, idempotent review records', async () => {
  const database = await createDatabase();
  const first = '70000000-0000-0000-0000-000000000001';
  const second = '70000000-0000-0000-0000-000000000002';
  const third = '70000000-0000-0000-0000-000000000003';
  const reason = 'I will help maintain lessons and manage user support.';
  const submit = (actor, id) => queryAs(database, 'authenticated', actor, 'select public.request_admin_access($1,$2) as id', [id, reason]);
  const approve = (actor, id) => queryAs(database, 'authenticated', actor, 'select public.approve_admin_access_request($1,$2)', [id, 'Approved for platform maintenance.']);
  const reject = (actor, id) => queryAs(database, 'authenticated', actor, 'select public.reject_admin_access_request($1,$2)', [id, 'Please provide more information about your responsibilities.']);
  const list = actor => queryAs(database, 'authenticated', actor, 'select public.list_my_admin_access_requests(0) as value', []);
  const listAll = actor => queryAs(database, 'authenticated', actor, 'select public.list_admin_access_requests(0) as value', []);
  try {
    await database.exec(adminAccessSql);
    await database.exec(adminAccessSql);
    await queryAs(database, 'authenticated', otherId, "update public.users set user_type='professional' where id=$1", [otherId]);
    await queryAs(database, 'authenticated', newId, 'insert into public.users(id,email,playername,user_type) values($1,$2,$3,$4)', [newId, 'new@example.invalid', 'New Professional', 'professional']);
    await assert.rejects(submit(learnerId, first), /Only Professional accounts/);
    await assert.rejects(submit(bannedAdminId, first), /active account/);
    await assert.rejects(queryAs(database, 'anon', '', 'select public.request_admin_access($1,$2)', [first, reason]), { code: '42501' });
    assert.equal((await submit(otherId, first)).rows[0].id, first);
    assert.equal((await submit(otherId, first)).rows[0].id, first);
    await assert.rejects(submit(otherId, second), /already have a pending/);
    await assert.rejects(submit(newId, first), /different administrator-access request/);
    await submit(newId, second);
    assert.equal((await list(otherId)).rows[0].value.total, 1);
    assert.equal((await listAll(adminId)).rows[0].value.total, 2);
    await assert.rejects(listAll(otherId), /Only an existing active administrator/);
    assert.equal((await list(learnerId)).rows[0].value.total, 0);
    await assert.rejects(queryAs(database, 'anon', '', 'select * from public.admin_access_requests', []), { code: '42501' });
    for (const actor of [otherId, adminId]) {
      await assert.rejects(queryAs(database, 'authenticated', actor, "update public.admin_access_requests set status='approved' where id=$1", [first]), { code: '42501' });
    }
    await assert.rejects(approve(otherId, first), /Only an existing active administrator/);
    await assert.rejects(approve(bannedAdminId, first), /Only an existing active administrator/);
    await queryAs(database, 'authenticated', adminId, 'update public.users set is_admin=true where id=$1', [otherId]);
    await assert.rejects(approve(otherId, first), /cannot review your own/);
    await queryAs(database, 'authenticated', adminId, 'update public.users set is_admin=false where id=$1', [otherId]);
    await assert.rejects(queryAs(database, 'authenticated', adminId, 'select public.approve_admin_access_request($1,$2)', [first, '']), /review note/);
    await approve(adminId, first);
    const approved = (await list(otherId)).rows[0].value.rows.find(row => row.id === first);
    assert.equal(approved.status, 'approved');
    assert.equal(approved.reviewer_id, adminId);
    assert.equal(approved.review_note, 'Approved for platform maintenance.');
    assert.ok(approved.reviewed_at);
    assert.equal((await database.query('select is_admin from public.users where id=$1', [otherId])).rows[0].is_admin, true);
    await approve(adminId, first);
    assert.equal((await list(otherId)).rows[0].value.rows.find(row => row.id === first).reviewed_at, approved.reviewed_at);
    await assert.rejects(reject(adminId, first), /already been reviewed/);
    await queryAs(database, 'authenticated', adminId, 'update public.users set is_admin=false where id=$1', [otherId]);
    await approve(adminId, first);
    assert.equal((await database.query('select is_admin from public.users where id=$1', [otherId])).rows[0].is_admin, false);
    await reject(adminId, second);
    await reject(adminId, second);
    assert.equal((await list(newId)).rows[0].value.rows[0].status, 'rejected');
    assert.equal((await database.query('select is_admin from public.users where id=$1', [newId])).rows[0].is_admin, false);
    await submit(newId, third);
    await queryAs(database, 'authenticated', newId, "update public.users set user_type='student' where id=$1", [newId]);
    await assert.rejects(approve(adminId, third), /active Professional account/);
    await queryAs(database, 'authenticated', adminId, "update public.users set user_type='professional', is_banned=true where id=$1", [newId]);
    await assert.rejects(approve(adminId, third), /active Professional account/);
    await reject(adminId, third);
    assert.equal((await list(newId)).rows[0].value.total, 0);
    assert.equal((await listAll(adminId)).rows[0].value.total, 3);
  } finally { await database.close(); }
});

test('shared login limits protect both player names and IP addresses and cannot be called by clients', async () => {
  const database = await createDatabase();
  const bucket = index => index.toString(16).padStart(64, '0');
  const consume = (ip, player) => queryAs(database, 'service_role', '',
    'select public.consume_player_login_attempt($1, $2) as retry_after', [`ip:${bucket(ip)}`, `player:${bucket(player)}`]);
  try {
    await assert.rejects(queryAs(database, 'anon', '', 'select public.consume_player_login_attempt($1, $2)',
      [`ip:${bucket(1)}`, `player:${bucket(1)}`]), { code: '42501' });
    await assert.rejects(queryAs(database, 'authenticated', learnerId, 'select public.consume_player_login_attempt($1, $2)',
      [`ip:${bucket(1)}`, `player:${bucket(1)}`]), { code: '42501' });
    for (let attempt = 1; attempt <= 10; attempt++) assert.equal((await consume(attempt, 100)).rows[0].retry_after, 0);
    assert.ok((await consume(11, 100)).rows[0].retry_after > 0);
    for (let attempt = 1; attempt <= 60; attempt++) assert.equal((await consume(200, attempt + 200)).rows[0].retry_after, 0);
    assert.ok((await consume(200, 999)).rows[0].retry_after > 0);
    await database.exec("update codesense_private.player_login_attempts set expires_at = now() - interval '1 second'");
    assert.equal((await consume(200, 999)).rows[0].retry_after, 0);
  } finally {
    await database.close();
  }
});
