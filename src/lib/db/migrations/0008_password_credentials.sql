create table password_credentials (
  user_id uuid primary key references users(id) on delete cascade,
  username text not null,
  password_hash text not null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  constraint password_credentials_username_unique unique (username),
  constraint password_credentials_username_format_check check (
    username = lower(username)
    and char_length(username) between 3 and 32
    and username ~ '^[a-z0-9][a-z0-9_.-]{1,30}[a-z0-9]$'
  ),
  constraint password_credentials_hash_length_check check (
    char_length(password_hash) between 32 and 512
  )
);

alter table password_credentials enable row level security;

revoke all privileges on table password_credentials from public;

do $$
begin
  if exists (select 1 from pg_roles where rolname = 'anon') then
    execute 'revoke all privileges on table password_credentials from anon';
  end if;

  if exists (select 1 from pg_roles where rolname = 'authenticated') then
    execute 'revoke all privileges on table password_credentials from authenticated';
  end if;
end
$$;
