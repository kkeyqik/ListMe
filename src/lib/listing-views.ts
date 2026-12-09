import { prisma } from './prisma';
import { rateLimit } from './rate-limiter';
import { getClientIp, isLikelyBot } from './request-ip';
import { clipText, insertEvents, requestContext } from './analytics/server';

const VIEW_DEDUPE_WINDOW_MS = 6 * 60 * 60 * 1000; // one view per visitor per listing per 6 hours

export interface ListingViewSource {
  /** Campaign or referring site the visit came from, if known. */
  source?: string | null;
  /** Referring domain, if the visitor came from another site. */
  referrer?: string | null;
}

/**
 * Counts one public view of a listing. Bots are ignored and repeat views from
 * the same visitor are collapsed (per server instance), so a loop of requests
 * cannot inflate the owner's "Views" stat. The raw UPDATE leaves updated_at
 * alone, so a view does not look like a content change (sitemap lastModified).
 *
 * Each counted view also adds a `listing_view` analytics row (day-by-day
 * owner stats). That row has no visitor id, user id or IP address.
 *
 * Call it after the response is sent, e.g. inside `after()` from next/server.
 * Returns true when the view was counted.
 */
export async function recordListingView(
  listingId: string,
  request: Request,
  viewerId?: string | null,
  from?: ListingViewSource
): Promise<boolean> {
  if (isLikelyBot(request)) return false;
  const visitor = viewerId || getClientIp(request);
  if (!rateLimit(`listing-view:${listingId}:${visitor}`, 1, VIEW_DEDUPE_WINDOW_MS).allowed) return false;
  try {
    await prisma.$executeRaw`UPDATE listings SET view_count = view_count + 1 WHERE id = ${listingId}::uuid`;
  } catch (err) {
    console.error('[listing-views] viewCount update failed:', err);
    return false;
  }
  const ctx = requestContext(request);
  await insertEvents([
    {
      name: 'listing_view',
      listingId,
      path: `/property/${listingId}`,
      referrer: clipText(from?.referrer, 120),
      utmSource: clipText(from?.source, 100),
      device: ctx.device,
      country: ctx.country,
      region: ctx.region,
    },
  ]);
  return true;
}
