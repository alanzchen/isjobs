set local lock_timeout = '2s';
set local statement_timeout = '30s';
set local search_path = pg_catalog, public;

-- The original change collided with another 0020 migration. Some databases already
-- have the column without a matching ledger row, so this forward migration is
-- deliberately idempotent and restores the intended definition in either state.
alter table public.saved_job_filters
  add column if not exists tenure_tracks text[];

update public.saved_job_filters
set tenure_tracks = '{}'
where tenure_tracks is null;

alter table public.saved_job_filters
  alter column tenure_tracks set default '{}',
  alter column tenure_tracks set not null;
