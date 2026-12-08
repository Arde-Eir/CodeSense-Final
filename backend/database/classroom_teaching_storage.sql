-- Apply after classroom_teaching.sql. This is a project budget, not an organization billing quota.
begin;
insert into public.system_settings(key,value) values('classroom_teaching_storage_budget_bytes','1000000000'::jsonb) on conflict(key) do nothing;

create or replace function public.classroom_teaching_storage(p_section_id uuid) returns jsonb
language plpgsql stable security definer set search_path = '' as $$
declare budget_value jsonb; budget_bytes bigint; used_bytes bigint; classroom_bytes bigint;
begin
    if not public.classroom_can_manage(p_section_id) then raise exception 'Classroom manager or administrator access is required to view recording storage.' using errcode = '42501'; end if;
    select value into budget_value from public.system_settings where key = 'classroom_teaching_storage_budget_bytes';
    if budget_value is null or jsonb_typeof(budget_value) <> 'number' or budget_value::text !~ '^[1-9][0-9]*$' then
        raise exception 'Set classroom_teaching_storage_budget_bytes in system_settings to a positive whole number of bytes.' using errcode = '22023';
    end if;
    if budget_value::numeric > 9007199254740991 then raise exception 'The classroom storage budget exceeds the supported safe byte count.' using errcode = '22023'; end if;
    budget_bytes := budget_value::text::bigint;
    if exists(select 1 from storage.objects where metadata->>'size' is null or metadata->>'size' !~ '^[0-9]+$') then
        raise exception 'Recording storage cannot be calculated because stored files have missing or invalid size metadata. Check the files in Supabase Storage.' using errcode = '22023';
    end if;
    select coalesce(sum((metadata->>'size')::bigint),0),
        coalesce(sum((metadata->>'size')::bigint) filter(where bucket_id = 'classroom-teaching' and split_part(name,'/',1) = p_section_id::text),0)
        into used_bytes,classroom_bytes from storage.objects;
    return jsonb_build_object('budget_bytes',budget_bytes,'used_bytes',used_bytes,'available_bytes',greatest(budget_bytes-used_bytes,0),'classroom_bytes',classroom_bytes);
end;
$$;
revoke all on function public.classroom_teaching_storage(uuid) from public, anon;
grant execute on function public.classroom_teaching_storage(uuid) to authenticated;
commit;
