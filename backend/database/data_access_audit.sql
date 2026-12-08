-- Read-only deployment checks. Returns one JSON result with permissions and settings, never student records or credentials.
select jsonb_build_object(
    'tables', coalesce((select jsonb_agg(to_jsonb(audit_rows)) from (
        select n.nspname as schema_name, c.relname as table_name, c.relrowsecurity as rls_enabled
        from pg_catalog.pg_class c join pg_catalog.pg_namespace n on n.oid = c.relnamespace
        where c.relkind in ('r','p') and (
            n.nspname = 'public' or n.nspname = 'storage' and c.relname = 'objects'
            or n.nspname = 'realtime' and c.relname = 'messages'
        ) order by n.nspname,c.relname
    ) audit_rows), '[]'::jsonb),
    'policies', coalesce((select jsonb_agg(to_jsonb(audit_rows)) from (
        select schemaname,tablename,policyname,permissive,roles,cmd,qual,with_check
        from pg_catalog.pg_policies
        where schemaname = 'public' or schemaname = 'storage' and tablename = 'objects'
          or schemaname = 'realtime' and tablename = 'messages'
        order by schemaname,tablename,policyname
    ) audit_rows), '[]'::jsonb),
    'grants', coalesce((select jsonb_agg(to_jsonb(audit_rows)) from (
        select table_schema,table_name,grantee,privilege_type
        from information_schema.role_table_grants
        where grantee in ('anon','authenticated','PUBLIC') and table_schema = 'public'
        order by table_name,grantee,privilege_type
    ) audit_rows), '[]'::jsonb),
    'views', coalesce((select jsonb_agg(to_jsonb(audit_rows)) from (
        select c.relname as view_name, c.relkind as view_kind, c.reloptions as view_options,
            has_table_privilege('anon',c.oid,'SELECT') as anonymous_select,
            has_table_privilege('authenticated',c.oid,'SELECT') as authenticated_select
        from pg_catalog.pg_class c join pg_catalog.pg_namespace n on n.oid=c.relnamespace
        where n.nspname='public' and c.relkind in ('v','m') order by c.relname
    ) audit_rows), '[]'::jsonb),
    'triggers', coalesce((select jsonb_agg(to_jsonb(audit_rows)) from (
        select tgname as trigger_name, tgenabled as enabled
        from pg_catalog.pg_trigger
        where not tgisinternal and tgname in ('guard_profile_sensitive_update','classroom_removed_viewer_access','classroom_banned_viewer_access')
        order by tgname
    ) audit_rows), '[]'::jsonb),
    'buckets', coalesce((select jsonb_agg(to_jsonb(audit_rows)) from (
        select id,public,file_size_limit,allowed_mime_types from storage.buckets
        where id in ('Avatars','classroom-teaching') order by id
    ) audit_rows), '[]'::jsonb),
    'public_security_definer_functions', coalesce((select jsonb_agg(to_jsonb(audit_functions)) from (
        select p.proname as function_name, pg_get_function_identity_arguments(p.oid) as arguments,
            has_function_privilege('anon',p.oid,'EXECUTE') as anonymous_execute,
            has_function_privilege('authenticated',p.oid,'EXECUTE') as authenticated_execute, p.proconfig as function_settings
        from pg_catalog.pg_proc p join pg_catalog.pg_namespace n on n.oid=p.pronamespace
        where n.nspname='public' and p.prosecdef order by p.proname,p.oid
    ) audit_functions), '[]'::jsonb)
) as security_audit;
