-- Apply after classrooms.sql. Insights include active enrollments, including hidden learners.
begin;
create or replace function public.classroom_learning_insights(p_section_id uuid, p_offset integer, p_phase text) returns jsonb
language plpgsql stable security definer set search_path = '' as $$
declare result_rows jsonb; level_rows jsonb; student_count bigint; quest_count bigint; filtered_count bigint; completed_count bigint; weekly_analyses bigint;
begin
    if not public.classroom_can_manage(p_section_id) then raise exception 'Only this classroom''s professor or an administrator can review learning insights.' using errcode = '42501'; end if;
    if p_offset is null or p_offset < 0 or p_offset > 100000 then raise exception 'Learning insights offset must be between 0 and 100000.' using errcode = '22023'; end if;
    if p_phase is not null and p_phase not in ('beginner','intermediate','advanced') and p_phase !~ '^level_[1-9][0-9]{0,5}$' then raise exception 'Select a valid Campaign level for learning insights.' using errcode = '22023'; end if;
    select count(*) into student_count from public.classroom_memberships where section_id = p_section_id and removed_at is null;
    select count(*) into quest_count from public.quests where isactive and mode = 'campaign';
    select count(*) into filtered_count from public.quests where isactive and mode = 'campaign' and (p_phase is null or phase = p_phase);
    select coalesce(jsonb_agg(to_jsonb(level) order by level.level_number, level.phase), '[]'::jsonb) into level_rows from (
        select phase, count(*) as total,
            case phase when 'beginner' then 1 when 'intermediate' then 2 when 'advanced' then 3
                else substring(phase from '^level_([1-9][0-9]{0,5})$')::integer end as level_number
        from public.quests where isactive and mode = 'campaign' group by phase
    ) level;
    select count(*) into completed_count from public.classroom_progress p
        join public.classroom_memberships m on m.section_id = p.section_id and m.userid = p.userid and m.removed_at is null
        join public.quests q on q.id = p.questid and q.isactive and q.mode = 'campaign'
        where p.section_id = p_section_id and p.first_completed_at is not null;
    select count(*) into weekly_analyses from public.classroom_reports r
        join public.classroom_memberships m on m.section_id = r.section_id and m.userid = r.userid and m.removed_at is null
        where r.section_id = p_section_id and r.createdat >= now() - interval '7 days';
    select coalesce(jsonb_agg(to_jsonb(page)), '[]'::jsonb) into result_rows from (
        select q.id, q.title, q.phase, count(p.userid) as started, count(p.first_completed_at) as completed,
            round(avg(p.attempts), 1) as average_attempts, round(avg(p.hintsused), 1) as average_hints
        from public.quests q left join public.classroom_progress p on p.questid = q.id and p.section_id = p_section_id
            and exists(select 1 from public.classroom_memberships m where m.section_id = p.section_id and m.userid = p.userid and m.removed_at is null)
        where q.isactive and q.mode = 'campaign' and (p_phase is null or q.phase = p_phase) group by q.id, q.title, q.phase, q.sortorder
        order by case q.phase when 'beginner' then 1 when 'intermediate' then 2 when 'advanced' then 3
            else substring(q.phase from '^level_([1-9][0-9]{0,5})$')::integer end, q.phase, q.sortorder, q.id limit 20 offset p_offset
    ) page;
    return jsonb_build_object('students', student_count, 'total', quest_count, 'filtered_total', filtered_count, 'levels', level_rows, 'completions', completed_count, 'weekly_analyses', weekly_analyses, 'rows', result_rows);
end;
$$;
create or replace function public.classroom_learning_insights(p_section_id uuid, p_offset integer) returns jsonb
language sql stable security definer set search_path = '' as $$
    select public.classroom_learning_insights(p_section_id, p_offset, null);
$$;
revoke all on function public.classroom_learning_insights(uuid,integer), public.classroom_learning_insights(uuid,integer,text) from public, anon;
grant execute on function public.classroom_learning_insights(uuid,integer), public.classroom_learning_insights(uuid,integer,text) to authenticated;
commit;
