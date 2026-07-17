set local lock_timeout = '5s';
set local statement_timeout = '30s';

alter table public.applications
  add column season_id uuid;

update public.applications as applications
set season_id = jobs.season_id
from public.jobs as jobs
where applications.job_id = jobs.id;

update public.applications as applications
set season_id = (
  select seasons.id
  from public.seasons as seasons
  where (applications.created_at at time zone 'UTC')::date
    between seasons.starts_on and seasons.ends_on
  order by seasons.starts_on desc, seasons.slug desc
  limit 1
)
where applications.job_id is null;

update public.applications as applications
set season_id = seasons.id
from public.seasons as seasons
where applications.job_id is null
  and applications.season_id is null
  and seasons.slug = (
    case
      when extract(month from applications.created_at at time zone 'UTC') < 6
        then extract(year from applications.created_at at time zone 'UTC')::integer - 1
      else extract(year from applications.created_at at time zone 'UTC')::integer
    end
  )::text;

do $migration$
begin
  if exists (
    select 1
    from public.applications
    where season_id is null
  ) then
    raise exception 'Unable to assign every application to a season';
  end if;
end
$migration$;

alter table public.jobs
  add constraint jobs_id_season_id_unique
  unique (id, season_id);

alter table public.applications
  add constraint applications_season_id_fkey
  foreign key (season_id)
  references public.seasons(id)
  on delete restrict
  not valid;

alter table public.applications
  add constraint applications_job_season_id_fkey
  foreign key (job_id, season_id)
  references public.jobs(id, season_id)
  on update cascade
  on delete set null (job_id)
  not valid;

alter table public.applications
  validate constraint applications_season_id_fkey;

alter table public.applications
  validate constraint applications_job_season_id_fkey;

alter table public.applications
  alter column season_id set not null;

create index applications_user_season_created_idx
  on public.applications (user_id, season_id, created_at desc, id desc);

create index applications_season_idx
  on public.applications (season_id);
