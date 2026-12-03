-- Apply to the existing Supabase project before enabling VITE_CLASSROOMS_ENABLED.
-- Section records are separate from personal practice. Archiving never deletes records.
-- Apply classroom_section_actions.sql afterward to install permanent section deletion.
-- Apply classroom_join_codes.sql afterward to generate six-character invitation codes.
begin;

create table public.classroom_professors (
    user_id uuid primary key references public.users(id) on delete cascade,
    granted_by uuid not null references public.users(id),
    created_at timestamptz not null default now()
);
create table public.classroom_sections (
    id uuid primary key default gen_random_uuid(),
    owner_id uuid not null references public.users(id),
    name text not null check (length(btrim(name)) between 1 and 120),
    term text not null check (length(btrim(term)) between 1 and 120),
    join_code text not null unique default replace(gen_random_uuid()::text, '-', ''),
    created_at timestamptz not null default now(),
    archived_at timestamptz
);
create index classroom_sections_owner on public.classroom_sections(owner_id, created_at desc, id);
create table public.classroom_memberships (
    section_id uuid not null references public.classroom_sections(id),
    userid uuid not null references public.users(id),
    joined_at timestamptz not null default now(),
    removed_at timestamptz,
    totalxp integer not null default 0 check (totalxp >= 0),
    currentlevel integer not null default 1,
    sandbox_runs integer not null default 0 check (sandbox_runs >= 0),
    quests_completed integer not null default 0 check (quests_completed >= 0),
    lastactive timestamptz,
    primary key (section_id, userid)
);
create index classroom_memberships_user on public.classroom_memberships(userid, section_id);
create index classroom_memberships_standings on public.classroom_memberships(section_id, totalxp desc, userid) where removed_at is null;
create table public.classroom_progress (
    id uuid primary key default gen_random_uuid(),
    section_id uuid not null,
    userid uuid not null,
    questid uuid not null references public.quests(id),
    status text not null default 'active' check (status in ('active', 'completed')),
    attempts integer not null default 1,
    hintsused integer not null default 0,
    startedat timestamptz not null default now(),
    completedat timestamptz,
    first_completed_at timestamptz,
    updatedat timestamptz not null default now(),
    xp_gained integer not null default 0 check (xp_gained >= 0),
    completed_activities text[] not null default '{}',
    completion_time_seconds integer,
    unique (section_id, userid, questid),
    foreign key (section_id, userid) references public.classroom_memberships(section_id, userid)
);
create index classroom_progress_student on public.classroom_progress(section_id, userid, updatedat desc, id);
create table public.classroom_reports (
    id uuid primary key,
    section_id uuid not null,
    userid uuid not null,
    type text not null default 'summary',
    sourcecode text not null check (octet_length(sourcecode) <= 32000),
    mode_context text not null default 'sandbox' check (mode_context = 'sandbox'),
    cognitive_complexity integer not null check (cognitive_complexity >= 0),
    symbol_table jsonb not null,
    createdat timestamptz not null default now(),
    foreign key (section_id, userid) references public.classroom_memberships(section_id, userid)
);
create index classroom_reports_student on public.classroom_reports(section_id, userid, createdat desc, id);

create function public.classroom_is_admin() returns boolean language sql stable security definer set search_path = '' as $$
    select exists(select 1 from public.users where id = auth.uid() and is_admin and not coalesce(is_banned, false));
$$;
create function public.classroom_is_professor() returns boolean language sql stable security definer set search_path = '' as $$
    select public.classroom_is_admin() or exists(
        select 1 from public.classroom_professors p join public.users u on u.id = p.user_id
        where p.user_id = auth.uid() and not coalesce(u.is_banned, false)
    );
$$;
create function public.classroom_can_manage(p_section_id uuid) returns boolean language sql stable security definer set search_path = '' as $$
    select public.classroom_is_admin() or (public.classroom_is_professor() and exists(
        select 1 from public.classroom_sections where id = p_section_id and owner_id = auth.uid()
    ));
