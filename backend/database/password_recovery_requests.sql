-- Apply on the existing schema after private-profile security and admin_access_requests.sql.
-- Public requests and privileged reviews go through the backend; links are never stored here.
begin;

create table if not exists codesense_private.password_recovery_limits (
    bucket text primary key,
    window_start timestamptz not null,
    attempts integer not null
);
alter table codesense_private.password_recovery_limits enable row level security;
revoke all on codesense_private.password_recovery_limits from public, anon, authenticated;

create table if not exists public.password_recovery_requests (
    id uuid primary key,
    user_id uuid not null references public.users(id) on delete cascade,
    status text not null default 'pending' check (status in ('pending', 'approved', 'rejected')),
    created_at timestamptz not null default now(),
    reviewer_id uuid references public.users(id),
    review_note text,
    reviewed_at timestamptz,
    check ((status = 'pending' and reviewer_id is null and review_note is null and reviewed_at is null)
        or (status <> 'pending' and reviewer_id is not null and review_note is not null and length(btrim(review_note)) between 20 and 500 and reviewed_at is not null))
);
create unique index if not exists password_recovery_one_pending on public.password_recovery_requests(user_id) where status = 'pending';
alter table public.password_recovery_requests enable row level security;
revoke all on public.password_recovery_requests from public, anon, authenticated;
grant select on public.password_recovery_requests to authenticated;
drop policy if exists password_recovery_admin_read on public.password_recovery_requests;
create policy password_recovery_admin_read on public.password_recovery_requests for select to authenticated using (codesense_private.is_admin());

create or replace function public.submit_password_recovery_request(p_request_id uuid, p_player_name text, p_email text, p_ip_bucket text, p_account_bucket text) returns void
language plpgsql security definer set search_path = '' as $$
declare target_id uuid; bucket_name text; attempts integer;
begin
    if p_request_id is null or p_player_name is null or length(btrim(p_player_name)) not between 3 and 50
        or p_email is null or length(p_email) > 254 or p_email !~ '^[^[:space:]@]+@[^[:space:]@]+\.[^[:space:]@]+$'
        or p_ip_bucket is null or p_ip_bucket !~ '^ip:[a-f0-9]{64}$'
        or p_account_bucket is null or p_account_bucket !~ '^account:[a-f0-9]{64}$' then
        raise exception 'A valid recovery request, player name, email and rate-limit buckets are required.' using errcode = '22023';
    end if;
    -- Limit both addresses and account names across server instances, including nonexistent accounts.
    foreach bucket_name in array array[p_ip_bucket, p_account_bucket] loop
        insert into codesense_private.password_recovery_limits as limits(bucket, window_start, attempts) values(bucket_name, now(), 1)
        on conflict(bucket) do update set
            window_start = case when limits.window_start < now() - interval '1 hour' then now() else limits.window_start end,
            attempts = case when limits.window_start < now() - interval '1 hour' then 1 else limits.attempts + 1 end
        returning limits.attempts into attempts;
        if attempts > 5 then return; end if;
    end loop;
    delete from codesense_private.password_recovery_limits where window_start < now() - interval '1 day';
    select u.id into target_id from public.users u join auth.users a on a.id = u.id
        where lower(u.playername) = lower(btrim(p_player_name)) and lower(a.email) = lower(btrim(p_email)) and not coalesce(u.is_banned, false);
    if target_id is null then return; end if;
    perform 1 from public.users where id = target_id for update;
    if exists(select 1 from public.password_recovery_requests where user_id = target_id and status = 'pending') then return; end if;
    if exists(select 1 from public.password_recovery_requests where user_id = target_id and created_at > now() - interval '15 minutes') then return; end if;
    insert into public.password_recovery_requests(id, user_id) values(p_request_id, target_id) on conflict(id) do nothing;
end;
$$;

create or replace function codesense_private.require_recovery_reviewer(p_actor uuid) returns void
language plpgsql security definer set search_path = '' as $$
begin
    perform 1 from public.users where id = p_actor and is_admin and not coalesce(is_banned, false) for share;
    if not found then raise exception 'Only an active administrator can review password recovery.' using errcode = '42501'; end if;
end;
$$;
revoke all on function codesense_private.require_recovery_reviewer(uuid) from public, anon, authenticated;

