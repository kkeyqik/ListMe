'use client';

import { useEffect, useRef } from 'react';
import { usePathname } from 'next/navigation';
import { useReportWebVitals } from 'next/web-vitals';
import { captureAttribution, track } from '@/lib/analytics/client';

type WebVitalMetric = Parameters<Parameters<typeof useReportWebVitals>[0]>[0];

// Web Vitals: one in four page loads is enough for p75 per page, and keeps volume low.
const VITALS_SAMPLE = typeof window !== 'undefined' && Math.random() < 0.25;

const reportWebVital = (metric: WebVitalMetric) => {
  if (!VITALS_SAMPLE) return;
  track('web_vital', {
    metric: metric.name,
    value: metric.name === 'CLS' ? Math.round(metric.value * 1000) / 1000 : Math.round(metric.value),
    rating: metric.rating,
    nav: metric.navigationType,
  });
};

/** Page views on every route change, campaign attribution, and Web Vitals. */
export function AnalyticsProvider() {
  const pathname = usePathname();
  const lastPath = useRef<string | null>(null);

  useReportWebVitals(reportWebVital);

  useEffect(() => {
    captureAttribution();
  }, []);

  useEffect(() => {
    if (!pathname || lastPath.current === pathname) return;
    const first = lastPath.current === null;
    lastPath.current = pathname;
    track('page_view', { title: document.title.slice(0, 120), landing: first });
  }, [pathname]);

  // Clicks on links to other sites (social profiles, maps, partner links).
  useEffect(() => {
    const onClick = (e: MouseEvent) => {
      const target = e.target as Element | null;
      const link = target?.closest?.('a[href]') as HTMLAnchorElement | null;
      if (!link) return;
      try {
        const url = new URL(link.href, window.location.href);
        if (!/^https?:$/.test(url.protocol) || url.hostname === window.location.hostname) return;
        track('outbound_click', { host: url.hostname.replace(/^www\./, '') });
      } catch {
        // ignore malformed links
      }
    };
    document.addEventListener('click', onClick, { capture: true });
    return () => document.removeEventListener('click', onClick, { capture: true });
  }, []);

  return null;
}