$$;
create function public.classroom_can_read(p_section_id uuid) returns boolean language sql stable security definer set search_path = '' as $$
    select public.classroom_can_manage(p_section_id) or exists(
        select 1 from public.classroom_memberships m join public.users u on u.id = m.userid
        where m.section_id = p_section_id and m.userid = auth.uid() and not coalesce(u.is_banned, false)
    );
$$;

alter table public.classroom_professors enable row level security;
alter table public.classroom_sections enable row level security;
alter table public.classroom_memberships enable row level security;
alter table public.classroom_progress enable row level security;
alter table public.classroom_reports enable row level security;
revoke all on public.classroom_professors, public.classroom_sections, public.classroom_memberships, public.classroom_progress, public.classroom_reports from public, anon, authenticated;
grant select on public.classroom_memberships, public.classroom_progress, public.classroom_reports to authenticated;
create policy classroom_membership_read on public.classroom_memberships for select to authenticated
    using (public.classroom_can_read(section_id) and (userid = auth.uid() or public.classroom_can_manage(section_id)));
create policy classroom_progress_read on public.classroom_progress for select to authenticated
    using (public.classroom_can_read(section_id) and (userid = auth.uid() or public.classroom_can_manage(section_id)));
create policy classroom_reports_read on public.classroom_reports for select to authenticated
    using (public.classroom_can_read(section_id) and (userid = auth.uid() or public.classroom_can_manage(section_id)));
create view public.classroom_student_profiles with (security_invoker = true) as
    select userid as id, section_id, totalxp, currentlevel, sandbox_runs, quests_completed, lastactive from public.classroom_memberships;
revoke all on public.classroom_student_profiles from public, anon;
grant select on public.classroom_student_profiles to authenticated;

create function public.grant_classroom_professor(p_playername text) returns void language plpgsql security definer set search_path = '' as $$
declare target_id uuid;
begin
    if not public.classroom_is_admin() then raise exception 'Only system administrators can appoint professors.' using errcode = '42501'; end if;
    select id into strict target_id from public.users where lower(playername) = lower(btrim(p_playername)) and not coalesce(is_banned, false);
    insert into public.classroom_professors(user_id, granted_by) values(target_id, auth.uid()) on conflict(user_id) do nothing;
end;
$$;
create function public.revoke_classroom_professor(p_playername text) returns void language plpgsql security definer set search_path = '' as $$
begin
    if not public.classroom_is_admin() then raise exception 'Only system administrators can revoke professor access.' using errcode = '42501'; end if;
    delete from public.classroom_professors where user_id in (select id from public.users where lower(playername) = lower(btrim(p_playername)));
    if not found then raise exception 'No professor with that player name was found.' using errcode = '22023'; end if;
end;
$$;
create function public.create_classroom_section(p_name text, p_term text, p_request_id uuid) returns uuid language plpgsql security definer set search_path = '' as $$
declare new_id uuid;
begin
    if not public.classroom_is_professor() then raise exception 'Professor access is required to create a section.' using errcode = '42501'; end if;
    if p_request_id is null then raise exception 'A section creation request ID is required.' using errcode = '22023'; end if;
    insert into public.classroom_sections(id, owner_id, name, term) values(p_request_id, auth.uid(), btrim(p_name), btrim(p_term)) on conflict(id) do nothing;
    select id into new_id from public.classroom_sections where id = p_request_id and owner_id = auth.uid() and name = btrim(p_name) and term = btrim(p_term);
    if new_id is null then raise exception 'This creation request ID already belongs to another section.' using errcode = '22023'; end if;
    return new_id;
end;
$$;
create function public.archive_classroom_section(p_section_id uuid) returns void language plpgsql security definer set search_path = '' as $$
begin
    if not public.classroom_can_manage(p_section_id) then raise exception 'You cannot archive another professor''s section.' using errcode = '42501'; end if;
    update public.classroom_sections set archived_at = now() where id = p_section_id and archived_at is null;
    if not found then raise exception 'The section is already archived or does not exist.' using errcode = '22023'; end if;
