-- Per-endpoint API key protection. Default false: existing endpoints stay public.
-- When true, /api/mock requires one of the team's active api_keys in the x-api-key header.
alter table public.endpoints add column if not exists require_api_key boolean not null default false;
