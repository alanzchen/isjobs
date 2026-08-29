set local lock_timeout = '2s';
set local statement_timeout = '30s';
set local search_path = pg_catalog, public;

create table public.university_external_identifiers (
  id uuid primary key default gen_random_uuid(),
  university_id uuid not null
    references public.universities(id) on delete cascade,
  identifier_namespace text not null,
  identifier_value text not null,
  import_batch_id uuid not null
    references public.import_batches(id) on delete restrict,
  created_at timestamptz not null default statement_timestamp(),
  updated_at timestamptz not null default statement_timestamp(),

  constraint university_external_identifiers_namespace_check
    check (
      identifier_namespace = btrim(identifier_namespace)
      and identifier_namespace = lower(identifier_namespace)
      and identifier_namespace ~ '^[a-z][a-z0-9_]{0,63}$'
    ),
  constraint university_external_identifiers_value_check
    check (
      identifier_value = btrim(identifier_value)
      and char_length(identifier_value) between 1 and 200
    ),
  constraint university_external_identifiers_ipeds_unitid_check
    check (
      identifier_namespace <> 'ipeds_unitid'
      or identifier_value ~ '^[0-9]{6}$'
    ),
  constraint university_external_identifiers_timestamp_order_check
    check (updated_at >= created_at),
  constraint university_external_identifiers_university_namespace_unique
    unique (university_id, identifier_namespace),
  constraint university_external_identifiers_namespace_value_unique
    unique (identifier_namespace, identifier_value)
);

create index university_external_identifiers_import_batch_idx
  on public.university_external_identifiers (import_batch_id);

create table public.university_classifications (
  id uuid primary key default gen_random_uuid(),
  university_id uuid not null
    references public.universities(id) on delete cascade,
  classification_scheme text not null,
  edition_year integer not null,
  classification_code text not null,
  classification_label text not null,
  import_batch_id uuid not null
    references public.import_batches(id) on delete restrict,
  created_at timestamptz not null default statement_timestamp(),
  updated_at timestamptz not null default statement_timestamp(),

  constraint university_classifications_scheme_check
    check (
      classification_scheme in (
        'carnegie_research',
        'carnegie_institutional'
      )
    ),
  constraint university_classifications_edition_year_check
    check (edition_year between 1900 and 9999),
  constraint university_classifications_code_check
    check (
      classification_code = btrim(classification_code)
      and char_length(classification_code) between 1 and 80
    ),
  constraint university_classifications_label_check
    check (
      classification_label = btrim(classification_label)
      and char_length(classification_label) between 1 and 240
    ),
  constraint university_classifications_timestamp_order_check
    check (updated_at >= created_at),
  constraint university_classifications_university_scheme_edition_unique
    unique (university_id, classification_scheme, edition_year)
);

create index university_classifications_scheme_edition_code_idx
  on public.university_classifications (
    classification_scheme,
    edition_year desc,
    classification_code,
    university_id
  );

create index university_classifications_import_batch_idx
  on public.university_classifications (import_batch_id);

create index jobs_published_university_history_idx
  on public.jobs (
    university_id,
    posted_on desc nulls last,
    created_at desc,
    id desc
  ) include (season_id, updated_at)
  where status = 'published' and university_id is not null;

alter table public.university_external_identifiers enable row level security;

create policy deny_data_api_access on public.university_external_identifiers
  as permissive for all to public
  using (false) with check (false);

alter table public.university_classifications enable row level security;

create policy deny_data_api_access on public.university_classifications
  as permissive for all to public
  using (false) with check (false);

revoke all privileges on table public.university_external_identifiers from public;
revoke all privileges on table public.university_classifications from public;

do $migration$
declare
  target_role text;
  target_table text;
begin
  foreach target_role in array array['anon', 'authenticated', 'service_role'] loop
    if exists (select 1 from pg_roles where rolname = target_role) then
      foreach target_table in array array[
        'university_external_identifiers',
        'university_classifications'
      ] loop
        execute format(
          'revoke all privileges on table public.%I from %I',
          target_table,
          target_role
        );
      end loop;
    end if;
  end loop;
end
$migration$;
