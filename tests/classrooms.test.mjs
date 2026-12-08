import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { test } from 'node:test';
import { PGlite } from '@electric-sql/pglite';

const schema = await readFile(new URL('../backend/database/classrooms.sql', import.meta.url), 'utf8');
const sectionActions = await readFile(new URL('../backend/database/classroom_section_actions.sql', import.meta.url), 'utf8');
const studentControls = await readFile(new URL('../backend/database/classroom_student_controls.sql', import.meta.url), 'utf8');
const joinCodes = await readFile(new URL('../backend/database/classroom_join_codes.sql', import.meta.url), 'utf8');
const identity = await readFile(new URL('../backend/database/classroom_identity.sql', import.meta.url), 'utf8');
const admin = '10000000-0000-0000-0000-000000000001';
const profA = '10000000-0000-0000-0000-000000000002';
const profB = '10000000-0000-0000-0000-000000000003';
const learner = '10000000-0000-0000-0000-000000000004';
const other = '10000000-0000-0000-0000-000000000005';
const sectionA = '20000000-0000-0000-0000-000000000001';
const sectionB = '20000000-0000-0000-0000-000000000002';
const quest = '30000000-0000-0000-0000-000000000001';
const report = '40000000-0000-0000-0000-000000000001';

async function asUser(db, id, sql, parameters) {
  await db.exec('begin');
  try {
    await db.exec('set local role authenticated');
    await db.query("select set_config('request.jwt.claim.sub', $1, true)", [id]);
    const result = await db.query(sql, parameters);
    await db.exec('commit');
    return result;
  } catch (error) { await db.exec('rollback'); throw error; }
}

