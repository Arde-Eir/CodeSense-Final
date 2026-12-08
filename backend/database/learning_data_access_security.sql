-- Apply on the existing application database after its private-profile security setup.
begin;
do $$
begin
    if to_regprocedure('codesense_private.is_admin()') is null then
        raise exception 'Install the private-profile security setup with codesense_private.is_admin() before learning_data_access_security.sql.';
    end if;
end;
$$;

-- Restrictive policies remain effective even when older permissive policies also match.
do $$
declare target_table text;
begin
    foreach target_table in array array['reports','mission_progress','activity_log'] loop
        execute format('alter table public.%I enable row level security', target_table);
        execute format('revoke all on public.%I from public, anon, authenticated', target_table);
        execute format('grant select,insert,update,delete on public.%I to authenticated', target_table);
        execute format('drop policy if exists learning_record_access_boundary on public.%I', target_table);
        execute format(
            'create policy learning_record_access_boundary on public.%I as restrictive for all to authenticated '
            'using (exists(select 1 from public.users u where u.id=auth.uid() and not coalesce(u.is_banned,false)) '
            'and (userid=auth.uid() or codesense_private.is_admin())) '
            'with check (exists(select 1 from public.users u where u.id=auth.uid() and not coalesce(u.is_banned,false)) '
            'and (userid=auth.uid() or codesense_private.is_admin()))', target_table
        );
    end loop;
end;
$$;

-- Browser roles never need to create objects that privileged functions might resolve.
revoke create on schema public from public, anon, authenticated;
commit;
