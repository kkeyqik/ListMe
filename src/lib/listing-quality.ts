import { createHash } from 'crypto';
import { ListingStatus, type Prisma } from '@prisma/client';
import { prisma } from '@/lib/prisma';

/**
 * Automatic quality checks. They never block an owner: they add flags that
 * the admin sees while reviewing (Listings page) so problems are caught
 * before a listing goes live.
 */
export { QUALITY_FLAG_LABELS, REPORT_REASONS } from '@/lib/listing-quality-labels';
import { REPORT_REASONS } from '@/lib/listing-quality-labels';

export type ReportReason = keyof typeof REPORT_REASONS;

export function isReportReason(v: unknown): v is ReportReason {
  return typeof v === 'string' && Object.prototype.hasOwnProperty.call(REPORT_REASONS, v);
}

/** Open reports needed before a listing is flagged for the admin. */
export const REPORT_FLAG_THRESHOLD = 1;

const LIVE_OR_PENDING = [ListingStatus.ACTIVE, ListingStatus.PENDING_REVIEW];

function norm(s: string | null | undefined): string {
  return (s || '').toLowerCase().replace(/[^a-z0-9]/g, '');
}

type ListingCore = {
  id: string;
  ownerId: string;
  title: string;
  city: string;
  locality: string;
  fullAddress: string;
  propertyType: string;
  listingFor: string;
  bedrooms: number | null;
  askingPrice: Prisma.Decimal | number | string;
  carpetArea: number | null;
};

/** Duplicate and price checks for one listing (by id). Returns the flags it computed. */
export async function computeListingFlags(listingId: string): Promise<string[]> {
  const l = await prisma.listing.findUnique({
    where: { id: listingId },
    select: {
      id: true, ownerId: true, title: true, city: true, locality: true, fullAddress: true, propertyType: true,
      listingFor: true, bedrooms: true, askingPrice: true, carpetArea: true,
      owner: { select: { accountType: true, reraStatus: true } },
      _count: { select: { images: true } },
    },
  });
  if (!l) return [];

  const flags = new Set<string>();
  const price = Number(l.askingPrice);

  // Same area, type, size and price band, either from this owner or someone else.
  const candidates = await prisma.listing.findMany({
    where: {
      id: { not: l.id },
      status: { in: LIVE_OR_PENDING },
      city: { equals: l.city, mode: 'insensitive' },
      propertyType: l.propertyType,
      listingFor: l.listingFor,
      ...(l.bedrooms != null ? { bedrooms: l.bedrooms } : {}),
      askingPrice: { gte: price * 0.9, lte: price * 1.1 },
    },
    select: { id: true, ownerId: true, title: true, locality: true, fullAddress: true, carpetArea: true },
    take: 50,
  });

  const loc = norm(l.locality);
  const addr = norm(l.fullAddress);
  const title = norm(l.title);
  for (const c of candidates as Pick<ListingCore, 'id' | 'ownerId' | 'title' | 'locality' | 'fullAddress' | 'carpetArea'>[]) {
    const sameLocality = norm(c.locality) === loc;
    const sameAddress = addr.length >= 10 && norm(c.fullAddress) === addr;
    const sameTitle = title.length >= 10 && norm(c.title) === title;
    const similarArea =
      l.carpetArea != null && c.carpetArea != null && Math.abs(l.carpetArea - c.carpetArea) <= Math.max(20, l.carpetArea * 0.05);
    if (c.ownerId === l.ownerId) {
      if (sameLocality && (similarArea || sameTitle || sameAddress || l.carpetArea == null)) flags.add('DUPLICATE_OWN');
    } else if (sameAddress || (sameLocality && sameTitle) || (sameLocality && similarArea && sameTitle)) {
      flags.add('POSSIBLE_DUPLICATE');
    }
  }

  // Price far outside similar live listings in the same city (needs a few to compare).
  const peers = await prisma.listing.findMany({
    where: {
      id: { not: l.id },
      status: ListingStatus.ACTIVE,
      city: { equals: l.city, mode: 'insensitive' },
      propertyType: l.propertyType,
      listingFor: l.listingFor,
      ...(l.bedrooms != null ? { bedrooms: l.bedrooms } : {}),
    },
    select: { askingPrice: true },
    take: 200,
  });
  if (peers.length >= 5 && price > 0) {
    const sorted = peers.map((p) => Number(p.askingPrice)).sort((a, b) => a - b);
    const median = sorted[Math.floor(sorted.length / 2)];
    if (median > 0 && (price < median / 4 || price > median * 4)) flags.add('PRICE_OUTLIER');
  }

  if (l._count.images === 0) flags.add('NO_PHOTOS');
  else if (l._count.images < 3) flags.add('FEW_PHOTOS');

  if (l.owner.accountType !== 'OWNER' && l.owner.reraStatus !== 'VERIFIED') flags.add('RERA_UNVERIFIED');

  return [...flags];
}

