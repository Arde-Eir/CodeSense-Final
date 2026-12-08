-- Apply after classrooms.sql and classroom_teaching.sql.
begin;

/** Professionals manage only their own sections; administrator access is unchanged. */
create or replace function public.enable_classroom_professor() returns void
language plpgsql security definer set search_path = '' as $$
begin
    if not exists(select 1 from public.users where id = auth.uid() and user_type = 'professional' and not coalesce(is_banned, false) and not coalesce(is_admin, false)) then
        raise exception 'Sign in with an active Professional account to enable professor mode.' using errcode = '42501';
    end if;
    insert into public.classroom_professors(user_id, granted_by) values(auth.uid(), auth.uid()) on conflict(user_id) do nothing;
end;
$$;

create or replace function public.disable_classroom_professor() returns void
language plpgsql security definer set search_path = '' as $$
begin
    if not exists(select 1 from public.users where id = auth.uid() and user_type = 'professional' and not coalesce(is_banned, false) and not coalesce(is_admin, false)) then
        raise exception 'Sign in with an active Professional account to disable professor mode.' using errcode = '42501';
    end if;
    if exists(select 1 from public.classroom_teaching_lessons where professor_id = auth.uid() and ended_at is null and heartbeat_at > now() - interval '30 seconds') then
        raise exception 'Stop and save your live lesson before switching to Professional mode.' using errcode = '22023';
    end if;
    delete from public.classroom_professors where user_id = auth.uid();
end;
$$;

revoke all on function public.enable_classroom_professor(), public.disable_classroom_professor() from public, anon;
grant execute on function public.enable_classroom_professor(), public.disable_classroom_professor() to authenticated;
commit;
