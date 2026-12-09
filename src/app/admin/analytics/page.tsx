'use client';

import React, { useEffect, useState } from 'react';
import Link from 'next/link';
import { DailyBars, RankedBars } from '@/components/analytics/Charts';
import type { AdminAnalyticsResponse } from '@/app/api/admin/analytics/route';
import styles from './analytics.module.css';

const RANGES = [7, 30, 90] as const;

const VITAL_LIMITS: Record<string, { good: number; poor: number; unit: 'ms' | '' }> = {
  LCP: { good: 2500, poor: 4000, unit: 'ms' },
  INP: { good: 200, poor: 500, unit: 'ms' },
  CLS: { good: 0.1, poor: 0.25, unit: '' },
  FCP: { good: 1800, poor: 3000, unit: 'ms' },
  TTFB: { good: 800, poor: 1800, unit: 'ms' },
};

const fmt = (n: number) => n.toLocaleString('en-IN');

function Funnel({ steps }: { steps: { step: string; sessions: number }[] }) {
  if (steps.length === 0 || steps[0].sessions === 0) return <p className={styles.empty}>No data in this period yet</p>;
  const top = Math.max(1, steps[0].sessions);
  return (
    <ol className={styles.funnel}>
      {steps.map((s, i) => {
        const prev = i > 0 ? steps[i - 1].sessions : null;
        const rate = prev ? Math.round((s.sessions / prev) * 100) : null;
        return (
          <li key={s.step} className={styles.funnelRow}>
            <span>{s.step}</span>
            <span className={styles.funnelValue}>{fmt(s.sessions)}</span>
            <span className={styles.funnelRate}>{rate === null ? '' : `${rate}% of prev`}</span>
            <span className={styles.funnelTrack} aria-hidden="true">
              <span className={styles.funnelFill} style={{ width: `${Math.min(100, (s.sessions / top) * 100)}%` }} />
            </span>
          </li>
        );
      })}
    </ol>
  );
}

function Panel({ title, hint, children, wide }: { title: string; hint?: string; children: React.ReactNode; wide?: boolean }) {
  return (
    <section className={`${styles.panel} ${wide ? styles.panelWide : ''}`}>
      <h2 className={styles.panelTitle}>{title}</h2>
      {hint && <p className={styles.panelHint}>{hint}</p>}
      {children}
    </section>
  );
}