end;
$$;
create function public.join_classroom_section(p_code text) returns uuid language plpgsql security definer set search_path = '' as $$
declare section_row public.classroom_sections;
begin
    if auth.uid() is null or not exists(select 1 from public.users where id = auth.uid() and not coalesce(is_banned, false)) then
        raise exception 'Sign in with an active student account before joining a section.' using errcode = '42501';
    end if;
    if p_code is null or p_code !~ '^[a-fA-F0-9]{32}$' then raise exception 'Enter the complete section invitation code.' using errcode = '22023'; end if;
    select * into section_row from public.classroom_sections where join_code = lower(p_code) for share;
    if not found or section_row.archived_at is not null then raise exception 'This invitation is invalid or the section is archived.' using errcode = '22023'; end if;
    if exists(select 1 from public.classroom_memberships where section_id = section_row.id and userid = auth.uid() and removed_at is not null) then
        raise exception 'Your enrollment was removed. Contact the professor.' using errcode = '42501';
    end if;
    insert into public.classroom_memberships(section_id, userid) values(section_row.id, auth.uid()) on conflict do nothing;
    return section_row.id;
end;
$$;
create function public.remove_classroom_student(p_section_id uuid, p_userid uuid) returns void language plpgsql security definer set search_path = '' as $$
begin
    if not public.classroom_can_manage(p_section_id) then raise exception 'You cannot manage this section.' using errcode = '42501'; end if;
    perform 1 from public.classroom_sections where id = p_section_id and archived_at is null for share;
    if not found then raise exception 'Archived sections are read-only.' using errcode = '22023'; end if;
    update public.classroom_memberships set removed_at = now() where section_id = p_section_id and userid = p_userid and removed_at is null;
    if not found then raise exception 'This student is not actively enrolled in the section.' using errcode = '22023'; end if;
end;
$$;

create function public.classroom_workspace(p_section_id uuid) returns jsonb language plpgsql stable security definer set search_path = '' as $$
declare details jsonb;
begin
    if auth.uid() is null then raise exception 'Sign in to open a classroom.' using errcode = '42501'; end if;
    if p_section_id is not null then
        if not public.classroom_can_read(p_section_id) then raise exception 'You do not have access to this section.' using errcode = '42501'; end if;
        select jsonb_build_object('id', s.id, 'name', s.name, 'term', s.term, 'owner_id', s.owner_id,
            'archived_at', s.archived_at, 'can_manage', public.classroom_can_manage(s.id),
            'join_code', case when public.classroom_can_manage(s.id) then s.join_code else null end,
            'removed_at', m.removed_at, 'enrolled', m.userid is not null,
            'totalxp', coalesce(m.totalxp, 0), 'currentlevel', coalesce(m.currentlevel, 1),
            'sandbox_runs', coalesce(m.sandbox_runs, 0), 'quests_completed', coalesce(m.quests_completed, 0))
        into details from public.classroom_sections s left join public.classroom_memberships m on m.section_id = s.id and m.userid = auth.uid()
        where s.id = p_section_id;
        if details is null then raise exception 'This section does not exist.' using errcode = '22023'; end if;
    end if;
    return jsonb_build_object('isProfessor', public.classroom_is_professor(), 'section', details);
end;
$$;
create function public.list_classroom_sections(p_offset integer) returns jsonb language plpgsql stable security definer set search_path = '' as $$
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
        select s.id, s.name, s.term, s.owner_id, s.archived_at, s.created_at, public.classroom_can_manage(s.id) as can_manage,
            (select count(*) from public.classroom_memberships m where m.section_id = s.id and m.removed_at is null) as students
        from public.classroom_sections s where s.id = any(visible_ids)
        order by s.created_at desc, s.id limit 20 offset p_offset
    ) row;
    return jsonb_build_object('rows', sections, 'total', total);
