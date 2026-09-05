-- Reviewed Dallas name variants only; unrelated institutions remain distinct.
-- See docs/university-data-cleanup.md for review and recovery requirements.
set local lock_timeout = '2s';
set local statement_timeout = '30s';
set local search_path = pg_catalog, public;

-- Prevent concurrent submissions/imports from racing the alias transfer.
lock table public.universities, public.university_aliases, public.jobs,
  public.university_external_identifiers, public.university_classifications
  in share row exclusive mode;

create temporary table pg_temp.dallas_names (
  alias text primary key,
  canonical_name text not null
) on commit drop;
insert into pg_temp.dallas_names values
  ('The University of North Texas at Dallas (UNT Dallas)', 'University of North Texas at Dallas'),
  ('University of North Texas - Dallas', 'University of North Texas at Dallas'),
  ('The University Texas at Dallas', 'University of Texas at Dallas'),
  ('The University of Texas at Dallas', 'University of Texas at Dallas');

create temporary table pg_temp.dallas_merges on commit drop as
select source.id source_id, target.id target_id, target.name canonical_name
from pg_temp.dallas_names mapping
join public.universities source on source.name = mapping.alias
join public.universities target on target.name = mapping.canonical_name;

do $migration$
begin
  if exists (
    select 1 from pg_temp.dallas_names mapping
    join public.universities source on source.name = mapping.alias
    left join public.universities target on target.name = mapping.canonical_name
    where target.id is null or source.region <> target.region
      or source.country <> target.country
  ) then
    raise exception 'Dallas cleanup requires matching canonical institution and geography';
  end if;

  if exists (
    select 1 from pg_temp.dallas_merges mapping
    join public.university_aliases aliases on aliases.university_id = mapping.source_id
    join public.universities other on lower(other.name) = lower(aliases.alias)
    where other.id <> mapping.target_id and other.id <> mapping.source_id
      and not exists (
        select 1 from pg_temp.dallas_merges sibling
        where sibling.source_id = other.id and sibling.target_id = mapping.target_id
      )
  ) then
    raise exception 'Dallas alias conflicts with another canonical institution';
  end if;

  -- Never silently discard profile data attached to an unexpected duplicate.
  if exists (
    select 1 from pg_temp.dallas_merges mapping
    join public.university_external_identifiers identifiers on identifiers.university_id = mapping.source_id
  ) or exists (
    select 1 from pg_temp.dallas_merges mapping
    join public.university_classifications classifications on classifications.university_id = mapping.source_id
  ) then
    raise exception 'Dallas duplicate has profile data requiring manual review';
  end if;

  if exists (
    with desired as (
      select mapping.alias, target.id target_id
      from pg_temp.dallas_names mapping
      join public.universities target on target.name = mapping.canonical_name
      union
      select aliases.alias, mapping.target_id
      from pg_temp.dallas_merges mapping
      join public.university_aliases aliases on aliases.university_id = mapping.source_id
    )
    select 1 from desired
    join public.university_aliases existing on lower(existing.alias) = lower(desired.alias)
    where existing.university_id <> desired.target_id
      and not exists (
        select 1 from pg_temp.dallas_merges mapping
        where mapping.source_id = existing.university_id and mapping.target_id = desired.target_id
      )
  ) then
    raise exception 'Dallas alias belongs to another institution';
  end if;
end
$migration$;

insert into public.university_aliases (university_id, alias)
select target.id, mapping.alias
from pg_temp.dallas_names mapping
join public.universities target on target.name = mapping.canonical_name
union
select mapping.target_id, aliases.alias
from pg_temp.dallas_merges mapping
join public.university_aliases aliases on aliases.university_id = mapping.source_id
on conflict (university_id, alias) do nothing;

-- Job IDs, seasons, applications, import provenance, and edit history survive.
update public.jobs jobs
set university_id = mapping.target_id, university = mapping.canonical_name,
    updated_at = statement_timestamp()
from pg_temp.dallas_merges mapping
where jobs.university_id = mapping.source_id;

-- Resolve legacy unlinked records bearing these exact reviewed names as well.
update public.jobs jobs
set university_id = target.id, university = target.name,
    updated_at = statement_timestamp()
from pg_temp.dallas_names mapping
join public.universities target on target.name = mapping.canonical_name
where jobs.university_id is null and jobs.university = mapping.alias;

-- Aliases have been copied above; all other dependencies remain protected by FKs.
delete from public.universities universities
using pg_temp.dallas_merges mapping
where universities.id = mapping.source_id;

