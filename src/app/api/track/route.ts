import { after, NextResponse, type NextRequest } from 'next/server';
import type { Prisma } from '@prisma/client';
import { isAnalyticsEvent } from '@/lib/analytics/events';
import { asUuid, cleanProps, clipText, insertEvents, requestContext } from '@/lib/analytics/server';
import { getAuthenticatedUserId } from '@/lib/server-auth';
import { rateLimit } from '@/lib/rate-limiter';
import { getClientIp, isLikelyBot } from '@/lib/request-ip';

const MAX_EVENTS = 20;
const MAX_BODY_BYTES = 32 * 1024;
const ID_RE = /^[a-z0-9]{8,40}$/i;

/**
 * First-party analytics intake (see src/lib/analytics/client.ts).
 * Unauthenticated by design: sizes, names and rates are capped, bots are
 * dropped, and nothing identifying (IP, user agent) is stored.
 */
export async function POST(request: NextRequest) {
  if (isLikelyBot(request)) return new NextResponse(null, { status: 204 });

  const ip = getClientIp(request);
  if (!rateLimit(`track:${ip}`, 120, 60 * 1000).allowed) {
    return new NextResponse(null, { status: 429 });
  }

  const text = await request.text().catch(() => '');
  if (!text || text.length > MAX_BODY_BYTES) return new NextResponse(null, { status: 400 });

  let body: unknown;
  try {
    body = JSON.parse(text);
  } catch {
    return new NextResponse(null, { status: 400 });
  }
  if (!body || typeof body !== 'object') return new NextResponse(null, { status: 400 });

  const b = body as {
    anonId?: unknown;
    sessionId?: unknown;
    referrer?: unknown;
    utm?: { source?: unknown; medium?: unknown; campaign?: unknown };
    events?: unknown;
  };
  if (!Array.isArray(b.events)) return new NextResponse(null, { status: 400 });

  const anonId = typeof b.anonId === 'string' && ID_RE.test(b.anonId) ? b.anonId : undefined;
  const sessionId = typeof b.sessionId === 'string' && ID_RE.test(b.sessionId) ? b.sessionId : undefined;
  const ctx = requestContext(request);
  const now = Date.now();
  const utm = b.utm && typeof b.utm === 'object' ? b.utm : {};

  const rows: Prisma.AnalyticsEventCreateManyInput[] = [];
  for (const raw of b.events.slice(0, MAX_EVENTS)) {
    if (!raw || typeof raw !== 'object') continue;
    const ev = raw as { name?: unknown; ts?: unknown; path?: unknown; listingId?: unknown; props?: unknown };
    if (!isAnalyticsEvent(ev.name)) continue;
    // Client clocks drift; accept the client time only within the last day.
    const ts = typeof ev.ts === 'number' && ev.ts <= now + 60_000 && ev.ts > now - 86_400_000 ? ev.ts : now;
    const path = clipText(ev.path, 300);
    rows.push({
      name: ev.name,
      anonId,
      sessionId,
      listingId: asUuid(ev.listingId),
      path: path && path.startsWith('/') ? path.split(/[?#]/)[0] : undefined,
      referrer: clipText(b.referrer, 120),
      utmSource: clipText(utm.source, 100),
      utmMedium: clipText(utm.medium, 100),
      utmCampaign: clipText(utm.campaign, 100),
      device: ctx.device,
      country: ctx.country,
      region: ctx.region,
      props: cleanProps(ev.props),
      createdAt: new Date(ts),
    });
  }
  if (rows.length === 0) return new NextResponse(null, { status: 204 });

  // Resolve the signed-in user and write after the response is sent.
  after(async () => {
    let userId: string | null = null;
    try {
      userId = await getAuthenticatedUserId();
    } catch {
      // Signed out
    }
    await insertEvents(userId ? rows.map((r) => ({ ...r, userId })) : rows);
  });

  return new NextResponse(null, { status: 202 });
}
