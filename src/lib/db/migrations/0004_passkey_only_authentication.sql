delete from users;

alter table users
  drop column email,
  drop column password_hash;

create table passkey_credentials (
  credential_id text primary key,
  user_id uuid not null unique references users(id) on delete cascade,
  public_key bytea not null,
  counter bigint not null default 0 check (counter >= 0),
  transports text[] not null default '{}',
  device_type text not null check (device_type in ('singleDevice', 'multiDevice')),
  backed_up boolean not null default false,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create table webauthn_challenges (
  token_hash text primary key,
  challenge text not null,
  ceremony text not null check (ceremony in ('registration', 'authentication')),
  pending_user_id uuid,
  pending_name text,
  return_to text not null,
  expires_at timestamptz not null,
  created_at timestamptz not null default now(),
  check (
    (ceremony = 'registration' and pending_user_id is not null and pending_name is not null)
    or (ceremony = 'authentication' and pending_user_id is null and pending_name is null)
  )
);

create index webauthn_challenges_expires_idx on webauthn_challenges (expires_at);