-- Carnegie-derived classification rows from the 2025 Public Data File.
-- Source: https://carnegieclassifications.acenet.edu/resource/2025-public-data-file/
-- License: CC BY-NC-SA 4.0 (https://creativecommons.org/licenses/by-nc-sa/4.0/)
set local lock_timeout = '2s';
set local statement_timeout = '30s';
set local search_path = pg_catalog, public;

create temporary table pg_temp.carnegie_2025_reviewed_input (
  canonical_name text primary key,
  unitid text not null unique check (unitid ~ '^[0-9]{6}$'),
  research_code text not null check (research_code in ('R1', 'R2', 'RCU', '-2')),
  research_label text not null,
  institutional_code text not null check (institutional_code ~ '^([1-9]|[12][0-9]|3[01])$'),
  institutional_label text not null
) on commit drop;

insert into pg_temp.carnegie_2025_reviewed_input (
  canonical_name,
  unitid,
  research_code,
  research_label,
  institutional_code,
  institutional_label
)
select
  input.canonical_name,
  input.unitid,
  input.research_code,
  input.research_label,
  input.institutional_code,
  input.institutional_label
from jsonb_to_recordset('[{"canonical_name":"University of Texas at Dallas","unitid":"228787","research_code":"R1","research_label":"Research 1: Very High Spending and Doctorate Production","institutional_code":"6","institutional_label":"Mixed Undergraduate/Graduate-Doctorate Large"}]'::jsonb) as input(
  canonical_name text,
  unitid text,
  research_code text,
  research_label text,
  institutional_code text,
  institutional_label text
);

insert into public.import_batches (source_name, source_file, metadata)
values ('carnegie_classifications', '2025-Public-Data-File.xlsx', '{"sourceUrl":"https://carnegieclassifications.acenet.edu/resource/2025-public-data-file/","workbookUrl":"https://carnegieclassifications.acenet.edu/wp-content/uploads/2025/04/2025-Public-Data-File.xlsx","publishedOn":"2025-10-10","retrievedOn":"2026-08-29","sha256":"3f0554e56128fb986773c8d40e549176e15d87671a831c332f4eb1d2fe0a7885","edition":2025,"license":"CC BY-NC-SA 4.0","licenseUrl":"https://creativecommons.org/licenses/by-nc-sa/4.0/"}'::jsonb)
on conflict (source_name, source_file) do nothing;

do $migration$
begin
  if exists (
    select 1
    from public.import_batches
    where source_name = 'carnegie_classifications'
      and source_file = '2025-Public-Data-File.xlsx'
      and metadata is distinct from '{"sourceUrl":"https://carnegieclassifications.acenet.edu/resource/2025-public-data-file/","workbookUrl":"https://carnegieclassifications.acenet.edu/wp-content/uploads/2025/04/2025-Public-Data-File.xlsx","publishedOn":"2025-10-10","retrievedOn":"2026-08-29","sha256":"3f0554e56128fb986773c8d40e549176e15d87671a831c332f4eb1d2fe0a7885","edition":2025,"license":"CC BY-NC-SA 4.0","licenseUrl":"https://creativecommons.org/licenses/by-nc-sa/4.0/"}'::jsonb
  ) then
    raise exception 'Existing Carnegie import batch metadata conflicts with the reviewed source';
  end if;

  if exists (
    select 1
    from pg_temp.carnegie_2025_reviewed_input reviewed
    join public.universities on universities.name = reviewed.canonical_name
    join public.university_external_identifiers identifiers
      on identifiers.identifier_namespace = 'ipeds_unitid'
     and (
       identifiers.university_id = universities.id
       or identifiers.identifier_value = reviewed.unitid
     )
    where identifiers.university_id is distinct from universities.id
       or identifiers.identifier_value is distinct from reviewed.unitid
  ) then
    raise exception 'Existing IPEDS UNITID conflicts with the reviewed Carnegie mapping';
  end if;

  if exists (
    select 1
    from pg_temp.carnegie_2025_reviewed_input reviewed
    join public.universities on universities.name = reviewed.canonical_name
    cross join lateral (
      values
        ('carnegie_research', reviewed.research_code, reviewed.research_label),
        ('carnegie_institutional', reviewed.institutional_code, reviewed.institutional_label)
    ) as classifications(
      classification_scheme,
      classification_code,
      classification_label
    )
    join public.university_classifications existing
      on existing.university_id = universities.id
     and existing.classification_scheme = classifications.classification_scheme
     and existing.edition_year = 2025
    join public.import_batches source_batch
      on source_batch.source_name = 'carnegie_classifications'
     and source_batch.source_file = '2025-Public-Data-File.xlsx'
    where existing.classification_code is distinct from classifications.classification_code
       or existing.classification_label is distinct from classifications.classification_label
       or existing.import_batch_id is distinct from source_batch.id
  ) then
    raise exception 'Existing 2025 Carnegie classification conflicts with the reviewed source';
  end if;
end
$migration$;

insert into public.university_external_identifiers (
  university_id,
  identifier_namespace,
  identifier_value,
  import_batch_id
)
select
  universities.id,
  'ipeds_unitid',
  reviewed.unitid,
  import_batches.id
from pg_temp.carnegie_2025_reviewed_input reviewed
join public.universities on universities.name = reviewed.canonical_name
join public.import_batches
  on import_batches.source_name = 'carnegie_classifications'
 and import_batches.source_file = '2025-Public-Data-File.xlsx'
where not exists (
  select 1
  from public.university_external_identifiers existing
  where existing.university_id = universities.id
    and existing.identifier_namespace = 'ipeds_unitid'
    and existing.identifier_value = reviewed.unitid
);

insert into public.university_classifications (
  university_id,
  classification_scheme,
  edition_year,
  classification_code,
  classification_label,
  import_batch_id
)
select
  universities.id,
  classifications.classification_scheme,
  2025,
  classifications.classification_code,
  classifications.classification_label,
  import_batches.id
from pg_temp.carnegie_2025_reviewed_input reviewed
join public.universities on universities.name = reviewed.canonical_name
cross join lateral (
  values
    ('carnegie_research', reviewed.research_code, reviewed.research_label),
    ('carnegie_institutional', reviewed.institutional_code, reviewed.institutional_label)
) as classifications(
  classification_scheme,
  classification_code,
  classification_label
)
join public.import_batches
  on import_batches.source_name = 'carnegie_classifications'
 and import_batches.source_file = '2025-Public-Data-File.xlsx'
where not exists (
  select 1
  from public.university_classifications existing
  where existing.university_id = universities.id
    and existing.classification_scheme = classifications.classification_scheme
    and existing.edition_year = 2025
    and existing.classification_code = classifications.classification_code
    and existing.classification_label = classifications.classification_label
);
