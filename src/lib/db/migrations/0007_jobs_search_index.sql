drop index if exists jobs_public_search_idx;

create index jobs_public_search_idx on jobs using gin (
  to_tsvector(
    'english',
    position_name || ' ' || university || ' ' || school_department || ' ' || region
      || ' ' || coalesce(job_types[1], '')
      || ' ' || coalesce(job_types[2], '')
      || ' ' || coalesce(job_types[3], '')
      || ' ' || coalesce(job_types[4], '')
      || ' ' || coalesce(job_types[5], '')
      || ' ' || coalesce(job_types[6], '')
  )
);
