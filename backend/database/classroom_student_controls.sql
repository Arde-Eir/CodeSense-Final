-- Apply after classrooms.sql. This migration is safe to reapply to existing sections.
-- XP adjustments affect only this membership; quest awards and personal records remain intact.
begin;
alter table public.classroom_memberships add column if not exists leaderboard_visible boolean not null default true;
create table if not exists public.classroom_student_adjustments (
    request_id uuid primary key,
    section_id uuid not null,
    userid uuid not null,
    changed_by uuid not null references public.users(id),
    previous_xp integer not null,
    totalxp integer not null,
    previous_visible boolean not null,
    leaderboard_visible boolean not null,
    reason text not null check (length(btrim(reason)) between 5 and 500),
    created_at timestamptz not null default now(),
    foreign key (section_id, userid) references public.classroom_memberships(section_id, userid) on delete cascade
);
create index if not exists classroom_student_adjustments_lookup on public.classroom_student_adjustments(section_id, userid, created_at desc);
alter table public.classroom_student_adjustments enable row level security;
revoke all on public.classroom_student_adjustments from public, anon, authenticated;
grant select on public.classroom_student_adjustments to authenticated;
drop policy if exists classroom_student_adjustments_read on public.classroom_student_adjustments;
create policy classroom_student_adjustments_read on public.classroom_student_adjustments for select to authenticated using (public.classroom_can_manage(section_id));

create or replace function public.adjust_classroom_student(
    p_section_id uuid, p_userid uuid, p_totalxp integer, p_leaderboard_visible boolean,
    p_expected_xp integer, p_expected_visible boolean, p_reason text, p_request_id uuid
) returns void language plpgsql security definer set search_path = '' as $$
declare membership public.classroom_memberships; receipt public.classroom_student_adjustments;
begin
    if auth.uid() is null or not public.classroom_can_manage(p_section_id) then raise exception 'Only this section''s professor or an administrator can adjust students.' using errcode = '42501'; end if;
    if p_request_id is null or p_userid is null or p_totalxp is null or p_totalxp not between 0 and 2000000000 or p_expected_xp is null or p_expected_visible is null or p_leaderboard_visible is null or p_reason is null or length(btrim(p_reason)) not between 5 and 500 then
        raise exception 'Provide a student, XP from 0 to 2000000000, leaderboard setting, current record, request ID and a reason of 5–500 characters.' using errcode = '22023';
    end if;
    perform 1 from public.classroom_sections where id = p_section_id and archived_at is null for share;
    if not found then raise exception 'Preserved sections are read-only. Student records cannot be changed.' using errcode = '22023'; end if;
    select * into membership from public.classroom_memberships where section_id = p_section_id and userid = p_userid for update;
    if not found then raise exception 'This student is not enrolled in the selected section.' using errcode = '22023'; end if;
    select * into receipt from public.classroom_student_adjustments where request_id = p_request_id;
    if found then
        if receipt.section_id is distinct from p_section_id or receipt.userid is distinct from p_userid or receipt.changed_by is distinct from auth.uid() or receipt.totalxp is distinct from p_totalxp or receipt.leaderboard_visible is distinct from p_leaderboard_visible or receipt.previous_xp is distinct from p_expected_xp or receipt.previous_visible is distinct from p_expected_visible or receipt.reason is distinct from btrim(p_reason) then
            raise exception 'The adjustment request ID belongs to a different action.' using errcode = '42501';
        end if;
        return;
    end if;
    if membership.removed_at is not null then raise exception 'Removed enrollment records are preserved and cannot be adjusted.' using errcode = '22023'; end if;
    if membership.totalxp <> p_expected_xp or membership.leaderboard_visible is distinct from p_expected_visible then
        raise exception 'This student record changed. Refresh standings and review the current XP before saving again.' using errcode = '40001';
    end if;
    update public.classroom_memberships set totalxp = p_totalxp, leaderboard_visible = p_leaderboard_visible,
        currentlevel = case when p_totalxp >= 250000 then 5 when p_totalxp >= 75000 then 4 when p_totalxp >= 20000 then 3 when p_totalxp >= 5000 then 2 else 1 end
        where section_id = p_section_id and userid = p_userid;
    insert into public.classroom_student_adjustments(request_id, section_id, userid, changed_by, previous_xp, totalxp, previous_visible, leaderboard_visible, reason)
        values(p_request_id, p_section_id, p_userid, auth.uid(), membership.totalxp, p_totalxp, membership.leaderboard_visible, p_leaderboard_visible, btrim(p_reason));
end;
$$;
revoke all on function public.adjust_classroom_student(uuid, uuid, integer, boolean, integer, boolean, text, uuid) from public, anon, authenticated;
grant execute on function public.adjust_classroom_student(uuid, uuid, integer, boolean, integer, boolean, text, uuid) to authenticated;

-- Compute rank using active visible students for every viewer. Professors also retain unranked roster rows.
create or replace function public.classroom_standings(p_section_id uuid, p_offset integer, p_search text) returns jsonb language plpgsql stable security definer set search_path = '' as $$
declare result_rows jsonb; total bigint; my_rank bigint; manages boolean;
begin
    if not public.classroom_can_read(p_section_id) then raise exception 'You cannot view this section''s standings.' using errcode = '42501'; end if;
    manages := public.classroom_can_manage(p_section_id);
    if not manages and not exists(select 1 from public.classroom_memberships where section_id = p_section_id and userid = auth.uid() and removed_at is null) then
        raise exception 'Enrollment was removed. Your own saved records remain available, but current section standings are restricted.' using errcode = '42501';
    end if;
    if p_offset is null or p_offset < 0 or p_offset > 100000 or p_search is null or length(p_search) > 80 then raise exception 'Invalid standings pagination or search.' using errcode = '22023'; end if;
    with eligible as (
        select m.userid, rank() over(order by m.totalxp desc) as rank
        from public.classroom_memberships m join public.users u on u.id = m.userid
        where m.section_id = p_section_id and m.removed_at is null and m.leaderboard_visible and not coalesce(u.is_banned, false)
    ), ranked as (
        select m.userid as id, u.playername, m.totalxp, m.currentlevel, m.sandbox_runs, m.quests_completed, m.joined_at, m.lastactive, m.removed_at, m.leaderboard_visible, e.rank
        from public.classroom_memberships m join public.users u on u.id = m.userid left join eligible e on e.userid = m.userid
        where m.section_id = p_section_id and not coalesce(u.is_banned, false) and (manages or e.userid is not null)
    ), filtered as (select * from ranked where strpos(lower(playername), lower(p_search)) > 0), page as (
        select * from filtered order by rank nulls last, totalxp desc, id limit 20 offset p_offset
    ) select coalesce((select jsonb_agg(to_jsonb(page)) from page), '[]'::jsonb),
        (select count(*) from filtered), (select rank from eligible where userid = auth.uid()) into result_rows, total, my_rank;
    return jsonb_build_object('rows', result_rows, 'total', total, 'myRank', my_rank);
end;
$$;
commit;
