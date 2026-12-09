import type { Prisma } from '@prisma/client';
import { prisma } from '@/lib/prisma';

/** Request facts stored with each event. No IP address and no raw user agent. */
export interface RequestContext {
  device: 'mobile' | 'tablet' | 'desktop';
  country?: string;
  region?: string;
}

export function deviceFromUserAgent(ua: string | null): RequestContext['device'] {
  if (!ua) return 'desktop';
  if (/ipad|tablet|playbook|silk|(android(?!.*mobile))/i.test(ua)) return 'tablet';
  if (/mobi|iphone|ipod|android|blackberry|opera mini|iemobile/i.test(ua)) return 'mobile';
  return 'desktop';
}

function headerText(headers: Headers, name: string, max: number): string | undefined {
  const raw = headers.get(name);
  if (!raw) return undefined;
  let value = raw;
  try {
    value = decodeURIComponent(raw);
  } catch {
    // keep raw
  }
  value = value.trim();
  return value ? value.slice(0, max) : undefined;
}

/** Vercel adds geo headers on every request; locally they are absent. */
export function requestContext(request: Request): RequestContext {
  const country = headerText(request.headers, 'x-vercel-ip-country', 2)?.toUpperCase();
  const region =
    headerText(request.headers, 'x-vercel-ip-city', 60) ||
    headerText(request.headers, 'x-vercel-ip-country-region', 60);
  return {
    device: deviceFromUserAgent(request.headers.get('user-agent')),
    country: country && /^[A-Z]{2}$/.test(country) ? country : undefined,
    region,
  };
}

export function clipText(value: unknown, max: number): string | undefined {
  if (typeof value !== 'string') return undefined;
  const v = value.trim();
  return v ? v.slice(0, max) : undefined;
}

const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export function asUuid(value: unknown): string | undefined {
  return typeof value === 'string' && UUID_RE.test(value) ? value.toLowerCase() : undefined;
}

/** Keeps at most 15 flat primitive props with short keys and values. */
export function cleanProps(raw: unknown): Prisma.InputJsonObject | undefined {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return undefined;
  const out: Record<string, string | number | boolean> = {};
  let count = 0;
  for (const [key, value] of Object.entries(raw as Record<string, unknown>)) {
    if (count >= 15) break;
    if (!/^[a-z][a-z0-9_]{0,39}$/i.test(key)) continue;
    if (typeof value === 'string') {
      const v = value.trim().slice(0, 200);
      if (!v) continue;
      out[key] = v;
    } else if (typeof value === 'number' && Number.isFinite(value)) {
      out[key] = Math.round(value * 1000) / 1000;
    } else if (typeof value === 'boolean') {
      out[key] = value;
    } else {
      continue;
    }
    count += 1;
  }
  return count ? out : undefined;
}

/**
 * Writes events. Never throws: analytics must not break a request, and the
 * table may not exist yet on a database that has not run analytics-events.sql.
 */
export async function insertEvents(rows: Prisma.AnalyticsEventCreateManyInput[]) {
  if (rows.length === 0) return;
  try {
    await prisma.analyticsEvent.createMany({ data: rows });
  } catch (err) {
    console.warn('[analytics] could not store events:', err instanceof Error ? err.message : err);
  }
}
