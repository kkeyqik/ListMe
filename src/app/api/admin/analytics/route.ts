import { NextResponse, type NextRequest } from 'next/server';
import { Prisma } from '@prisma/client';
import { prisma } from '@/lib/prisma';
import { requireAdminModule } from '@/lib/admin-auth';

const TZ = 'Asia/Kolkata';

type Row = { label: string | null; n: bigint | number };
type DayRow = { day: string; n: bigint | number };

export interface AdminAnalyticsResponse {
  days: number;
  trackingReady: boolean;
  kpis: {
    visitors: number;
    sessions: number;
    pageViews: number;
    listingViews: number;
    searches: number;
    enquiries: number;
    newUsers: number;
    listingsPosted: number;
    saves: number;
    errors: number;
  };
  daily: { date: string; pageViews: number; visitors: number; enquiries: number; signups: number }[];
  enquiryFunnel: { step: string; sessions: number }[];
  postFunnel: { step: string; sessions: number }[];
  signInFunnel: { step: string; sessions: number }[];
  postErrors: { label: string; value: number }[];
  sources: { label: string; value: number }[];
  campaigns: { label: string; value: number }[];
  devices: { label: string; value: number }[];
  regions: { label: string; value: number }[];
  topPages: { label: string; value: number }[];
  topListings: { id: string; title: string; city: string; views: number; enquiries: number }[];
  searchCities: { label: string; value: number }[];
  searchQueries: { label: string; value: number }[];
  zeroResultSearches: { label: string; value: number }[];
  webVitals: { metric: string; p75: number; samples: number; good: number }[];
  errorsBySource: { label: string; value: number }[];
  recentErrors: { at: string; message: string; source: string; page: string }[];
}

const num = (v: bigint | number | null | undefined) => Number(v ?? 0);
const rows = (list: Row[], fallback = 'Unknown') =>
  list.map((r) => ({ label: r.label && r.label.trim() ? r.label : fallback, value: num(r.n) }));

function dayKeys(days: number): string[] {
  const fmt = new Intl.DateTimeFormat('en-CA', { timeZone: TZ, year: 'numeric', month: '2-digit', day: '2-digit' });
  const keys: string[] = [];
  for (let i = days - 1; i >= 0; i -= 1) keys.push(fmt.format(new Date(Date.now() - i * 86_400_000)));
  return keys;
}

/** Distinct sessions that fired each event, in funnel order. */
async function funnel(since: Date, steps: { step: string; where: Prisma.Sql }[]) {
  const result: { step: string; sessions: number }[] = [];
  for (const s of steps) {
    const [r] = await prisma.$queryRaw<{ n: bigint }[]>`
      SELECT count(DISTINCT session_id) AS n FROM analytics_events
      WHERE created_at >= ${since} AND session_id IS NOT NULL AND ${s.where}`;
    result.push({ step: s.step, sessions: num(r?.n) });
  }
  return result;
}

/**
 * Admin analytics overview. Product events (analytics_events) cover visitors
 * who accepted analytics; enquiries, sign-ups, listings, saves and errors come
 * from the main tables and cover everyone.
 */