end;
$$;
create function public.classroom_standings(p_section_id uuid, p_offset integer, p_search text) returns jsonb language plpgsql stable security definer set search_path = '' as $$
declare result_rows jsonb; total bigint; my_rank bigint; manages boolean;
begin
    if not public.classroom_can_read(p_section_id) then raise exception 'You cannot view this section''s standings.' using errcode = '42501'; end if;
    manages := public.classroom_can_manage(p_section_id);
    if not manages and not exists(select 1 from public.classroom_memberships where section_id = p_section_id and userid = auth.uid() and removed_at is null) then
        raise exception 'Enrollment was removed. Your own saved records remain available, but current section standings are restricted.' using errcode = '42501';
    end if;
    if p_offset is null or p_offset < 0 or p_offset > 100000 or p_search is null or length(p_search) > 80 then raise exception 'Invalid standings pagination or search.' using errcode = '22023'; end if;
    with ranked as (
        select m.userid as id, u.playername, m.totalxp, m.currentlevel, m.sandbox_runs, m.quests_completed, m.joined_at, m.lastactive, m.removed_at,
            rank() over(order by m.totalxp desc) as rank
        from public.classroom_memberships m join public.users u on u.id = m.userid
        where m.section_id = p_section_id and not coalesce(u.is_banned, false)
            and (m.removed_at is null or manages)
    ), filtered as (select * from ranked where strpos(lower(playername), lower(p_search)) > 0), page as (
        select * from filtered order by totalxp desc, id limit 20 offset p_offset
    ) select coalesce((select jsonb_agg(to_jsonb(page)) from page), '[]'::jsonb),
        (select count(*) from filtered), (select rank from ranked where id = auth.uid()) into result_rows, total, my_rank;
    return jsonb_build_object('rows', result_rows, 'total', total, 'myRank', my_rank);
end;
$$;

create function public.classroom_complete_quest(
    p_section_id uuid, p_questid uuid, p_completed_activities text[], p_hintsused integer, p_completion_time_seconds integer
) returns jsonb language plpgsql security definer set search_path = '' as $$
declare
    membership public.classroom_memberships;
    previous public.classroom_progress;
    quest public.quests;
    required_activities text[] := '{}'; finished text[]; full_completion boolean;
    cap_value jsonb; cap_amount integer; phase_xp bigint; reward integer := 0; base_reward integer;
    prior_level integer; next_level integer; level_number integer; previous_phase text;
