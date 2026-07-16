set local lock_timeout = '2s';
set local statement_timeout = '30s';
set local search_path = pg_catalog, public;

alter table public.saved_job_filters
  add column tenure_tracks text[] not null default '{}';
