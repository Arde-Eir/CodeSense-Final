-- Read-only schema/security inspection. Does not return user rows or Auth credentials.
-- Review function definitions for any embedded secrets before sharing the result.
select jsonb_build_object(
    'user_columns', coalesce((select jsonb_agg(to_jsonb(columns_info)) from (
        select column_name,data_type,is_nullable,column_default
        from information_schema.columns where table_schema='public' and table_name='users'
        order by ordinal_position
    ) columns_info),'[]'::jsonb),
    'user_triggers', coalesce((select jsonb_agg(to_jsonb(trigger_info)) from (
        select t.tgname as trigger_name,t.tgenabled as enabled,pg_get_triggerdef(t.oid,true) as trigger_definition,
            n.nspname as function_schema,p.proname as function_name,
            case when p.prosrc ~ 'sb_secret_[A-Za-z0-9_-]{20,}|-----BEGIN .*PRIVATE KEY-----' then
                '[Definition withheld: possible embedded credential. Inspect privately in Supabase.]'
            else pg_get_functiondef(p.oid) end as function_definition
        from pg_catalog.pg_trigger t join pg_catalog.pg_proc p on p.oid=t.tgfoid
        join pg_catalog.pg_namespace n on n.oid=p.pronamespace
        where t.tgrelid='public.users'::regclass and not t.tgisinternal order by t.tgname
    ) trigger_info),'[]'::jsonb),
    'security_helpers', coalesce((select jsonb_agg(to_jsonb(helper_info)) from (
        select n.nspname as schema_name,p.proname as function_name,
            case when p.prosrc ~ 'sb_secret_[A-Za-z0-9_-]{20,}|-----BEGIN .*PRIVATE KEY-----' then
                '[Definition withheld: possible embedded credential. Inspect privately in Supabase.]'
            else pg_get_functiondef(p.oid) end as function_definition
        from pg_catalog.pg_proc p join pg_catalog.pg_namespace n on n.oid=p.pronamespace
        where n.nspname='codesense_private' and p.proname in ('is_admin','is_current_user_admin','support_is_admin','profile_admin_flag_allowed','guard_profile_insert')
        order by p.proname
    ) helper_info),'[]'::jsonb)
) as profile_security_inspection;
