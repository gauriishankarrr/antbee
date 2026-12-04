-- Optional per-endpoint rate limit: max requests per rolling minute (null = unlimited).
-- Counted from request_logs; 429 responses are logged but not counted, so the window clears.
alter table public.endpoints add column if not exists rate_limit_per_min integer
  check (rate_limit_per_min is null or rate_limit_per_min between 1 and 100000);

create index if not exists request_logs_endpoint_created_idx on public.request_logs (endpoint_id, created_at desc);

-- Same as 20261205 plus rate_limited. (rate_limit_per_min itself is not returned.)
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
      coalesce(c.n >= e.rate_limit_per_min, false) as rate_limited,
      coalesce((select jsonb_agg(to_jsonb(r) order by r.priority) from response_rules r where r.endpoint_id = e.id), '[]'::jsonb) as response_rules,
      coalesce((select jsonb_agg(to_jsonb(s) order by s.created_at) from endpoint_responses s where s.endpoint_id = e.id), '[]'::jsonb) as endpoint_responses
    from endpoints e
    left join teams t on t.id = e.team_id
    left join lateral (
      select count(*) as n from request_logs l
      where l.endpoint_id = e.id and l.created_at > now() - interval '1 minute' and l.status_code <> 429
    ) c on e.rate_limit_per_min is not null
    where e.path = p_path and e.method = p_method
      and (p_team_id is null or e.team_id = p_team_id)
      and (p_team_slug is null or t.slug = p_team_slug)
    limit 2
  ) x
$$;
