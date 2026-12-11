import React from 'react';
import type { Metadata } from 'next';
import Link from 'next/link';
import { notFound } from 'next/navigation';
import { MapPin, Bed, Square, Building } from 'lucide-react';
import { Header, Footer } from '@/components/layout';
import { Breadcrumbs } from '@/components/ui';
import { serializeJsonLd } from '@/lib/json-ld';
import { formatPlace } from '@/lib/format-place';
import { absoluteUrl } from '@/lib/site-url';
import { DEFAULT_OG_IMAGE } from '@/lib/page-metadata';
import { cityPagePath, formatInr, isDeal, resolveLocation, seoListings, type Deal } from '@/lib/seo-pages';
import styles from './seo.module.css';

// Rendered on first request, then cached and refreshed every 30 minutes.
export const revalidate = 1800;

interface Props {
  params: Promise<{ deal: string; city: string; locality?: string[] }>;
}

async function load(params: Props['params']) {
  const { deal, city, locality } = await params;
  if (!isDeal(deal) || (locality && locality.length > 1)) return null;
  const loc = await resolveLocation(city, locality?.[0]);
  if (!loc) return null;
  const data = await seoListings(deal, loc.city, loc.locality);
  return { deal: deal as Deal, ...loc, ...data };
}

function titleFor(deal: Deal, city: string, locality: string | null) {
  const place = formatPlace(locality, city);
  return deal === 'rent' ? `Property for Rent in ${place}` : `Property for Sale in ${place}`;
}

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const d = await load(params);
  if (!d) return { title: 'Page not found | ListMe', robots: { index: false, follow: false } };
  const heading = titleFor(d.deal, d.city, d.locality);
  const count = d.total;
  const title = `${heading}${count ? ` (${count} ${count === 1 ? 'listing' : 'listings'})` : ''} | No Brokerage | ListMe`;
  const description = count
    ? `${count} ${d.deal === 'rent' ? 'rental ' : ''}${count === 1 ? 'property' : 'properties'} in ${formatPlace(d.locality, d.city)} listed directly by owners on ListMe.${d.minPrice ? ` Prices from ${formatInr(d.minPrice, d.deal === 'rent')}.` : ''} Zero brokerage.`
    : `Find flats, houses and plots ${d.deal === 'rent' ? 'for rent' : 'for sale'} in ${d.city} directly from owners on ListMe. Zero brokerage.`;
  const path = cityPagePath(d.deal, d.city, d.locality ?? undefined);
  return {
    title,
    description: description.replace(/\s+/g, ' '),
    alternates: { canonical: path },
    // Thin pages (no listings) should not compete in search results.
    robots: count ? undefined : { index: false, follow: true },
    openGraph: { title: heading, description, url: path, siteName: 'ListMe', locale: 'en_IN', type: 'website', images: [DEFAULT_OG_IMAGE] },
    twitter: { card: 'summary_large_image', title: heading, description, images: [DEFAULT_OG_IMAGE.url] },
  };
}

