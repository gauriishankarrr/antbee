-- Baseline of the ap-south-1 (Mumbai) project as it exists today: the schema script run at
-- migration time, plus the later changes (get_user_teams moved to "private", request_logs
-- insert limited to active endpoints). Idempotent, so it is safe against the live database.
-- App fixes that are NOT yet in the live database live in 20261202_app_requirements.sql.

create extension if not exists pgcrypto;

-- ---------------------------------------------------------------- tables
create table if not exists public.teams (
  id          uuid primary key default gen_random_uuid(),
  name        text not null,
  created_at  timestamptz default now()
);

create table if not exists public.team_members (
  id          uuid primary key default gen_random_uuid(),
  team_id     uuid references public.teams(id) on delete cascade,
  user_id     uuid references auth.users(id) on delete cascade,
  role        text,
  created_at  timestamptz default now()
);

create table if not exists public.endpoints (
  id          uuid primary key default gen_random_uuid(),
  team_id     uuid references public.teams(id) on delete cascade,
  name        text not null,
  method      text not null,
  path        text not null,
  is_active   boolean default true,
  created_at  timestamptz default now()
);

create table if not exists public.endpoint_responses (
  id           uuid primary key default gen_random_uuid(),
  endpoint_id  uuid references public.endpoints(id) on delete cascade,
  status_code  int4,
  headers      jsonb,
  body         jsonb,
  delay_ms     int4,
  created_at   timestamptz default now()
);

create table if not exists public.response_rules (
  id           uuid primary key default gen_random_uuid(),
  endpoint_id  uuid references public.endpoints(id) on delete cascade,
  condition    jsonb not null,
  response_id  uuid references public.endpoint_responses(id) on delete cascade,
  priority     int4,
  created_at   timestamptz default now()
);

create table if not exists public.request_logs (
  id            uuid primary key default gen_random_uuid(),
  endpoint_id   uuid references public.endpoints(id) on delete cascade,
  method        text,
  headers       jsonb,
  query_params  jsonb,
  body          jsonb,
  status_code   int4,
  duration_ms   text,           -- text to match the old project; the app reads it with Number()
  created_at    timestamptz default now()
);

create table if not exists public.api_keys (
  id          uuid primary key default gen_random_uuid(),
  team_id     uuid references public.teams(id) on delete cascade,
  key         text not null,
  is_active   boolean default true,
  created_at  timestamptz default now()
);

create table if not exists public.response_scenarios (
  id           uuid primary key default gen_random_uuid(),
  endpoint_id  uuid references public.endpoints(id) on delete cascade,
  name         text not null,
  status_code  int4,
  headers      jsonb,
  body         jsonb,
  delay_ms     int4,
  created_at   timestamptz default now()
);

create table if not exists public.hosted_files (
  id            uuid primary key default gen_random_uuid(),
  user_id       uuid not null references auth.users(id) on delete cascade,
  name          text not null,
  storage_path  text not null,
  mime_type     text not null,
  size          int8 not null,
  expiry_type   text not null,
  expires_at    timestamptz,
  views         int8 default 0,
  created_at    timestamptz default now()
);

-- ---------------------------------------------------------------- indexes (RLS lookups)
-- The live indexes were created unnamed; Postgres named them <table>_<column>_idx, which matches.
create index if not exists team_members_user_id_idx        on public.team_members (user_id);
create index if not exists team_members_team_id_idx        on public.team_members (team_id);
create index if not exists endpoints_team_id_idx           on public.endpoints (team_id);
create index if not exists endpoint_responses_endpoint_id_idx on public.endpoint_responses (endpoint_id);
create index if not exists response_rules_endpoint_id_idx  on public.response_rules (endpoint_id);
create index if not exists request_logs_endpoint_id_idx    on public.request_logs (endpoint_id);
create index if not exists api_keys_team_id_idx            on public.api_keys (team_id);
create index if not exists response_scenarios_endpoint_id_idx on public.response_scenarios (endpoint_id);
create index if not exists hosted_files_user_id_idx        on public.hosted_files (user_id);

-- ---------------------------------------------------------------- private helpers
-- "private" is not an exposed API schema, so these cannot be called via supabase.rpc().
-- Policies run as the caller, so callers need USAGE + EXECUTE.
create schema if not exists private;
grant usage on schema private to anon, authenticated, service_role;

-- SECURITY DEFINER avoids infinite recursion when team_members' own policy calls it.
create or replace function private.get_user_teams()
returns setof uuid
language sql
stable
security definer
set search_path = ''
as $$
  select team_id from public.team_members where user_id = auth.uid();
$$;

-- SECURITY DEFINER because anon cannot SELECT endpoints.
create or replace function private.endpoint_is_active(p_endpoint_id uuid)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select exists (select 1 from public.endpoints where id = p_endpoint_id and is_active = true);
$$;

