-- Remember deleted hosted files so their URLs can answer 410 Gone instead of 404.
-- Only ids are kept (no names, paths or owners). Files deleted before this migration still 404.
create table if not exists public.deleted_files (
  id          uuid primary key,
  deleted_at  timestamptz not null default now()
);
alter table public.deleted_files enable row level security; -- no policies: only the functions below touch it

create or replace function public.track_file_delete()
returns trigger
language plpgsql security definer set search_path = public
as $$
begin
  insert into deleted_files (id) values (old.id) on conflict do nothing;
  return old;
end
$$;

drop trigger if exists hosted_files_track_delete on public.hosted_files;
create trigger hosted_files_track_delete after delete on public.hosted_files
  for each row execute function public.track_file_delete();

create or replace function public.file_was_deleted(p_id uuid)
returns boolean
language sql stable security definer set search_path = public
as $$ select exists (select 1 from deleted_files where id = p_id) $$;

revoke execute on function public.file_was_deleted(uuid) from public;
revoke execute on function public.track_file_delete() from public;
grant execute on function public.file_was_deleted(uuid) to anon, authenticated, service_role;
