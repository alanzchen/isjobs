set local lock_timeout = '2s';
set local statement_timeout = '30s';
set local search_path = pg_catalog, public;

-- Keep the baseline backfill and trigger installation atomic with respect to
-- writes that can change public job values, so no concurrent edit can fall
-- between them.
lock table public.jobs, public.seasons, public.universities
  in share row exclusive mode;

create table public.job_edit_history (
  id uuid primary key default gen_random_uuid(),
  job_id uuid not null references public.jobs(id) on delete cascade,
  edit_kind text not null check (edit_kind in ('published', 'updated')),
  changes jsonb not null,
  edited_at timestamptz not null default statement_timestamp(),
  constraint job_edit_history_changes_array_check
    check (jsonb_typeof(changes) = 'array'),
  constraint job_edit_history_changes_match_kind_check
    check (
      (edit_kind = 'published' and jsonb_array_length(changes) = 0)
      or (edit_kind = 'updated' and jsonb_array_length(changes) > 0)
    )
);

create index job_edit_history_job_edited_idx
  on public.job_edit_history (job_id, edited_at, id);

create unique index job_edit_history_job_published_idx
  on public.job_edit_history (job_id)
  where edit_kind = 'published';

-- Existing published rows establish the beginning of the public timeline.
-- Historical field-level diffs cannot be reconstructed safely from the
-- current row, and never-public drafts must not enter public history.
insert into public.job_edit_history (job_id, edit_kind, changes, edited_at)
select jobs.id, 'published', '[]'::jsonb, coalesce(jobs.approved_at, jobs.created_at)
from public.jobs
where jobs.status = 'published'
order by jobs.created_at, jobs.id;

create function public.record_job_edit_history()
returns trigger
language plpgsql
set search_path = pg_catalog, public
as $function$
declare
  public_changes jsonb := '[]'::jsonb;
  old_university text;
  new_university text;
  old_region text;
  new_region text;
  old_season_slug text;
  new_season_slug text;
begin
  if tg_op = 'INSERT' then
    if new.status = 'published' then
      insert into public.job_edit_history (job_id, edit_kind, changes, edited_at)
      values (new.id, 'published', '[]'::jsonb, coalesce(new.approved_at, new.created_at));
    end if;
    return new;
  end if;

  if old.status is distinct from 'published' and new.status = 'published' then
    insert into public.job_edit_history (job_id, edit_kind, changes, edited_at)
    values (
      new.id,
      'published',
      '[]'::jsonb,
      coalesce(new.approved_at, statement_timestamp())
    )
    on conflict (job_id) where edit_kind = 'published' do nothing;
    return new;
  end if;

  -- Draft and archived values were not public and must never be exposed as a
  -- previous value after a job is published.
  if old.status is distinct from 'published' or new.status is distinct from 'published' then
    return new;
  end if;

  old_university := old.university;
  new_university := new.university;
  old_region := old.region;
  new_region := new.region;

  if old.university_id is not null then
    select universities.name, universities.region
    into old_university, old_region
    from public.universities
    where universities.id = old.university_id;

    if not found then
      old_university := old.university;
      old_region := old.region;
    end if;
  end if;

  if new.university_id is not null then
    select universities.name, universities.region
    into new_university, new_region
    from public.universities
    where universities.id = new.university_id;

    if not found then
      new_university := new.university;
      new_region := new.region;
    end if;
  end if;

  if old.season_id is not null then
    select seasons.slug
    into old_season_slug
    from public.seasons
    where seasons.id = old.season_id;
  end if;

  if new.season_id is not null then
    select seasons.slug
    into new_season_slug
    from public.seasons
    where seasons.id = new.season_id;
  end if;

  if old.position_name is distinct from new.position_name then
    public_changes := public_changes || jsonb_build_array(jsonb_build_object(
      'field', 'positionName',
      'previousValue', old.position_name,
      'newValue', new.position_name
    ));
  end if;

  if old_university is distinct from new_university then
    public_changes := public_changes || jsonb_build_array(jsonb_build_object(
      'field', 'university',
      'previousValue', old_university,
      'newValue', new_university
    ));
  end if;

  if old.school_department is distinct from new.school_department then
    public_changes := public_changes || jsonb_build_array(jsonb_build_object(
      'field', 'schoolDepartment',
      'previousValue', old.school_department,
      'newValue', new.school_department
    ));
  end if;

  if old.url is distinct from new.url then
    public_changes := public_changes || jsonb_build_array(jsonb_build_object(
      'field', 'url',
      'previousValue', old.url,
      'newValue', new.url
    ));
  end if;

  if old.job_types is distinct from new.job_types then
    public_changes := public_changes || jsonb_build_array(jsonb_build_object(
      'field', 'type',
      'previousValue', old.job_types,
      'newValue', new.job_types
    ));
  end if;

  if old.tenure_track is distinct from new.tenure_track then
    public_changes := public_changes || jsonb_build_array(jsonb_build_object(
      'field', 'tenureTrack',
      'previousValue', old.tenure_track,
      'newValue', new.tenure_track
    ));
  end if;

  if old.deadline is distinct from new.deadline then
    public_changes := public_changes || jsonb_build_array(jsonb_build_object(
      'field', 'deadline',
      'previousValue', old.deadline,
      'newValue', new.deadline
    ));
  end if;

  if old_region is distinct from new_region then
    public_changes := public_changes || jsonb_build_array(jsonb_build_object(
      'field', 'region',
      'previousValue', old_region,
      'newValue', new_region
    ));
  end if;

  if old_season_slug is distinct from new_season_slug then
    public_changes := public_changes || jsonb_build_array(jsonb_build_object(
      'field', 'seasonSlug',
      'previousValue', old_season_slug,
      'newValue', new_season_slug
    ));
  end if;

  if jsonb_array_length(public_changes) > 0 then
    insert into public.job_edit_history (job_id, edit_kind, changes, edited_at)
    values (new.id, 'updated', public_changes, statement_timestamp());
  end if;

  return new;
