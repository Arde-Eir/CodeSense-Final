-- Apply after classrooms.sql. Requires Supabase Storage and Realtime schemas.
-- Video stays in a private bucket; only current classroom members and managers can watch.
begin;
create table if not exists public.classroom_teaching_lessons (
    id uuid primary key,
    section_id uuid not null references public.classroom_sections(id) on delete cascade,
    professor_id uuid not null references public.users(id),
    title text not null check (length(btrim(title)) between 1 and 160),
    width integer not null check (width = 1920), height integer not null check (height = 1080),
    frame_rate numeric not null check (frame_rate between 24 and 60),
    started_at timestamptz not null default now(), heartbeat_at timestamptz not null default now(),
    ended_at timestamptz,
    recording_state text not null default 'recording' check (recording_state in ('recording', 'ready', 'interrupted'))
);
create unique index if not exists classroom_one_live_lesson on public.classroom_teaching_lessons(section_id) where ended_at is null;
create table if not exists public.classroom_teaching_viewers (
    id uuid primary key, lesson_id uuid not null references public.classroom_teaching_lessons(id) on delete cascade,
    userid uuid not null references public.users(id), seen_at timestamptz not null default now()
);
create index if not exists classroom_teaching_viewer_lesson on public.classroom_teaching_viewers(lesson_id, seen_at);
create unique index if not exists classroom_teaching_one_viewer_per_account on public.classroom_teaching_viewers(lesson_id,userid);
create table if not exists public.classroom_teaching_materials (
    id uuid primary key, lesson_id uuid not null references public.classroom_teaching_lessons(id) on delete cascade,
    kind text not null check (kind in ('sandbox', 'campaign')), title text not null check (length(btrim(title)) between 1 and 160),
    sourcecode text, quest_id uuid references public.quests(id) on delete set null, campaign_snapshot jsonb,
    created_at timestamptz not null default now(),
    check ((kind = 'sandbox' and sourcecode is not null and octet_length(sourcecode) <= 250000 and quest_id is null)
        or (kind = 'campaign' and sourcecode is null and campaign_snapshot is not null))
);
create table if not exists public.classroom_teaching_recordings (
    lesson_id uuid not null references public.classroom_teaching_lessons(id) on delete cascade,
    sequence integer not null check (sequence between 1 and 1000),
    duration_ms integer not null check (duration_ms between 1 and 90000),
    bytes integer not null check (bytes between 1 and 47185920),
    object_path text not null unique, primary key (lesson_id, sequence)
);

create or replace function public.classroom_teaching_can_watch(p_section_id uuid) returns boolean
language sql stable security definer set search_path = '' as $$
    select public.classroom_can_manage(p_section_id) or (
        public.classroom_can_read(p_section_id) and exists(select 1 from public.classroom_memberships where section_id = p_section_id and userid = auth.uid() and removed_at is null)
    );
$$;
alter table public.classroom_teaching_lessons enable row level security;
alter table public.classroom_teaching_viewers enable row level security;
alter table public.classroom_teaching_materials enable row level security;
alter table public.classroom_teaching_recordings enable row level security;
revoke all on public.classroom_teaching_lessons, public.classroom_teaching_viewers, public.classroom_teaching_materials, public.classroom_teaching_recordings from public, anon, authenticated;
grant select on public.classroom_teaching_lessons, public.classroom_teaching_viewers, public.classroom_teaching_materials, public.classroom_teaching_recordings to authenticated;
drop policy if exists classroom_teaching_lessons_read on public.classroom_teaching_lessons;
create policy classroom_teaching_lessons_read on public.classroom_teaching_lessons for select to authenticated using (public.classroom_teaching_can_watch(section_id));
drop policy if exists classroom_teaching_viewers_read on public.classroom_teaching_viewers;
create policy classroom_teaching_viewers_read on public.classroom_teaching_viewers for select to authenticated using (
    exists(select 1 from public.classroom_teaching_lessons s where s.id = lesson_id and public.classroom_teaching_can_watch(s.section_id) and (s.professor_id = auth.uid() or userid = auth.uid()))
);
drop policy if exists classroom_teaching_materials_read on public.classroom_teaching_materials;
create policy classroom_teaching_materials_read on public.classroom_teaching_materials for select to authenticated using (exists(select 1 from public.classroom_teaching_lessons s where s.id = lesson_id));
drop policy if exists classroom_teaching_recordings_read on public.classroom_teaching_recordings;
create policy classroom_teaching_recordings_read on public.classroom_teaching_recordings for select to authenticated using (exists(select 1 from public.classroom_teaching_lessons s where s.id = lesson_id));

