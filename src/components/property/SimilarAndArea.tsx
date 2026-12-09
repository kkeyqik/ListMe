'use client';

import React, { useEffect, useState } from 'react';
import Link from 'next/link';
import dynamic from 'next/dynamic';
import { MapPin, Bed, Square, Building } from 'lucide-react';
import { track } from '@/lib/analytics/client';
import styles from './PropertyExtras.module.css';
import { formatPlace } from '@/lib/format-place';

const LeafletMap = dynamic(() => import('@/components/map/LeafletMap').then((m) => m.LeafletMap), {
  ssr: false,
  loading: () => <div className={styles.mapPlaceholder} aria-hidden="true" />,
});

interface SimilarListing {
  id: string;
  title: string;
  listingFor: 'SALE' | 'RENT';
  propertyType: string;
  city: string;
  locality: string;
  bedrooms: number | null;
  carpetArea: number | null;
  plotArea: number | null;
  askingPrice: string;
  imageUrl: string | null;
}

interface Area {
  lat: number;
  lng: number;
  source: 'listing' | 'locality';
}

export function formatShortPrice(price: string | number, rent: boolean): string {
  const val = typeof price === 'number' ? price : parseFloat(price);
  if (!Number.isFinite(val)) return '';
  let s: string;
  if (val >= 10000000) s = `₹${(val / 10000000).toFixed(val >= 100000000 ? 0 : 2).replace(/\.00$/, '')} Cr`;
  else if (val >= 100000) s = `₹${(val / 100000).toFixed(val >= 1000000 ? 0 : 1).replace(/\.0$/, '')} L`;
  else if (val >= 1000) s = `₹${Math.round(val / 1000)}K`;
  else s = `₹${val}`;
  return rent ? `${s}/mo` : s;
}

export interface PropertyPoster {
  accountType: 'OWNER' | 'AGENT' | 'BUILDER';
  companyName: string | null;
  reraNumber: string | null;
}

export interface PropertyExtras {
  listings: SimilarListing[];
  area: Area | null;
  poster: PropertyPoster | null;
}

/** Fetches similar listings, the approximate area and who posted it, once per listing. */
export function usePropertyExtras(listingId: string, enabled: boolean): PropertyExtras | null {
  const [data, setData] = useState<PropertyExtras | null>(null);
  useEffect(() => {
    if (!enabled) return;
    let cancelled = false;
    fetch(`/api/listings/${listingId}/similar`)
      .then((r) => (r.ok ? r.json() : null))
      .then((json) => {
        if (!cancelled) {
          setData(json ? { listings: json.listings || [], area: json.area || null, poster: json.poster || null } : { listings: [], area: null, poster: null });
        }
      })
      .catch(() => {
        if (!cancelled) setData({ listings: [], area: null, poster: null });
      });
    return () => {
      cancelled = true;
    };
  }, [listingId, enabled]);
  return data;
}

export function PropertyAreaMap({ area, locality, city }: { area: Area | null; locality: string; city: string }) {
  if (!area) return null;
  const osmLink = `https://www.openstreetmap.org/?mlat=${area.lat}&mlon=${area.lng}#map=14/${area.lat}/${area.lng}`;
  return (
    <section className={styles.section} aria-labelledby="area-map-title">
      <h2 id="area-map-title" className={styles.sectionTitle}>Location</h2>
      <p className={styles.sectionSub}>
        <MapPin size={14} aria-hidden="true" /> Approximate area in {formatPlace(locality, city)}. The exact address is shared once you tap I&apos;m Interested.
      </p>
      <div className={styles.mapBox}>
        <LeafletMap area={{ lat: area.lat, lng: area.lng, radiusM: area.source === 'listing' ? 600 : 1200 }} ariaLabel={`Map of the area around ${locality}, ${city}`} />
      </div>
      <a className={styles.mapLink} href={osmLink} target="_blank" rel="noopener noreferrer">Open larger map</a>
    </section>
  );
}

export function SimilarListings({ listings }: { listings: SimilarListing[] }) {
  if (listings.length === 0) return null;
  return (
    <section className={styles.section} aria-labelledby="similar-title">
      <h2 id="similar-title" className={styles.sectionTitle}>Similar properties</h2>
      <ul className={styles.similarGrid}>
        {listings.map((l) => {
          const area = l.carpetArea || l.plotArea;
          return (
            <li key={l.id}>
              <Link
                href={`/property/${l.id}`}
                className={styles.similarCard}
                onClick={() => track('listing_similar_click', { listingId: l.id })}
              >
                <div className={styles.similarImage}>
                  {l.imageUrl ? (
                    // eslint-disable-next-line @next/next/no-img-element
                    <img src={l.imageUrl} alt="" loading="lazy" />
                  ) : (
                    <Building size={28} aria-hidden="true" />
                  )}
                  <span className={styles.similarPrice}>{formatShortPrice(l.askingPrice, l.listingFor === 'RENT')}</span>
                </div>
                <div className={styles.similarBody}>
                  <span className={styles.similarTitle}>{l.title}</span>
                  <span className={styles.similarMeta}>
                    <MapPin size={12} aria-hidden="true" /> {formatPlace(l.locality, l.city)}
                  </span>
                  <span className={styles.similarMeta}>
                    {l.bedrooms ? (<><Bed size={12} aria-hidden="true" /> {l.bedrooms} BHK&nbsp;&nbsp;</>) : null}
                    {area ? (<><Square size={12} aria-hidden="true" /> {area} sqft</>) : null}
                  </span>
                </div>
              </Link>
            </li>
          );
        })}
      </ul>
    </section>
  );
}

/** Map of the approximate area plus similar live listings. */
export function SimilarAndArea({ data, locality, city }: { data: PropertyExtras | null; locality: string; city: string }) {
  if (!data) return null;
  return (
    <>
      <PropertyAreaMap area={data.area} locality={locality} city={city} />
      <SimilarListings listings={data.listings} />
    </>
  );
}