end
$function$;

create function public.record_university_job_edit_history()
returns trigger
language plpgsql
set search_path = pg_catalog, public
as $function$
declare
  public_changes jsonb := '[]'::jsonb;
begin
  if old.name is distinct from new.name then
    public_changes := public_changes || jsonb_build_array(jsonb_build_object(
      'field', 'university',
      'previousValue', old.name,
      'newValue', new.name
    ));
  end if;

  if old.region is distinct from new.region then
    public_changes := public_changes || jsonb_build_array(jsonb_build_object(
      'field', 'region',
      'previousValue', old.region,
      'newValue', new.region
    ));
  end if;

  if jsonb_array_length(public_changes) > 0 then
    insert into public.job_edit_history (job_id, edit_kind, changes, edited_at)
    select jobs.id, 'updated', public_changes, statement_timestamp()
    from public.jobs
    where jobs.university_id = new.id
      and jobs.status = 'published';
  end if;

  return new;
end
$function$;

create function public.record_season_job_edit_history()
returns trigger
language plpgsql
set search_path = pg_catalog, public
as $function$
begin
  if old.slug is distinct from new.slug then
    insert into public.job_edit_history (job_id, edit_kind, changes, edited_at)
    select
      jobs.id,
      'updated',
      jsonb_build_array(jsonb_build_object(
        'field', 'seasonSlug',
        'previousValue', old.slug,
        'newValue', new.slug
      )),
      statement_timestamp()
    from public.jobs
    where jobs.season_id = new.id
      and jobs.status = 'published';
  end if;

  return new;
end
$function$;

revoke all on function public.record_job_edit_history() from public;
revoke all on function public.record_university_job_edit_history() from public;
revoke all on function public.record_season_job_edit_history() from public;

create trigger jobs_edit_history_insert_trigger
after insert on public.jobs
for each row
execute function public.record_job_edit_history();

create trigger universities_job_edit_history_update_trigger
after update of name, region on public.universities
for each row
execute function public.record_university_job_edit_history();

create trigger seasons_job_edit_history_update_trigger
after update of slug on public.seasons
for each row
execute function public.record_season_job_edit_history();

create trigger jobs_edit_history_update_trigger
after update of
  position_name,
  university_id,
  university,
  school_department,
  url,
  job_types,
  tenure_track,
  deadline,
  region,
  season_id,
  status
on public.jobs
for each row
execute function public.record_job_edit_history();

alter table public.job_edit_history enable row level security;

create policy deny_data_api_access on public.job_edit_history
  as permissive for all to public
  using (false) with check (false);

revoke all privileges on table public.job_edit_history from public;

do $migration$
declare
  target_role text;
begin
  foreach target_role in array array['anon', 'authenticated', 'service_role'] loop
    if exists (select 1 from pg_roles where rolname = target_role) then
      execute format(
        'revoke all privileges on table public.job_edit_history from %I',
        target_role
      );
    end if;
  end loop;
end
$migration$;
