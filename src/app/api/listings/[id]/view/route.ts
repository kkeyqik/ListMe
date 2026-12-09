import { after, NextResponse, type NextRequest } from 'next/server';
import { prisma } from '@/lib/prisma';
import { getAuthenticatedUserId } from '@/lib/server-auth';
import { recordListingView } from '@/lib/listing-views';
import { asUuid, clipText } from '@/lib/analytics/server';
import { isAdminRole } from '@/lib/admin-permissions';
import { isLikelyBot } from '@/lib/request-ip';

/**
 * Counts a public view of a listing page (sent by the page once it loads, so
 * link prefetches and crawlers are not counted). Owner and admin views are
 * skipped. Answers 204 either way, so it reveals nothing about the listing.
 */
export async function POST(request: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  const { id: rawId } = await params;
  const id = asUuid(rawId);
  if (!id || isLikelyBot(request)) return new NextResponse(null, { status: 204 });

  const body = (await request.json().catch(() => null)) as { source?: unknown; referrer?: unknown } | null;

  after(async () => {
    try {
      const [listing, userId] = await Promise.all([
        prisma.listing.findUnique({ where: { id }, select: { ownerId: true, status: true } }),
        getAuthenticatedUserId().catch(() => null),
      ]);
      if (!listing || listing.status !== 'ACTIVE' || listing.ownerId === userId) return;
      if (userId) {
        const viewer = await prisma.profile.findUnique({ where: { id: userId }, select: { role: true } });
        if (isAdminRole(viewer?.role)) return;
      }
      await recordListingView(id, request, userId, {
        source: clipText(body?.source, 100),
        referrer: clipText(body?.referrer, 120),
      });
    } catch (err) {
      console.warn('[listing-view] not counted:', err instanceof Error ? err.message : err);
    }
  });

  return new NextResponse(null, { status: 204 });
}