create or replace function public.start_classroom_teaching(p_section_id uuid, p_id uuid, p_title text, p_width integer, p_height integer, p_frame_rate numeric) returns uuid
language plpgsql security definer set search_path = '' as $$
begin
    if not public.classroom_can_manage(p_section_id) then raise exception 'Only the responsible professor or an administrator can teach this classroom.' using errcode = '42501'; end if;
    perform 1 from public.classroom_sections where id = p_section_id and archived_at is null for update;
    if not found then raise exception 'Archived classrooms cannot start live teaching.' using errcode = '22023'; end if;
    if p_id is null or p_title is null or length(btrim(p_title)) not between 1 and 160 or p_width is distinct from 1920 or p_height is distinct from 1080 or p_frame_rate is null or p_frame_rate not between 24 and 60 then
        raise exception 'A lesson title and an actual 1920×1080 capture at 24–60 fps are required.' using errcode = '22023';
    end if;
    if exists(select 1 from public.classroom_teaching_lessons where id = p_id and section_id = p_section_id and professor_id = auth.uid() and ended_at is null) then return p_id; end if;
    update public.classroom_teaching_lessons set ended_at = heartbeat_at, recording_state = 'interrupted' where section_id = p_section_id and ended_at is null and heartbeat_at < now() - interval '30 seconds';
    if exists(select 1 from public.classroom_teaching_lessons where section_id = p_section_id and ended_at is null) then raise exception 'This classroom already has a live lesson. End it before starting another.' using errcode = '23505'; end if;
    insert into public.classroom_teaching_lessons(id,section_id,professor_id,title,width,height,frame_rate) values(p_id,p_section_id,auth.uid(),btrim(p_title),p_width,p_height,p_frame_rate);
    return p_id;
end;
$$;
create or replace function public.heartbeat_classroom_teaching(p_id uuid) returns void
language plpgsql security definer set search_path = '' as $$
begin
    update public.classroom_teaching_lessons set heartbeat_at = now()
    where id = p_id and professor_id = auth.uid() and ended_at is null and public.classroom_can_manage(section_id)
        and exists(select 1 from public.classroom_sections where id = section_id and archived_at is null);
    if not found then raise exception 'Teaching permission expired or this lesson has ended. Start a new authorized session.' using errcode = '42501'; end if;
end;
$$;
create or replace function public.end_classroom_teaching(p_id uuid, p_recording_state text) returns void
language plpgsql security definer set search_path = '' as $$
begin
    if p_recording_state is null or p_recording_state not in ('ready','interrupted') then raise exception 'The final recording state must be ready or interrupted.' using errcode = '22023'; end if;
    update public.classroom_teaching_lessons set ended_at = coalesce(ended_at,now()), recording_state = p_recording_state
    where id = p_id and professor_id = auth.uid() and public.classroom_can_manage(section_id);
    if not found then raise exception 'Only this lesson''s professor can finish its recording.' using errcode = '42501'; end if;
end;
$$;
create or replace function public.stop_classroom_teaching(p_id uuid) returns void
language plpgsql security definer set search_path = '' as $$
begin
    update public.classroom_teaching_lessons set ended_at = coalesce(ended_at,now())
        where id = p_id and professor_id = auth.uid() and public.classroom_can_manage(section_id);
    if not found then raise exception 'Only this lesson''s professor can stop the broadcast.' using errcode = '42501'; end if;
