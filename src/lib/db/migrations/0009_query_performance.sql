create schema if not exists extensions;
create extension if not exists pg_trgm with schema extensions;
set local search_path = public, extensions;

-- Public lists and moderation queues use these exact predicates and orderings.
create index jobs_published_season_order_idx
  on jobs (season_id, deadline nulls last, created_at desc, id)
  where status = 'published';
create index jobs_moderation_created_idx
  on jobs (created_at desc, id desc)
  where status in ('pending', 'published');
create index jobs_submitted_by_created_idx
  on jobs (submitted_by, created_at desc, id desc)
  where submitted_by is not null;
create index jobs_job_types_idx on jobs using gin (job_types);

-- Tracker pagination uses immutable creation order so status edits cannot move
-- cards between offset pages. Event IDs break ties for transaction timestamps.
create index applications_user_created_idx
  on applications (user_id, created_at desc, id desc);
create index application_events_application_occurred_id_idx
  on application_events (application_id, occurred_at desc, id desc);

-- Autocomplete uses case-insensitive infix matching. Trigram indexes support
-- that query shape, unlike the existing B-tree indexes.
create index universities_autocomplete_trgm_idx on universities using gin (
  lower(name) gin_trgm_ops,
  lower(city) gin_trgm_ops,
  lower(state_province) gin_trgm_ops,
  lower(country) gin_trgm_ops
);
create index university_aliases_alias_trgm_idx
  on university_aliases using gin (lower(alias) gin_trgm_ops);

-- Expiry scans are used by bounded maintenance, and the remaining indexes
-- cover foreign-key columns that are not already the leading column of an
-- existing index. This keeps joins and cascading/set-null operations indexed.
create index sessions_expires_idx on sessions (expires_at);
create index sessions_user_idx on sessions (user_id);
create index season_maintainers_user_idx
  on season_maintainers (user_id)
  where user_id is not null;
create index import_batches_season_idx
  on import_batches (season_id)
  where season_id is not null;
create index jobs_import_batch_idx
  on jobs (import_batch_id)
  where import_batch_id is not null;
create index jobs_approved_by_idx
  on jobs (approved_by)
  where approved_by is not null;
create index applications_job_idx
  on applications (job_id)
  where job_id is not null;
create index application_events_user_idx on application_events (user_id);
create index job_reports_job_idx on job_reports (job_id);
create index job_reports_reported_by_idx
  on job_reports (reported_by)
  where reported_by is not null;
create index api_tokens_oauth_client_idx
  on api_tokens (oauth_client_id)
  where oauth_client_id is not null;
create index oauth_authorization_codes_client_idx on oauth_authorization_codes (client_id);
create index oauth_authorization_codes_user_idx on oauth_authorization_codes (user_id);
create index oauth_refresh_tokens_client_idx on oauth_refresh_tokens (client_id);
create index oauth_refresh_tokens_user_idx on oauth_refresh_tokens (user_id);
