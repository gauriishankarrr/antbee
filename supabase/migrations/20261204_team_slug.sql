-- Optional team URL name: /api/mock/<slug>/<path> instead of /api/mock/<team_id>/<path>.
-- Run once in the SQL Editor. Idempotent.

alter table public.teams add column if not exists slug text;

-- 3-32 chars: lowercase letters, digits, hyphens; no leading/trailing hyphen. Never UUID-shaped (36 chars).
alter table public.teams drop constraint if exists teams_slug_format;
alter table public.teams add constraint teams_slug_format
  check (slug is null or slug ~ '^[a-z0-9][a-z0-9-]{1,30}[a-z0-9]$');

-- Unique across all teams (NULLs allowed, so teams without a name are fine).
create unique index if not exists teams_slug_key on public.teams (slug);

-- teams had no UPDATE policy, so nobody could rename a team or set its slug.
drop policy if exists "Members can update their teams" on public.teams;
create policy "Members can update their teams" on public.teams
  for update to authenticated
  using (id in (select private.get_user_teams()))
  with check (id in (select private.get_user_teams()));