end;
$$;
create or replace function public.delete_classroom_teaching(p_id uuid) returns void
language plpgsql security definer set search_path = '' as $$
declare target public.classroom_teaching_lessons;
begin
    select * into target from public.classroom_teaching_lessons where id = p_id for update;
    if not found or not public.classroom_can_manage(target.section_id) then raise exception 'Only the classroom manager can delete teaching recordings.' using errcode = '42501'; end if;
    if target.ended_at is null and target.heartbeat_at > now() - interval '30 seconds' then raise exception 'Stop the live lesson before deleting its recording.' using errcode = '22023'; end if;
    if exists(select 1 from storage.objects where bucket_id = 'classroom-teaching' and split_part(name,'/',2) = p_id::text) then raise exception 'Delete the private lesson video files through the classroom library before removing this lesson.' using errcode = '22023'; end if;
    delete from public.classroom_teaching_lessons where id = p_id;
end;
$$;
create or replace function public.classroom_teaching_live_access(p_lesson_id uuid) returns boolean
language sql stable security definer set search_path = '' as $$
    select exists(select 1 from public.classroom_teaching_lessons where id = p_lesson_id and ended_at is null and heartbeat_at > now() - interval '30 seconds' and public.classroom_teaching_can_watch(section_id));
$$;
create or replace function public.join_classroom_teaching(p_lesson_id uuid, p_viewer_id uuid) returns uuid
language plpgsql security definer set search_path = '' as $$
begin
    if p_viewer_id is null or not exists(select 1 from public.classroom_teaching_lessons where id = p_lesson_id and ended_at is null and heartbeat_at > now() - interval '30 seconds' and public.classroom_teaching_can_watch(section_id)) then
        raise exception 'This live lesson ended or you are not an active classroom member.' using errcode = '42501';
    end if;
    insert into public.classroom_teaching_viewers(id,lesson_id,userid) values(p_viewer_id,p_lesson_id,auth.uid())
        on conflict(lesson_id,userid) do update set id = excluded.id, seen_at = now();
    if not found then raise exception 'The viewer connection ID belongs to a different session.' using errcode = '42501'; end if;
    return p_viewer_id;
end;
$$;
create or replace function public.heartbeat_classroom_teaching_viewer(p_viewer_id uuid) returns void
language plpgsql security definer set search_path = '' as $$
begin
    update public.classroom_teaching_viewers v set seen_at = now() where v.id = p_viewer_id and v.userid = auth.uid()
        and exists(select 1 from public.classroom_teaching_lessons s where s.id = v.lesson_id and s.ended_at is null and s.heartbeat_at > now() - interval '30 seconds' and public.classroom_teaching_can_watch(s.section_id));
    if not found then raise exception 'Your lesson viewing access ended. Reopen the classroom to check your enrollment.' using errcode = '42501'; end if;
end;
$$;
create or replace function public.save_classroom_teaching_material(p_id uuid, p_lesson_id uuid, p_kind text, p_title text, p_source text, p_quest_id uuid) returns void
language plpgsql security definer set search_path = '' as $$
declare snapshot jsonb;
begin
    if not exists(select 1 from public.classroom_teaching_lessons where id = p_lesson_id and professor_id = auth.uid() and public.classroom_can_manage(section_id)) then raise exception 'Only the lesson''s professor can save examples.' using errcode = '42501'; end if;
    if p_kind = 'campaign' and not exists(select 1 from public.quests where id = p_quest_id and isactive and mode = 'campaign') then raise exception 'Choose an active Campaign quest to save as a teaching example.' using errcode = '22023'; end if;
    if p_kind = 'campaign' then
        select jsonb_build_object('description',to_jsonb(q)->'description','tutorial_title',to_jsonb(q)->'tutorial_title','tutorial_body',to_jsonb(q)->'tutorial_body','theory_sections',to_jsonb(q)->'theory_sections') into snapshot from public.quests q where id = p_quest_id;
    end if;
    if (select count(*) from public.classroom_teaching_materials where lesson_id = p_lesson_id) >= 1000 then raise exception 'This lesson already contains 1,000 examples. Start a new lesson to save more.' using errcode = '22023'; end if;
    insert into public.classroom_teaching_materials(id,lesson_id,kind,title,sourcecode,quest_id,campaign_snapshot) values(p_id,p_lesson_id,p_kind,btrim(p_title),p_source,p_quest_id,snapshot) on conflict(id) do nothing;
