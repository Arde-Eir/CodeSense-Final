-- Apply after the private-profile security setup on the existing application database.
begin;
do $$
begin
    if to_regprocedure('codesense_private.is_admin()') is null then
        raise exception 'Install the private-profile security setup with codesense_private.is_admin() before profile_update_security.sql.';
    end if;
end;
$$;

/** Account owners may edit their profile, but account-access and ownership fields require an active administrator. */
create or replace function codesense_private.guard_profile_sensitive_update() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
    if auth.uid() is null then
        if current_setting('role', true) in ('anon', 'authenticated') then
            raise exception 'An authenticated account is required to update a profile.' using errcode = '42501';
        end if;
        return new;
    end if;
    if not codesense_private.is_admin() and (
        new.id is distinct from old.id or new.email is distinct from old.email
        or new.is_admin is distinct from old.is_admin or new.is_banned is distinct from old.is_banned
        or new.ban_reason is distinct from old.ban_reason or new.banned_at is distinct from old.banned_at
        or new.isactive is distinct from old.isactive
    ) then
        raise exception 'Only an active administrator may change profile ownership, registered email or account-access fields.' using errcode = '42501';
    end if;
    return new;
end;
$$;
revoke all on function codesense_private.guard_profile_sensitive_update() from public, anon, authenticated;
drop trigger if exists guard_profile_sensitive_update on public.users;
create trigger guard_profile_sensitive_update before update on public.users
for each row execute function codesense_private.guard_profile_sensitive_update();
commit;
