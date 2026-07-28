set local lock_timeout = '2s';
set local statement_timeout = '30s';
set local search_path = pg_catalog, public;

create table public.job_edit_suggestions (
  id uuid primary key default gen_random_uuid(),
  job_id uuid not null references public.jobs(id) on delete cascade,

  status text not null default 'pending'
    check (
      status in (
        'pending',
        'accepted',
        'partially_accepted',
        'declined',
        'superseded'
      )
    ),

  proposed_changes jsonb not null,
  base_values jsonb not null,
  derived_fields text[] not null default '{}',
  applied_changes jsonb not null default '{}',
  declined_fields text[] not null default '{}',

  rationale text not null,
  evidence jsonb not null,
  confidence numeric(4, 3),

  base_job_updated_at timestamptz not null,
  base_university_id uuid,
  base_season_id uuid,
  proposed_university_id uuid,
  proposed_season_id uuid,
  content_hash text not null,
  request_hash text not null,
  external_id text,

  submitted_by_user_id uuid references public.users(id) on delete set null,
  submitted_by_token_id uuid references public.api_tokens(id) on delete set null,
  source_kind text not null
    check (source_kind in ('personal_token', 'oauth_access')),
  source_label text not null,
  source_oauth_client_id text,

  review_reason text
    check (
      review_reason is null
      or review_reason in (
        'incorrect',
        'insufficient_evidence',
        'duplicate',
        'outdated',
        'other'
      )
    ),
  review_note text not null default '',
  reviewed_by uuid references public.users(id) on delete set null,
  reviewed_at timestamptz,
  resolved_at timestamptz,

  submitted_at timestamptz not null default statement_timestamp(),
  updated_at timestamptz not null default statement_timestamp(),

  constraint job_edit_suggestions_proposed_object_check
    check (
      jsonb_typeof(proposed_changes) = 'object'
      and proposed_changes <> '{}'::jsonb
      and (
        proposed_changes - array[
          'positionName',
          'university',
          'schoolDepartment',
          'url',
          'applicationUrl',
          'type',
          'tenureTrack',
          'deadline',
          'deadlineIsPriority',
          'postedOn',
          'region',
          'seasonSlug'
        ]::text[]
      ) = '{}'::jsonb
    ),
  constraint job_edit_suggestions_base_object_check
    check (
      jsonb_typeof(base_values) = 'object'
      and base_values <> '{}'::jsonb
      and (
        base_values - array[
          'positionName',
          'university',
          'schoolDepartment',
          'url',
          'applicationUrl',
          'type',
          'tenureTrack',
          'deadline',
          'deadlineIsPriority',
          'postedOn',
          'region',
          'seasonSlug'
        ]::text[]
      ) = '{}'::jsonb
    ),
  constraint job_edit_suggestions_applied_object_check
    check (
      jsonb_typeof(applied_changes) = 'object'
      and (
        applied_changes - array[
          'positionName',
          'university',
          'schoolDepartment',
          'url',
          'applicationUrl',
          'type',
          'tenureTrack',
          'deadline',
          'deadlineIsPriority',
          'postedOn',
          'region',
          'seasonSlug'
        ]::text[]
      ) = '{}'::jsonb
    ),
  constraint job_edit_suggestions_derived_fields_check
    check (
      derived_fields <@ array[
        'positionName',
        'university',
        'schoolDepartment',
        'url',
        'applicationUrl',
        'type',
        'tenureTrack',
        'deadline',
        'deadlineIsPriority',
        'postedOn',
        'region',
        'seasonSlug'
      ]::text[]
      and cardinality(derived_fields) <= 12
    ),
  constraint job_edit_suggestions_declined_fields_check
    check (
      declined_fields <@ array[
        'positionName',
        'university',
        'schoolDepartment',
        'url',
        'applicationUrl',
        'type',
        'tenureTrack',
        'deadline',
        'deadlineIsPriority',
        'postedOn',
        'region',
        'seasonSlug'
      ]::text[]
      and cardinality(declined_fields) <= 12
    ),
  constraint job_edit_suggestions_evidence_array_check
    check (
      jsonb_typeof(evidence) = 'array'
      and jsonb_array_length(evidence) between 1 and 5
    ),
  constraint job_edit_suggestions_confidence_check
    check (confidence is null or confidence between 0 and 1),
  constraint job_edit_suggestions_content_hash_check
    check (content_hash ~ '^[0-9a-f]{64}$'),
  constraint job_edit_suggestions_request_hash_check
    check (request_hash ~ '^[0-9a-f]{64}$'),
  constraint job_edit_suggestions_external_id_check
    check (
      external_id is null
      or (
        external_id = btrim(external_id)
        and char_length(external_id) between 1 and 200
      )
    ),
  constraint job_edit_suggestions_source_label_check
    check (
      source_label = btrim(source_label)
      and char_length(source_label) between 1 and 160
    ),
  constraint job_edit_suggestions_source_identity_check
    check (
      (
        source_kind = 'personal_token'
        and source_oauth_client_id is null
      )
      or (
        source_kind = 'oauth_access'
        and source_oauth_client_id is not null
        and char_length(source_oauth_client_id) between 16 and 200
      )
    ),
  constraint job_edit_suggestions_normalization_context_check
    check (
      (
        proposed_changes ? 'university'
        or proposed_university_id is null
      )
      and (
        (proposed_changes ? 'seasonSlug')
        or proposed_season_id is null
      )
      and (
        not (proposed_changes ? 'seasonSlug')
        or proposed_season_id is not null
      )
    ),
  constraint job_edit_suggestions_rationale_check
    check (
      rationale = btrim(rationale)
      and char_length(rationale) between 1 and 2000
    ),
  constraint job_edit_suggestions_review_note_check
    check (char_length(review_note) <= 1000),
  constraint job_edit_suggestions_timestamp_order_check
    check (
      updated_at >= submitted_at
      and (reviewed_at is null or reviewed_at >= submitted_at)
      and (resolved_at is null or resolved_at >= submitted_at)
    ),
  constraint job_edit_suggestions_resolution_check
    check (
      (
        status = 'pending'
        and applied_changes = '{}'::jsonb
        and cardinality(declined_fields) = 0
        and review_reason is null
        and review_note = ''
        and reviewed_by is null
        and reviewed_at is null
        and resolved_at is null
      )
      or (
        status = 'accepted'
        and applied_changes <> '{}'::jsonb
        and cardinality(declined_fields) = 0
        and review_reason is null
        and reviewed_at is not null
        and resolved_at is not null
      )
      or (
        status = 'partially_accepted'
        and applied_changes <> '{}'::jsonb
        and cardinality(declined_fields) > 0
        and review_reason is null
        and reviewed_at is not null
        and resolved_at is not null
      )
      or (
        status = 'declined'
        and applied_changes = '{}'::jsonb
        and cardinality(declined_fields) > 0
        and review_reason is not null
        and reviewed_at is not null
        and resolved_at is not null
      )
      or (
        status = 'superseded'
        and applied_changes = '{}'::jsonb
        and cardinality(declined_fields) = 0
        and review_reason is null
        and resolved_at is not null
      )
    )
);

