import { NextRequest, NextResponse } from 'next/server';
import { prisma } from '@/lib/prisma';
import { getAuthenticatedUserId } from '@/lib/server-auth';
import { rateLimit } from '@/lib/rate-limiter';
import { getVapidPublicKey, sendPushToUser } from '@/lib/push';

const MAX_DEVICES = 10;

function validSubscription(sub: unknown): sub is { endpoint: string; keys: { p256dh: string; auth: string } } {
  const s = sub as { endpoint?: unknown; keys?: { p256dh?: unknown; auth?: unknown } } | null;
  if (!s || typeof s.endpoint !== 'string' || typeof s.keys?.p256dh !== 'string' || typeof s.keys?.auth !== 'string') return false;
  if (s.endpoint.length > 1000 || s.keys.p256dh.length > 200 || s.keys.auth.length > 100) return false;
  try {
    const u = new URL(s.endpoint);
    return u.protocol === 'https:';
  } catch {
    return false;
  }
}

/** GET: the public key the browser needs to subscribe. */
export async function GET() {
  try {
    return NextResponse.json({ publicKey: await getVapidPublicKey() });
  } catch (error) {
    console.error('[push] key error:', error);
    return NextResponse.json({ message: 'Push is not available right now' }, { status: 503 });
  }
}

/** POST { subscription, test?: boolean }: save this device for the signed-in user. */
export async function POST(request: NextRequest) {
  const userId = await getAuthenticatedUserId();
  if (!userId) return NextResponse.json({ message: 'Unauthorized' }, { status: 401 });
  if (!rateLimit(`push-sub:${userId}`, 20, 60 * 60 * 1000).allowed) {
    return NextResponse.json({ message: 'Too many requests' }, { status: 429 });
  }

  const body = await request.json().catch(() => null);
  const sub = body?.subscription;
  if (!validSubscription(sub)) return NextResponse.json({ message: 'Invalid subscription' }, { status: 400 });

  try {
    await prisma.pushSubscription.upsert({
      where: { endpoint: sub.endpoint },
      create: {
        userId,
        endpoint: sub.endpoint,
        p256dh: sub.keys.p256dh,
        auth: sub.keys.auth,
        userAgent: (request.headers.get('user-agent') || '').slice(0, 300) || null,
      },
      // A device belongs to whoever subscribed it last.
      update: { userId, p256dh: sub.keys.p256dh, auth: sub.keys.auth },
    });

    // Keep only the newest devices per user.
    const all = await prisma.pushSubscription.findMany({
      where: { userId },
      orderBy: { createdAt: 'desc' },
      select: { id: true },
    });
    if (all.length > MAX_DEVICES) {
      await prisma.pushSubscription.deleteMany({ where: { id: { in: all.slice(MAX_DEVICES).map((s) => s.id) } } });
    }

    if (body?.test === true) {
      await sendPushToUser(userId, {
        title: 'Alerts are on',
        body: 'You will get an alert here when someone is interested in your property.',
        url: '/dashboard/notifications',
        tag: 'listme-test',
      });
    }
    return NextResponse.json({ message: 'Alerts turned on' });
  } catch (error) {
    console.error('[push] subscribe error:', error);
    return NextResponse.json({ message: 'Internal server error' }, { status: 500 });
  }
}

/** DELETE { endpoint }: turn alerts off on this device. */
export async function DELETE(request: NextRequest) {
  const userId = await getAuthenticatedUserId();
  if (!userId) return NextResponse.json({ message: 'Unauthorized' }, { status: 401 });
  const body = await request.json().catch(() => null);
  const endpoint = typeof body?.endpoint === 'string' ? body.endpoint : '';
  if (!endpoint) return NextResponse.json({ message: 'Missing endpoint' }, { status: 400 });
  await prisma.pushSubscription.deleteMany({ where: { endpoint, userId } });
  return NextResponse.json({ message: 'Alerts turned off' });
}
