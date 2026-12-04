-- Public routes read through SECURITY DEFINER functions with the anon key instead of the
-- service role. Each returns only what the route needs (never api key values). Idempotent.

-- /api/mock: endpoint + rules + responses; key check happens here so keys never leave the DB.
create or replace function public.get_mock_endpoint(
  p_path text, p_method text,
  p_team_id uuid default null, p_team_slug text default null, p_api_key text default null)
returns jsonb
language sql stable security definer set search_path = public
as $$
  select coalesce(jsonb_agg(to_jsonb(x)), '[]'::jsonb) from (
    select e.id, e.team_id, e.is_active, e.method, e.require_api_key,
      (e.require_api_key is not true) or exists (
        select 1 from api_keys k where k.team_id = e.team_id and k.is_active and k.key = p_api_key
      ) as key_ok,
      coalesce((select jsonb_agg(to_jsonb(r) order by r.priority) from response_rules r where r.endpoint_id = e.id), '[]'::jsonb) as response_rules,
      coalesce((select jsonb_agg(to_jsonb(s) order by s.created_at) from endpoint_responses s where s.endpoint_id = e.id), '[]'::jsonb) as endpoint_responses
    from endpoints e
    left join teams t on t.id = e.team_id
    where e.path = p_path and e.method = p_method
      and (p_team_id is null or e.team_id = p_team_id)
      and (p_team_slug is null or t.slug = p_team_slug)
    limit 2
  ) x
$$;

-- /view/[id]: public file metadata (no storage_path, no owner).
create or replace function public.get_public_file(p_id uuid)
returns table (id uuid, name text, mime_type text, size bigint, expires_at timestamptz)
language sql stable security definer set search_path = public
as $$
  select f.id, f.name, f.mime_type, f.size, f.expires_at from hosted_files f where f.id = p_id
$$;

revoke execute on function public.get_mock_endpoint(text, text, uuid, text, text) from public;
revoke execute on function public.get_public_file(uuid) from public;
grant execute on function public.get_mock_endpoint(text, text, uuid, text, text) to anon, authenticated, service_role;
grant execute on function public.get_public_file(uuid) to anon, authenticated, service_role;
