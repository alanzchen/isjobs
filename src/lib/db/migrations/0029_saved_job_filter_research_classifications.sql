set local lock_timeout = '2s';
set local statement_timeout = '30s';
set local search_path = pg_catalog, public;

alter table public.saved_job_filters
  add column research_classifications text[] not null default '{}';

alter table public.saved_job_filters
  add constraint saved_job_filters_research_classifications_check
  check (
    array_position(research_classifications, null) is null
    and research_classifications <@ array[
      'r1',
      'r2',
      'rcu',
      'none',
      'unavailable'
    ]::text[]
  ) not valid;

alter table public.saved_job_filters
  validate constraint saved_job_filters_research_classifications_check;
