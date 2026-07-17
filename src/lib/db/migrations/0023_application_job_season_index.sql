set local lock_timeout = '5s';
set local statement_timeout = '30s';

create index applications_job_season_idx
  on public.applications (job_id, season_id);
