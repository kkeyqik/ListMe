/**
 * "Locality, City" without repeating the city when the locality already
 * ends with it (some listings store "Whitefield, Bangalore" as the locality,
 * which showed as "Whitefield, Bangalore, Bangalore").
 */
export function formatPlace(locality?: string | null, city?: string | null): string {
  const loc = (locality || '').trim();
  const c = (city || '').trim();
  if (!loc) return c;
  if (!c) return loc;
  const parts = loc.split(',').map((p) => p.trim()).filter(Boolean);
  if (parts.some((p) => p.toLowerCase() === c.toLowerCase())) return parts.join(', ');
  return `${parts.join(', ')}, ${c}`;
}
