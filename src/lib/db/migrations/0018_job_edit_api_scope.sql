-- Keep job correction separate from the previously consented submission-only
-- jobs:write capability. Existing credentials remain unchanged and must be
-- explicitly granted jobs:edit before they can call editing surfaces.
alter table api_tokens
  drop constraint api_tokens_scopes_cardinality_check,
  drop constraint api_tokens_scopes_allowed_check,
  add constraint api_tokens_scopes_cardinality_check
    check (cardinality(scopes) between 1 and 5),
  add constraint api_tokens_scopes_allowed_check
    check (
      scopes <@ array[
        'jobs:read',
        'jobs:write',
        'jobs:edit',
        'tracker:read',
        'tracker:write'
      ]::text[]
    );

alter table oauth_authorization_codes
  drop constraint oauth_authorization_codes_scopes_cardinality_check,
  drop constraint oauth_authorization_codes_scopes_allowed_check,
  add constraint oauth_authorization_codes_scopes_cardinality_check
    check (cardinality(scopes) between 1 and 5),
  add constraint oauth_authorization_codes_scopes_allowed_check
    check (
      scopes <@ array[
        'jobs:read',
        'jobs:write',
        'jobs:edit',
        'tracker:read',
        'tracker:write'
      ]::text[]
    );

alter table oauth_refresh_tokens
  drop constraint oauth_refresh_tokens_scopes_cardinality_check,
  drop constraint oauth_refresh_tokens_scopes_allowed_check,
  add constraint oauth_refresh_tokens_scopes_cardinality_check
    check (cardinality(scopes) between 1 and 5),
  add constraint oauth_refresh_tokens_scopes_allowed_check
    check (
      scopes <@ array[
        'jobs:read',
        'jobs:write',
        'jobs:edit',
        'tracker:read',
        'tracker:write'
      ]::text[]
    );
