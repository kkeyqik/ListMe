import { NextRequest, NextResponse, after } from 'next/server';
import { ReraStatus } from '@prisma/client';
import { requireAdminModule } from '@/lib/admin-auth';
import { prisma } from '@/lib/prisma';
import { logAdminActivity } from '@/lib/activity-logger';
import { isUuid } from '@/lib/ids';
import { RERA_PORTALS } from '@/lib/account-type';
import { notifyUser } from '@/lib/notify';

/** GET /api/admin/rera?status=PENDING  Agents and builders with their RERA details. */
export async function GET(request: NextRequest) {
  const gate = await requireAdminModule('users');
  if (!gate.ok) return gate.response;

  const statusParam = new URL(request.url).searchParams.get('status');
  const status = (Object.values(ReraStatus) as string[]).includes(statusParam || '') ? (statusParam as ReraStatus) : undefined;

  const users = await prisma.profile.findMany({
    where: { accountType: { in: ['AGENT', 'BUILDER'] }, ...(status ? { reraStatus: status } : {}) },
    select: {
      id: true, name: true, phone: true, email: true, accountType: true, companyName: true,
      reraNumber: true, reraState: true, reraStatus: true, reraNote: true, reraReviewedAt: true,
      updatedAt: true, _count: { select: { listings: true } },
    },
    orderBy: { updatedAt: 'desc' },
    take: 500,
  });

  return NextResponse.json({
    users: users.map((u) => ({ ...u, portalUrl: u.reraState ? RERA_PORTALS[u.reraState] ?? null : null })),
  });
}

/** POST /api/admin/rera  { userId, decision: 'VERIFIED' | 'REJECTED', note? } */
export async function POST(request: NextRequest) {
  const gate = await requireAdminModule('users');
  if (!gate.ok) return gate.response;

  const body = await request.json().catch(() => null);
  const userId = body?.userId;
  const decision = body?.decision;
  const note = typeof body?.note === 'string' ? body.note.trim().slice(0, 500) || null : null;
  if (!isUuid(userId)) return NextResponse.json({ message: 'User not found' }, { status: 404 });
  if (decision !== ReraStatus.VERIFIED && decision !== ReraStatus.REJECTED) {
    return NextResponse.json({ message: 'Decision must be VERIFIED or REJECTED' }, { status: 400 });
  }
  if (decision === ReraStatus.REJECTED && !note) {
    return NextResponse.json({ message: 'Give a reason so the user knows what to fix' }, { status: 400 });
  }

  const target = await prisma.profile.findUnique({
    where: { id: userId },
    select: { id: true, accountType: true, reraNumber: true },
  });
  if (!target || target.accountType === 'OWNER' || !target.reraNumber) {
    return NextResponse.json({ message: 'This user has no RERA number to check' }, { status: 400 });
  }

  const updated = await prisma.profile.update({
    where: { id: userId },
    data: { reraStatus: decision, reraNote: note, reraReviewedAt: new Date() },
    select: { id: true, reraStatus: true, reraNote: true, reraReviewedAt: true },
  });

  after(async () => {
    await logAdminActivity({
      adminId: gate.admin.id,
      action: decision === ReraStatus.VERIFIED ? 'RERA_VERIFIED' : 'RERA_REJECTED',
      entityType: 'PROFILE',
      entityId: userId,
      metadata: { reraNumber: target.reraNumber, note },
    });
    await notifyUser(userId, {
      title: decision === ReraStatus.VERIFIED ? 'Your RERA number is confirmed' : 'We could not confirm your RERA number',
      message:
        decision === ReraStatus.VERIFIED
          ? 'Your listings now show your RERA registration.'
          : `Reason: ${note}. Update your RERA details in your profile and we will check again.`,
      link: '/dashboard/profile',
      email: true,
    });
  });

  return NextResponse.json({ message: 'Saved', user: updated });
}
