create table auth_rate_limits (
  rate_key text primary key,
  window_started_at timestamptz not null default now(),
  attempt_count integer not null default 1 check (attempt_count > 0),
  updated_at timestamptz not null default now()
);

create index auth_rate_limits_updated_idx on auth_rate_limits (updated_at);
create index application_events_application_occurred_idx
  on application_events (application_id, occurred_at desc);
create index audit_log_actor_created_idx on audit_log (actor_id, created_at desc);
create index audit_log_entity_created_idx on audit_log (entity_type, entity_id, created_at desc);

alter table users
  add constraint users_name_length_check
  check (char_length(name) between 2 and 100) not valid;

alter table users
  add constraint users_email_length_check
  check (char_length(email) between 3 and 254) not valid;

alter table jobs
  add constraint jobs_position_name_length_check
  check (char_length(position_name) between 3 and 200) not valid;

alter table jobs
  add constraint jobs_university_length_check
  check (char_length(university) between 2 and 200) not valid;

alter table jobs
  add constraint jobs_school_department_length_check
  check (char_length(school_department) <= 300) not valid;

alter table jobs
  add constraint jobs_http_url_check
  check (url ~* '^https?://') not valid;

alter table applications
  add constraint applications_external_http_url_check
  check (external_url = '' or external_url ~* '^https?://') not valid;
