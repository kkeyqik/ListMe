import { NextRequest, NextResponse } from 'next/server';
import { getAuthenticatedUserId } from '@/lib/server-auth';
import { prisma } from '@/lib/prisma';
import { rateLimit, getRateLimitHeaders } from '@/lib/rate-limiter';
import { cleanReraNumber, isAccountType, RERA_PORTALS } from '@/lib/account-type';
import { ReraStatus } from '@prisma/client';

const SELECT = {
  accountType: true,
  companyName: true,
  reraNumber: true,
  reraState: true,
  reraStatus: true,
  reraNote: true,
  reraReviewedAt: true,
} as const;

export async function GET() {
  const userId = await getAuthenticatedUserId();
  if (!userId) return NextResponse.json({ message: 'Unauthorized' }, { status: 401 });
  const profile = await prisma.profile.findUnique({ where: { id: userId }, select: SELECT });
  if (!profile) return NextResponse.json({ message: 'Profile not found' }, { status: 404 });
  return NextResponse.json({ account: profile });
}

/**
 * PUT /api/users/account-type
 * { accountType: 'OWNER' | 'AGENT' | 'BUILDER', companyName?, reraNumber?, reraState? }
 * Agents and builders must give a RERA number; it goes to the admin for a manual
 * check on the state RERA portal (status PENDING). Changing the number resets the check.
 */
export async function PUT(request: NextRequest) {
  try {
    const userId = await getAuthenticatedUserId();
    if (!userId) return NextResponse.json({ message: 'Unauthorized' }, { status: 401 });

    const limit = rateLimit(`account-type:${userId}`, 10, 60 * 60 * 1000);
    if (!limit.allowed) {
      return NextResponse.json(
        { message: 'Too many changes. Please try again later.' },
        { status: 429, headers: getRateLimitHeaders(limit, 10) }
      );
    }

    const body = await request.json().catch(() => null);
    const accountType = body?.accountType;
    if (!isAccountType(accountType)) {
      return NextResponse.json({ message: 'Choose Owner, Agent or Builder' }, { status: 400 });
    }

    const current = await prisma.profile.findUnique({ where: { id: userId }, select: { ...SELECT, status: true } });
    if (!current) return NextResponse.json({ message: 'Profile not found' }, { status: 404 });
    if (current.status !== 'ACTIVE') {
      return NextResponse.json({ message: 'Your account is not active' }, { status: 403 });
    }

    if (accountType === 'OWNER') {
      const updated = await prisma.profile.update({
        where: { id: userId },
        data: { accountType: 'OWNER', reraStatus: ReraStatus.NOT_REQUIRED },
        select: SELECT,
      });
      return NextResponse.json({ message: 'Account type updated', account: updated });
    }

    const reraNumber = cleanReraNumber(body?.reraNumber);
    if (!reraNumber) {
      return NextResponse.json({ message: 'Enter your RERA registration number' }, { status: 400 });
    }
    const reraState = typeof body?.reraState === 'string' ? body.reraState.trim() : '';
    if (!RERA_PORTALS[reraState]) {
      return NextResponse.json({ message: 'Choose the state your RERA registration is from' }, { status: 400 });
    }
    const companyName =
      typeof body?.companyName === 'string' && body.companyName.trim()
        ? body.companyName.trim().replace(/\s+/g, ' ').slice(0, 120)
        : null;
    if (accountType === 'BUILDER' && !companyName) {
      return NextResponse.json({ message: 'Enter your company or project name' }, { status: 400 });
    }

    // Keep an existing decision only if nothing the admin checked has changed.
    const unchanged =
      current.accountType === accountType && current.reraNumber === reraNumber && current.reraState === reraState;
    const reraStatus = unchanged && current.reraStatus !== ReraStatus.NOT_REQUIRED ? current.reraStatus : ReraStatus.PENDING;

    const updated = await prisma.profile.update({
      where: { id: userId },
      data: {
        accountType,
        companyName,
        reraNumber,
        reraState,
        reraStatus,
        ...(reraStatus === ReraStatus.PENDING ? { reraNote: null, reraReviewedAt: null } : {}),
      },
      select: SELECT,
    });

    return NextResponse.json({
      message: reraStatus === ReraStatus.PENDING ? 'Saved. Our team will check your RERA number within 24 hours.' : 'Saved.',
      account: updated,
    });
  } catch (error) {
    console.error('[account-type PUT] Error:', error);
    return NextResponse.json({ message: 'Internal server error' }, { status: 500 });
  }
}
