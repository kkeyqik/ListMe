import { NextRequest, NextResponse, after } from 'next/server';
import { ListingStatus, ReportStatus } from '@prisma/client';
import { prisma } from '@/lib/prisma';
import { getAuthenticatedUserId } from '@/lib/server-auth';
import { isUuid } from '@/lib/ids';
import { rateLimit, getRateLimitHeaders } from '@/lib/rate-limiter';
import { getClientIp } from '@/lib/request-ip';
import { isReportReason, REPORT_FLAG_THRESHOLD } from '@/lib/listing-quality';

const PER_IP_LIMIT = 10;
const WINDOW_MS = 60 * 60 * 1000;

/**
 * POST /api/listings/:id/report  { reason, details? }
 * Anyone can report a live listing (signed-in users are linked to their report).
 * One open report per user per listing. The admin sees it under Reports.
 */
export async function POST(request: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  try {
    const { id } = await params;
    if (!isUuid(id)) return NextResponse.json({ message: 'Listing not found' }, { status: 404 });

    const ip = getClientIp(request) || 'unknown';
    const limit = rateLimit(`report:${ip}`, PER_IP_LIMIT, WINDOW_MS);
    if (!limit.allowed) {
      return NextResponse.json(
        { message: 'Too many reports. Please try again later.' },
        { status: 429, headers: getRateLimitHeaders(limit, PER_IP_LIMIT) }
      );
    }

    const body = await request.json().catch(() => null);
    const reason = body?.reason;
    if (!isReportReason(reason)) {
      return NextResponse.json({ message: 'Choose a reason' }, { status: 400 });
    }
    const details =
      typeof body?.details === 'string' && body.details.trim() ? body.details.trim().replace(/\s+/g, ' ').slice(0, 1000) : null;
    if (reason === 'OTHER' && !details) {
      return NextResponse.json({ message: 'Tell us what is wrong' }, { status: 400 });
    }

    const listing = await prisma.listing.findUnique({ where: { id }, select: { id: true, status: true, ownerId: true } });
    if (!listing || listing.status !== ListingStatus.ACTIVE) {
      return NextResponse.json({ message: 'Listing not found' }, { status: 404 });
    }

    const userId = await getAuthenticatedUserId();
    if (userId && userId === listing.ownerId) {
      return NextResponse.json({ message: 'You cannot report your own listing' }, { status: 400 });
    }
    if (userId) {
      const existing = await prisma.listingReport.findFirst({
        where: { listingId: id, reporterId: userId, status: ReportStatus.OPEN },
        select: { id: true },
      });
      if (existing) {
        return NextResponse.json({ message: 'Thanks, we already have your report on this listing.' });
      }
    }

    await prisma.listingReport.create({
      data: { listingId: id, reporterId: userId || null, reason, details },
    });

    after(async () => {
      try {
        const open = await prisma.listingReport.count({ where: { listingId: id, status: ReportStatus.OPEN } });
        if (open >= REPORT_FLAG_THRESHOLD) {
          const l = await prisma.listing.findUnique({ where: { id }, select: { qualityFlags: true } });
          if (l && !l.qualityFlags.includes('REPORTED')) {
            await prisma.listing.update({ where: { id }, data: { qualityFlags: [...l.qualityFlags, 'REPORTED'] } });
          }
        }
      } catch (err) {
        console.error('[report] flag update failed:', err instanceof Error ? err.message : err);
      }
    });

    return NextResponse.json({ message: 'Thanks for telling us. Our team will review this listing.' });
  } catch (error) {
    console.error('[listings/report] Error:', error);
    return NextResponse.json({ message: 'Internal server error' }, { status: 500 });
  }
}
