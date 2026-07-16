alter table users
  add column suspended_at timestamptz;

create index users_role_suspended_created_idx
  on users (role, suspended_at, created_at desc, id desc);