end;
$$;
create or replace function public.commit_classroom_teaching_recording(p_lesson_id uuid, p_sequence integer, p_duration_ms integer, p_bytes integer) returns void
language plpgsql security definer set search_path = '' as $$
declare recording_path text;
begin
    select section_id::text || '/' || id::text || '/' || lpad(p_sequence::text,6,'0') || '.webm' into recording_path
        from public.classroom_teaching_lessons where id = p_lesson_id and professor_id = auth.uid() and public.classroom_can_manage(section_id) and recording_state = 'recording';
    if recording_path is null then raise exception 'Only the lesson''s professor can finalize an active recording.' using errcode = '42501'; end if;
    if not exists(select 1 from storage.objects where bucket_id = 'classroom-teaching' and name = recording_path and (metadata->>'size')::bigint = p_bytes) then raise exception 'The recording upload is missing or its stored byte count differs. Retry the upload.' using errcode = '22023'; end if;
    insert into public.classroom_teaching_recordings(lesson_id,sequence,duration_ms,bytes,object_path) values(p_lesson_id,p_sequence,p_duration_ms,p_bytes,recording_path) on conflict(lesson_id,sequence) do nothing;
end;
$$;

insert into storage.buckets(id,name,public,file_size_limit,allowed_mime_types) values('classroom-teaching','classroom-teaching',false,47185920,array['video/webm'])
on conflict(id) do update set public = false, file_size_limit = excluded.file_size_limit, allowed_mime_types = excluded.allowed_mime_types;
drop policy if exists classroom_teaching_video_upload on storage.objects;
create policy classroom_teaching_video_upload on storage.objects for insert to authenticated with check (
    bucket_id = 'classroom-teaching' and name ~ '^[0-9a-f-]{36}/[0-9a-f-]{36}/[0-9]{6}\.webm$'
    and exists(select 1 from public.classroom_teaching_lessons s where s.section_id::text = split_part(name,'/',1) and s.id::text = split_part(name,'/',2) and s.professor_id = auth.uid() and s.recording_state = 'recording' and public.classroom_can_manage(s.section_id))
);
drop policy if exists classroom_teaching_video_read on storage.objects;
create policy classroom_teaching_video_read on storage.objects for select to authenticated using (
    bucket_id = 'classroom-teaching' and (
        exists(select 1 from public.classroom_teaching_recordings r join public.classroom_teaching_lessons s on s.id = r.lesson_id where r.object_path = name and public.classroom_teaching_can_watch(s.section_id))
        or exists(select 1 from public.classroom_teaching_lessons s where s.section_id::text = split_part(name,'/',1) and s.id::text = split_part(name,'/',2) and public.classroom_can_manage(s.section_id)))
);
drop policy if exists classroom_teaching_video_delete on storage.objects;
create policy classroom_teaching_video_delete on storage.objects for delete to authenticated using (
    bucket_id = 'classroom-teaching' and exists(select 1 from public.classroom_teaching_lessons s where s.section_id::text = split_part(name,'/',1) and s.id::text = split_part(name,'/',2) and public.classroom_can_manage(s.section_id) and (s.ended_at is not null or s.heartbeat_at < now() - interval '30 seconds'))
);
create or replace function public.classroom_require_video_cleanup() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
    if exists(select 1 from storage.objects where bucket_id = 'classroom-teaching' and split_part(name,'/',1) = old.id::text) then raise exception 'Delete this classroom''s lesson recordings in Live lessons & recordings before deleting the classroom.' using errcode = '22023'; end if;
    return old;
end;
$$;
drop trigger if exists classroom_video_cleanup_before_delete on public.classroom_sections;
create trigger classroom_video_cleanup_before_delete before delete on public.classroom_sections for each row execute function public.classroom_require_video_cleanup();

