set local lock_timeout = '2s';
set local statement_timeout = '30s';
set local search_path = pg_catalog, public;

do $migration$
declare
  target_tables constant text[] := array[
    'api_tokens',
    'application_events',
    'applications',
    'audit_log',
    'auth_rate_limits',
    'import_batches',
    'job_imports',
    'job_reports',
    'jobs',
    'oauth_authorization_codes',
    'oauth_clients',
    'oauth_refresh_tokens',
    'passkey_credentials',
    'password_credentials',
    'saved_job_filters',
    'schema_migrations',
    'season_maintainers',
    'season_moderators',
    'seasons',
    'sessions',
    'universities',
    'university_aliases',
    'users',
    'webauthn_challenges'
  ];
  actual_tables text[];
  target_table text;
  target_role text;
  table_owner oid;
  force_rls boolean;
  migration_role_bypasses_rls boolean;
begin
  select array_agg(c.relname order by c.relname)
  into actual_tables
  from pg_class c
  join pg_namespace n on n.oid = c.relnamespace
  where n.nspname = 'public'
    and c.relkind in ('r', 'p');

  if cardinality(actual_tables) <> cardinality(target_tables)
     or not actual_tables @> target_tables
     or not target_tables @> actual_tables then
    raise exception 'Unexpected public table set; refusing RLS migration';
  end if;

  select rolsuper or rolbypassrls
  into strict migration_role_bypasses_rls
  from pg_roles
  where rolname = current_user;

  foreach target_table in array target_tables loop
    select c.relowner, c.relforcerowsecurity
    into strict table_owner, force_rls
    from pg_class c
    join pg_namespace n on n.oid = c.relnamespace
    where n.nspname = 'public'
      and c.relname = target_table
      and c.relkind in ('r', 'p');

    if force_rls then
      raise exception 'Unexpected FORCE RLS on public.%', target_table;
    end if;

    if not migration_role_bypasses_rls
       and not pg_has_role(current_user, table_owner, 'USAGE') then
      raise exception 'Migration role cannot bypass RLS for public.%', target_table;
    end if;

    if exists (
      select 1
      from pg_policy
      where polrelid = to_regclass(format('public.%I', target_table))
    ) then
      raise exception 'Unexpected existing RLS policy on public.%', target_table;
    end if;
  end loop;

  foreach target_table in array target_tables loop
    execute format(
      'alter table public.%I enable row level security',
      target_table
    );

    -- This false policy is deliberately permissive. It denies raw Data API
    -- access today, while a future reviewed permissive policy can safely add
    -- a narrow access path without first removing a restrictive blocker.
    execute format(
      'create policy deny_data_api_access on public.%I
         as permissive for all to public
         using (false) with check (false)',
      target_table
    );

    execute format(
      'revoke all privileges on table public.%I from public',
      target_table
    );

    foreach target_role in array array['anon', 'authenticated', 'service_role'] loop
      if exists (select 1 from pg_roles where rolname = target_role) then
        execute format(
          'revoke all privileges on table public.%I from %I',
          target_table,
          target_role
        );
      end if;
    end loop;
  end loop;

  revoke all privileges on all sequences in schema public from public;

  alter default privileges in schema public
    revoke all privileges on tables from public;
  alter default privileges in schema public
    revoke all privileges on sequences from public;
  alter default privileges in schema public
    revoke execute on functions from public;

  foreach target_role in array array['anon', 'authenticated', 'service_role'] loop
    if exists (select 1 from pg_roles where rolname = target_role) then
      execute format(
        'revoke all privileges on all sequences in schema public from %I',
        target_role
      );
      execute format(
        'alter default privileges in schema public
           revoke all privileges on tables from %I',
        target_role
      );
      execute format(
        'alter default privileges in schema public
           revoke all privileges on sequences from %I',
        target_role
      );
      execute format(
        'alter default privileges in schema public
           revoke execute on functions from %I',
        target_role
      );
    end if;
  end loop;
end
$migration$;
