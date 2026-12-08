-- Apply after classrooms.sql to show the professor's account to authorized classroom members.
begin;

create or replace function public.classroom_workspace(p_section_id uuid) returns jsonb language plpgsql stable security definer set search_path = '' as $$
declare details jsonb;
begin
    if auth.uid() is null then raise exception 'Sign in to open a classroom.' using errcode = '42501'; end if;
    if p_section_id is not null then
        if not public.classroom_can_read(p_section_id) then raise exception 'You do not have access to this section.' using errcode = '42501'; end if;
        select jsonb_build_object('id', s.id, 'name', s.name, 'term', s.term, 'owner_id', s.owner_id,
            'professor_name', u.playername, 'professor_email', u.email,
            'archived_at', s.archived_at, 'can_manage', public.classroom_can_manage(s.id),
            'join_code', case when public.classroom_can_manage(s.id) then s.join_code else null end,
            'removed_at', m.removed_at, 'enrolled', m.userid is not null,
            'totalxp', coalesce(m.totalxp, 0), 'currentlevel', coalesce(m.currentlevel, 1),
            'sandbox_runs', coalesce(m.sandbox_runs, 0), 'quests_completed', coalesce(m.quests_completed, 0))
        into details from public.classroom_sections s join public.users u on u.id = s.owner_id
        left join public.classroom_memberships m on m.section_id = s.id and m.userid = auth.uid()
        where s.id = p_section_id;
        if details is null then raise exception 'This section does not exist.' using errcode = '22023'; end if;
    end if;
    return jsonb_build_object('isProfessor', public.classroom_is_professor(), 'section', details);
end;
$$;

create or replace function public.list_classroom_sections(p_offset integer) returns jsonb language plpgsql stable security definer set search_path = '' as $$
declare sections jsonb; total bigint; visible_ids uuid[];
begin
    if auth.uid() is null or not exists(select 1 from public.users where id = auth.uid() and not coalesce(is_banned, false)) then raise exception 'Sign in with an active account to view sections.' using errcode = '42501'; end if;
    if p_offset is null or p_offset < 0 or p_offset > 100000 then raise exception 'Section offset must be between 0 and 100000.' using errcode = '22023'; end if;
    if public.classroom_is_admin() then
        select coalesce(array_agg(id), '{}'::uuid[]) into visible_ids from public.classroom_sections;
    else
        select coalesce(array_agg(id), '{}'::uuid[]) into visible_ids from (
            select id from public.classroom_sections where owner_id = auth.uid() and public.classroom_is_professor()
            union select section_id from public.classroom_memberships where userid = auth.uid()
        ) permitted;
    end if;
    total := cardinality(visible_ids);
    select coalesce(jsonb_agg(to_jsonb(row)), '[]'::jsonb) into sections from (
        select s.id, s.name, s.term, s.owner_id, u.playername as professor_name, u.email as professor_email,
            s.archived_at, s.created_at, public.classroom_can_manage(s.id) as can_manage,
            (select count(*) from public.classroom_memberships m where m.section_id = s.id and m.removed_at is null) as students
        from public.classroom_sections s join public.users u on u.id = s.owner_id where s.id = any(visible_ids)
        order by s.created_at desc, s.id limit 20 offset p_offset
    ) row;
    return jsonb_build_object('rows', sections, 'total', total);
end;
$$;

revoke all on function public.classroom_workspace(uuid), public.list_classroom_sections(integer) from public, anon;
grant execute on function public.classroom_workspace(uuid), public.list_classroom_sections(integer) to authenticated;
commit;
