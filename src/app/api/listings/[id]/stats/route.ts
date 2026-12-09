import { NextResponse, type NextRequest } from 'next/server';
import { prisma } from '@/lib/prisma';
import { getAuthenticatedUserId } from '@/lib/server-auth';
import { hasVerifiedMfaCookie } from '@/lib/admin-mfa';
import { isAdminRole } from '@/lib/admin-permissions';
import { asUuid } from '@/lib/analytics/server';

const TZ = 'Asia/Kolkata';

export interface ListingStatsResponse {
  days: number;
  trackingReady: boolean;
  totals: {
    viewsAllTime: number;
    views: number;
    enquiries: number;
    enquiriesAllTime: number;
    saves: number;
    savesInRange: number;
    conversionRate: number | null;
  };
  daily: { date: string; views: number; enquiries: number }[];
  sources: { label: string; views: number }[];
  devices: { label: string; views: number }[];
}

/** Per-listing performance for its owner (and admins): views, enquiries, saves, sources. */
export async function GET(request: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  const { id: rawId } = await params;
  const id = asUuid(rawId);
  if (!id) return NextResponse.json({ message: 'Listing not found' }, { status: 404 });

  const userId = await getAuthenticatedUserId();
  if (!userId) return NextResponse.json({ message: 'Unauthorized' }, { status: 401 });

  const listing = await prisma.listing.findUnique({ where: { id }, select: { ownerId: true, viewCount: true } });
  if (!listing) return NextResponse.json({ message: 'Listing not found' }, { status: 404 });

  if (listing.ownerId !== userId) {
    const viewer = await prisma.profile.findUnique({ where: { id: userId }, select: { role: true } });
    if (!isAdminRole(viewer?.role) || !(await hasVerifiedMfaCookie(userId))) {
      return NextResponse.json({ message: 'Listing not found' }, { status: 404 });
    }
  }

  const daysParam = Number(request.nextUrl.searchParams.get('days') || '30');
  const days = [7, 30, 90].includes(daysParam) ? daysParam : 30;
  const since = new Date(Date.now() - days * 86_400_000);

  const [enquiriesAllTime, saves, enquiryRows, savesInRange] = await Promise.all([
    prisma.interest.count({ where: { listingId: id } }),
    prisma.shortlist.count({ where: { listingId: id } }),
    prisma.$queryRaw<{ day: string; n: bigint }[]>`
      SELECT to_char(date_trunc('day', created_at AT TIME ZONE ${TZ}), 'YYYY-MM-DD') AS day, count(*) AS n
      FROM interests WHERE listing_id = ${id}::uuid AND created_at >= ${since}
      GROUP BY 1`,
    prisma.shortlist.count({ where: { listingId: id, createdAt: { gte: since } } }),
  ]);

  let trackingReady = true;
  let viewRows: { day: string; n: bigint }[] = [];
  let sourceRows: { label: string; n: bigint }[] = [];
  let deviceRows: { label: string; n: bigint }[] = [];
  try {
    [viewRows, sourceRows, deviceRows] = await Promise.all([
      prisma.$queryRaw<{ day: string; n: bigint }[]>`
        SELECT to_char(date_trunc('day', created_at AT TIME ZONE ${TZ}), 'YYYY-MM-DD') AS day, count(*) AS n
        FROM analytics_events WHERE listing_id = ${id}::uuid AND name = 'listing_view' AND created_at >= ${since}
        GROUP BY 1`,
      prisma.$queryRaw<{ label: string; n: bigint }[]>`
        SELECT COALESCE(NULLIF(utm_source, ''), NULLIF(referrer, ''), 'Direct / ListMe') AS label, count(*) AS n
        FROM analytics_events WHERE listing_id = ${id}::uuid AND name = 'listing_view' AND created_at >= ${since}
        GROUP BY 1 ORDER BY 2 DESC LIMIT 6`,
      prisma.$queryRaw<{ label: string; n: bigint }[]>`
        SELECT COALESCE(device, 'unknown') AS label, count(*) AS n
        FROM analytics_events WHERE listing_id = ${id}::uuid AND name = 'listing_view' AND created_at >= ${since}
        GROUP BY 1 ORDER BY 2 DESC`,
    ]);
  } catch {
    // analytics_events not created yet (prisma/sql/analytics-events.sql)
    trackingReady = false;
  }

  const viewsByDay = new Map(viewRows.map((r) => [r.day, Number(r.n)]));
  const enquiriesByDay = new Map(enquiryRows.map((r) => [r.day, Number(r.n)]));
  const daily: ListingStatsResponse['daily'] = [];
  const fmt = new Intl.DateTimeFormat('en-CA', { timeZone: TZ, year: 'numeric', month: '2-digit', day: '2-digit' });
  for (let i = days - 1; i >= 0; i -= 1) {
    const date = fmt.format(new Date(Date.now() - i * 86_400_000));
    daily.push({ date, views: viewsByDay.get(date) ?? 0, enquiries: enquiriesByDay.get(date) ?? 0 });
  }

  const views = daily.reduce((sum, d) => sum + d.views, 0);
  const enquiries = daily.reduce((sum, d) => sum + d.enquiries, 0);

  const body: ListingStatsResponse = {
    days,
    trackingReady,
    totals: {
      viewsAllTime: listing.viewCount,
      views,
      enquiries,
      enquiriesAllTime,
      saves,
      savesInRange,
      conversionRate: views > 0 ? Math.round((enquiries / views) * 1000) / 10 : null,
    },
    daily,
    sources: sourceRows.map((r) => ({ label: r.label, views: Number(r.n) })),
    devices: deviceRows.map((r) => ({ label: r.label, views: Number(r.n) })),
  };
  return NextResponse.json(body, { headers: { 'Cache-Control': 'private, no-store' } });
}
