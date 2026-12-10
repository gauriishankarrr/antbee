-- Keep only the last 4 days of request logs: pg_cron deletes older rows every hour.
-- Needs pg_cron (Supabase: Database -> Extensions, or the line below). Idempotent.
create extension if not exists pg_cron;

select cron.unschedule(jobid) from cron.job where jobname = 'prune-request-logs';
select cron.schedule(
  'prune-request-logs',
  '0 * * * *',
  $$delete from public.request_logs where created_at < now() - interval '4 days'$$
);