-- Remove revoked viewers immediately so the professor's next poll closes their media connection.
create or replace function public.classroom_revoke_removed_viewer() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
    delete from public.classroom_teaching_viewers v using public.classroom_teaching_lessons s
        where v.lesson_id = s.id and s.section_id = new.section_id and v.userid = new.userid;
    return new;
end;
$$;
drop trigger if exists classroom_removed_viewer_access on public.classroom_memberships;
create trigger classroom_removed_viewer_access after update of removed_at on public.classroom_memberships
for each row when (new.removed_at is not null) execute function public.classroom_revoke_removed_viewer();

create or replace function public.classroom_revoke_banned_viewers() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
    delete from public.classroom_teaching_viewers where userid = new.id;
    return new;
end;
$$;
drop trigger if exists classroom_banned_viewer_access on public.users;
create trigger classroom_banned_viewer_access after update of is_banned on public.users
for each row when (new.is_banned = true) execute function public.classroom_revoke_banned_viewers();
revoke all on function public.classroom_revoke_removed_viewer(), public.classroom_revoke_banned_viewers() from public, anon, authenticated;

-- Each viewer has two directional, private channels. A student cannot forge a professor offer.
drop policy if exists classroom_teaching_signal_send on realtime.messages;
create policy classroom_teaching_signal_send on realtime.messages for insert to authenticated with check (
    extension = 'broadcast' and exists(select 1 from public.classroom_teaching_viewers v join public.classroom_teaching_lessons s on s.id = v.lesson_id
        where s.ended_at is null and s.heartbeat_at > now() - interval '30 seconds' and v.seen_at > now() - interval '20 seconds' and public.classroom_teaching_can_watch(s.section_id)
        and ((realtime.topic() = 'classroom-teaching:'||s.id||':'||v.id||':to-professor' and v.userid = auth.uid()) or (realtime.topic() = 'classroom-teaching:'||s.id||':'||v.id||':to-viewer' and s.professor_id = auth.uid())))
);
drop policy if exists classroom_teaching_signal_read on realtime.messages;
create policy classroom_teaching_signal_read on realtime.messages for select to authenticated using (
    extension = 'broadcast' and exists(select 1 from public.classroom_teaching_viewers v join public.classroom_teaching_lessons s on s.id = v.lesson_id
        where s.ended_at is null and s.heartbeat_at > now() - interval '30 seconds' and v.seen_at > now() - interval '20 seconds' and public.classroom_teaching_can_watch(s.section_id)
        and (s.professor_id = auth.uid() or v.userid = auth.uid())
        and realtime.topic() in ('classroom-teaching:'||s.id||':'||v.id||':to-professor','classroom-teaching:'||s.id||':'||v.id||':to-viewer'))
);
revoke all on function public.classroom_teaching_can_watch(uuid), public.start_classroom_teaching(uuid,uuid,text,integer,integer,numeric), public.heartbeat_classroom_teaching(uuid), public.end_classroom_teaching(uuid,text), public.join_classroom_teaching(uuid,uuid), public.heartbeat_classroom_teaching_viewer(uuid), public.save_classroom_teaching_material(uuid,uuid,text,text,text,uuid), public.commit_classroom_teaching_recording(uuid,integer,integer,integer) from public, anon;
grant execute on function public.classroom_teaching_can_watch(uuid), public.start_classroom_teaching(uuid,uuid,text,integer,integer,numeric), public.heartbeat_classroom_teaching(uuid), public.end_classroom_teaching(uuid,text), public.join_classroom_teaching(uuid,uuid), public.heartbeat_classroom_teaching_viewer(uuid), public.save_classroom_teaching_material(uuid,uuid,text,text,text,uuid), public.commit_classroom_teaching_recording(uuid,integer,integer,integer) to authenticated;
revoke all on function public.stop_classroom_teaching(uuid), public.delete_classroom_teaching(uuid), public.classroom_require_video_cleanup() from public, anon, authenticated;
grant execute on function public.stop_classroom_teaching(uuid), public.delete_classroom_teaching(uuid) to authenticated;
revoke all on function public.classroom_teaching_live_access(uuid) from public, anon;
grant execute on function public.classroom_teaching_live_access(uuid) to authenticated;
commit;
