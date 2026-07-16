set local lock_timeout = '2s';
set local statement_timeout = '30s';
set local search_path = pg_catalog, public;

alter table public.users
  add column auth_generation bigint not null default 0,
  add constraint users_auth_generation_check check (auth_generation >= 0);

alter table public.sessions
  add column auth_generation bigint not null default 0,
  add constraint sessions_auth_generation_check check (auth_generation >= 0);

alter table public.webauthn_challenges
  drop constraint webauthn_challenges_check,
  add column pending_auth_generation bigint,
  add constraint webauthn_challenges_pending_auth_generation_check check (
    pending_auth_generation is null or pending_auth_generation >= 0
  ),
  add constraint webauthn_challenges_state_check check (
    (
      ceremony = 'registration'
      and pending_user_id is not null
      and pending_name is not null
    )
    or (
      ceremony = 'authentication'
      and pending_name is null
      and pending_auth_generation is null
    )
  );

alter table public.passkey_credentials
  drop constraint if exists passkey_credentials_user_id_key,
  add column display_name text not null default 'Passkey',
  add column last_used_at timestamptz,
  add constraint passkey_credentials_display_name_check check (
    display_name = btrim(display_name)
    and char_length(display_name) between 1 and 80
  );

update public.passkey_credentials
set last_used_at = updated_at
where updated_at > created_at;

create index passkey_credentials_user_id_idx
  on public.passkey_credentials (user_id);
