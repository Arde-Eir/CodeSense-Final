-- Run once in the existing Supabase project's SQL editor before enabling Analyzer Studio.
-- Requires public.users with id, is_admin and is_banned. Browser roles have no direct access.
begin;

create table if not exists public.analyzer_revisions (
    id uuid primary key default gen_random_uuid(),
    title text not null check (length(btrim(title)) between 1 and 120),
    grammar text not null check (octet_length(grammar) between 1 and 100000),
    notes text not null check (length(notes) <= 4000),
    test_source text not null check (octet_length(test_source) between 1 and 32000),
    created_by uuid not null references public.users(id),
    created_at timestamptz not null default now()
);
create table if not exists public.analyzer_state (
    id boolean primary key default true check (id),
    revision_id uuid references public.analyzer_revisions(id)
);
insert into public.analyzer_state (id, revision_id) values (true, null) on conflict (id) do nothing;
create table if not exists public.analyzer_events (
    id bigint generated always as identity primary key,
    revision_id uuid references public.analyzer_revisions(id),
    actor_id uuid not null references public.users(id),
    action text not null check (action in ('publish', 'restore')),
    created_at timestamptz not null default now()
);

alter table public.analyzer_revisions enable row level security;
alter table public.analyzer_state enable row level security;
alter table public.analyzer_events enable row level security;
revoke all on public.analyzer_revisions, public.analyzer_state, public.analyzer_events from public, anon, authenticated, service_role;
grant select on public.analyzer_revisions, public.analyzer_state, public.analyzer_events to service_role;

create or replace function public.publish_analyzer_revision(
    p_title text, p_grammar text, p_notes text, p_test_source text, p_expected_id uuid, p_actor uuid
) returns uuid language plpgsql security definer set search_path = '' as $$
declare
    current_id uuid;
    new_id uuid;
begin
    if not exists (select 1 from public.users where id = p_actor and is_admin and not coalesce(is_banned, false)) then
        raise exception 'An active administrator is required to publish analyzer revisions.' using errcode = '42501';
    end if;
    select revision_id into strict current_id from public.analyzer_state where id = true for update;
    if current_id is distinct from p_expected_id then
        raise exception 'The active analyzer revision changed. Reload before publishing.' using errcode = '40001';
    end if;
    insert into public.analyzer_revisions (title, grammar, notes, test_source, created_by)
        values (p_title, p_grammar, p_notes, p_test_source, p_actor) returning id into new_id;
    update public.analyzer_state set revision_id = new_id where id = true;
    insert into public.analyzer_events (revision_id, actor_id, action) values (new_id, p_actor, 'publish');
    return new_id;
end;
$$;

create or replace function public.restore_analyzer_revision(p_revision_id uuid, p_expected_id uuid, p_actor uuid)
returns void language plpgsql security definer set search_path = '' as $$
declare current_id uuid;
begin
    if not exists (select 1 from public.users where id = p_actor and is_admin and not coalesce(is_banned, false)) then
        raise exception 'An active administrator is required to restore analyzer revisions.' using errcode = '42501';
    end if;
    select revision_id into strict current_id from public.analyzer_state where id = true for update;
    if current_id is distinct from p_expected_id then
        raise exception 'The active analyzer revision changed. Reload before restoring.' using errcode = '40001';
    end if;
    if current_id is not distinct from p_revision_id then
        raise exception 'The selected analyzer revision is already active.' using errcode = '22023';
    end if;
    update public.analyzer_state set revision_id = p_revision_id where id = true;
    insert into public.analyzer_events (revision_id, actor_id, action) values (p_revision_id, p_actor, 'restore');
end;
$$;

revoke all on function public.publish_analyzer_revision(text, text, text, text, uuid, uuid) from public, anon, authenticated;
revoke all on function public.restore_analyzer_revision(uuid, uuid, uuid) from public, anon, authenticated;
grant execute on function public.publish_analyzer_revision(text, text, text, text, uuid, uuid) to service_role;
grant execute on function public.restore_analyzer_revision(uuid, uuid, uuid) to service_role;
commit;
