-- Audio support: editable now-playing metadata (title, artist, album, artwork_url, duration) on hosted files.
alter table public.hosted_files add column if not exists meta jsonb not null default '{}'::jsonb;

-- /api/audio/[id]/*: everything the audio routes need for one file (anon-callable, like get_public_file).
create or replace function public.get_public_audio(p_id uuid)
returns table (name text, mime_type text, size bigint, storage_path text, expires_at timestamptz, meta jsonb)
language sql stable security definer set search_path = public
as $$
  select f.name, f.mime_type, f.size, f.storage_path, f.expires_at, f.meta from hosted_files f where f.id = p_id
$$;
revoke execute on function public.get_public_audio(uuid) from public;
grant execute on function public.get_public_audio(uuid) to anon, authenticated, service_role;
