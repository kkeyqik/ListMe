-- Launch features (account types + RERA, listing reports, duplicate/photo checks,
-- web push). Additive only: new enums, nullable/defaulted columns and new tables.
-- Safe to re-run. Run BEFORE deploying the code that uses these columns.

do $$ begin
  create type "AccountType" as enum ('OWNER', 'AGENT', 'BUILDER');
exception when duplicate_object then null; end $$;

do $$ begin
  create type "ReraStatus" as enum ('NOT_REQUIRED', 'PENDING', 'VERIFIED', 'REJECTED');
exception when duplicate_object then null; end $$;

do $$ begin
  create type "ReportStatus" as enum ('OPEN', 'RESOLVED', 'DISMISSED');
exception when duplicate_object then null; end $$;

alter table public.profiles
  add column if not exists account_type     "AccountType" not null default 'OWNER',
  add column if not exists company_name     text,
  add column if not exists rera_number      text,
  add column if not exists rera_state       text,
  add column if not exists rera_status      "ReraStatus"  not null default 'NOT_REQUIRED',
  add column if not exists rera_note        text,
  add column if not exists rera_reviewed_at timestamp(3);

alter table public.listings
  add column if not exists quality_flags text[] default array[]::text[];

alter table public.listing_images
  add column if not exists content_hash text;
create index if not exists listing_images_content_hash_idx on public.listing_images (content_hash);

create table if not exists public.listing_reports (
  id             uuid primary key default gen_random_uuid(),
  listing_id     uuid not null references public.listings(id) on delete cascade on update cascade,
  reporter_id    uuid references public.profiles(id) on delete set null on update cascade,
  reason         text not null,
  details        text,
  status         "ReportStatus" not null default 'OPEN',
  resolved_by_id uuid,
  resolved_note  text,
  resolved_at    timestamp(3),
  created_at     timestamp(3) not null default current_timestamp
);
create index if not exists listing_reports_listing_id_idx on public.listing_reports (listing_id);
create index if not exists listing_reports_status_created_at_idx on public.listing_reports (status, created_at);

create table if not exists public.push_subscriptions (
  id           uuid primary key default gen_random_uuid(),
  user_id      uuid not null references public.profiles(id) on delete cascade on update cascade,
  endpoint     text not null unique,
  p256dh       text not null,
  auth         text not null,
  user_agent   text,
  created_at   timestamp(3) not null default current_timestamp,
  last_used_at timestamp(3)
);
create index if not exists push_subscriptions_user_id_idx on public.push_subscriptions (user_id);

create table if not exists public.app_secrets (
  key        text primary key,
  value      text not null,
  created_at timestamp(3) not null default current_timestamp
);

-- Same rule as every other table: no access through Supabase's public API.
alter table public.listing_reports    enable row level security;
alter table public.push_subscriptions enable row level security;
alter table public.app_secrets        enable row level security;
