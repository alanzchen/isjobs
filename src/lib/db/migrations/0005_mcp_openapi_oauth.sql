create table oauth_clients (
  client_id text primary key,
  client_name text not null,
  redirect_uris text[] not null,
  grant_types text[] not null default array['authorization_code', 'refresh_token'],
  token_endpoint_auth_method text not null default 'none'
    check (token_endpoint_auth_method = 'none'),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  check (char_length(client_id) between 16 and 200),
  check (char_length(client_name) between 1 and 100),
  check (cardinality(redirect_uris) between 1 and 10),
  check (grant_types <@ array['authorization_code', 'refresh_token']::text[])
);

create table api_tokens (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references users(id) on delete cascade,
  name text not null,
  token_hash text not null unique,
  token_prefix text not null,
  token_kind text not null check (token_kind in ('personal', 'oauth_access')),
  scopes text[] not null,
  oauth_client_id text references oauth_clients(client_id) on delete cascade,
  oauth_refresh_family_id uuid,
  resource text,
  expires_at timestamptz not null,
  last_used_at timestamptz,
  revoked_at timestamptz,
  created_at timestamptz not null default now(),
  check (char_length(name) between 1 and 100),
  check (char_length(token_hash) = 64),
  check (char_length(token_prefix) between 8 and 24),
  check (cardinality(scopes) between 1 and 3),
  check (scopes <@ array['jobs:write', 'tracker:read', 'tracker:write']::text[]),
  check (
    (token_kind = 'personal' and oauth_client_id is null and oauth_refresh_family_id is null and resource is null)
    or (
      token_kind = 'oauth_access'
      and oauth_client_id is not null
      and oauth_refresh_family_id is not null
      and resource is not null
    )
  )
);

create index api_tokens_user_created_idx on api_tokens (user_id, created_at desc);
create index api_tokens_active_hash_idx on api_tokens (token_hash)
  where revoked_at is null;
create index api_tokens_expiry_idx on api_tokens (expires_at)
  where revoked_at is null;
create index api_tokens_oauth_family_idx on api_tokens (oauth_refresh_family_id)
  where oauth_refresh_family_id is not null;

create table oauth_authorization_codes (
  code_hash text primary key,
  client_id text not null references oauth_clients(client_id) on delete cascade,
  user_id uuid not null references users(id) on delete cascade,
  redirect_uri text not null,
  code_challenge text not null,
  scopes text[] not null,
  resource text not null,
  expires_at timestamptz not null,
  created_at timestamptz not null default now(),
  check (char_length(code_hash) = 64),
  check (char_length(code_challenge) between 43 and 128),
  check (cardinality(scopes) between 1 and 3),
  check (scopes <@ array['jobs:write', 'tracker:read', 'tracker:write']::text[])
);

create index oauth_authorization_codes_expiry_idx on oauth_authorization_codes (expires_at);

create table oauth_refresh_tokens (
  token_hash text primary key,
  family_id uuid not null,
  client_id text not null references oauth_clients(client_id) on delete cascade,
  user_id uuid not null references users(id) on delete cascade,
  scopes text[] not null,
  resource text not null,
  expires_at timestamptz not null,
  revoked_at timestamptz,
  replaced_by_hash text,
  created_at timestamptz not null default now(),
  check (char_length(token_hash) = 64),
  check (replaced_by_hash is null or char_length(replaced_by_hash) = 64),
  check (cardinality(scopes) between 1 and 3),
  check (scopes <@ array['jobs:write', 'tracker:read', 'tracker:write']::text[])
);

create index oauth_refresh_tokens_family_idx on oauth_refresh_tokens (family_id);
create index oauth_refresh_tokens_expiry_idx on oauth_refresh_tokens (expires_at)
  where revoked_at is null;
