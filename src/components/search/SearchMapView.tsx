'use client';

import React, { useEffect, useMemo, useState } from 'react';
import dynamic from 'next/dynamic';
import type { MapBounds, MapPoint } from '@/components/map/LeafletMap';
import styles from './SearchMapView.module.css';

const LeafletMap = dynamic(() => import('@/components/map/LeafletMap').then((m) => m.LeafletMap), {
  ssr: false,
  loading: () => <div className={styles.placeholder} aria-hidden="true" />,
});

interface ApiPoint {
  id: string;
  title: string;
  listingFor: 'SALE' | 'RENT';
  askingPrice: string;
  locality: string;
  city: string;
  bedrooms: number | null;
  lat: number;
  lng: number;
}

function shortPrice(price: string, rent: boolean): string {
  const v = parseFloat(price);
  if (!Number.isFinite(v)) return '';
  let s: string;
  if (v >= 10000000) s = `₹${(v / 10000000).toFixed(1).replace(/\.0$/, '')}Cr`;
  else if (v >= 100000) s = `₹${(v / 100000).toFixed(v >= 1000000 ? 0 : 1).replace(/\.0$/, '')}L`;
  else if (v >= 1000) s = `₹${Math.round(v / 1000)}K`;
  else s = `₹${v}`;
  return rent ? `${s}/mo` : s;
}

interface SearchMapViewProps {
  /** Query string for /api/listings (filters already applied, no paging) */
  query: string;
  /** True when the results are limited to a map area */
  hasArea: boolean;
  onSearchArea: (bounds: MapBounds) => void;
  onClearArea: () => void;
}

export function SearchMapView({ query, hasArea, onSearchArea, onClearArea }: SearchMapViewProps) {
  const [points, setPoints] = useState<ApiPoint[]>([]);
  const [meta, setMeta] = useState<{ total: number; mapped: number; truncated: boolean; cityLevel?: number } | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState(false);
  const [pendingBounds, setPendingBounds] = useState<MapBounds | null>(null);

  useEffect(() => {
    const controller = new AbortController();
    setLoading(true);
    setError(false);
    setPendingBounds(null);
    fetch(`/api/listings?${query}${query ? '&' : ''}view=map`, { signal: controller.signal })
      .then(async (res) => {
        if (!res.ok) throw new Error(String(res.status));
        const data = await res.json();
        setPoints(data.points || []);
        setMeta(data.meta || null);
      })
      .catch((err) => {
        if (err?.name !== 'AbortError') setError(true);
      })
      .finally(() => {
        if (!controller.signal.aborted) setLoading(false);
      });
    return () => controller.abort();
  }, [query]);

  const mapPoints: MapPoint[] = useMemo(
    () =>
      points.map((p) => ({
        id: p.id,
        lat: p.lat,
        lng: p.lng,
        label: shortPrice(p.askingPrice, p.listingFor === 'RENT'),
        title: `${p.bedrooms ? `${p.bedrooms} BHK · ` : ''}${p.title} · ${p.locality}, ${p.city}`,
        href: `/property/${p.id}`,
      })),
    [points]
  );

  const unmapped = meta ? meta.total - meta.mapped : 0;

  return (
    <div className={styles.wrap}>
      <div className={styles.mapArea}>
        <LeafletMap
          points={mapPoints}
          fitPoints={!hasArea}
          onMoveEnd={(b) => setPendingBounds(b)}
          ariaLabel="Map of matching properties. Pins show approximate areas and prices."
        />
        {pendingBounds && (
          <button type="button" className={styles.areaButton} onClick={() => onSearchArea(pendingBounds)}>
            Search this area
          </button>
        )}
        {loading && <div className={styles.status} role="status">Loading map…</div>}
      </div>
      <div className={styles.footer} aria-live="polite">
        {error ? (
          <span>The map could not be loaded. Try again in a moment.</span>
        ) : meta ? (
          <span>
            {meta.mapped} of {meta.total} {meta.total === 1 ? 'property' : 'properties'} on the map
            {meta.truncated ? ' (showing the first 500)' : ''}
            {unmapped > 0 ? `. ${unmapped} without a map location are in the list view.` : '.'} Pins show the approximate area only
            {meta.cityLevel ? `, and ${meta.cityLevel} are placed near the city centre until their area is located.` : '.'}
          </span>
        ) : null}
        {hasArea && (
          <button type="button" className={styles.clearButton} onClick={onClearArea}>
            Clear map area
          </button>
        )}
      </div>
    </div>
  );
}
