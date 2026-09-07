-- Execute transactionally in a separately authorized forward recovery migration.
-- Keep both migration ledgers intact: a recovery is a new migration, not a rewind.
set local lock_timeout = '2s';
set local statement_timeout = '30s';
set local search_path = pg_catalog, public;
lock table public.universities, public.university_aliases, public.jobs,
  isjobs_maintenance.university_merge_recovery_0030 in share row exclusive mode;
do $recovery$
begin
  if not exists (select 1 from isjobs_maintenance.university_merge_recovery_0030 where restored_at is null) then
    raise exception 'University merge recovery missing or already restored';
  end if;
  if exists (
    select 1 from isjobs_maintenance.university_merge_recovery_0030 backup,
      jsonb_to_recordset(backup.jobs_after) as expected(id uuid, university_id uuid, university text, updated_at timestamptz)
    left join public.jobs current on current.id = expected.id
    where current.id is null or current.university_id is distinct from expected.university_id
      or current.university is distinct from expected.university
      or current.updated_at is distinct from expected.updated_at
  ) then
    raise exception 'University merge recovery refuses jobs edited since cleanup';
  end if;
  if exists (
    select 1 from isjobs_maintenance.university_merge_recovery_0030 backup,
      jsonb_populate_recordset(null::public.university_aliases, backup.inserted_aliases) expected
    left join public.university_aliases current on current.id = expected.id
    where to_jsonb(current) is distinct from to_jsonb(expected)
  ) then
    raise exception 'University merge recovery refuses aliases edited since cleanup';
  end if;
end
$recovery$;
insert into public.universities
select saved.* from isjobs_maintenance.university_merge_recovery_0030 backup,
  jsonb_populate_recordset(null::public.universities, backup.universities) saved;
delete from public.university_aliases a
using isjobs_maintenance.university_merge_recovery_0030 backup
where a.id in (select (value->>'id')::uuid from jsonb_array_elements(backup.inserted_aliases));
insert into public.university_aliases
select saved.* from isjobs_maintenance.university_merge_recovery_0030 backup,
  jsonb_populate_recordset(null::public.university_aliases, backup.aliases) saved;
update public.jobs j set university_id = saved.university_id, university = saved.university,
  updated_at = statement_timestamp()
from isjobs_maintenance.university_merge_recovery_0030 backup,
  jsonb_to_recordset(backup.jobs_before) saved(id uuid, university_id uuid, university text)
where j.id = saved.id;
update isjobs_maintenance.university_merge_recovery_0030 set restored_at = statement_timestamp();
