set local lock_timeout = '5s';
set local statement_timeout = '30s';

do $$
begin
  if exists (
    select 1
    from seasons
    where extract(year from starts_on)::integer not between 1000 and 9999
  ) then
    raise exception 'Cannot standardize season slugs: starting years must have four digits';
  end if;

  if exists (
    select 1
    from seasons
    group by extract(year from starts_on)::integer
    having count(*) > 1
  ) then
    raise exception 'Cannot standardize season slugs: multiple seasons share a starting year';
  end if;

  if exists (
    select 1
    from seasons
    where left(slug, length('__season_slug_migration__')) = '__season_slug_migration__'
  ) then
    raise exception 'Cannot standardize season slugs: reserved migration slug prefix is already in use';
  end if;
end $$;

update seasons
set slug = '__season_slug_migration__' || id::text
where slug is distinct from extract(year from starts_on)::integer::text;

update seasons
set slug = extract(year from starts_on)::integer::text
where left(slug, length('__season_slug_migration__')) = '__season_slug_migration__';

alter table seasons
  add constraint seasons_slug_format_check
  check (slug ~ '^[0-9]{4}$') not valid;

alter table seasons
  add constraint seasons_slug_start_year_check
  check (slug = extract(year from starts_on)::integer::text) not valid;

alter table seasons
  validate constraint seasons_slug_format_check;

alter table seasons
  validate constraint seasons_slug_start_year_check;
