-- Apply after classrooms.sql, including on existing installations.
-- Preserve uses archive_classroom_section. Delete removes only the chosen section's data.
begin;

-- Keep a minimal request receipt so retrying a completed deletion cannot delete another section.
create table if not exists public.classroom_deletion_receipts (
    request_id uuid primary key,
    section_id uuid not null,
    section_name text not null,
    deleted_by uuid not null,
    deleted_at timestamptz not null default now()
);
alter table public.classroom_deletion_receipts enable row level security;
revoke all on public.classroom_deletion_receipts from public, anon, authenticated;

create or replace function public.delete_classroom_section(p_section_id uuid, p_expected_name text, p_request_id uuid)
returns void language plpgsql security definer set search_path = '' as $$
declare
    target public.classroom_sections;
    receipt public.classroom_deletion_receipts;
begin
    if auth.uid() is null then raise exception 'Sign in before deleting a section.' using errcode = '42501'; end if;
    if p_section_id is null or p_request_id is null or p_expected_name is null or length(p_expected_name) not between 1 and 120 then
        raise exception 'A section ID, exact section name and deletion request ID are required.' using errcode = '22023';
    end if;
    insert into public.classroom_deletion_receipts(request_id, section_id, section_name, deleted_by)
        values(p_request_id, p_section_id, p_expected_name, auth.uid()) on conflict(request_id) do nothing;
    if not found then
        select * into strict receipt from public.classroom_deletion_receipts where request_id = p_request_id;
        if receipt.deleted_by is distinct from auth.uid() or receipt.section_id is distinct from p_section_id or receipt.section_name is distinct from p_expected_name then
            raise exception 'The deletion request ID belongs to a different action.' using errcode = '42501';
        end if;
        return;
    end if;
    if not public.classroom_can_manage(p_section_id) then
        raise exception 'Only this section''s authorized professor or a system administrator can delete it.' using errcode = '42501';
    end if;
    -- Serialize against enrollment, activity saves and archiving before removing dependent records.
    select * into target from public.classroom_sections where id = p_section_id for update;
    if not found then raise exception 'The section no longer exists. Refresh your section list.' using errcode = '22023'; end if;
    if target.name is distinct from p_expected_name then
        raise exception 'The section name does not match. Reload the section and enter its exact name.' using errcode = '22023';
    end if;
    delete from public.classroom_reports where section_id = p_section_id;
    delete from public.classroom_progress where section_id = p_section_id;
    delete from public.classroom_memberships where section_id = p_section_id;
    delete from public.classroom_sections where id = p_section_id;
end;
$$;

revoke all on function public.delete_classroom_section(uuid, text, uuid) from public, anon, authenticated;
grant execute on function public.delete_classroom_section(uuid, text, uuid) to authenticated;
commit;
