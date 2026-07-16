set local lock_timeout = '5s';
set local statement_timeout = '30s';

-- These indexes match the default direction for each newly sortable date.
-- Leading with season_id keeps the primary public season pages efficient.
create index jobs_published_season_posted_order_idx
  on jobs (season_id, posted_on desc nulls last, created_at desc, id asc)
  where status = 'published';
create index jobs_published_season_created_order_idx
  on jobs (season_id, created_at desc, id desc)
  where status = 'published';