export default function AdminAnalyticsPage() {
  const [days, setDays] = useState<(typeof RANGES)[number]>(30);
  const [data, setData] = useState<AdminAnalyticsResponse | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    const controller = new AbortController();
    setLoading(true);
    setError(null);
    fetch(`/api/admin/analytics?days=${days}`, { signal: controller.signal, cache: 'no-store' })
      .then(async (res) => {
        const body = await res.json().catch(() => null);
        if (!res.ok) throw new Error((body as { message?: string } | null)?.message || `Could not load analytics (${res.status})`);
        setData(body as AdminAnalyticsResponse);
      })
      .catch((err: unknown) => {
        if ((err as { name?: string })?.name !== 'AbortError') setError(err instanceof Error ? err.message : 'Could not load analytics');
      })
      .finally(() => {
        if (!controller.signal.aborted) setLoading(false);
      });
    return () => controller.abort();
  }, [days]);

  const k = data?.kpis;
  const kpis: { label: string; value: number | undefined; hint?: string }[] = [
    { label: 'Visitors', value: k?.visitors, hint: 'who accepted analytics' },
    { label: 'Page views', value: k?.pageViews },
    { label: 'Listing views', value: k?.listingViews, hint: 'all visitors' },
    { label: 'Searches', value: k?.searches },
    { label: 'Enquiries', value: k?.enquiries },
    { label: 'New users', value: k?.newUsers },
    { label: 'Listings posted', value: k?.listingsPosted },
    { label: 'Saves', value: k?.saves },
    { label: 'Sessions', value: k?.sessions },
    { label: 'Errors logged', value: k?.errors },
  ];

  return (
    <div className={styles.container}>
      <div className={styles.header}>
        <div>
          <h1 className={styles.title}>Analytics</h1>
          <p className={styles.subText}>Traffic, search, enquiries, listing funnel, speed and errors. Times are IST.</p>
        </div>
        <div className={styles.ranges} role="group" aria-label="Date range">
          {RANGES.map((r) => (
            <button
              key={r}
              type="button"
              className={`${styles.range} ${days === r ? styles.rangeActive : ''}`}
              aria-pressed={days === r}
              onClick={() => setDays(r)}
            >
              {r} days
            </button>
          ))}
        </div>
      </div>

      {error && (
        <div className={styles.notice} role="alert">
          {error}
        </div>
      )}
      {data && !data.trackingReady && (
        <div className={styles.notice}>
          Event tracking is not switched on in the database yet, so visitor, funnel and speed figures are empty. Enquiries,
          sign-ups, listings, saves, searches and errors below are complete.
        </div>
      )}

      <div className={styles.kpis} aria-busy={loading}>
        {kpis.map((item) => (
          <div key={item.label} className={styles.kpi}>
            <span className={styles.kpiValue}>{item.value === undefined ? '–' : fmt(item.value)}</span>
            <span className={styles.kpiLabel}>{item.label}</span>
            {item.hint && <span className={styles.kpiHint}>{item.hint}</span>}
          </div>
        ))}
      </div>

      {data && (
        <>
          <div className={styles.grid2}>
            <Panel title="Traffic per day" hint="Page views and unique visitors (visitors who accepted analytics).">
              <DailyBars
                points={data.daily.map((d) => ({ date: d.date, primary: d.pageViews, secondary: d.visitors }))}
                primaryLabel="Page views"
                secondaryLabel="Visitors"
              />
            </Panel>
            <Panel title="Enquiries and sign-ups per day" hint="From the database, so every user is counted.">
              <DailyBars
                points={data.daily.map((d) => ({ date: d.date, primary: d.enquiries, secondary: d.signups }))}
                primaryLabel="Enquiries"
                secondaryLabel="Sign-ups"
              />
            </Panel>
          </div>

          <div className={styles.grid3}>
            <Panel title="Seeker funnel" hint="Sessions reaching each step.">
              <Funnel steps={data.enquiryFunnel} />
            </Panel>
            <Panel title="Post-property funnel" hint="Where owners drop off in the listing form.">
              <Funnel steps={data.postFunnel} />
            </Panel>
            <Panel title="Sign-in funnel" hint="Sign-in page only (Google and pop-up sign-ins are not included).">
              <Funnel steps={data.signInFunnel} />
            </Panel>
          </div>

          <div className={styles.grid3}>
            <Panel title="Traffic sources" hint="Sessions by campaign source or referring site.">
              <RankedBars rows={data.sources.map((r) => ({ label: r.label, value: r.value }))} />
            </Panel>
            <Panel title="Campaigns" hint="Sessions from links tagged with utm_campaign.">
              <RankedBars rows={data.campaigns} empty="No tagged campaigns yet" />
            </Panel>
            <Panel title="Devices">
              <RankedBars rows={data.devices} />
            </Panel>
          </div>

          <div className={styles.grid3}>
            <Panel title="Top searched cities" hint="All searches, from the server log.">
              <RankedBars rows={data.searchCities} empty="No searches yet" />
            </Panel>
            <Panel title="Searches with no results" hint="Demand you have no listings for yet.">
              <RankedBars rows={data.zeroResultSearches} empty="Every search found listings" />
            </Panel>
            <Panel title="Top search words">
              <RankedBars rows={data.searchQueries} empty="No keyword searches yet" />
            </Panel>
          </div>

          <Panel title="Most viewed listings" hint="Views and enquiries in this period." wide>
            {data.topListings.length === 0 ? (
              <p className={styles.empty}>No listing views in this period yet</p>
            ) : (
              <div className={styles.tableWrap}>
                <table className={styles.table}>
                  <thead>
                    <tr>
                      <th scope="col">Listing</th>
                      <th scope="col" className={styles.num}>Views</th>
                      <th scope="col" className={styles.num}>Enquiries</th>
                      <th scope="col" className={styles.num}>Rate</th>
                    </tr>
                  </thead>
                  <tbody>
                    {data.topListings.map((l) => (
                      <tr key={l.id}>
                        <td>
                          <Link href={`/property/${l.id}`} className={styles.link}>
                            {l.title}
                          </Link>
                          <div className={styles.muted}>{l.city}</div>
                        </td>
                        <td className={styles.num}>{fmt(l.views)}</td>
                        <td className={styles.num}>{fmt(l.enquiries)}</td>
                        <td className={styles.num}>{l.views ? `${Math.round((l.enquiries / l.views) * 1000) / 10}%` : '–'}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </Panel>

          <div className={styles.grid3}>
            <Panel title="Top pages">
              <RankedBars rows={data.topPages} />
            </Panel>
            <Panel title="Top locations" hint="Approximate city of the visitor.">
              <RankedBars rows={data.regions} />
            </Panel>
            <Panel title="Listing form problems" hint="Validation errors that stopped owners on a step.">
              <RankedBars rows={data.postErrors} empty="No form errors recorded" />
            </Panel>
          </div>

          <Panel title="Page speed (Core Web Vitals, 75th percentile)" hint="Sampled from one in four page loads. Green is good." wide>
            {data.webVitals.length === 0 ? (
              <p className={styles.empty}>No samples in this period yet</p>
            ) : (
              <div className={styles.vitals}>
                {data.webVitals.map((v) => {
                  const lim = VITAL_LIMITS[v.metric];
                  const cls = !lim ? '' : v.p75 <= lim.good ? styles.good : v.p75 <= lim.poor ? styles.ni : styles.poor;
                  const value = v.metric === 'CLS' ? v.p75.toFixed(3) : `${fmt(Math.round(v.p75))} ms`;
                  return (
                    <div key={v.metric} className={styles.vital}>
                      <span className={styles.vitalName}>{v.metric}</span>
                      <span className={`${styles.vitalValue} ${cls}`}>{value}</span>
                      <span className={styles.muted}>
                        {fmt(v.samples)} samples, {v.samples ? Math.round((v.good / v.samples) * 100) : 0}% good
                      </span>
                    </div>
                  );
                })}
              </div>
            )}
          </Panel>

          <div className={styles.grid2}>
            <Panel title="Errors by source" hint="Browser and server errors logged in this period.">
              <RankedBars rows={data.errorsBySource} empty="No errors logged" />
            </Panel>
            <Panel title="Latest errors" hint="Full details are in the Activity Log (super admins).">
              {data.recentErrors.length === 0 ? (
                <p className={styles.empty}>Nothing to show</p>
              ) : (
                <div className={styles.tableWrap}>
                  <table className={styles.table}>
                    <thead>
                      <tr>
                        <th scope="col">When</th>
                        <th scope="col">Error</th>
                      </tr>
                    </thead>
                    <tbody>
                      {data.recentErrors.map((e) => (
                        <tr key={`${e.at}-${e.message}`}>
                          <td className={styles.muted}>
                            {new Date(e.at).toLocaleString('en-IN', { timeZone: 'Asia/Kolkata', dateStyle: 'short', timeStyle: 'short' })}
                          </td>
                          <td>
                            <div className={styles.errorMsg}>{e.message}</div>
                            <div className={styles.muted}>
                              {e.source} · {e.page || 'unknown page'}
                            </div>
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              )}
            </Panel>
          </div>
        </>
      )}
    </div>
  );
}
