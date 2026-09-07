-- Exactly the 56 reviewed name-equivalence groups; no enrichment or Dallas changes.
-- Canonical records retain IDs, slugs, geography, and classifications.
set local lock_timeout = '2s';
set local statement_timeout = '30s';
set local search_path = pg_catalog, public;
lock table public.universities, public.university_aliases, public.jobs,
  public.university_external_identifiers, public.university_classifications, public.job_edit_suggestions
  in share row exclusive mode;

create temporary table pg_temp.university_merge_names (
  source_name text primary key,
  target_name text not null,
  check (source_name <> target_name)
) on commit drop;
insert into pg_temp.university_merge_names values
  ('Beijing Normal University – Hong Kong Baptist University United International College', 'Beijing Normal University-Hong Kong Baptist University United International College'),
  ('The Chinese University of Hong Kong', 'Chinese University of Hong Kong'),
  ('Chinese University of Hong Kong, Shenzhen', 'The Chinese University of Hong Kong, Shenzhen'),
  ('Dalian University of Technology (DUT)', 'Dalian University of Technology'),
  ('Dongbei University of Finance & Economics', 'Dongbei University of Finance and Economics'),
  ('The Hong Kong University of Science and Technology', 'Hong Kong University of Science and Technology'),
  ('The Hong Kong University of Science and Technology (Guangzhou)', 'Hong Kong University of Science and Technology (Guangzhou)'),
  ('The Hong Kong University of Science and Technology (HKUST) Guangzhou (GZ)', 'Hong Kong University of Science and Technology (Guangzhou)'),
  ('The Indian School of Business', 'Indian School of Business'),
  ('Indiana University - Bloomington', 'Indiana University, Bloomington'),
  ('Indiana University – Bloomington', 'Indiana University, Bloomington'),
  ('London School of Economics and Political Science (LSE)', 'London School of Economics and Political Science'),
  ('Long Island University, Brooklyn Campus', 'Long Island University Brooklyn Campus'),
  ('Massachusetts Institute of Technology (MIT)', 'Massachusetts Institute of Technology'),
  ('The Massachusetts Institute of Technology (MIT)', 'Massachusetts Institute of Technology'),
  ('New Jersey Institute of Technology (NJIT)', 'New Jersey Institute of Technology'),
  ('Ohio State University', 'The Ohio State University'),
  ('The Pennsylvania State University', 'Pennsylvania State University'),
  ('Queen’s University', 'Queen''s University'),
  ('Rutgers University -Newark', 'Rutgers University - Newark'),
  ('San José State University', 'San Jose State University'),
  ('Shanghai University of Finance and Economics (SHUFE)', 'Shanghai University of Finance and Economics'),
  ('Technical University of Denmark (DTU)', 'Technical University of Denmark'),
  ('Texas A&M University, Central Texas', 'Texas A&M University - Central Texas'),
  ('University of Akron', 'The University of Akron'),
  ('University of Alabama', 'The University of Alabama'),
  ('The University of Arizona', 'University of Arizona'),
  ('The University of British Columbia', 'University of British Columbia'),
  ('The University of Chicago', 'University of Chicago'),
  ('The University of Georgia', 'University of Georgia'),
  ('University of Hong Kong', 'The University of Hong Kong'),
  ('The University of Iowa', 'University of Iowa'),
  ('University of New Mexico', 'The University of New Mexico'),
  ('University of Queensland', 'The University of Queensland'),
  ('The University of South Dakota', 'University of South Dakota'),
  ('The University of Southern California', 'University of Southern California'),
  ('University of Tampa', 'The University of Tampa'),
  ('The University of Tennessee at Chattanooga', 'University of Tennessee at Chattanooga'),
  ('University of Texas at Austin', 'The University of Texas at Austin'),
  ('University of Texas at San Antonio', 'The University of Texas at San Antonio'),
  ('University of Texas Rio Grande Valley', 'The University of Texas Rio Grande Valley'),
  ('University of California -Santa Barbara', 'University of California, Santa Barbara'),
  ('University of California Berkeley', 'University of California, Berkeley'),
  ('University of California San Diego', 'University of California, San Diego'),
  ('University of Cincinnati, Blue Ash College', 'University of Cincinnati Blue Ash College'),
  ('University of Houston – Clear Lake', 'University of Houston–Clear Lake'),
  ('University of Houston, Clear Lake', 'University of Houston–Clear Lake'),
  ('University of Maryland - Baltimore County', 'University of Maryland-Baltimore County'),
  ('University of Maryland, Baltimore County', 'University of Maryland-Baltimore County'),
  ('University of Massachusetts, Amherst', 'University of Massachusetts Amherst'),
  ('University of Missouri - St. Louis', 'University of Missouri-St. Louis'),
  ('University of Missouri – St. Louis', 'University of Missouri-St. Louis'),
  ('University of Missouri–St. Louis (UMSL)', 'University of Missouri-St. Louis'),
  ('University of North Carolina Wilmington (UNCW)', 'University of North Carolina Wilmington'),
  ('University of St. Gallen', 'University of St.Gallen'),
  ('University of Tennessee - Knoxville', 'University of Tennessee, Knoxville'),
  ('University of Tennessee, Knoxville (UTK)', 'University of Tennessee, Knoxville'),
  ('University of Washington Tacoma (UWT)', 'University of Washington Tacoma'),
  ('University of Wisconsin - Eau Claire', 'University of Wisconsin–Eau Claire'),
  ('University of Wisconsin - La Crosse', 'University of Wisconsin-La Crosse'),
  ('University of Wisconsin - Madison', 'University of Wisconsin-Madison'),
  ('University of Wisconsin - Stevens Point', 'University of Wisconsin-Stevens Point'),
  ('Wenzhou-Kean University (WKU)', 'Wenzhou-Kean University'),
  ('WU (Vienna University of Economics and Business)', 'WU Vienna University of Economics and Business');

