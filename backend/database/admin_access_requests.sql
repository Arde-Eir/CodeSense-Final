-- Apply after the private-profile security migrations on the existing application database.
-- Only reviewed requests can grant access; request and review history is read-only to clients.
begin;

create table if not exists public.admin_access_requests (
    id uuid primary key,
    applicant_id uuid not null references public.users(id),
    reason text not null check (length(btrim(reason)) between 20 and 1000),
    status text not null default 'pending' check (status in ('pending', 'approved', 'rejected')),
    created_at timestamptz not null default now(),
    reviewer_id uuid references public.users(id),
    review_note text,
    reviewed_at timestamptz,
    check (reviewer_id is distinct from applicant_id),
    check ((status = 'pending' and reviewer_id is null and review_note is null and reviewed_at is null)
        or (status <> 'pending' and reviewer_id is not null and review_note is not null and length(btrim(review_note)) between 5 and 500 and reviewed_at is not null))
);
create unique index if not exists admin_access_one_pending on public.admin_access_requests(applicant_id) where status = 'pending';
create index if not exists admin_access_applicant_history on public.admin_access_requests(applicant_id, created_at desc, id);
alter table public.admin_access_requests enable row level security;
revoke all on public.admin_access_requests from public, anon, authenticated;
grant select on public.admin_access_requests to authenticated;
drop policy if exists admin_access_read on public.admin_access_requests;
create policy admin_access_read on public.admin_access_requests for select to authenticated using (
    codesense_private.is_admin() or (applicant_id = auth.uid() and exists (
        select 1 from public.users where id = auth.uid() and not coalesce(is_banned, false)
    ))
);

create or replace function public.request_admin_access(p_request_id uuid, p_reason text) returns uuid
language plpgsql security definer set search_path = '' as $$
declare
    applicant public.users;
    previous public.admin_access_requests;
begin
    select * into applicant from public.users where id = auth.uid() and not coalesce(is_banned, false) for update;
    if not found then raise exception 'Sign in with an active account before requesting administrator access.' using errcode = '42501'; end if;
    if p_request_id is null or p_reason is null or length(btrim(p_reason)) not between 20 and 1000 then
        raise exception 'A request ID and a reason of 20–1000 characters are required.' using errcode = '22023';
    end if;
    select * into previous from public.admin_access_requests where id = p_request_id;
    if found then
        if previous.applicant_id <> auth.uid() or previous.reason <> btrim(p_reason) then
            raise exception 'This request ID belongs to a different administrator-access request.' using errcode = '42501';
        end if;
        return previous.id;
    end if;
    if applicant.user_type is distinct from 'professional' or coalesce(applicant.is_admin, false) then
        raise exception 'Only Professional accounts without administrator access can submit a request.' using errcode = '42501';
    end if;
    if exists (select 1 from public.admin_access_requests where applicant_id = auth.uid() and status = 'pending') then
        raise exception 'You already have a pending administrator-access request. Refresh your request status.' using errcode = '22023';
    end if;
    insert into public.admin_access_requests(id, applicant_id, reason) values(p_request_id, auth.uid(), btrim(p_reason));
    return p_request_id;
end;
$$;

create or replace function codesense_private.lock_admin_access_request(p_request_id uuid) returns public.admin_access_requests
language plpgsql security definer set search_path = '' as $$
declare requested public.admin_access_requests;
begin
    perform 1 from public.users where id = auth.uid() and is_admin and not coalesce(is_banned, false) for share;
    if not found then raise exception 'Only an existing active administrator can review access requests.' using errcode = '42501'; end if;
    select * into requested from public.admin_access_requests where id = p_request_id for update;
    if not found then raise exception 'This administrator-access request does not exist. Refresh the request list.' using errcode = '22023'; end if;
    if requested.applicant_id = auth.uid() then raise exception 'You cannot review your own administrator-access request.' using errcode = '42501'; end if;
    return requested;
end;
$$;
revoke all on function codesense_private.lock_admin_access_request(uuid) from public, anon, authenticated;

