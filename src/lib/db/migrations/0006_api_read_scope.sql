-- Add a least-privilege scope for clients that only search and read published jobs.
-- Migration execution is transactional, so the old checks cannot be absent between commits.
do $migration$
declare
  target_table text;
  scope_constraint record;
begin
  foreach target_table in array array[
    'api_tokens',
    'oauth_authorization_codes',
    'oauth_refresh_tokens'
  ]
  loop
    for scope_constraint in
      select pg_constraint.conname
      from pg_constraint
      where pg_constraint.conrelid = to_regclass(target_table)
        and pg_constraint.contype = 'c'
        and pg_get_constraintdef(pg_constraint.oid) like '%scopes%'
    loop
      execute format(
        'alter table %I drop constraint %I',
        target_table,
        scope_constraint.conname
      );
    end loop;
  end loop;
end
$migration$;

-- All bearer tokens could search published jobs before jobs:read became an
-- explicit permission. Preserve that existing authority across PATs, active
-- OAuth access tokens, in-flight codes, and refresh-token rotation.
update api_tokens
set scopes = array_append(scopes, 'jobs:read')
where not (scopes @> array['jobs:read']::text[]);

update oauth_authorization_codes
set scopes = array_append(scopes, 'jobs:read')
where not (scopes @> array['jobs:read']::text[]);

update oauth_refresh_tokens
set scopes = array_append(scopes, 'jobs:read')
where not (scopes @> array['jobs:read']::text[]);

alter table api_tokens
  add constraint api_tokens_scopes_cardinality_check
    check (cardinality(scopes) between 1 and 4),
  add constraint api_tokens_scopes_allowed_check
    check (
      scopes <@ array['jobs:read', 'jobs:write', 'tracker:read', 'tracker:write']::text[]
    );

alter table oauth_authorization_codes
  add constraint oauth_authorization_codes_scopes_cardinality_check
    check (cardinality(scopes) between 1 and 4),
  add constraint oauth_authorization_codes_scopes_allowed_check
    check (
      scopes <@ array['jobs:read', 'jobs:write', 'tracker:read', 'tracker:write']::text[]
    );

alter table oauth_refresh_tokens
  add constraint oauth_refresh_tokens_scopes_cardinality_check
    check (cardinality(scopes) between 1 and 4),
  add constraint oauth_refresh_tokens_scopes_allowed_check
    check (
      scopes <@ array['jobs:read', 'jobs:write', 'tracker:read', 'tracker:write']::text[]
    );
