-- Runs after 20240124_hosted_files_v2.sql.
-- Hosted files are served only through the Next.js routes (/api/content, /view), which use the
-- service role and enforce expiry. Nothing is publicly readable straight from the database.

-- Remove the public policies (from 20240124_hosted_files_public.sql, if it was applied after v2).
drop policy if exists "Public can view hosted files" on hosted_files;
drop policy if exists "Public can view files" on storage.objects;

-- A public bucket serves objects by URL with no expiry check.
update storage.buckets set public = false where id = 'hosted_files';

-- Atomic view counter, callable only by the service role.
create or replace function public.increment_file_views(file_id uuid)
returns void
language sql
as $$
  update hosted_files set views = views + 1 where id = file_id;
$$;

revoke execute on function public.increment_file_views(uuid) from public, anon, authenticated;
grant execute on function public.increment_file_views(uuid) to service_role;