/** Recompute the automatic flags, keeping photo and report flags managed elsewhere. */
export async function refreshListingFlags(listingId: string): Promise<void> {
  try {
    const computed = await computeListingFlags(listingId);
    const current = await prisma.listing.findUnique({ where: { id: listingId }, select: { qualityFlags: true } });
    if (!current) return;
    const kept = current.qualityFlags.filter((f) => f === 'REPORTED' || f === 'DUPLICATE_PHOTOS' || f === 'REPEATED_PHOTOS');
    const next = [...new Set([...kept, ...computed])].sort();
    if (next.join(',') !== [...current.qualityFlags].sort().join(',')) {
      await prisma.listing.update({ where: { id: listingId }, data: { qualityFlags: next } });
    }
  } catch (err) {
    console.error('[listing-quality] refresh failed:', err instanceof Error ? err.message : err);
  }
}

/**
 * Hash newly added photos (downloaded from Storage) and flag photos that are
 * already on another owner's listing, or repeated within this one.
 */
export async function checkListingPhotos(
  listingId: string,
  images: { id: string; imageUrl: string }[]
): Promise<void> {
  try {
    for (const img of images) {
      try {
        const res = await fetch(img.imageUrl, { signal: AbortSignal.timeout(8000) });
        if (!res.ok) continue;
        const buf = Buffer.from(await res.arrayBuffer());
        if (buf.length === 0 || buf.length > 15 * 1024 * 1024) continue;
        const hash = createHash('sha256').update(buf).digest('hex');
        await prisma.listingImage.update({ where: { id: img.id }, data: { contentHash: hash } });
      } catch (err) {
        console.error('[listing-quality] photo hash failed:', err instanceof Error ? err.message : err);
      }
    }

    const listing = await prisma.listing.findUnique({
      where: { id: listingId },
      select: { ownerId: true, qualityFlags: true, images: { select: { contentHash: true } } },
    });
    if (!listing) return;
    const hashes = listing.images.map((i) => i.contentHash).filter((h): h is string => !!h);
    const repeated = new Set(hashes).size < hashes.length;
    const elsewhere = hashes.length
      ? await prisma.listingImage.count({
          where: { contentHash: { in: hashes }, listing: { ownerId: { not: listing.ownerId } } },
        })
      : 0;

    const flags = new Set(listing.qualityFlags.filter((f) => f !== 'DUPLICATE_PHOTOS' && f !== 'REPEATED_PHOTOS'));
    if (elsewhere > 0) flags.add('DUPLICATE_PHOTOS');
    if (repeated) flags.add('REPEATED_PHOTOS');
    const next = [...flags].sort();
    if (next.join(',') !== [...listing.qualityFlags].sort().join(',')) {
      await prisma.listing.update({ where: { id: listingId }, data: { qualityFlags: next } });
    }
  } catch (err) {
    console.error('[listing-quality] photo check failed:', err instanceof Error ? err.message : err);
  }
}