export async function GET(request: NextRequest) {
  const gate = await requireAdminModule('seo');
  if (!gate.ok) return gate.response;

  const daysParam = Number(request.nextUrl.searchParams.get('days') || '30');
  const days = [7, 30, 90].includes(daysParam) ? daysParam : 30;
  const since = new Date(Date.now() - days * 86_400_000);
  const keys = dayKeys(days);

  // 1. Main tables (always available)
  const [enquiries, newUsers, listingsPosted, saves, errors, enquiryDays, signupDays, searchesLogged, searchCities, zeroResult, errorsBySource, recentErrorRows] =
    await Promise.all([
      prisma.interest.count({ where: { createdAt: { gte: since } } }),
      prisma.profile.count({ where: { createdAt: { gte: since }, role: 'USER' } }),
      prisma.listing.count({ where: { createdAt: { gte: since } } }),
      prisma.shortlist.count({ where: { createdAt: { gte: since } } }),
      prisma.userActivityLog.count({ where: { action: 'SYSTEM_ERROR', createdAt: { gte: since } } }),
      prisma.$queryRaw<DayRow[]>`
        SELECT to_char(date_trunc('day', created_at AT TIME ZONE ${TZ}), 'YYYY-MM-DD') AS day, count(*) AS n
        FROM interests WHERE created_at >= ${since} GROUP BY 1`,
      prisma.$queryRaw<DayRow[]>`
        SELECT to_char(date_trunc('day', created_at AT TIME ZONE ${TZ}), 'YYYY-MM-DD') AS day, count(*) AS n
        FROM profiles WHERE created_at >= ${since} AND role = 'USER' GROUP BY 1`,
      prisma.userActivityLog.count({ where: { action: 'SEARCH', createdAt: { gte: since } } }),
      prisma.$queryRaw<Row[]>`
        SELECT initcap(lower(trim(metadata->>'city'))) AS label, count(*) AS n
        FROM user_activity_log
        WHERE action = 'SEARCH' AND created_at >= ${since} AND coalesce(trim(metadata->>'city'), '') <> ''
        GROUP BY 1 ORDER BY 2 DESC LIMIT 10`,
      prisma.$queryRaw<Row[]>`
        SELECT concat_ws(' · ',
                 nullif(initcap(lower(trim(metadata->>'city'))), ''),
                 nullif(trim(metadata->>'locality'), ''),
                 nullif(trim(metadata->>'query'), ''),
                 nullif(metadata->>'bhk', ''),
                 nullif(metadata->>'type', '')) AS label,
               count(*) AS n
        FROM user_activity_log
        WHERE action = 'SEARCH' AND created_at >= ${since} AND metadata->>'resultCount' = '0'
        GROUP BY 1 ORDER BY 2 DESC LIMIT 10`,
      prisma.$queryRaw<Row[]>`
        SELECT coalesce(metadata->>'errorSource', 'unknown') AS label, count(*) AS n
        FROM user_activity_log WHERE action = 'SYSTEM_ERROR' AND created_at >= ${since}
        GROUP BY 1 ORDER BY 2 DESC`,
      prisma.userActivityLog.findMany({
        where: { action: 'SYSTEM_ERROR', createdAt: { gte: since } },
        orderBy: { createdAt: 'desc' },
        take: 8,
        select: { createdAt: true, metadata: true, entityId: true },
      }),
    ]);

  const recentErrors = recentErrorRows.map((r) => {
    const m = (r.metadata && typeof r.metadata === 'object' ? r.metadata : {}) as Record<string, unknown>;
    return {
      at: r.createdAt.toISOString(),
      message: String(m.errorMessage ?? 'Error').slice(0, 200),
      source: String(m.errorSource ?? 'unknown'),
      page: String(m.pageUrl ?? r.entityId ?? '').replace(/^https?:\/\/[^/]+/, '').slice(0, 120),
    };
  });

  // 2. analytics_events (may not exist yet)
  let trackingReady = true;
  let ev = {
    visitors: 0,
    sessions: 0,
    pageViews: 0,
    listingViews: 0,
    searches: 0,
    pvDays: [] as { day: string; pv: bigint; visitors: bigint }[],
    enquiryFunnel: [] as { step: string; sessions: number }[],
    postFunnel: [] as { step: string; sessions: number }[],
    signInFunnel: [] as { step: string; sessions: number }[],
    postErrors: [] as Row[],
    sources: [] as Row[],
    campaigns: [] as Row[],
    devices: [] as Row[],
    regions: [] as Row[],
    topPages: [] as Row[],
    topListings: [] as { id: string; title: string; city: string; views: bigint; enquiries: bigint }[],
    searchQueries: [] as Row[],
    webVitals: [] as { metric: string; p75: number; samples: bigint; good: bigint }[],
  };

  try {
    const [totals] = await prisma.$queryRaw<{ visitors: bigint; sessions: bigint; page_views: bigint; listing_views: bigint; searches: bigint }[]>`
      SELECT count(DISTINCT anon_id) FILTER (WHERE name = 'page_view') AS visitors,
             count(DISTINCT session_id) FILTER (WHERE name = 'page_view') AS sessions,
             count(*) FILTER (WHERE name = 'page_view') AS page_views,
             count(*) FILTER (WHERE name = 'listing_view') AS listing_views,
             count(*) FILTER (WHERE name = 'search') AS searches
      FROM analytics_events WHERE created_at >= ${since}`;

    const [pvDays, postErrors, sources, campaigns, devices, regions, topPages, topListings, searchQueries, webVitals] = await Promise.all([
      prisma.$queryRaw<{ day: string; pv: bigint; visitors: bigint }[]>`
        SELECT to_char(date_trunc('day', created_at AT TIME ZONE ${TZ}), 'YYYY-MM-DD') AS day,
               count(*) AS pv, count(DISTINCT anon_id) AS visitors
        FROM analytics_events WHERE name = 'page_view' AND created_at >= ${since} GROUP BY 1`,
      prisma.$queryRaw<Row[]>`
        SELECT concat('Step ', props->>'step', ': ', replace(props->>'reason', '_', ' ')) AS label, count(*) AS n
        FROM analytics_events WHERE name = 'post_step_error' AND created_at >= ${since}
        GROUP BY 1 ORDER BY 2 DESC LIMIT 8`,
      prisma.$queryRaw<Row[]>`
        SELECT coalesce(nullif(utm_source, ''), nullif(referrer, ''), 'Direct') AS label, count(DISTINCT session_id) AS n
        FROM analytics_events WHERE name = 'page_view' AND created_at >= ${since}
        GROUP BY 1 ORDER BY 2 DESC LIMIT 10`,
      prisma.$queryRaw<Row[]>`
        SELECT concat(utm_campaign, ' (', coalesce(utm_source, '?'), ' / ', coalesce(utm_medium, '?'), ')') AS label,
               count(DISTINCT session_id) AS n
        FROM analytics_events WHERE name = 'page_view' AND created_at >= ${since} AND coalesce(utm_campaign, '') <> ''
        GROUP BY 1 ORDER BY 2 DESC LIMIT 10`,
      prisma.$queryRaw<Row[]>`
        SELECT coalesce(device, 'unknown') AS label, count(DISTINCT session_id) AS n
        FROM analytics_events WHERE name = 'page_view' AND created_at >= ${since}
        GROUP BY 1 ORDER BY 2 DESC`,
      prisma.$queryRaw<Row[]>`
        SELECT coalesce(region, country, 'Unknown') AS label, count(DISTINCT session_id) AS n
        FROM analytics_events WHERE name = 'page_view' AND created_at >= ${since}
        GROUP BY 1 ORDER BY 2 DESC LIMIT 10`,
      prisma.$queryRaw<Row[]>`
        SELECT CASE WHEN path LIKE '/property/%' THEN '/property/[listing]'
                    WHEN path LIKE '/dashboard/listings/%' THEN '/dashboard/listings/[…]'
                    ELSE path END AS label,
               count(*) AS n
        FROM analytics_events WHERE name = 'page_view' AND created_at >= ${since}
        GROUP BY 1 ORDER BY 2 DESC LIMIT 12`,
      prisma.$queryRaw<{ id: string; title: string; city: string; views: bigint; enquiries: bigint }[]>`
        SELECT l.id::text AS id, l.title, l.city, v.views,
               (SELECT count(*) FROM interests i WHERE i.listing_id = l.id AND i.created_at >= ${since}) AS enquiries
        FROM (
          SELECT listing_id, count(*) AS views FROM analytics_events
          WHERE name = 'listing_view' AND created_at >= ${since} AND listing_id IS NOT NULL
          GROUP BY 1 ORDER BY 2 DESC LIMIT 10
        ) v JOIN listings l ON l.id = v.listing_id
        ORDER BY v.views DESC`,
      prisma.$queryRaw<Row[]>`
        SELECT lower(trim(props->>'query')) AS label, count(*) AS n
        FROM analytics_events WHERE name = 'search' AND created_at >= ${since} AND coalesce(trim(props->>'query'), '') <> ''
        GROUP BY 1 ORDER BY 2 DESC LIMIT 10`,
      prisma.$queryRaw<{ metric: string; p75: number; samples: bigint; good: bigint }[]>`
        SELECT props->>'metric' AS metric,
               percentile_cont(0.75) WITHIN GROUP (ORDER BY (props->>'value')::float8) AS p75,
               count(*) AS samples,
               count(*) FILTER (WHERE props->>'rating' = 'good') AS good
        FROM analytics_events
        WHERE name = 'web_vital' AND created_at >= ${since} AND props->>'value' ~ '^-?[0-9.]+$'
        GROUP BY 1 ORDER BY 1`,
    ]);

    const has = (n: string) => Prisma.sql`name = ${n}`;
    const enquiryFunnel = await funnel(since, [
      { step: 'Visited', where: has('page_view') },
      { step: 'Searched', where: has('search') },
      { step: 'Opened a listing', where: Prisma.sql`name = 'page_view' AND path LIKE '/property/%'` },
      { step: 'Clicked Interested', where: has('enquiry_click') },
      { step: 'Sent enquiry', where: has('enquiry_submit') },
    ]);
    const postFunnel = await funnel(since, [
      { step: '1. Type & title', where: Prisma.sql`name = 'post_step_view' AND props->>'step' = '1'` },
      { step: '2. Location', where: Prisma.sql`name = 'post_step_view' AND props->>'step' = '2'` },
      { step: '3. Specs & price', where: Prisma.sql`name = 'post_step_view' AND props->>'step' = '3'` },
      { step: '4. Amenities', where: Prisma.sql`name = 'post_step_view' AND props->>'step' = '4'` },
      { step: '5. Media', where: Prisma.sql`name = 'post_step_view' AND props->>'step' = '5'` },
      { step: 'Submitted', where: has('post_submit') },
    ]);
    const signInFunnel = await funnel(since, [
      { step: 'Opened sign-in', where: has('login_view') },
      { step: 'Code sent', where: has('login_otp_sent') },
      { step: 'Signed in', where: has('login_success') },
    ]);

    ev = {
      visitors: num(totals?.visitors),
      sessions: num(totals?.sessions),
      pageViews: num(totals?.page_views),
      listingViews: num(totals?.listing_views),
      searches: num(totals?.searches),
      pvDays,
      enquiryFunnel,
      postFunnel,
      signInFunnel,
      postErrors,
      sources,
      campaigns,
      devices,
      regions,
      topPages,
      topListings,
      searchQueries,
      webVitals,
    };
  } catch (err) {
    trackingReady = false;
    console.warn('[admin analytics] analytics_events unavailable:', err instanceof Error ? err.message : err);
  }

  const pvMap = new Map(ev.pvDays.map((r) => [r.day, r]));
  const enqMap = new Map(enquiryDays.map((r) => [r.day, num(r.n)]));
  const sigMap = new Map(signupDays.map((r) => [r.day, num(r.n)]));

  const body: AdminAnalyticsResponse = {
    days,
    trackingReady,
    kpis: {
      visitors: ev.visitors,
      sessions: ev.sessions,
      pageViews: ev.pageViews,
      listingViews: ev.listingViews,
      searches: Math.max(ev.searches, searchesLogged),
      enquiries,
      newUsers,
      listingsPosted,
      saves,
      errors,
    },
    daily: keys.map((date) => ({
      date,
      pageViews: num(pvMap.get(date)?.pv),
      visitors: num(pvMap.get(date)?.visitors),
      enquiries: enqMap.get(date) ?? 0,
      signups: sigMap.get(date) ?? 0,
    })),
    enquiryFunnel: ev.enquiryFunnel,
    postFunnel: ev.postFunnel,
    signInFunnel: ev.signInFunnel,
    postErrors: rows(ev.postErrors),
    sources: rows(ev.sources, 'Direct'),
    campaigns: rows(ev.campaigns),
    devices: rows(ev.devices),
    regions: rows(ev.regions),
    topPages: rows(ev.topPages),
    topListings: ev.topListings.map((l) => ({ id: l.id, title: l.title, city: l.city, views: num(l.views), enquiries: num(l.enquiries) })),
    searchCities: rows(searchCities),
    searchQueries: rows(ev.searchQueries),
    zeroResultSearches: rows(zeroResult, 'Any'),
    webVitals: ev.webVitals.map((w) => ({ metric: w.metric, p75: Number(w.p75), samples: num(w.samples), good: num(w.good) })),
    errorsBySource: rows(errorsBySource),
    // Error text can quote user input: only super admins (who also see the Activity Log) get it.
    recentErrors: gate.admin.isSuper ? recentErrors : [],
  };

  return NextResponse.json(body, { headers: { 'Cache-Control': 'private, no-store' } });
}
