drop index if exists jobs_canonical_url_idx;
create index if not exists jobs_season_canonical_url_idx
  on jobs (season_id, canonical_url);
create unique index if not exists jobs_source_legacy_record_idx
  on jobs (source, legacy_record_id)
  where legacy_record_id <> '';
create unique index if not exists import_batches_source_file_idx
  on import_batches (source_name, source_file);
