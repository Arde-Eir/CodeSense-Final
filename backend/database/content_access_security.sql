-- Apply after the existing private-profile security setup.
begin;
do $$
declare target_table text;
begin
    if to_regprocedure('codesense_private.is_admin()') is null then
        raise exception 'Install the private-profile security setup with codesense_private.is_admin() before content_access_security.sql.';
    end if;
    foreach target_table in array array['announcements','quests','level_info','patch_notes','system_settings'] loop
        execute format('alter table public.%I enable row level security', target_table);
        execute format('revoke all on public.%I from public, anon, authenticated', target_table);
        execute format('grant select on public.%I to anon, authenticated', target_table);
        execute format('grant insert,update,delete on public.%I to authenticated', target_table);
        -- Intersect older permissive admin policies with the active-administrator check.
        execute format('drop policy if exists content_insert_boundary on public.%I', target_table);
        execute format('create policy content_insert_boundary on public.%I as restrictive for insert to authenticated with check (codesense_private.is_admin())', target_table);
        execute format('drop policy if exists content_update_boundary on public.%I', target_table);
        execute format('create policy content_update_boundary on public.%I as restrictive for update to authenticated using (codesense_private.is_admin()) with check (codesense_private.is_admin())', target_table);
        execute format('drop policy if exists content_delete_boundary on public.%I', target_table);
        execute format('create policy content_delete_boundary on public.%I as restrictive for delete to authenticated using (codesense_private.is_admin())', target_table);
    end loop;
end;
$$;

-- Public clients need maintenance messages and Campaign XP rules, not staff resource budgets or other internal settings.
drop policy if exists settings_anonymous_read_boundary on public.system_settings;
create policy settings_anonymous_read_boundary on public.system_settings as restrictive for select to anon
using (key in ('maintenance_mode','maintenance_message') or key ~ '^campaign_level_xp_cap:(beginner|intermediate|advanced|level_[1-9][0-9]*)$');
drop policy if exists settings_authenticated_read_boundary on public.system_settings;
create policy settings_authenticated_read_boundary on public.system_settings as restrictive for select to authenticated
using (key in ('maintenance_mode','maintenance_message') or key ~ '^campaign_level_xp_cap:(beginner|intermediate|advanced|level_[1-9][0-9]*)$' or codesense_private.is_admin());

-- This invoker view reads classroom memberships; browser clients never write through it.
revoke all on public.classroom_student_profiles from public, anon, authenticated;
grant select on public.classroom_student_profiles to authenticated;
commit;
