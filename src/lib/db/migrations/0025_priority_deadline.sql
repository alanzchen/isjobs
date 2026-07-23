set local lock_timeout = '2s';
set local statement_timeout = '30s';
set local search_path = pg_catalog, public;

alter table public.jobs
  add column deadline_is_priority boolean not null default false,
  add constraint jobs_priority_deadline_requires_date_check
    check (not deadline_is_priority or deadline is not null) not valid;

-- Existing rows receive false, so validation preserves their current final or
-- rolling interpretation while enforcing valid future priority deadlines.
alter table public.jobs
  validate constraint jobs_priority_deadline_requires_date_check;

-- Deadline policy is public listing data and belongs in the same chronological
-- history record as the date and other allowlisted public fields.
create or replace function public.record_job_edit_history()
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

  if old.university_id is distinct from new.university_id then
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
  elsif old.university_id is not null then
    -- With the same canonical university, joined public values cannot change
    -- as part of this job update. Equal comparison values suppress fallback-
    -- column changes that are not visible publicly.
    old_university := new_university;
    old_region := new_region;
  end if;

  if old.season_id is distinct from new.season_id then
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

  if old.application_url is distinct from new.application_url then
    public_changes := public_changes || jsonb_build_array(jsonb_build_object(
      'field', 'applicationUrl',
      'previousValue', old.application_url,
      'newValue', new.application_url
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

  if old.deadline_is_priority is distinct from new.deadline_is_priority then
    public_changes := public_changes || jsonb_build_array(jsonb_build_object(
      'field', 'deadlineIsPriority',
      'previousValue', old.deadline_is_priority,
      'newValue', new.deadline_is_priority
    ));
  end if;

  if old.posted_on is distinct from new.posted_on then
    public_changes := public_changes || jsonb_build_array(jsonb_build_object(
      'field', 'postedOn',
      'previousValue', old.posted_on,
      'newValue', new.posted_on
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

revoke all on function public.record_job_edit_history() from public;

drop trigger jobs_edit_history_update_trigger on public.jobs;

create trigger jobs_edit_history_update_trigger
after update of
  position_name,
  university_id,
  university,
  school_department,
  url,
  application_url,
  job_types,
  tenure_track,
  deadline,
  deadline_is_priority,
  posted_on,
  region,
  season_id,
  status
on public.jobs
for each row
execute function public.record_job_edit_history();