revoke execute on function private.get_user_teams() from public;
revoke execute on function private.endpoint_is_active(uuid) from public;
grant execute on function private.get_user_teams() to anon, authenticated, service_role;
grant execute on function private.endpoint_is_active(uuid) to anon, authenticated, service_role;

-- ---------------------------------------------------------------- RLS
alter table public.teams               enable row level security;
alter table public.team_members        enable row level security;
alter table public.endpoints           enable row level security;
alter table public.endpoint_responses  enable row level security;
alter table public.response_rules      enable row level security;
alter table public.request_logs        enable row level security;
alter table public.api_keys            enable row level security;
alter table public.response_scenarios  enable row level security;
alter table public.hosted_files        enable row level security;

-- teams
drop policy if exists "Users can view teams they belong to" on public.teams;
create policy "Users can view teams they belong to" on public.teams
  for select using (id in (select private.get_user_teams()));
drop policy if exists "Users can create teams" on public.teams;
create policy "Users can create teams" on public.teams
  for insert with check (auth.role() = 'authenticated');

-- team_members
drop policy if exists "Users can view members of their teams" on public.team_members;
create policy "Users can view members of their teams" on public.team_members
  for select using (team_id in (select private.get_user_teams()));
drop policy if exists "Users can add themselves to teams" on public.team_members;
create policy "Users can add themselves to teams" on public.team_members
  for insert with check (user_id = auth.uid());

-- endpoints
drop policy if exists "Users can view endpoints of their teams" on public.endpoints;
create policy "Users can view endpoints of their teams" on public.endpoints
  for select using (team_id in (select private.get_user_teams()));
drop policy if exists "Users can insert endpoints to their teams" on public.endpoints;
create policy "Users can insert endpoints to their teams" on public.endpoints
  for insert with check (team_id in (select private.get_user_teams()));
drop policy if exists "Users can update endpoints of their teams" on public.endpoints;
create policy "Users can update endpoints of their teams" on public.endpoints
  for update using (team_id in (select private.get_user_teams()));
drop policy if exists "Users can delete endpoints of their teams" on public.endpoints;
create policy "Users can delete endpoints of their teams" on public.endpoints
  for delete using (team_id in (select private.get_user_teams()));

-- endpoint_responses
drop policy if exists "Team access responses" on public.endpoint_responses;
create policy "Team access responses" on public.endpoint_responses
  for all using (endpoint_id in (
    select e.id from public.endpoints e where e.team_id in (select private.get_user_teams())
  ));

-- response_rules
drop policy if exists "Team access rules" on public.response_rules;
create policy "Team access rules" on public.response_rules
  for all using (endpoint_id in (
    select e.id from public.endpoints e where e.team_id in (select private.get_user_teams())
  ));

-- request_logs: team members read; anon/authenticated insert only for active endpoints.
-- Anon has no SELECT, so inserts must not chain .select().
drop policy if exists "Team access logs" on public.request_logs;
create policy "Team access logs" on public.request_logs
  for select using (endpoint_id in (
    select e.id from public.endpoints e where e.team_id in (select private.get_user_teams())
  ));
drop policy if exists "Create Logs" on public.request_logs;
drop policy if exists "Insert logs for active endpoints" on public.request_logs;
create policy "Insert logs for active endpoints" on public.request_logs
  for insert to anon, authenticated
  with check (private.endpoint_is_active(endpoint_id));

-- api_keys
drop policy if exists "Team access api keys" on public.api_keys;
create policy "Team access api keys" on public.api_keys
  for all using (team_id in (select private.get_user_teams()));

-- response_scenarios
drop policy if exists "Team access scenarios" on public.response_scenarios;
create policy "Team access scenarios" on public.response_scenarios
  for all using (endpoint_id in (select endpoints.id from public.endpoints));

-- hosted_files
drop policy if exists "Users can view their own hosted files" on public.hosted_files;
create policy "Users can view their own hosted files" on public.hosted_files
  for select using (auth.uid() = user_id);
drop policy if exists "Users can insert their own hosted files" on public.hosted_files;
create policy "Users can insert their own hosted files" on public.hosted_files
  for insert with check (auth.uid() = user_id);
drop policy if exists "Users can update their own hosted files" on public.hosted_files;
create policy "Users can update their own hosted files" on public.hosted_files
  for update using (auth.uid() = user_id);
drop policy if exists "Users can delete their own hosted files" on public.hosted_files;
create policy "Users can delete their own hosted files" on public.hosted_files
  for delete using (auth.uid() = user_id);
-- "Public can view hosted files" (using true) exists in the live DB; it is removed by
-- 20261202_app_requirements.sql, so it is intentionally not recreated here.

-- The public helper was replaced by private.get_user_teams().
drop function if exists public.get_user_teams();
