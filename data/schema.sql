create extension if not exists pg_trgm;

create table if not exists sources (
  id text primary key, name text not null, type text not null, url text not null, vendor text,
  kind text, trust int not null check (trust between 1 and 5),
  interval_minutes int not null check (interval_minutes between 15 and 43200), enabled boolean not null default true,
  next_run_at timestamptz not null default now(), last_run_at timestamptz, last_ok_at timestamptz,
  fail_streak int not null default 0, last_error text, inventory jsonb not null default '[]',
  lease_until timestamptz, lease_token uuid
);
create table if not exists snapshots (
  id integer generated always as identity primary key,
  url text not null, hash text not null, body text not null, created_at timestamptz not null default now(),
  unique(url, hash)
);
create table if not exists perks (
  slug text primary key, data jsonb not null, official_key text not null,
  search_text text not null, status text not null, reason text not null, version int not null,
  created_at timestamptz not null default now(), updated_at timestamptz not null default now(),
  verified_at timestamptz, verified_by text, confirms int not null default 0, reports int not null default 0,
  next_check_at timestamptz, fail_streak int not null default 0, last_failure_at timestamptz,
  stable_count int not null default 0, snapshot_id integer references snapshots(id),
  lease_until timestamptz, lease_token uuid
);
-- Automated checks and community signals can replace verified_at/verified_by.
alter table perks add column if not exists human_reviewed_at timestamptz;
create index if not exists perks_search_idx on perks using gin (search_text gin_trgm_ops);
create index if not exists perks_due_idx on perks (next_check_at);
create index if not exists perks_official_idx on perks (official_key);
create table if not exists perk_versions (
  slug text references perks(slug) not null, version int not null, data jsonb not null,
  status text not null, reason text not null, actor text not null, diff jsonb not null,
  created_at timestamptz not null default now(), primary key(slug, version)
);
create or replace function prevent_perk_version_mutation() returns trigger language plpgsql as $$
begin
  raise exception 'perk_versions is append-only';
end;
$$;
drop trigger if exists perk_versions_append_only on perk_versions;
create trigger perk_versions_append_only before update or delete on perk_versions
  for each row execute function prevent_perk_version_mutation();
