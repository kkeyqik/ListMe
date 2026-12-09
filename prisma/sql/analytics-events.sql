-- First-party analytics events (see AnalyticsEvent in prisma/schema.prisma).
-- Safe to run more than once. Run against the production database once.
CREATE TABLE IF NOT EXISTS public.analytics_events (
  id           uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  name         varchar(40)  NOT NULL,
  anon_id      varchar(40),
  session_id   varchar(40),
  user_id      uuid,
  listing_id   uuid,
  path         varchar(300),
  referrer     varchar(120),
  utm_source   varchar(100),
  utm_medium   varchar(100),
  utm_campaign varchar(100),
  device       varchar(10),
  country      varchar(2),
  region       varchar(60),
  props        jsonb,
  created_at   timestamptz(6) NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS analytics_events_created_at_idx ON public.analytics_events (created_at);
CREATE INDEX IF NOT EXISTS analytics_events_name_created_at_idx ON public.analytics_events (name, created_at);
CREATE INDEX IF NOT EXISTS analytics_events_listing_id_name_created_at_idx ON public.analytics_events (listing_id, name, created_at);

-- Same rule as every other table: no access through the public Supabase API.
-- The app reaches it through Prisma (service connection), which bypasses RLS.
ALTER TABLE public.analytics_events ENABLE ROW LEVEL SECURITY;

-- Optional retention: raw events older than 13 months can be removed with
--   DELETE FROM public.analytics_events WHERE created_at < now() - interval '13 months';
