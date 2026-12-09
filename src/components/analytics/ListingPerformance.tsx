'use client';

import React, { useEffect, useState } from 'react';
import { DailyBars, RankedBars } from './Charts';
import type { ListingStatsResponse } from '@/app/api/listings/[id]/stats/route';
import styles from './ListingPerformance.module.css';

const RANGES = [7, 30, 90] as const;

const DEVICE_LABELS: Record<string, string> = { mobile: 'Mobile', desktop: 'Desktop', tablet: 'Tablet', unknown: 'Unknown' };

/** Owner-facing performance of one listing: views and enquiries per day, saves, where views come from. */
export function ListingPerformance({ listingId }: { listingId: string }) {
  const [days, setDays] = useState<(typeof RANGES)[number]>(30);
  const [stats, setStats] = useState<ListingStatsResponse | null>(null);
  const [failed, setFailed] = useState(false);

  useEffect(() => {
    const controller = new AbortController();
    setFailed(false);
    fetch(`/api/listings/${encodeURIComponent(listingId)}/stats?days=${days}`, { signal: controller.signal, cache: 'no-store' })
      .then(async (res) => {
        if (!res.ok) throw new Error(String(res.status));
        setStats((await res.json()) as ListingStatsResponse);
      })
      .catch((err: unknown) => {
        if ((err as { name?: string })?.name !== 'AbortError') setFailed(true);
      });
    return () => controller.abort();
  }, [listingId, days]);

  if (failed && !stats) return null;

  const t = stats?.totals;
  const tip =
    t && t.views >= 30 && t.enquiries === 0
      ? 'Plenty of people view this listing but nobody has enquired yet. Clear photos of every room and a fair price usually turn views into enquiries.'
      : t && t.views < 10 && stats && stats.days >= 30
        ? 'Few people have seen this listing. Share its link on WhatsApp and social media to reach more seekers.'
        : null;

  return (
    <section className={styles.panel} aria-labelledby="listing-performance-title">
      <div className={styles.header}>
        <h2 id="listing-performance-title" className={styles.title}>
          Performance
        </h2>
        <div className={styles.ranges} role="group" aria-label="Date range">
          {RANGES.map((r) => (
            <button
              key={r}
              type="button"
              className={`${styles.range} ${days === r ? styles.rangeActive : ''}`}
              aria-pressed={days === r}
              onClick={() => setDays(r)}
            >
              {r}d
            </button>
          ))}
        </div>
      </div>

      <div className={styles.kpis}>
        <div className={styles.kpi}>
          <span className={styles.kpiValue}>{t ? t.views.toLocaleString('en-IN') : '–'}</span>
          <span className={styles.kpiLabel}>Views, last {days} days</span>
        </div>
        <div className={styles.kpi}>
          <span className={styles.kpiValue}>{t ? t.enquiries.toLocaleString('en-IN') : '–'}</span>
          <span className={styles.kpiLabel}>Enquiries, last {days} days</span>
        </div>
        <div className={styles.kpi}>
          <span className={styles.kpiValue}>{t ? t.saves.toLocaleString('en-IN') : '–'}</span>
          <span className={styles.kpiLabel}>Saved by seekers</span>
        </div>
        <div className={styles.kpi}>
          <span className={styles.kpiValue}>{t?.conversionRate != null ? `${t.conversionRate}%` : '–'}</span>
          <span className={styles.kpiLabel}>Views that became enquiries</span>
        </div>
      </div>

      {stats && (
        <div className={styles.grid}>
          <div>
            <h3 className={styles.subTitle}>Views and enquiries per day</h3>
            <DailyBars
              points={stats.daily.map((d) => ({ date: d.date, primary: d.views, secondary: d.enquiries }))}
              primaryLabel="Views"
              secondaryLabel="Enquiries"
            />
          </div>
          <div>
            <h3 className={styles.subTitle}>Where views come from</h3>
            <RankedBars rows={stats.sources.map((s) => ({ label: s.label, value: s.views }))} empty="No views in this period yet" />
            <h3 className={`${styles.subTitle} ${styles.subTitleSpaced}`}>
              Devices
            </h3>
            <RankedBars
              rows={stats.devices.map((d) => ({ label: DEVICE_LABELS[d.label] || d.label, value: d.views }))}
              empty="No views in this period yet"
            />
          </div>
        </div>
      )}

      {tip && <p className={styles.tip}>{tip}</p>}
      {stats && (
        <p className={styles.note}>
          {stats.totals.viewsAllTime.toLocaleString('en-IN')} views since the listing went live. Your own visits are not counted.
          {!stats.trackingReady && ' Daily view history starts once tracking is switched on.'}
        </p>
      )}
    </section>
  );
}
