import { MetadataRoute } from 'next';
import { prisma } from '@/lib/prisma';
import { SITE_URL } from '@/lib/site-url';
import { cityPagePath, liveLocations } from '@/lib/seo-pages';

// Regenerate hourly so newly approved listings appear without a redeploy
// (sitemap.ts is otherwise cached at build time).
export const revalidate = 3600;

type StaticEntry = {
  path: string;
  changeFrequency: NonNullable<MetadataRoute.Sitemap[number]['changeFrequency']>;
  priority: number;
};

const STATIC_PAGES: StaticEntry[] = [
  { path: '', changeFrequency: 'daily', priority: 1.0 },
  { path: '/listings', changeFrequency: 'always', priority: 0.8 },
  { path: '/post-property', changeFrequency: 'monthly', priority: 0.7 },
  { path: '/about', changeFrequency: 'monthly', priority: 0.5 },
  { path: '/contact', changeFrequency: 'monthly', priority: 0.5 },
  { path: '/faq', changeFrequency: 'monthly', priority: 0.5 },
  { path: '/tips', changeFrequency: 'monthly', priority: 0.4 },
  { path: '/blog', changeFrequency: 'weekly', priority: 0.4 },
  { path: '/privacy', changeFrequency: 'yearly', priority: 0.3 },
  { path: '/terms', changeFrequency: 'yearly', priority: 0.3 },
];

export default async function sitemap(): Promise<MetadataRoute.Sitemap> {
  let listingUrls: MetadataRoute.Sitemap = [];

  try {
    const listings = await prisma.listing.findMany({
      where: { status: 'ACTIVE', owner: { status: 'ACTIVE' } },
      select: { id: true, updatedAt: true },
    });

    listingUrls = listings.map((l) => ({
      url: `${SITE_URL}/property/${l.id}`,
      lastModified: l.updatedAt,
      changeFrequency: 'weekly' as const,
      priority: 0.7,
    }));
  } catch {
    listingUrls = [];
  }

  // City and locality landing pages (only places with live listings).
  let locationUrls: MetadataRoute.Sitemap = [];
  try {
    const rows = await liveLocations();
    const seen = new Set<string>();
    for (const r of rows) {
      const deal = r.listingFor === 'RENT' ? 'rent' : 'sale';
      for (const path of [cityPagePath(deal, r.city), cityPagePath(deal, r.city, r.locality)]) {
        if (seen.has(path)) continue;
        seen.add(path);
        locationUrls.push({ url: `${SITE_URL}${path}`, changeFrequency: 'daily', priority: path.split('/').length > 4 ? 0.6 : 0.75 });
      }
    }
  } catch {
    locationUrls = [];
  }

  return [
    ...STATIC_PAGES.map((p) => ({
      url: `${SITE_URL}${p.path}`,
      changeFrequency: p.changeFrequency,
      priority: p.priority,
    })),
    ...locationUrls,
    ...listingUrls,
  ];
}
