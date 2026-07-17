set local lock_timeout = '5s';
set local statement_timeout = '30s';
set local search_path = pg_catalog, public;

create function public.assign_application_season()
returns trigger
language plpgsql
security invoker
set search_path = pg_catalog, public
as $function$
begin
  if new.job_id is not null then
    select jobs.season_id
    into new.season_id
    from public.jobs as jobs
    where jobs.id = new.job_id
    for share;
  else
    select seasons.id
    into new.season_id
    from public.seasons as seasons
    where (coalesce(new.created_at, now()) at time zone 'UTC')::date
      between seasons.starts_on and seasons.ends_on
    order by seasons.starts_on desc, seasons.slug desc
    limit 1;

    if new.season_id is null then
      select seasons.id
      into new.season_id
      from public.seasons as seasons
      where seasons.slug = (
        case
          when extract(month from coalesce(new.created_at, now()) at time zone 'UTC') < 6
            then extract(year from coalesce(new.created_at, now()) at time zone 'UTC')::integer - 1
          else extract(year from coalesce(new.created_at, now()) at time zone 'UTC')::integer
        end
      )::text
      limit 1;
    end if;
  end if;

  if new.season_id is null then
    raise exception 'Unable to assign application to a season'
      using errcode = '23502';
  end if;

  return new;
end
$function$;

create trigger applications_assign_season_before_insert
before insert on public.applications
for each row
when (new.season_id is null)
execute function public.assign_application_season();

revoke all on function public.assign_application_season() from public;
