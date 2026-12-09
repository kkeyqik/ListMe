import { NextRequest, NextResponse, after } from 'next/server';
import { ListingStatus, ReportStatus } from '@prisma/client';
import { requireAdminModule } from '@/lib/admin-auth';
import { prisma } from '@/lib/prisma';
import { logAdminActivity } from '@/lib/activity-logger';
import { isUuid } from '@/lib/ids';
import { REPORT_REASONS } from '@/lib/listing-quality';
import { notifyUser } from '@/lib/notify';

/** GET /api/admin/reports?status=OPEN */
export async function GET(request: NextRequest) {
  const gate = await requireAdminModule('listings');
  if (!gate.ok) return gate.response;

  const statusParam = new URL(request.url).searchParams.get('status') || 'OPEN';
  const status = (Object.values(ReportStatus) as string[]).includes(statusParam) ? (statusParam as ReportStatus) : undefined;

  const reports = await prisma.listingReport.findMany({
    where: status ? { status } : {},
    include: {
      listing: { select: { id: true, title: true, city: true, locality: true, status: true, qualityFlags: true, ownerId: true } },
      reporter: { select: { id: true, name: true, phone: true } },
    },
    orderBy: { createdAt: 'desc' },
    take: 500,
  });

  const counts = await prisma.listingReport.groupBy({ by: ['status'], _count: { _all: true } });

  return NextResponse.json({
    reports: reports.map((r) => ({ ...r, reasonLabel: REPORT_REASONS[r.reason as keyof typeof REPORT_REASONS] ?? r.reason })),
    counts: Object.fromEntries(counts.map((c) => [c.status, c._count._all])),
  });
}

/**
 * PATCH /api/admin/reports
 * { id, status: 'RESOLVED' | 'DISMISSED', note?, deactivateListing?: boolean }
 * Resolving can also take the listing down; every other open report on that
 * listing is closed with it.
 */
export async function PATCH(request: NextRequest) {
  const gate = await requireAdminModule('listings');
  if (!gate.ok) return gate.response;

  const body = await request.json().catch(() => null);
  const id = body?.id;
  const status = body?.status;
  const note = typeof body?.note === 'string' ? body.note.trim().slice(0, 500) || null : null;
  const deactivate = body?.deactivateListing === true;
  if (!isUuid(id)) return NextResponse.json({ message: 'Report not found' }, { status: 404 });
  if (status !== ReportStatus.RESOLVED && status !== ReportStatus.DISMISSED) {
    return NextResponse.json({ message: 'Status must be RESOLVED or DISMISSED' }, { status: 400 });
  }

  const report = await prisma.listingReport.findUnique({
    where: { id },
    select: { id: true, listingId: true, listing: { select: { title: true, ownerId: true, status: true } } },
  });
  if (!report) return NextResponse.json({ message: 'Report not found' }, { status: 404 });

  const now = new Date();
  await prisma.$transaction(async (tx) => {
    await tx.listingReport.update({
      where: { id },
      data: { status, resolvedNote: note, resolvedAt: now, resolvedById: gate.admin.id },
    });
    if (deactivate && status === ReportStatus.RESOLVED) {
      await tx.listingReport.updateMany({
        where: { listingId: report.listingId, status: ReportStatus.OPEN },
        data: { status: ReportStatus.RESOLVED, resolvedNote: note, resolvedAt: now, resolvedById: gate.admin.id },
      });
      if (report.listing.status === ListingStatus.ACTIVE || report.listing.status === ListingStatus.PENDING_REVIEW) {
        await tx.listing.update({
          where: { id: report.listingId },
          data: { status: ListingStatus.DEACTIVATED, rejectionReason: note || 'Taken down after a user report' },
        });
      }
    }
    // Clear the "reported" flag once nothing is left open.
    const stillOpen = await tx.listingReport.count({ where: { listingId: report.listingId, status: ReportStatus.OPEN } });
    if (stillOpen === 0) {
      const l = await tx.listing.findUnique({ where: { id: report.listingId }, select: { qualityFlags: true } });
      if (l?.qualityFlags.includes('REPORTED')) {
        await tx.listing.update({
          where: { id: report.listingId },
          data: { qualityFlags: l.qualityFlags.filter((f) => f !== 'REPORTED') },
        });
      }
    }
  });

  after(async () => {
    await logAdminActivity({
      adminId: gate.admin.id,
      action: status === ReportStatus.RESOLVED ? (deactivate ? 'REPORT_RESOLVED_TAKEDOWN' : 'REPORT_RESOLVED') : 'REPORT_DISMISSED',
      entityType: 'LISTING',
      entityId: report.listingId,
      metadata: { reportId: id, note },
    });
    if (deactivate && status === ReportStatus.RESOLVED) {
      await notifyUser(report.listing.ownerId, {
        title: 'Your listing was taken down',
        message: `"${report.listing.title}" was taken down after a review.${note ? ` Reason: ${note}.` : ''} Edit it and resubmit if this can be fixed.`,
        link: `/dashboard/listings/${report.listingId}`,
        email: true,
      });
    }
  });

  return NextResponse.json({ message: 'Saved' });
}
