import { NextResponse, type NextRequest } from 'next/server';
import { prisma } from '@/lib/prisma';

export const dynamic = 'force-dynamic';

/**
 * Daily Vercel Cron (see vercel.json). Supabase pauses free-tier projects
 * after a week without database activity, which takes the whole site down
 * (this happened in December 2026). One tiny query a day keeps it awake.
 *
 * When CRON_SECRET is set in Vercel, Vercel sends it as a Bearer token and
 * any other caller is refused.
 */
export async function GET(request: NextRequest) {
  const secret = process.env.CRON_SECRET;
  if (secret && request.headers.get('authorization') !== `Bearer ${secret}`) {
    return NextResponse.json({ ok: false }, { status: 401 });
  }

  try {
    await prisma.$queryRaw`SELECT 1`;
    return NextResponse.json({ ok: true, at: new Date().toISOString() });
  } catch (error) {
    console.error('[cron/keep-alive] Database ping failed:', error);
    return NextResponse.json({ ok: false }, { status: 503 });
  }
}
