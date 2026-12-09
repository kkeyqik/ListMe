import { ListingStatus, UserStatus, type ListingFor, type Prisma } from '@prisma/client';
import { prisma } from '@/lib/prisma';
import { listingCityWhere } from '@/lib/city-aliases';

/** "Delhi NCR" -> "delhi-ncr", "Sector 75, Noida" -> "sector-75-noida" */
export function slugify(s: string): string {
  return s
    .toLowerCase()
    .normalize('NFKD')
    .replace(/[̀-ͯ]/g, '')
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 80);
}

export type Deal = 'sale' | 'rent';

export function isDeal(v: string): v is Deal {
  return v === 'sale' || v === 'rent';
}

export function dealToListingFor(deal: Deal): ListingFor {
  return deal === 'rent' ? 'RENT' : 'SALE';
}

export function cityPagePath(deal: Deal, city: string, locality?: string): string {
  return `/properties/${deal}/${slugify(city)}${locality ? `/${slugify(locality)}` : ''}`;
}

const LIVE: Prisma.ListingWhereInput = { status: ListingStatus.ACTIVE, owner: { status: UserStatus.ACTIVE } };

/** Every city / locality that has at least one live listing, with counts. */
export async function liveLocations() {
  const rows = await prisma.listing.groupBy({
    by: ['city', 'locality', 'listingFor'],
    where: LIVE,
    _count: { _all: true },
  });
  return rows.map((r) => ({ city: r.city, locality: r.locality, listingFor: r.listingFor, count: r._count._all }));
}

/** Resolve URL slugs back to the stored city / locality names. */
export async function resolveLocation(citySlug: string, localitySlug?: string) {
  const rows = await liveLocations();
  const cityRows = rows.filter((r) => slugify(r.city) === citySlug);
  let cityName: string | null = cityRows[0]?.city ?? null;
  if (!cityName) {
    // A known city with no live listings yet still gets a page (empty state).
    const cities = await prisma.city.findMany({ where: { isActive: true }, select: { name: true } });
    cityName = cities.find((c) => slugify(c.name) === citySlug)?.name ?? null;
  }
  if (!cityName) return null;
  let localityName: string | null = null;
  if (localitySlug) {
    localityName = cityRows.find((r) => slugify(r.locality) === localitySlug)?.locality ?? null;
    if (!localityName) return null;
  }
  const localities = new Map<string, number>();
  for (const r of cityRows) localities.set(r.locality, (localities.get(r.locality) || 0) + r.count);
  return { city: cityName, locality: localityName, cityRows, localities };
}

export async function seoListings(deal: Deal, city: string, locality: string | null, take = 24) {
  const where: Prisma.ListingWhereInput = {
    ...LIVE,
    listingFor: dealToListingFor(deal),
    AND: [listingCityWhere(city), ...(locality ? [{ locality: { equals: locality, mode: 'insensitive' as const } }] : [])],
  };
  const [listings, total, priceAgg] = await Promise.all([
    prisma.listing.findMany({
      where,
      orderBy: [{ isFeatured: 'desc' }, { createdAt: 'desc' }],
      take,
      select: {
        id: true, title: true, listingFor: true, propertyType: true, city: true, locality: true,
        bedrooms: true, carpetArea: true, plotArea: true, askingPrice: true, createdAt: true,
        images: { orderBy: { displayOrder: 'asc' }, take: 1, select: { imageUrl: true } },
      },
    }),
    prisma.listing.count({ where }),
    prisma.listing.aggregate({ where, _min: { askingPrice: true }, _max: { askingPrice: true } }),
  ]);
  return {
    listings,
    total,
    minPrice: priceAgg._min.askingPrice ? Number(priceAgg._min.askingPrice) : null,
    maxPrice: priceAgg._max.askingPrice ? Number(priceAgg._max.askingPrice) : null,
  };
}

export function formatInr(v: number, rent: boolean): string {
  let s: string;
  if (v >= 10000000) s = `₹${(v / 10000000).toFixed(2).replace(/\.?0+$/, '')} Cr`;
  else if (v >= 100000) s = `₹${(v / 100000).toFixed(2).replace(/\.?0+$/, '')} Lakh`;
  else s = `₹${v.toLocaleString('en-IN')}`;
  return rent ? `${s}/month` : s;
}
