import { NextRequest, NextResponse } from 'next/server';
import { Prisma, ListingStatus, UserStatus } from '@prisma/client';
import { prisma } from '@/lib/prisma';
import { isUuid } from '@/lib/ids';
import { approxListingArea } from '@/lib/approx-location';

const LIMIT = 6;

// Public card fields only: no address, pin, owner id or moderation notes.
const CARD_SELECT = {
  id: true,
  title: true,
  listingFor: true,
  propertyType: true,
  city: true,
  locality: true,
  bedrooms: true,
  carpetArea: true,
  plotArea: true,
  askingPrice: true,
  furnishing: true,
  createdAt: true,
  images: { orderBy: { displayOrder: 'asc' as const }, take: 1, select: { imageUrl: true } },
} satisfies Prisma.ListingSelect;

/**
 * GET /api/listings/:id/similar
 * Similar live listings (same city and deal type, closest on type, BHK and
 * price) plus the approximate area of this listing for the map.
 */
export async function GET(_request: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  if (!isUuid(id)) {
    return NextResponse.json({ message: 'Not found' }, { status: 404 });
  }

  try {
    const listing = await prisma.listing.findUnique({
      where: { id },
      select: {
        id: true, status: true, city: true, locality: true, listingFor: true, propertyType: true,
        bedrooms: true, askingPrice: true, latitude: true, longitude: true,
        owner: { select: { accountType: true, companyName: true, reraNumber: true, reraStatus: true } },
      },
    });
    if (!listing || listing.status !== ListingStatus.ACTIVE) {
      return NextResponse.json({ message: 'Not found' }, { status: 404 });
    }

    const price = Number(listing.askingPrice);
    const base: Prisma.ListingWhereInput = {
      id: { not: listing.id },
      status: ListingStatus.ACTIVE,
      owner: { status: UserStatus.ACTIVE },
      listingFor: listing.listingFor,
      city: { equals: listing.city, mode: 'insensitive' },
    };

    // Tightest first, then widen until we have enough.
    const tiers: Prisma.ListingWhereInput[] = [
      {
        ...base,
        propertyType: listing.propertyType,
        ...(listing.bedrooms ? { bedrooms: { gte: listing.bedrooms - 1, lte: listing.bedrooms + 1 } } : {}),
        askingPrice: { gte: price * 0.7, lte: price * 1.3 },
      },
      { ...base, propertyType: listing.propertyType, askingPrice: { gte: price * 0.5, lte: price * 1.6 } },
      { ...base, propertyType: listing.propertyType },
      base,
    ];

    const found: Prisma.ListingGetPayload<{ select: typeof CARD_SELECT }>[] = [];
    for (const where of tiers) {
      if (found.length >= LIMIT) break;
      const rows = await prisma.listing.findMany({
        where: { ...where, id: { notIn: [listing.id, ...found.map((f) => f.id)] } },
        select: CARD_SELECT,
        orderBy: { createdAt: 'desc' },
        take: LIMIT - found.length,
      });
      found.push(...rows);
    }

    // Same locality first, then closest price.
    const loc = listing.locality.toLowerCase();
    found.sort((a, b) => {
      const la = a.locality.toLowerCase() === loc ? 0 : 1;
      const lb = b.locality.toLowerCase() === loc ? 0 : 1;
      if (la !== lb) return la - lb;
      return Math.abs(Number(a.askingPrice) - price) - Math.abs(Number(b.askingPrice) - price);
    });

    const area = await approxListingArea(listing);

    return NextResponse.json(
      {
        listings: found.map((l) => ({ ...l, askingPrice: l.askingPrice.toString(), imageUrl: l.images[0]?.imageUrl ?? null, images: undefined })),
        area,
        // Who posted it (owner / agent / builder); RERA number only once checked by the admin.
        poster: {
          accountType: listing.owner.accountType,
          companyName: listing.owner.accountType === 'OWNER' ? null : listing.owner.companyName,
          reraNumber: listing.owner.reraStatus === 'VERIFIED' ? listing.owner.reraNumber : null,
        },
      },
      { headers: { 'Cache-Control': 'public, s-maxage=300, stale-while-revalidate=600' } }
    );
  } catch (error) {
    console.error('[listings/similar] Error:', error);
    return NextResponse.json({ message: 'Internal server error' }, { status: 500 });
  }
}