export default async function SeoLocationPage({ params }: Props) {
  const d = await load(params);
  if (!d) notFound();

  const rent = d.deal === 'rent';
  const heading = titleFor(d.deal, d.city, d.locality);
  const listingFor = rent ? 'RENT' : 'SALE';
  const localities = [...d.localities.entries()]
    .filter(([name]) => d.cityRows.some((r) => r.locality === name && r.listingFor === listingFor))
    .map(([name]) => ({
      name,
      count: d.cityRows.filter((r) => r.locality === name && r.listingFor === listingFor).reduce((a, r) => a + r.count, 0),
    }))
    .sort((a, b) => b.count - a.count)
    .slice(0, 40);
  const otherDeal: Deal = rent ? 'sale' : 'rent';
  const searchHref = `/listings?type=${d.deal}&city=${encodeURIComponent(d.city)}${d.locality ? `&locality=${encodeURIComponent(d.locality)}` : ''}`;

  const crumbs = [
    { label: rent ? 'Rent' : 'Buy', href: `/listings?type=${d.deal}` },
    ...(d.locality
      ? [{ label: d.city, href: cityPagePath(d.deal, d.city) }, { label: d.locality }]
      : [{ label: d.city }]),
  ];

  // Breadcrumbs renders its own BreadcrumbList JSON-LD.
  const jsonLd = [
    {
      '@context': 'https://schema.org',
      '@type': 'ItemList',
      name: heading,
      numberOfItems: d.total,
      itemListElement: d.listings.map((l, i) => ({
        '@type': 'ListItem',
        position: i + 1,
        url: absoluteUrl(`/property/${l.id}`),
        name: l.title,
      })),
    },
  ];

  return (
    <div className={styles.shell}>
      <script type="application/ld+json" dangerouslySetInnerHTML={{ __html: serializeJsonLd(jsonLd) }} />
      <Header />
      <main className={`container ${styles.main}`}>
        <Breadcrumbs items={crumbs} />
        <header className={styles.hero}>
          <h1>{heading}</h1>
          <p>
            {d.total > 0 ? (
              <>
                {d.total} {d.total === 1 ? 'property' : 'properties'} listed directly by owners
                {d.minPrice != null && d.maxPrice != null && (
                  <> · {formatInr(d.minPrice, rent)} to {formatInr(d.maxPrice, rent)}</>
                )}
                {' '}· Zero brokerage
              </>
            ) : (
              <>No live listings here yet. New owner listings go live every day.</>
            )}
          </p>
          <div className={styles.heroActions}>
            <Link href={searchHref} className={styles.primaryBtn}>Filter these results</Link>
            <Link href={cityPagePath(otherDeal, d.city, d.locality ?? undefined)} className={styles.ghostBtn}>
              {otherDeal === 'rent' ? 'For rent' : 'For sale'} in {d.locality || d.city}
            </Link>
          </div>
        </header>

        {d.listings.length > 0 && (
          <ul className={styles.grid}>
            {d.listings.map((l) => {
              const area = l.carpetArea || l.plotArea;
              const img = l.images[0]?.imageUrl;
              return (
                <li key={l.id}>
                  <Link href={`/property/${l.id}`} className={styles.card}>
                    <div className={styles.cardImage}>
                      {img ? (
                        // eslint-disable-next-line @next/next/no-img-element
                        <img src={img} alt={l.title} loading="lazy" />
                      ) : (
                        <Building size={32} aria-hidden="true" />
                      )}
                      <span className={styles.price}>{formatInr(Number(l.askingPrice), rent)}</span>
                    </div>
                    <div className={styles.cardBody}>
                      <h2 className={styles.cardTitle}>{l.title}</h2>
                      <span className={styles.meta}><MapPin size={13} aria-hidden="true" /> {l.locality}, {l.city}</span>
                      <span className={styles.meta}>
                        {l.bedrooms ? (<><Bed size={13} aria-hidden="true" /> {l.bedrooms} BHK&nbsp;&nbsp;</>) : null}
                        {area ? (<><Square size={13} aria-hidden="true" /> {area} sqft</>) : null}
                      </span>
                    </div>
                  </Link>
                </li>
              );
            })}
          </ul>
        )}

        {d.total > d.listings.length && (
          <div className={styles.more}>
            <Link href={searchHref} className={styles.primaryBtn}>See all {d.total} properties</Link>
          </div>
        )}

        {!d.locality && localities.length > 0 && (
          <section className={styles.links} aria-labelledby="localities-title">
            <h2 id="localities-title">Popular localities in {d.city}</h2>
            <ul>
              {localities.map((l) => (
                <li key={l.name}>
                  <Link href={cityPagePath(d.deal, d.city, l.name)}>
                    {rent ? 'Rent' : 'Buy'} in {l.name} <span>({l.count})</span>
                  </Link>
                </li>
              ))}
            </ul>
          </section>
        )}

        <section className={styles.about} aria-labelledby="about-title">
          <h2 id="about-title">{rent ? 'Renting' : 'Buying'} in {formatPlace(d.locality, d.city)} on ListMe</h2>
          <p>
            Every listing on ListMe is posted by the owner (or a RERA-registered agent or builder, clearly marked) and
            checked by our team before it goes live. You contact the owner directly, so there is no brokerage to pay.
            Always visit the property and check original documents before you pay anything.
          </p>
        </section>
      </main>
      <Footer />
    </div>
  );
}
