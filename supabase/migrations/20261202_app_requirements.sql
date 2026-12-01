-- Things the app needs that the ap-south-1 database does not have yet.
-- Run once in the SQL Editor after 20261201_new_project_baseline.sql. Idempotent.

-- 1. Called by the dashboard (supabase.rpc('create_team')) when a user without a team creates
--    their first endpoint. Missing in the new project, so new users cannot create endpoints.
create or replace function public.create_team(name text)
returns uuid
language plpgsql
security definer
set search_path = ''
as $$
declare
  new_team_id uuid;
begin
  insert into public.teams (name) values (name) returning id into new_team_id;
  insert into public.team_members (team_id, user_id, role) values (new_team_id, auth.uid(), 'owner');
  return new_team_id;
end;
$$;
revoke execute on function public.create_team(text) from public, anon;
grant execute on function public.create_team(text) to authenticated;

-- 2. Atomic view counter used by /api/content (service role only).
create or replace function public.increment_file_views(file_id uuid)
returns void
language sql
as $$
  update public.hosted_files set views = views + 1 where id = file_id;
$$;
revoke execute on function public.increment_file_views(uuid) from public, anon, authenticated;
grant execute on function public.increment_file_views(uuid) to service_role;

-- 3. "Public can view hosted files" exposes every user's file metadata to the anon key.
--    /view and /api/content read with the service role, so it is not needed.
drop policy if exists "Public can view hosted files" on public.hosted_files;
drop policy if exists "Public can view files" on storage.objects;
update storage.buckets set public = false where id = 'hosted_files';

-- 4. Settings > "Clear All Logs" deletes request_logs; there is no DELETE policy, so it
--    silently deleted nothing.
drop policy if exists "Team delete logs" on public.request_logs;
create policy "Team delete logs" on public.request_logs
  for delete to authenticated
  using (endpoint_id in (
    select e.id from public.endpoints e where e.team_id in (select private.get_user_teams())
  ));