create index job_edit_suggestions_job_status_submitted_idx
  on public.job_edit_suggestions (job_id, status, submitted_at, id);

create index job_edit_suggestions_pending_submitted_idx
  on public.job_edit_suggestions (submitted_at, id)
  where status = 'pending';

create index job_edit_suggestions_token_submitted_idx
  on public.job_edit_suggestions (submitted_by_token_id, submitted_at desc, id)
  where submitted_by_token_id is not null;

create index job_edit_suggestions_token_pending_idx
  on public.job_edit_suggestions (submitted_by_token_id, submitted_at, id)
  where submitted_by_token_id is not null and status = 'pending';

create index job_edit_suggestions_submitter_submitted_idx
  on public.job_edit_suggestions
    (submitted_by_user_id, submitted_at desc, id);

create unique index job_edit_suggestions_token_external_id_idx
  on public.job_edit_suggestions (submitted_by_token_id, external_id)
  where submitted_by_token_id is not null and external_id is not null;

create unique index job_edit_suggestions_token_pending_content_idx
  on public.job_edit_suggestions
    (submitted_by_token_id, job_id, content_hash)
  where submitted_by_token_id is not null and status = 'pending';

alter table public.job_edit_suggestions enable row level security;

create policy deny_data_api_access on public.job_edit_suggestions
  as permissive for all to public
  using (false) with check (false);

revoke all privileges on table public.job_edit_suggestions from public;

do $migration$
declare
  target_role text;
begin
  foreach target_role in array array['anon', 'authenticated', 'service_role'] loop
    if exists (select 1 from pg_roles where rolname = target_role) then
      execute format(
        'revoke all privileges on table public.job_edit_suggestions from %I',
        target_role
      );
    end if;
  end loop;
end
$migration$;

alter table public.api_tokens
  drop constraint api_tokens_scopes_cardinality_check,
  drop constraint api_tokens_scopes_allowed_check,
  add constraint api_tokens_scopes_cardinality_check
    check (cardinality(scopes) between 1 and 6),
  add constraint api_tokens_scopes_allowed_check
    check (
      scopes <@ array[
        'jobs:read',
        'jobs:write',
        'jobs:suggest',
        'jobs:edit',
        'tracker:read',
        'tracker:write'
      ]::text[]
    );

alter table public.oauth_authorization_codes
  drop constraint oauth_authorization_codes_scopes_cardinality_check,
  drop constraint oauth_authorization_codes_scopes_allowed_check,
  add constraint oauth_authorization_codes_scopes_cardinality_check
    check (cardinality(scopes) between 1 and 6),
  add constraint oauth_authorization_codes_scopes_allowed_check
    check (
      scopes <@ array[
        'jobs:read',
        'jobs:write',
        'jobs:suggest',
        'jobs:edit',
        'tracker:read',
        'tracker:write'
      ]::text[]
    );

alter table public.oauth_refresh_tokens
  drop constraint oauth_refresh_tokens_scopes_cardinality_check,
  drop constraint oauth_refresh_tokens_scopes_allowed_check,
  add constraint oauth_refresh_tokens_scopes_cardinality_check
    check (cardinality(scopes) between 1 and 6),
  add constraint oauth_refresh_tokens_scopes_allowed_check
    check (
      scopes <@ array[
        'jobs:read',
        'jobs:write',
        'jobs:suggest',
        'jobs:edit',
        'tracker:read',
        'tracker:write'
      ]::text[]
    );
