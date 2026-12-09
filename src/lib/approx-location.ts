import { searchPlaces } from '@/lib/places';
import { prisma } from '@/lib/prisma';

/**
 * Public maps only ever show an area, never the exact pin: the exact address
 * stays private until a seeker expresses interest. Two decimals is ~1.1 km.
 */
export function approxPoint(lat: number, lng: number): { lat: number; lng: number } {
  return { lat: Math.round(lat * 100) / 100, lng: Math.round(lng * 100) / 100 };
}

export function isValidIndiaPoint(lat: unknown, lng: unknown): lat is number {
  return (
    typeof lat === 'number' && typeof lng === 'number' &&
    Number.isFinite(lat) && Number.isFinite(lng) &&
    lat > 6 && lat < 37 && lng > 68 && lng < 98
  );
}

/** Approximate centre for a listing: its own pin rounded, else the locality geocoded. */
export async function approxListingArea(listing: {
  latitude: number | null;
  longitude: number | null;
  locality: string;
  city: string;
}): Promise<{ lat: number; lng: number; source: 'listing' | 'locality' } | null> {
  if (isValidIndiaPoint(listing.latitude, listing.longitude)) {
    return { ...approxPoint(listing.latitude, listing.longitude as number), source: 'listing' };
  }
  // Try the full locality, then its parts ("Saarthi Homes, Uttam Nagar" -> "Uttam Nagar").
  const parts = listing.locality.split(',').map((p) => p.trim()).filter((p) => p.length >= 3);
  const candidates = Array.from(new Set([listing.locality.trim(), ...parts.reverse()])).slice(0, 4);

  // Our own locality table first (no network call).
  try {
    const known = await prisma.locality.findFirst({
      where: {
        name: { in: candidates, mode: 'insensitive' },
        latitude: { not: null },
        longitude: { not: null },
      },
      select: { latitude: true, longitude: true },
    });
    if (known && isValidIndiaPoint(known.latitude, known.longitude)) {
      return { ...approxPoint(known.latitude, known.longitude as number), source: 'locality' };
    }
  } catch (err) {
    console.error('[approx-location] locality table lookup failed:', err instanceof Error ? err.message : err);
  }

  for (const q of candidates) {
    try {
      const places = await searchPlaces({ q, city: listing.city, limit: 5 });
      const hit = places.find((p) => isValidIndiaPoint(p.lat, p.lng));
      if (hit && hit.lat != null && hit.lng != null) {
        return { ...approxPoint(hit.lat, hit.lng), source: 'locality' };
      }
    } catch (err) {
      console.error('[approx-location] locality geocode failed:', err instanceof Error ? err.message : err);
    }
  }
  return null;
}