begin
    perform 1 from public.classroom_sections where id = p_section_id and archived_at is null for share;
    if not found then raise exception 'The section is archived or unavailable; records are read-only.' using errcode = '42501'; end if;
    select * into membership from public.classroom_memberships where section_id = p_section_id and userid = auth.uid() and removed_at is null for update;
    if not found or not public.classroom_can_read(p_section_id) then raise exception 'Active enrollment is required to save section progress.' using errcode = '42501'; end if;
    select * into quest from public.quests where id = p_questid and isactive and mode = 'campaign';
    if not found or quest.basexp is null or quest.basexp < 0 then raise exception 'The active Campaign quest has an invalid reward or does not exist.' using errcode = '22023'; end if;
    if p_hintsused is null or p_hintsused < 0 or p_hintsused > 10000 or p_completed_activities is null or cardinality(p_completed_activities) not between 1 and 5 or
        (p_completion_time_seconds is not null and (p_completion_time_seconds < 0 or p_completion_time_seconds > 86400)) then
        raise exception 'Invalid activity, hint count, or completion duration.' using errcode = '22023';
    end if;
    if quest.phase = 'beginner' then level_number := 1;
    elsif quest.phase = 'intermediate' then level_number := 2;
    elsif quest.phase = 'advanced' then level_number := 3;
    elsif quest.phase ~ '^level_[1-9][0-9]{0,5}$' then level_number := substring(quest.phase from 7)::integer;
    else raise exception 'Quest phase is not a supported Campaign level.' using errcode = '22023'; end if;
    previous_phase := case level_number when 2 then 'beginner' when 3 then 'intermediate' when 4 then 'advanced' else 'level_' || (level_number - 1)::text end;
    if (level_number > 1 and not exists(select 1 from public.quests q where q.phase = previous_phase and q.isactive and q.mode = 'campaign')) or exists(
        select 1 from public.quests q where q.isactive and q.mode = 'campaign' and
            ((q.phase = quest.phase and (coalesce(q.sortorder,0), q.id) < (coalesce(quest.sortorder,0), quest.id)) or (level_number > 1 and q.phase = previous_phase))
            and not exists(select 1 from public.classroom_progress p where p.section_id = p_section_id and p.userid = auth.uid() and p.questid = q.id and p.first_completed_at is not null)
    ) then raise exception 'Complete the earlier quests and previous level in this section first.' using errcode = '42501'; end if;
    if jsonb_array_length(coalesce(quest.game_items::jsonb, '[]')) > 0 and jsonb_array_length(coalesce(quest.drop_zones::jsonb, '[]')) > 0 then required_activities := array_append(required_activities, 'drag'); end if;
    if jsonb_array_length(coalesce(quest.code_fill_items::jsonb, '[]')) > 0 then required_activities := array_append(required_activities, 'code_fill'); end if;
    if jsonb_array_length(coalesce(quest.ordering_items::jsonb, '[]')) > 0 then required_activities := array_append(required_activities, 'ordering'); end if;
    if jsonb_array_length(coalesce(quest.mc_questions::jsonb, '[]')) > 0 then
        if exists(select 1 from jsonb_array_elements(quest.mc_questions::jsonb) item where item->>'mode' in ('mc','balloon')) then
            if exists(select 1 from jsonb_array_elements(quest.mc_questions::jsonb) item where item->>'mode' = 'balloon') then required_activities := array_append(required_activities, 'balloon'); end if;
            if exists(select 1 from jsonb_array_elements(quest.mc_questions::jsonb) item where item->>'mode' is distinct from 'balloon') then required_activities := array_append(required_activities, 'mc'); end if;
        else required_activities := array_append(required_activities, case when quest.question_type = 'pop_balloon' then 'balloon' else 'mc' end); end if;
    end if;
    if cardinality(required_activities) = 0 or not p_completed_activities <@ required_activities or array_position(p_completed_activities, null) is not null then
        raise exception 'The submitted activities do not belong to this quest.' using errcode = '22023';
    end if;
    insert into public.classroom_progress(section_id, userid, questid) values(p_section_id, auth.uid(), p_questid) on conflict do nothing;
    select * into strict previous from public.classroom_progress where section_id = p_section_id and userid = auth.uid() and questid = p_questid;
    select array_agg(distinct activity order by activity) into finished from unnest(previous.completed_activities || p_completed_activities) activity;
    full_completion := required_activities <@ finished;
    if full_completion and p_completion_time_seconds is null then raise exception 'A completion duration is required for a finished quest.' using errcode = '22023'; end if;
    if full_completion and previous.status <> 'completed' then
        select to_jsonb(value) into cap_value from public.system_settings where key = 'campaign_level_xp_cap:' || quest.phase;
        if found then
            if jsonb_typeof(cap_value) <> 'number' or (cap_value #>> '{}') !~ '^[0-9]+$' then raise exception 'The saved level XP limit is invalid.' using errcode = '22023'; end if;
            cap_amount := (cap_value #>> '{}')::integer;
        else cap_amount := level_number * 1000; end if;
        select coalesce(sum(p.xp_gained), 0) into phase_xp from public.classroom_progress p join public.quests q on q.id = p.questid
            where p.section_id = p_section_id and p.userid = auth.uid() and q.phase = quest.phase;
        base_reward := case when previous.first_completed_at is null then quest.basexp else 20 end;
        reward := least(greatest(0, cap_amount - phase_xp), base_reward - least(greatest(previous.hintsused, p_hintsused)::bigint * 25, floor(base_reward * 0.5)::bigint))::integer;
    end if;
    update public.classroom_progress set completed_activities = finished, hintsused = greatest(hintsused, p_hintsused),
        status = case when full_completion then 'completed' else 'active' end,
        xp_gained = xp_gained + reward, updatedat = now(),
        completedat = case when full_completion then coalesce(completedat, now()) else completedat end,
        first_completed_at = case when full_completion then coalesce(first_completed_at, now()) else first_completed_at end,
        completion_time_seconds = case when full_completion then coalesce(least(completion_time_seconds, p_completion_time_seconds), p_completion_time_seconds) else completion_time_seconds end
        where section_id = p_section_id and userid = auth.uid() and questid = p_questid;
    prior_level := membership.currentlevel;
    next_level := case when membership.totalxp + reward >= 250000 then 5 when membership.totalxp + reward >= 75000 then 4 when membership.totalxp + reward >= 20000 then 3 when membership.totalxp + reward >= 5000 then 2 else 1 end;
    update public.classroom_memberships set totalxp = totalxp + reward, currentlevel = next_level,
        quests_completed = quests_completed + case when full_completion and previous.first_completed_at is null then 1 else 0 end,
        lastactive = now() where section_id = p_section_id and userid = auth.uid();
    return jsonb_build_object('levelled_up', next_level > prior_level, 'new_level', next_level, 'xp_delta', reward,
        'xp_gained', previous.xp_gained + reward, 'section_totalxp', membership.totalxp + reward);
end;
$$;
create function public.classroom_reset_quest(p_section_id uuid, p_questid uuid) returns void language plpgsql security definer set search_path = '' as $$
begin
    perform 1 from public.classroom_sections where id = p_section_id and archived_at is null for share;
    if not found then raise exception 'Archived sections are read-only.' using errcode = '42501'; end if;
    perform 1 from public.classroom_memberships where section_id = p_section_id and userid = auth.uid() and removed_at is null for update;
    if not found or not public.classroom_can_read(p_section_id) then raise exception 'Active enrollment is required.' using errcode = '42501'; end if;
    update public.classroom_progress set status = 'active', completed_activities = '{}', hintsused = 0, completedat = null,
        startedat = now(), updatedat = now(), attempts = attempts + 1
        where section_id = p_section_id and userid = auth.uid() and questid = p_questid and status = 'completed';
    if not found then raise exception 'Only a completed quest can be restarted.' using errcode = '22023'; end if;
end;
$$;
create function public.classroom_log_analysis(p_section_id uuid, p_request_id uuid, p_source text, p_complexity integer, p_symbols jsonb)
returns void language plpgsql security definer set search_path = '' as $$
begin
    perform 1 from public.classroom_sections where id = p_section_id and archived_at is null for share;
    if not found then raise exception 'Archived sections are read-only.' using errcode = '42501'; end if;
    perform 1 from public.classroom_memberships where section_id = p_section_id and userid = auth.uid() and removed_at is null for update;
    if not found or not public.classroom_can_read(p_section_id) then raise exception 'Active enrollment is required to save section analyses.' using errcode = '42501'; end if;
    if p_complexity is null or p_complexity < 0 or p_complexity > 1000000 or p_request_id is null or p_symbols is null or jsonb_typeof(p_symbols) <> 'object' or octet_length(p_symbols::text) > 250000 then
        raise exception 'Invalid analysis request ID, complexity or symbol table.' using errcode = '22023';
    end if;
    insert into public.classroom_reports(id, section_id, userid, sourcecode, cognitive_complexity, symbol_table)
        values(p_request_id, p_section_id, auth.uid(), p_source, p_complexity, p_symbols) on conflict(id) do nothing;
    if found then update public.classroom_memberships set sandbox_runs = sandbox_runs + 1, lastactive = now() where section_id = p_section_id and userid = auth.uid(); end if;
end;
$$;

-- All browser writes go through the checked functions; no direct table writes are granted.
do $$
declare fn record;
begin
    for fn in select p.oid::regprocedure as signature from pg_proc p join pg_namespace n on n.oid = p.pronamespace
        where n.nspname = 'public' and (p.proname like 'classroom\_%' escape '\' or p.proname in (
            'grant_classroom_professor', 'revoke_classroom_professor', 'create_classroom_section', 'archive_classroom_section',
            'join_classroom_section', 'remove_classroom_student', 'list_classroom_sections'))
    loop
        execute format('revoke all on function %s from public, anon, authenticated', fn.signature);
        execute format('grant execute on function %s to authenticated', fn.signature);
    end loop;
end;
$$;
commit;