create or replace function public.approve_password_recovery_request(p_request_id uuid, p_actor uuid, p_note text) returns uuid
language plpgsql security definer set search_path = '' as $$
declare request public.password_recovery_requests;
begin
    perform codesense_private.require_recovery_reviewer(p_actor);
    if p_note is null or length(btrim(p_note)) not between 20 and 500 then raise exception 'Record how identity was verified in 20–500 characters.' using errcode = '22023'; end if;
    select * into request from public.password_recovery_requests where id = p_request_id for update;
    if not found or request.status = 'rejected' then raise exception 'The recovery request is missing or was rejected.' using errcode = '22023'; end if;
    perform 1 from public.users where id = request.user_id and not coalesce(is_banned, false) for share;
    if not found then raise exception 'This account is unavailable or banned.' using errcode = '42501'; end if;
    if request.user_id = p_actor then raise exception 'Use Profile Settings to change your own password.' using errcode = '42501'; end if;
    if request.status = 'pending' then
        update public.password_recovery_requests set status = 'approved', reviewer_id = p_actor, review_note = btrim(p_note), reviewed_at = now() where id = p_request_id;
    elsif request.reviewer_id <> p_actor or request.review_note <> btrim(p_note) then
        raise exception 'Only the original reviewer can regenerate this link using the recorded verification note.' using errcode = '42501';
    end if;
    return request.user_id;
end;
$$;

create or replace function public.reject_password_recovery_request(p_request_id uuid, p_actor uuid, p_note text) returns void
language plpgsql security definer set search_path = '' as $$
declare request public.password_recovery_requests;
begin
    perform codesense_private.require_recovery_reviewer(p_actor);
    if p_note is null or length(btrim(p_note)) not between 20 and 500 then raise exception 'Enter a rejection reason of 20–500 characters.' using errcode = '22023'; end if;
    select * into request from public.password_recovery_requests where id = p_request_id for update;
    if not found then raise exception 'The recovery request does not exist.' using errcode = '22023'; end if;
    if request.status = 'rejected' and request.reviewer_id = p_actor and request.review_note = btrim(p_note) then return; end if;
    if request.status <> 'pending' then raise exception 'This request was already reviewed. Refresh the board.' using errcode = '22023'; end if;
    update public.password_recovery_requests set status = 'rejected', reviewer_id = p_actor, review_note = btrim(p_note), reviewed_at = now() where id = p_request_id;
end;
$$;

create or replace function public.list_password_recovery_requests(p_offset integer) returns jsonb
language plpgsql security invoker set search_path = '' as $$
declare result_rows jsonb; total bigint;
begin
    if not codesense_private.is_admin() then raise exception 'Administrator access is required.' using errcode = '42501'; end if;
    if p_offset is null or p_offset < 0 or p_offset > 100000 then raise exception 'Invalid recovery list offset.' using errcode = '22023'; end if;
    select count(*) into total from public.password_recovery_requests;
    select coalesce(jsonb_agg(to_jsonb(page)), '[]'::jsonb) into result_rows from (
        select r.*, u.playername, u.email from public.password_recovery_requests r join public.users u on u.id = r.user_id
        order by (r.status = 'pending') desc, r.created_at desc, r.id limit 20 offset p_offset
    ) page;
    return jsonb_build_object('rows', result_rows, 'total', total);
end;
$$;

create or replace function public.admin_notification_counts() returns jsonb
language plpgsql security invoker set search_path = '' as $$
begin
    if not codesense_private.is_admin() then raise exception 'Administrator access is required.' using errcode = '42501'; end if;
    return jsonb_build_object(
        'password_recovery', (select count(*) from public.password_recovery_requests where status = 'pending'),
        'admin_access', (select count(*) from public.admin_access_requests where status = 'pending')
    );
end;
$$;

revoke all on function public.submit_password_recovery_request(uuid,text,text,text,text), public.approve_password_recovery_request(uuid,uuid,text), public.reject_password_recovery_request(uuid,uuid,text), public.list_password_recovery_requests(integer), public.admin_notification_counts() from public, anon, authenticated;
grant execute on function public.submit_password_recovery_request(uuid,text,text,text,text), public.approve_password_recovery_request(uuid,uuid,text), public.reject_password_recovery_request(uuid,uuid,text) to service_role;
grant execute on function public.list_password_recovery_requests(integer), public.admin_notification_counts() to authenticated;
commit;