test('professor sections isolate progress, preserve archived standings and restrict permanent deletion to authorized managers', async () => {
  const db = new PGlite();
  try {
    await db.exec(`
      create role anon; create role authenticated; create schema auth;
      create function auth.uid() returns uuid language sql stable as $$select nullif(current_setting('request.jwt.claim.sub', true), '')::uuid$$;
      grant usage on schema auth to authenticated;
      create table public.users(id uuid primary key, playername text unique, email text, is_admin boolean, is_banned boolean default false);
      insert into public.users(id,playername,is_admin) values ('${admin}','Admin',true),('${profA}','Professor A',false),('${profB}','Professor B',false),('${learner}','Learner',false),('${other}','Other',false);
      update public.users set email = 'professor-a@example.com' where id = '${profA}';
      create table public.quests(id uuid primary key, title text, phase text, mode text, isactive boolean, basexp integer, sortorder integer, question_type text,
        game_items jsonb, drop_zones jsonb, code_fill_items jsonb, ordering_items jsonb, mc_questions jsonb);
      insert into public.quests(id,title,phase,mode,isactive,basexp,sortorder,question_type,mc_questions)
        values('${quest}','Variables','beginner','campaign',true,500,1,'multiple_choice','[{"mode":"mc"}]');
      create table public.system_settings(key text primary key, value jsonb);
      insert into public.system_settings values('campaign_level_xp_cap:beginner','510');
    `);
    await db.exec(schema);
    await db.exec(sectionActions);
    await db.exec(sectionActions);
    await db.exec(studentControls);
    await db.exec(studentControls);
    await db.exec(identity);
    await db.exec(identity);
    await assert.rejects(asUser(db, learner, 'select public.grant_classroom_professor($1)', ['Learner']), /Only system administrators/);
    await assert.rejects(asUser(db, learner, 'select public.create_classroom_section($1,$2,$3)', ['Unauthorized','Term',sectionA]), /Professor access/);
    for (const name of ['Professor A', 'Professor B']) await asUser(db, admin, 'select public.grant_classroom_professor($1)', [name]);
    await asUser(db, profA, 'select public.create_classroom_section($1,$2,$3)', ['IT 1-A','Semester 1',sectionA]);
    const legacyCode = (await asUser(db, profA, 'select public.classroom_workspace($1) as value', [sectionA])).rows[0].value.section.join_code;
    await db.exec(joinCodes);
    await db.exec(joinCodes);
    await asUser(db, profA, 'select public.create_classroom_section($1,$2,$3)', ['IT 1-A','Semester 1',sectionA]);
    await asUser(db, profB, 'select public.create_classroom_section($1,$2,$3)', ['IT 1-B','Semester 2',sectionB]);
    const workspace = (await asUser(db, profA, 'select public.classroom_workspace($1) as value', [sectionA])).rows[0].value;
    const codeA = workspace.section.join_code;
    assert.equal(workspace.section.professor_name, 'Professor A');
    assert.equal(workspace.section.professor_email, 'professor-a@example.com');
    assert.equal(workspace.section.enrolled, false);
    await assert.rejects(asUser(db, profA, 'select public.classroom_log_analysis($1,$2,$3,$4,$5)', [sectionA, report, 'int main() {}', 1, {}]), /Active enrollment/);
    assert.equal((await asUser(db, profA, 'select * from public.classroom_reports where section_id=$1', [sectionA])).rows.length, 0);
    const codeB = (await asUser(db, profB, 'select public.classroom_workspace($1) as value', [sectionB])).rows[0].value.section.join_code;
    assert.equal(codeA, legacyCode);
    assert.match(codeA, /^[a-f0-9]{32}$/);
    assert.match(codeB, /^[a-hj-np-z2-9]{6}$/);
    await asUser(db, profB, 'select public.create_classroom_section($1,$2,$3)', ['IT 1-B','Semester 2',sectionB]);
    assert.equal((await asUser(db, profB, 'select public.classroom_workspace($1) as value', [sectionB])).rows[0].value.section.join_code, codeB);
    for (const invalidCode of [null, '', 'ABC12', 'ABC1234', 'AB!123']) {
      await assert.rejects(asUser(db, learner, 'select public.join_classroom_section($1)', [invalidCode]), /complete section invitation code/);
    }
    await asUser(db, learner, 'select public.join_classroom_section($1)', [` ${codeA.toUpperCase()} `]);
    const studentWorkspace = (await asUser(db, learner, 'select public.classroom_workspace($1) as value', [sectionA])).rows[0].value.section;
    assert.equal(studentWorkspace.professor_name, 'Professor A');
    assert.equal(studentWorkspace.professor_email, 'professor-a@example.com');
    assert.equal(studentWorkspace.join_code, null);
    const studentSections = (await asUser(db, learner, 'select public.list_classroom_sections(0) as value', [])).rows[0].value.rows;
    assert.equal(studentSections.length, 1);
    assert.equal(studentSections[0].professor_name, 'Professor A');
    assert.equal(studentSections[0].professor_email, 'professor-a@example.com');
    const professorSections = (await asUser(db, profB, 'select public.list_classroom_sections(0) as value', [])).rows[0].value.rows;
    assert.equal(professorSections.length, 1);
    assert.equal(professorSections[0].professor_name, 'Professor B');
    assert.equal(professorSections[0].professor_email, null);
    await asUser(db, other, 'select public.join_classroom_section($1)', [` ${codeB.toUpperCase()} `]);
    await asUser(db, other, 'select public.join_classroom_section($1)', [codeB]);
    await assert.rejects(asUser(db, profB, 'select public.classroom_standings($1,0,$2)', [sectionA, '']), /cannot view/);
    await assert.rejects(asUser(db, other, 'select public.classroom_workspace($1)', [sectionA]), /do not have access/);
    const complete = () => asUser(db, learner, 'select public.classroom_complete_quest($1,$2,$3,$4,$5) as value', [sectionA, quest, ['mc'], 0, 30]);
    assert.equal((await complete()).rows[0].value.xp_delta, 500);
    assert.equal((await complete()).rows[0].value.xp_delta, 0);
    await asUser(db, learner, 'select public.classroom_reset_quest($1,$2)', [sectionA, quest]);
    assert.equal((await complete()).rows[0].value.xp_delta, 10);
    await asUser(db, learner, 'select public.classroom_reset_quest($1,$2)', [sectionA, quest]);
    assert.equal((await complete()).rows[0].value.xp_delta, 0);
    await asUser(db, learner, 'select public.join_classroom_section($1)', [codeB]);
    const fresh = (await asUser(db, learner, 'select public.classroom_workspace($1) as value', [sectionB])).rows[0].value.section;
    assert.equal(fresh.totalxp, 0);
    assert.equal((await asUser(db, learner, 'select * from public.classroom_progress where section_id = $1', [sectionB])).rows.length, 0);
    assert.equal((await asUser(db, profB, 'select * from public.classroom_progress where section_id = $1', [sectionA])).rows.length, 0);
    await assert.rejects(asUser(db, learner, 'update public.classroom_memberships set totalxp=99999 where section_id=$1', [sectionA]), /permission denied/);
    await asUser(db, learner, 'select public.classroom_log_analysis($1,$2,$3,$4,$5)', [sectionA, report, 'int main() {}', 1, {}]);
    await asUser(db, learner, 'select public.classroom_log_analysis($1,$2,$3,$4,$5)', [sectionA, report, 'int main() {}', 1, {}]);
    assert.equal((await asUser(db, learner, 'select public.classroom_workspace($1) as value', [sectionA])).rows[0].value.section.sandbox_runs, 1);
    const adjustmentRequest = '60000000-0000-0000-0000-000000000001';
    const adjust = (actor, xp, visible, expectedXP, expectedVisible, reason, requestId) => asUser(db, actor, 'select public.adjust_classroom_student($1,$2,$3,$4,$5,$6,$7,$8)', [sectionA, learner, xp, visible, expectedXP, expectedVisible, reason, requestId]);
    await assert.rejects(adjust(learner, 5000, true, 510, true, 'Unauthorized change', adjustmentRequest), /Only this section/);
    await assert.rejects(adjust(profB, 5000, true, 510, true, 'Another professor', adjustmentRequest), /Only this section/);
    await assert.rejects(adjust(profA, -1, true, 510, true, 'Negative total', adjustmentRequest), /XP from 0/);
    await assert.rejects(adjust(profA, 5000, true, 510, true, 'x', adjustmentRequest), /reason/);
    await adjust(profA, 5000, false, 510, true, 'Correct classroom points', adjustmentRequest);
    await adjust(profA, 5000, false, 510, true, 'Correct classroom points', adjustmentRequest);
    let roster = (await asUser(db, profA, 'select public.classroom_standings($1,0,$2) as value', [sectionA, ''])).rows[0].value;
    assert.equal(roster.rows[0].totalxp, 5000);
    assert.equal(roster.rows[0].currentlevel, 2);
    assert.equal(roster.rows[0].rank, null);
    assert.equal(roster.rows[0].leaderboard_visible, false);
    assert.equal((await asUser(db, learner, 'select public.classroom_standings($1,0,$2) as value', [sectionA, ''])).rows[0].value.total, 0);
    assert.equal((await asUser(db, profA, 'select * from public.classroom_student_adjustments where section_id=$1', [sectionA])).rows.length, 1);
    assert.equal((await asUser(db, learner, 'select * from public.classroom_student_adjustments where section_id=$1', [sectionA])).rows.length, 0);
    assert.equal((await asUser(db, learner, 'select public.classroom_workspace($1) as value', [sectionB])).rows[0].value.section.totalxp, 0);
    assert.equal((await asUser(db, learner, 'select * from public.classroom_progress where section_id=$1', [sectionA])).rows[0].xp_gained, 510);
    await assert.rejects(adjust(profA, 6000, true, 510, true, 'Stale points change', '60000000-0000-0000-0000-000000000002'), /record changed/);
    await assert.rejects(adjust(profA, 6000, true, 5000, false, 'Different request data', adjustmentRequest), /different action/);
    await adjust(profA, 510, true, 5000, false, 'Restore original points', '60000000-0000-0000-0000-000000000003');
    roster = (await asUser(db, learner, 'select public.classroom_standings($1,0,$2) as value', [sectionA, ''])).rows[0].value;
    assert.equal(roster.rows[0].rank, 1);
    await assert.rejects(asUser(db, profB, 'select public.archive_classroom_section($1)', [sectionA]), /another professor/);
    await asUser(db, profA, 'select public.archive_classroom_section($1)', [sectionA]);
    await assert.rejects(adjust(profA, 0, true, 510, true, 'Archived change', '60000000-0000-0000-0000-000000000004'), /read-only/);
    await assert.rejects(complete(), /read-only/);
    await assert.rejects(asUser(db, other, 'select public.join_classroom_section($1)', [codeA]), /archived/);
    const standings = (await asUser(db, profA, 'select public.classroom_standings($1,0,$2) as value', [sectionA, ''])).rows[0].value;
    assert.equal(standings.rows[0].totalxp, 510);
    assert.equal(standings.rows[0].sandbox_runs, 1);
    assert.equal(standings.rows[0].quests_completed, 1);
    assert.equal((await asUser(db, learner, 'select * from public.classroom_reports where section_id=$1', [sectionA])).rows.length, 1);
    await asUser(db, profB, 'select public.remove_classroom_student($1,$2)', [sectionB, other]);
    const afterRemoval = (await asUser(db, profB, 'select public.classroom_standings($1,0,$2) as value', [sectionB, ''])).rows[0].value;
    assert.equal(afterRemoval.rows.find(row => row.id === other).rank, null);
    assert.equal(afterRemoval.rows.find(row => row.id === learner).rank, 1);
    await assert.rejects(asUser(db, other, 'select public.classroom_standings($1,0,$2)', [sectionB, '']), /Enrollment was removed/);
    assert.equal((await asUser(db, learner, 'select public.list_classroom_sections(0) as value', [])).rows[0].value.total, 2);
    const deleteRequest = '50000000-0000-0000-0000-000000000001';
    const deleteSection = (user, id, name, requestId) => asUser(db, user, 'select public.delete_classroom_section($1,$2,$3)', [id, name, requestId]);
    await assert.rejects(deleteSection(learner, sectionA, 'IT 1-A', deleteRequest), /authorized professor/);
    await assert.rejects(deleteSection(profB, sectionA, 'IT 1-A', deleteRequest), /authorized professor/);
    await assert.rejects(deleteSection(profA, sectionA, 'Wrong name', deleteRequest), /name does not match/);
    assert.equal((await db.query('select count(*)::integer as count from public.classroom_deletion_receipts')).rows[0].count, 0);
    for (const table of ['classroom_sections', 'classroom_memberships', 'classroom_progress', 'classroom_reports']) {
      const field = table === 'classroom_sections' ? 'id' : 'section_id';
      assert.equal((await db.query(`select count(*)::integer as count from public.${table} where ${field}=$1`, [sectionA])).rows[0].count, 1);
    }
    await deleteSection(profA, sectionA, 'IT 1-A', deleteRequest);
    await deleteSection(profA, sectionA, 'IT 1-A', deleteRequest);
    for (const table of ['classroom_sections', 'classroom_memberships', 'classroom_progress', 'classroom_reports']) {
      const field = table === 'classroom_sections' ? 'id' : 'section_id';
      assert.equal((await db.query(`select count(*)::integer as count from public.${table} where ${field}=$1`, [sectionA])).rows[0].count, 0);
    }
    assert.equal((await db.query('select count(*)::integer as count from public.classroom_deletion_receipts')).rows[0].count, 1);
    assert.equal((await db.query('select count(*)::integer as count from public.classroom_student_adjustments')).rows[0].count, 0);
    assert.equal((await asUser(db, profB, 'select public.classroom_standings($1,0,$2) as value', [sectionB, ''])).rows[0].value.total, 2);
    assert.equal((await db.query('select count(*)::integer as count from public.classroom_memberships where section_id=$1', [sectionB])).rows[0].count, 2);
    await assert.rejects(deleteSection(profA, sectionB, 'IT 1-B', deleteRequest), /different action/);
    await assert.rejects(deleteSection(admin, sectionA, 'IT 1-A', deleteRequest), /different action/);
    await assert.rejects(asUser(db, admin, 'select * from public.classroom_deletion_receipts', []), /permission denied/);
    await deleteSection(admin, sectionB, 'IT 1-B', '50000000-0000-0000-0000-000000000002');
    assert.equal((await db.query('select count(*)::integer as count from public.classroom_sections')).rows[0].count, 0);
    assert.equal((await db.query('select count(*)::integer as count from public.classroom_memberships')).rows[0].count, 0);
    assert.equal((await db.query('select count(*)::integer as count from public.users')).rows[0].count, 5);
    assert.equal((await db.query('select count(*)::integer as count from public.quests')).rows[0].count, 1);
    await db.exec('set role anon');
    await assert.rejects(db.query('select * from public.classroom_reports'), /permission denied/);
    await assert.rejects(db.query('select public.classroom_standings($1,0,$2)', [sectionA, '']), /permission denied/);
    await assert.rejects(db.query('select public.classroom_workspace($1)', [sectionA]), /permission denied/);
    await assert.rejects(db.query('select public.list_classroom_sections(0)'), /permission denied/);
    await assert.rejects(db.query('select public.delete_classroom_section($1,$2,$3)', [sectionA, 'IT 1-A', deleteRequest]), /permission denied/);
  } finally { await db.close(); }
});
