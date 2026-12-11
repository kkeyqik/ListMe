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

// Backup geocoder for the background backfill only (never on a user's request):
// OpenStreetMap Nominatim, kept under its fair-use limit of 1 request a second.
const NOMINATIM_URL = 'https://nominatim.openstreetmap.org/search';
const nominatimState = globalThis as unknown as { __nominatimNext?: number };

async function nominatimLocate(locality: string, city: string): Promise<{ lat: number; lng: number } | null> {
  const parts = locality.split(',').map((p) => p.trim()).filter((p) => p.length >= 3);
  // Full text first, then each part on its own ("Saarthi Homes, Uttam Nagar" -> "Uttam Nagar").
  const queries = Array.from(new Set([`${locality}, ${city}`, ...parts.map((p) => `${p}, ${city}`)])).slice(0, 3);
  for (const q of queries) {
    const wait = (nominatimState.__nominatimNext ?? 0) - Date.now();
    if (wait > 0) await new Promise((r) => setTimeout(r, wait));
    nominatimState.__nominatimNext = Date.now() + 1100;
    try {
      const params = new URLSearchParams({ q, format: 'jsonv2', limit: '1', countrycodes: 'in' });
      const res = await fetch(`${NOMINATIM_URL}?${params.toString()}`, {
        headers: { 'User-Agent': 'ListMe/1.0 (+https://listme-sable.vercel.app)', Accept: 'application/json' },
        signal: AbortSignal.timeout(5000),
        cache: 'no-store',
      });
      if (!res.ok) {
        console.error('[approx-location] Nominatim HTTP', res.status);
        return null;
      }
      const hits = (await res.json()) as { lat?: string; lon?: string }[];
      const lat = Number(hits[0]?.lat);
      const lng = Number(hits[0]?.lon);
      if (isValidIndiaPoint(lat, lng)) return approxPoint(lat, lng);
    } catch (err) {
      console.error('[approx-location] Nominatim failed:', err instanceof Error ? err.message : err);
      return null;
    }
  }
  return null;
}

/**
 * Listings saved without a map pin (typed locality, older listings) never show
 * on the search map. Give them the rounded centre of their locality so they do.
 * Only fills empty coordinates; an owner's own pin is never replaced.
 */
export async function fillMissingListingCoords(ids: string[]): Promise<number> {
  if (ids.length === 0) return 0;
  const rows = await prisma.listing.findMany({
    where: { id: { in: ids.slice(0, 50) }, OR: [{ latitude: null }, { longitude: null }] },
    select: { id: true, locality: true, city: true },
  });
  const cache = new Map<string, { lat: number; lng: number } | null>();
  let filled = 0;
  for (const row of rows) {
    const key = `${row.locality.trim().toLowerCase()}|${row.city.trim().toLowerCase()}`;
    if (!cache.has(key)) {
      const area = await approxListingArea({ latitude: null, longitude: null, locality: row.locality, city: row.city });
      cache.set(key, area ? { lat: area.lat, lng: area.lng } : await nominatimLocate(row.locality, row.city));
    }
    const point = cache.get(key);
    if (!point) continue;
    try {
      const res = await prisma.listing.updateMany({
        where: { id: row.id, OR: [{ latitude: null }, { longitude: null }] },
        data: { latitude: point.lat, longitude: point.lng },
      });
      filled += res.count;
    } catch (err) {
      console.error('[approx-location] saving coordinates failed:', err instanceof Error ? err.message : err);
    }
  }
  return filled;
}

// Rough centres of the cities ListMe lists in, for listings whose locality
// could not be located yet. Used only for the search map, never saved.
const CITY_CENTRES: Record<string, [number, number]> = {
  delhi: [28.61, 77.21], 'new delhi': [28.61, 77.21], 'delhi ncr': [28.61, 77.21],
  noida: [28.54, 77.39], 'greater noida': [28.47, 77.5], gurgaon: [28.46, 77.03], gurugram: [28.46, 77.03],
  ghaziabad: [28.67, 77.45], faridabad: [28.41, 77.32], mumbai: [19.08, 72.88], 'navi mumbai': [19.03, 73.03],
  thane: [19.22, 72.98], pune: [18.52, 73.86], bangalore: [12.97, 77.59], bengaluru: [12.97, 77.59],
  hyderabad: [17.39, 78.49], chennai: [13.08, 80.27], kolkata: [22.57, 88.36], ahmedabad: [23.02, 72.57],
  jaipur: [26.91, 75.79], lucknow: [26.85, 80.95], chandigarh: [30.73, 76.78], indore: [22.72, 75.86],
  kochi: [9.93, 76.27], bhopal: [23.26, 77.41], nagpur: [21.15, 79.09], surat: [21.17, 72.83],
  coimbatore: [11.02, 76.96], visakhapatnam: [17.69, 83.22], patna: [25.59, 85.14], gorakhpur: [26.76, 83.37],
  dehradun: [30.32, 78.03], mohali: [30.7, 76.72], vadodara: [22.31, 73.18], mysore: [12.3, 76.64],
};

/**
 * A point inside the listing's city, spread by a few km per listing so pins
 * in the same city don't sit on top of each other. Null for unknown cities.
 */
export function cityFallbackPoint(city: string, seed: string): { lat: number; lng: number } | null {
  const centre = CITY_CENTRES[city.trim().toLowerCase()];
  if (!centre) return null;
  let h = 0;
  for (let i = 0; i < seed.length; i++) h = (h * 31 + seed.charCodeAt(i)) | 0;
  const a = ((h >>> 0) % 360) * (Math.PI / 180);
  const r = 0.01 + (((h >>> 9) % 100) / 100) * 0.03; // ~1-4 km
  return approxPoint(centre[0] + r * Math.sin(a), centre[1] + r * Math.cos(a));
}
