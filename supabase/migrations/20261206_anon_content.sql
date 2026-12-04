-- /api/content with the anon key (bucket is public). Idempotent.

-- Path + type + expiry for one file id.
create or replace function public.get_public_file_content(p_id uuid)
returns table (storage_path text, mime_type text, expires_at timestamptz)
language sql stable security definer set search_path = public
as $$
  select f.storage_path, f.mime_type, f.expires_at from hosted_files f where f.id = p_id
$$;

-- View counter: now callable by anon, so it must bypass RLS itself.
create or replace function public.increment_file_views(file_id uuid)
returns void
language sql security definer set search_path = public
as $$
  update hosted_files set views = views + 1 where id = file_id;
$$;

revoke execute on function public.get_public_file_content(uuid) from public;
grant execute on function public.get_public_file_content(uuid) to anon, authenticated, service_role;
grant execute on function public.increment_file_views(uuid) to anon, authenticated, service_role;
