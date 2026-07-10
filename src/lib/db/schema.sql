create extension if not exists pgcrypto;

create table if not exists users (
  id uuid primary key default gen_random_uuid(),
  name text not null,
  email text not null unique,
  password_hash text not null,
  role text not null default 'member' check (role in ('member', 'trusted_submitter', 'moderator', 'admin')),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create table if not exists sessions (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references users(id) on delete cascade,
  token_hash text not null unique,
  expires_at timestamptz not null,
  created_at timestamptz not null default now()
);

create table if not exists seasons (
  id uuid primary key default gen_random_uuid(),
  slug text not null unique,
  name text not null,
  starts_on date not null,
  ends_on date not null,
  description text not null default '',
  archive_note text not null default '',
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  check (ends_on >= starts_on)
);

create index if not exists seasons_date_range_idx on seasons (starts_on, ends_on);

create table if not exists universities (
  id uuid primary key default gen_random_uuid(),
  name text not null unique,
  slug text not null unique,
  website text not null default '',
  city text not null,
  state_province text not null default '',
  country text not null,
  region text not null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create index if not exists universities_region_idx on universities (region, name);

create table if not exists university_aliases (
  id uuid primary key default gen_random_uuid(),
  university_id uuid not null references universities(id) on delete cascade,
  alias text not null,
  created_at timestamptz not null default now(),
  unique (university_id, alias)
);

create index if not exists university_aliases_alias_idx on university_aliases (lower(alias));

create table if not exists season_maintainers (
  id uuid primary key default gen_random_uuid(),
  season_id uuid not null references seasons(id) on delete cascade,
  name text not null,
  affiliation text not null default '',
  url text not null default '',
  display_order integer not null default 100,
  user_id uuid references users(id) on delete set null
);

create index if not exists season_maintainers_season_idx
  on season_maintainers (season_id, display_order, name);

create table if not exists season_moderators (
  season_id uuid not null references seasons(id) on delete cascade,
  user_id uuid not null references users(id) on delete cascade,
  created_at timestamptz not null default now(),
  primary key (season_id, user_id)
);

create index if not exists season_moderators_user_idx on season_moderators (user_id);

create table if not exists import_batches (
  id uuid primary key default gen_random_uuid(),
  season_id uuid references seasons(id) on delete set null,
  source_name text not null,
  source_file text not null default '',
  imported_at timestamptz not null default now(),
  metadata jsonb not null default '{}'
);

create table if not exists jobs (
  id uuid primary key default gen_random_uuid(),
  slug text not null unique,
  position_name text not null,
  season_id uuid references seasons(id) on delete restrict,
  university_id uuid references universities(id) on delete restrict,
  university text not null,
  school_department text not null default '',
  url text not null,
  canonical_url text not null,
  job_types text[] not null default '{}',
  tenure_track text not null check (tenure_track in ('tenure_track', 'non_tenure_track', 'unsure')),
  deadline date,
  region text not null,
  status text not null default 'pending' check (status in ('pending', 'published', 'archived', 'rejected')),
  source text not null default 'user_submission',
  research_area text not null default '',
  application_contact text not null default '',
  location_detail text not null default '',
  posted_on date,
  last_updated_on date,
  notes text not null default '',
  source_row_url text not null default '',
  legacy_record_id text not null default '',
  import_batch_id uuid references import_batches(id) on delete set null,
  submitted_by uuid references users(id) on delete set null,
  submitter_anonymous boolean not null default false,
  approved_by uuid references users(id) on delete set null,
  approved_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create unique index if not exists jobs_canonical_url_idx on jobs (canonical_url);
create index if not exists jobs_public_search_idx on jobs using gin (
  to_tsvector('english', position_name || ' ' || university || ' ' || school_department || ' ' || region)
);
create index if not exists jobs_status_deadline_idx on jobs (status, deadline);

alter table jobs add column if not exists submitter_anonymous boolean not null default false;
alter table jobs add column if not exists season_id uuid references seasons(id) on delete restrict;
alter table jobs add column if not exists university_id uuid references universities(id) on delete restrict;
alter table jobs add column if not exists research_area text not null default '';
alter table jobs add column if not exists application_contact text not null default '';
alter table jobs add column if not exists location_detail text not null default '';
alter table jobs add column if not exists posted_on date;
alter table jobs add column if not exists last_updated_on date;
alter table jobs add column if not exists notes text not null default '';
alter table jobs add column if not exists source_row_url text not null default '';
alter table jobs add column if not exists legacy_record_id text not null default '';
alter table jobs add column if not exists import_batch_id uuid references import_batches(id) on delete set null;

create index if not exists jobs_season_status_idx on jobs (season_id, status, deadline);
create index if not exists jobs_university_idx on jobs (university_id);

create table if not exists job_imports (
  id uuid primary key default gen_random_uuid(),
  job_id uuid not null references jobs(id) on delete cascade,
  import_batch_id uuid not null references import_batches(id) on delete cascade,
  source_record_id text not null,
  source_row_url text not null default '',
  raw_row jsonb not null default '{}',
  created_at timestamptz not null default now(),
  unique (import_batch_id, source_record_id)
);

create index if not exists job_imports_job_idx on job_imports (job_id);

insert into seasons (slug, name, starts_on, ends_on, archive_note)
select
  inferred.season_year::text,
  inferred.season_year::text || ' Job Market',
  make_date(inferred.season_year, 6, 1),
  make_date(inferred.season_year + 1, 5, 31),
  ''
from (
  select distinct
    case
      when extract(month from coalesce(deadline, created_at::date)) < 6
        then extract(year from coalesce(deadline, created_at::date))::integer - 1
      else extract(year from coalesce(deadline, created_at::date))::integer
    end as season_year
  from jobs
  where season_id is null
) inferred
on conflict (slug) do nothing;

update seasons
set archive_note = ''
where archive_note = 'Backfilled from existing job rows during the season schema migration.';

insert into universities (name, slug, city, state_province, country, region)
select distinct on (jobs.university)
  jobs.university,
  trim(both '-' from lower(regexp_replace(jobs.university, '[^a-zA-Z0-9]+', '-', 'g'))) || '-' || substring(md5(jobs.university), 1, 8),
  'Unknown',
  '',
  'Unknown',
  jobs.region
from jobs
where jobs.university_id is null
  and jobs.university <> ''
on conflict (name) do nothing;

update jobs
set season_id = seasons.id
from seasons
where jobs.season_id is null
  and seasons.slug = (
    case
      when extract(month from coalesce(jobs.deadline, jobs.created_at::date)) < 6
        then extract(year from coalesce(jobs.deadline, jobs.created_at::date))::integer - 1
      else extract(year from coalesce(jobs.deadline, jobs.created_at::date))::integer
    end
  )::text;

update jobs
set university_id = universities.id
from universities
where jobs.university_id is null
  and jobs.university = universities.name;

create table if not exists saved_job_filters (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references users(id) on delete cascade,
  name text not null,
  query text not null default '',
  job_types text[] not null default '{}',
  regions text[] not null default '{}',
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create index if not exists saved_job_filters_user_idx on saved_job_filters (user_id, updated_at desc);

create table if not exists applications (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references users(id) on delete cascade,
  job_id uuid references jobs(id) on delete set null,
  external_title text not null default '',
  external_organization text not null default '',
  external_url text not null default '',
  status text not null check (status in ('saved', 'preparing', 'applied', 'screening', 'interview', 'campus_visit', 'offer', 'accepted', 'rejected', 'withdrawn')),
  priority text not null default 'medium' check (priority in ('low', 'medium', 'high')),
  deadline date,
  notes text not null default '',
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create index if not exists applications_user_status_idx on applications (user_id, status);
create unique index if not exists applications_user_job_unique_idx
  on applications (user_id, job_id)
  where job_id is not null;

create table if not exists application_events (
  id uuid primary key default gen_random_uuid(),
  application_id uuid not null references applications(id) on delete cascade,
  user_id uuid not null references users(id) on delete cascade,
  event_type text not null,
  body text not null default '',
  occurred_at timestamptz not null default now()
);

create table if not exists job_reports (
  id uuid primary key default gen_random_uuid(),
  job_id uuid not null references jobs(id) on delete cascade,
  reported_by uuid references users(id) on delete set null,
  reason text not null,
  status text not null default 'open' check (status in ('open', 'reviewed', 'dismissed')),
  created_at timestamptz not null default now()
);

create table if not exists audit_log (
  id uuid primary key default gen_random_uuid(),
  actor_id uuid references users(id) on delete set null,
  action text not null,
  entity_type text not null,
  entity_id uuid,
  metadata jsonb not null default '{}',
  created_at timestamptz not null default now()
);