create temporary table pg_temp.university_merge_ids on commit drop as
select source.id source_id, target.id target_id, target.name target_name
from pg_temp.university_merge_names mapping
join public.universities source on source.name = mapping.source_name
join public.universities target on target.name = mapping.target_name;

do $migration$
begin
  if exists (
    select 1 from pg_temp.university_merge_names mapping
    join public.universities source on source.name = mapping.source_name
    left join public.universities target on target.name = mapping.target_name
    where target.id is null
      or source.region is distinct from target.region
      or source.country is distinct from target.country
      or (source.city <> '' and source.city is distinct from target.city)
      or (source.state_province <> '' and source.state_province is distinct from target.state_province)
      or (source.website <> '' and source.website is distinct from target.website)
  ) then
    raise exception 'University merge target missing or geography/profile conflict';
  end if;
  if exists (
    select 1 from public.job_edit_suggestions suggestions
    join pg_temp.university_merge_ids mapping
      on mapping.source_id = suggestions.base_university_id
      or mapping.source_id = suggestions.proposed_university_id
  ) then
    raise exception 'University merge source is referenced by an edit suggestion requiring review';
  end if;
  -- Retain the classified institution as canonical; never delete profile data.
  if exists (
    select 1 from pg_temp.university_merge_ids mapping
    join public.university_external_identifiers e on e.university_id = mapping.source_id
  ) or exists (
    select 1 from pg_temp.university_merge_ids mapping
    join public.university_classifications c on c.university_id = mapping.source_id
  ) then
    raise exception 'University merge source has identifiers/classifications requiring review';
  end if;
end
$migration$;

create temporary table pg_temp.university_merge_aliases on commit drop as
select mapping.target_id, source.name alias
from pg_temp.university_merge_ids mapping
join public.universities source on source.id = mapping.source_id
union
select mapping.target_id, aliases.alias
from pg_temp.university_merge_ids mapping
join public.university_aliases aliases on aliases.university_id = mapping.source_id;

do $migration$
begin
  if exists (
    select 1 from pg_temp.university_merge_aliases desired
    join public.university_aliases existing on lower(existing.alias) = lower(desired.alias)
    where existing.university_id <> desired.target_id and not exists (
      select 1 from pg_temp.university_merge_ids mapping
      where mapping.source_id = existing.university_id and mapping.target_id = desired.target_id
    )
  ) or exists (
    select 1 from pg_temp.university_merge_aliases desired
    join public.universities existing on lower(existing.name) = lower(desired.alias)
    where existing.id <> desired.target_id and not exists (
      select 1 from pg_temp.university_merge_ids mapping
      where mapping.source_id = existing.id and mapping.target_id = desired.target_id
    )
  ) or exists (
    select lower(alias) from pg_temp.university_merge_aliases
    group by lower(alias) having count(distinct target_id) > 1
  ) then
    raise exception 'University merge alias conflicts with another institution';
  end if;
end
$migration$;

-- Recovery material stays in the database, outside the exposed public schema.
create schema if not exists isjobs_maintenance;
revoke all on schema isjobs_maintenance from public;
create table isjobs_maintenance.university_merge_recovery_0030 (
  singleton boolean primary key default true check (singleton),
  universities jsonb not null,
  aliases jsonb not null,
  jobs_before jsonb not null,
  jobs_after jsonb not null default '[]',
  inserted_aliases jsonb not null default '[]',
  created_at timestamptz not null default statement_timestamp(),
  restored_at timestamptz
);
alter table isjobs_maintenance.university_merge_recovery_0030 enable row level security;
revoke all on isjobs_maintenance.university_merge_recovery_0030 from public;
do $migration$
declare target_role text;
begin
  foreach target_role in array array['anon', 'authenticated', 'service_role'] loop
    if exists (select 1 from pg_roles where rolname = target_role) then
      execute format('revoke all on schema isjobs_maintenance from %I', target_role);
      execute format('revoke all on isjobs_maintenance.university_merge_recovery_0030 from %I', target_role);
    end if;
  end loop;
end
$migration$;
insert into isjobs_maintenance.university_merge_recovery_0030 (universities, aliases, jobs_before)
select
  coalesce((select jsonb_agg(to_jsonb(u)) from public.universities u
    join pg_temp.university_merge_ids m on m.source_id = u.id), '[]'),
  coalesce((select jsonb_agg(to_jsonb(a)) from public.university_aliases a
    join pg_temp.university_merge_ids m on m.source_id = a.university_id), '[]'),
  coalesce((select jsonb_agg(jsonb_build_object('id', j.id, 'university_id', j.university_id,
    'university', j.university)) from public.jobs j
    join pg_temp.university_merge_ids m on m.source_id = j.university_id), '[]');

with inserted as (
  insert into public.university_aliases (university_id, alias)
  select target_id, alias from pg_temp.university_merge_aliases
  on conflict (university_id, alias) do nothing
  returning *
)
update isjobs_maintenance.university_merge_recovery_0030
set inserted_aliases = coalesce((select jsonb_agg(to_jsonb(inserted)) from inserted), '[]');

-- Preserve job IDs and therefore applications, provenance, seasons, and history.
with changed as (
  update public.jobs j set university_id = m.target_id, university = m.target_name,
    updated_at = statement_timestamp()
  from pg_temp.university_merge_ids m where j.university_id = m.source_id
  returning j.id, j.university_id, j.university, j.updated_at
)
update isjobs_maintenance.university_merge_recovery_0030
set jobs_after = coalesce((select jsonb_agg(to_jsonb(changed)) from changed), '[]');

delete from public.universities u using pg_temp.university_merge_ids m
where u.id = m.source_id;
