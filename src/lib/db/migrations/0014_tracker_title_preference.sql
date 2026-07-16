set local lock_timeout = '5s';
set local statement_timeout = '30s';

alter table users
  add column tracker_title_preference text not null default 'job';

alter table users
  add constraint users_tracker_title_preference_check
  check (tracker_title_preference in ('job', 'university')) not valid;

alter table users
  validate constraint users_tracker_title_preference_check;