create table if not exists publication_receipts (
  key text primary key, slug text not null, version int not null,
  created_at timestamptz not null default now(),
  foreign key (slug, version) references perk_versions(slug, version)
);
create table if not exists candidates (
  id uuid primary key default gen_random_uuid(), item_key text not null unique,
  source_id text references sources(id), url text not null, title text, notes text,
  state text not null default 'pending', snapshot_id integer references snapshots(id),
  extracted jsonb not null default '{}', confidence real not null default 0,
  match_slug text references perks(slug), published_slug text references perks(slug),
  decision text, created_at timestamptz not null default now(), decided_at timestamptz
);
create table if not exists checks (
  id bigint generated always as identity primary key, slug text not null references perks(slug),
  result text not null, detail text, snapshot_id integer references snapshots(id),
  created_at timestamptz not null default now()
);
create table if not exists proposals (
  id uuid primary key default gen_random_uuid(), slug text not null references perks(slug), key text not null,
  reason text not null, suggested_status text, patch jsonb not null default '{}',
  confidence real not null default 0 check (confidence between 0 and 1),
  base_version int not null, snapshot_id integer references snapshots(id), decision text,
  state text not null default 'pending', created_at timestamptz not null default now(), decided_at timestamptz,
  unique (slug, key)
);
create index if not exists proposals_pending_idx on proposals(slug) where state = 'pending';
create table if not exists signals (
  slug text not null references perks(slug), identity text not null, kind text not null, reason text,
  weight real not null, created_at timestamptz not null default now(), primary key(slug, identity)
);
create table if not exists bookmarks (
  identity text not null, slug text not null references perks(slug), claimed boolean not null default false,
  remind boolean not null default true,
  created_at timestamptz not null default now(), primary key(identity, slug)
);
alter table bookmarks add column if not exists remind boolean not null default true;
create table if not exists notices (
  id bigint generated always as identity primary key, identity text not null, slug text not null references perks(slug),
  event_key text not null, message text not null, created_at timestamptz not null default now(),
  unique(identity, slug, event_key)
);
create table if not exists subscriptions (
  id uuid primary key default gen_random_uuid(), email text not null, filters jsonb not null,
  confirmed_at timestamptz, last_sent_at timestamptz, created_at timestamptz not null default now()
);
create unique index if not exists subscriptions_recipient_idx on subscriptions (email, md5(filters::text));
create table if not exists request_limits (
  key text primary key, hits integer not null, renew_at timestamptz not null
);
create table if not exists audit_log (
  id bigint generated always as identity primary key,
  actor text not null,
  action text not null,
  object_type text not null,
  object_id text not null,
  summary jsonb not null default '{}',
  created_at timestamptz not null default now()
);
create index if not exists audit_log_created_idx on audit_log (created_at desc);
create table if not exists perk_collections (
  slug text primary key,
  title text not null,
  description text not null default '',
  items text[] not null default '{}',
  published boolean not null default false,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create table if not exists pipeline_metrics (
  id bigint generated always as identity primary key,
  source_id text references sources(id) on delete set null,
  pipeline text not null,
  stage text not null,
  outcome text not null check (outcome in ('success','failure','skipped','no_change')),
  elapsed_ms integer not null check (elapsed_ms >= 0),
  item_count integer not null default 0 check (item_count >= 0),
  created_at timestamptz not null default now()
);
create table if not exists frontend_errors (
  id bigint generated always as identity primary key,
  request_id uuid not null,
  app_version text not null check (length(app_version) between 1 and 80),
  category text not null check (category in ('Error','TypeError','ReferenceError','RangeError','SyntaxError','UnknownError')),
  fingerprint text not null check (fingerprint ~ '^[a-f0-9]{64}$'),
  created_at timestamptz not null default now()
);
create index if not exists frontend_errors_created_idx on frontend_errors (created_at desc);
create table if not exists search_outbox (
  id bigint generated always as identity primary key,
  slug text not null,
  version int not null,
  attempts int not null default 0,
  next_attempt_at timestamptz not null default now(),
  lease_until timestamptz,
  processed_at timestamptz,
  last_error text,
  created_at timestamptz not null default now(),
  unique(slug,version)
);
create index if not exists search_outbox_pending_idx on search_outbox (next_attempt_at,id) where processed_at is null;
create table if not exists github_profiles (
  identity text primary key,
  login text not null,
  account_created_at timestamptz not null,
  public_repos int not null check (public_repos >= 0),
  followers int not null check (followers >= 0),
  public_gists int not null check (public_gists >= 0),
  fetched_at timestamptz not null,
  checked_at timestamptz not null,
  last_error text
);
create table if not exists channel_subscriptions (
  id uuid primary key default gen_random_uuid(),
  identity text not null,
  provider text not null check (provider in ('discord','feishu','telegram')),
  filters jsonb not null default '{}',
  secret_ciphertext text not null,
  enabled boolean not null default true,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique(identity,provider,filters)
);
create table if not exists channel_deliveries (
  id bigint generated always as identity primary key,
  subscription_id uuid not null references channel_subscriptions(id) on delete cascade,
  slug text not null references perks(slug),
  version int not null,
  state text not null default 'pending' check (state in ('pending','sent','failed','skipped')),
  attempts int not null default 0,
  next_attempt_at timestamptz not null default now(),
  lease_until timestamptz,
  last_error text,
  created_at timestamptz not null default now(),
  sent_at timestamptz,
  unique(subscription_id,slug,version)
);
create index if not exists channel_deliveries_pending_idx on channel_deliveries(next_attempt_at,id) where state='pending';
create table if not exists perk_translations (
  slug text not null references perks(slug) on delete cascade,
  locale text not null check (locale='en'),
  title text not null,
  summary text not null,
  eligibility text,
  steps jsonb not null default '[]',
  source_hash text not null check (source_hash ~ '^[a-f0-9]{64}$'),
  state text not null check (state in ('machine','reviewed')),
  reviewed_by text,
  updated_at timestamptz not null default now(),
  primary key(slug,locale)
);
create index if not exists pipeline_metrics_created_idx on pipeline_metrics (created_at desc);
create index if not exists pipeline_metrics_source_idx on pipeline_metrics (source_id, created_at desc);
alter table pipeline_metrics drop constraint if exists pipeline_metrics_outcome_check;
alter table pipeline_metrics add constraint pipeline_metrics_outcome_check
  check (outcome in ('success','failure','skipped','no_change'));
alter table candidates add column if not exists prefill_at timestamptz;
alter table candidates add column if not exists prefill_attempts int not null default 0;
alter table candidates add column if not exists prefill_error text;
alter table candidates add column if not exists review_key text;
alter table proposals add column if not exists review_key text;
alter table proposals add column if not exists confidence real not null default 0;
create table if not exists proposal_field_reviews (
  proposal_id uuid not null references proposals(id), field text not null,
  decision text not null check (decision in ('accept','dismiss')),
  actor text not null, created_at timestamptz not null default now(),
  primary key(proposal_id,field)
);