create or replace function public.approve_admin_access_request(p_request_id uuid, p_note text) returns uuid
language plpgsql security definer set search_path = '' as $$
declare requested public.admin_access_requests;
begin
    requested := codesense_private.lock_admin_access_request(p_request_id);
    if p_note is null or length(btrim(p_note)) not between 5 and 500 then raise exception 'Enter a review note of 5–500 characters.' using errcode = '22023'; end if;
    if requested.status = 'approved' and requested.reviewer_id = auth.uid() and requested.review_note = btrim(p_note) then return requested.id; end if;
    if requested.status <> 'pending' then raise exception 'This request has already been reviewed. Refresh the request list.' using errcode = '22023'; end if;
    perform 1 from public.users where id = requested.applicant_id and user_type = 'professional' and not coalesce(is_banned, false) for update;
    if not found then raise exception 'The applicant must still have an active Professional account before approval.' using errcode = '42501'; end if;
    update public.users set is_admin = true where id = requested.applicant_id;
    update public.admin_access_requests set status = 'approved', reviewer_id = auth.uid(), review_note = btrim(p_note), reviewed_at = now() where id = requested.id;
    return requested.id;
end;
$$;

create or replace function public.reject_admin_access_request(p_request_id uuid, p_note text) returns uuid
language plpgsql security definer set search_path = '' as $$
declare requested public.admin_access_requests;
begin
    requested := codesense_private.lock_admin_access_request(p_request_id);
    if p_note is null or length(btrim(p_note)) not between 5 and 500 then raise exception 'Enter a review note of 5–500 characters.' using errcode = '22023'; end if;
    if requested.status = 'rejected' and requested.reviewer_id = auth.uid() and requested.review_note = btrim(p_note) then return requested.id; end if;
    if requested.status <> 'pending' then raise exception 'This request has already been reviewed. Refresh the request list.' using errcode = '22023'; end if;
    update public.admin_access_requests set status = 'rejected', reviewer_id = auth.uid(), review_note = btrim(p_note), reviewed_at = now() where id = requested.id;
    return requested.id;
end;
$$;

create or replace function public.list_admin_access_requests(p_offset integer) returns jsonb
language plpgsql security invoker set search_path = '' as $$
declare result_rows jsonb; total bigint;
begin
    if not codesense_private.is_admin() then raise exception 'Only an existing active administrator can read all access requests.' using errcode = '42501'; end if;
    if p_offset is null or p_offset < 0 or p_offset > 100000 then raise exception 'Request offset must be between 0 and 100000.' using errcode = '22023'; end if;
    select count(*) into total from public.admin_access_requests;
    select coalesce(jsonb_agg(to_jsonb(page)), '[]'::jsonb) into result_rows from (
        select r.*, u.playername as applicant_name from public.admin_access_requests r join public.users u on u.id = r.applicant_id
        order by (r.status = 'pending') desc, r.created_at desc, r.id limit 20 offset p_offset
    ) page;
    return jsonb_build_object('rows', result_rows, 'total', total);
end;
$$;

create or replace function public.list_my_admin_access_requests(p_offset integer) returns jsonb
language plpgsql security invoker set search_path = '' as $$
declare result_rows jsonb; total bigint;
begin
    if auth.uid() is null then raise exception 'Sign in before reading your administrator-access requests.' using errcode = '42501'; end if;
    if p_offset is null or p_offset < 0 or p_offset > 100000 then raise exception 'Request offset must be between 0 and 100000.' using errcode = '22023'; end if;
    select count(*) into total from public.admin_access_requests where applicant_id = auth.uid();
    select coalesce(jsonb_agg(to_jsonb(page)), '[]'::jsonb) into result_rows from (
        select r.*, u.playername as applicant_name from public.admin_access_requests r join public.users u on u.id = r.applicant_id
        where r.applicant_id = auth.uid()
        order by (r.status = 'pending') desc, r.created_at desc, r.id limit 20 offset p_offset
    ) page;
    return jsonb_build_object('rows', result_rows, 'total', total);
end;
$$;

revoke all on function public.request_admin_access(uuid, text), public.approve_admin_access_request(uuid, text), public.reject_admin_access_request(uuid, text), public.list_admin_access_requests(integer), public.list_my_admin_access_requests(integer) from public, anon, authenticated;
grant execute on function public.request_admin_access(uuid, text), public.approve_admin_access_request(uuid, text), public.reject_admin_access_request(uuid, text), public.list_admin_access_requests(integer), public.list_my_admin_access_requests(integer) to authenticated;
commit;
