-- Apply after classrooms.sql, including on existing installations.
-- New invitations use six characters; existing invitation codes remain valid.
begin;

create or replace function public.generate_classroom_join_code() returns text language plpgsql volatile set search_path = '' as $$
declare
    random_bytes bytea := uuid_send(gen_random_uuid());
    invitation text := '';
begin
    for position in 0..5 loop
        invitation := invitation || substr('abcdefghjklmnpqrstuvwxyz23456789', (get_byte(random_bytes, position) & 31) + 1, 1);
    end loop;
    return invitation;
end;
$$;
revoke all on function public.generate_classroom_join_code() from public, anon, authenticated;

alter table public.classroom_sections alter column join_code set default public.generate_classroom_join_code();

create or replace function public.create_classroom_section(p_name text, p_term text, p_request_id uuid) returns uuid language plpgsql security definer set search_path = '' as $$
declare
    new_id uuid;
    conflicting_constraint text;
begin
    if not public.classroom_is_professor() then raise exception 'Professor access is required to create a section.' using errcode = '42501'; end if;
    if p_request_id is null then raise exception 'A section creation request ID is required.' using errcode = '22023'; end if;
    for attempt in 1..5 loop
        begin
            insert into public.classroom_sections(id, owner_id, name, term) values(p_request_id, auth.uid(), btrim(p_name), btrim(p_term)) on conflict(id) do nothing;
            exit;
        exception when unique_violation then
            get stacked diagnostics conflicting_constraint = constraint_name;
            if conflicting_constraint <> 'classroom_sections_join_code_key' then raise; end if;
            if attempt = 5 then
                raise exception 'Could not create a section after five invitation-code collisions. Try creating the section again.' using errcode = '23505';
            end if;
            raise warning 'Section invitation code is already taken; generating another code.';
        end;
    end loop;
    select id into new_id from public.classroom_sections where id = p_request_id and owner_id = auth.uid() and name = btrim(p_name) and term = btrim(p_term);
    if new_id is null then raise exception 'This creation request ID already belongs to another section.' using errcode = '22023'; end if;
    return new_id;
end;
$$;

create or replace function public.join_classroom_section(p_code text) returns uuid language plpgsql security definer set search_path = '' as $$
declare section_row public.classroom_sections;
begin
    if auth.uid() is null or not exists(select 1 from public.users where id = auth.uid() and not coalesce(is_banned, false)) then
        raise exception 'Sign in with an active student account before joining a section.' using errcode = '42501';
    end if;
    if p_code is null or btrim(p_code) !~ '^([A-Za-z0-9]{6}|[a-fA-F0-9]{32})$' then
        raise exception 'Enter the complete section invitation code shared by your professor.' using errcode = '22023';
    end if;
    select * into section_row from public.classroom_sections where join_code = lower(btrim(p_code)) for share;
    if not found or section_row.archived_at is not null then raise exception 'This invitation is invalid or the section is archived.' using errcode = '22023'; end if;
    if exists(select 1 from public.classroom_memberships where section_id = section_row.id and userid = auth.uid() and removed_at is not null) then
        raise exception 'Your enrollment was removed. Contact the professor.' using errcode = '42501';
    end if;
    insert into public.classroom_memberships(section_id, userid) values(section_row.id, auth.uid()) on conflict do nothing;
    return section_row.id;
end;
$$;

revoke all on function public.create_classroom_section(text, text, uuid), public.join_classroom_section(text) from public, anon, authenticated;
grant execute on function public.create_classroom_section(text, text, uuid), public.join_classroom_section(text) to authenticated;
commit;
