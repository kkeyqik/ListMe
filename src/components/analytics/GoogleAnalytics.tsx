'use client';

import React, { useEffect, useState } from 'react';
import Script from 'next/script';
import { useSettings } from '@/context/SettingsContext';
import { CONSENT_EVENT, getConsent, type ConsentState } from '@/lib/analytics/consent';

/**
 * Google Analytics 4, loaded only after the visitor accepts analytics.
 * The ID comes from NEXT_PUBLIC_GA_ID or the admin Settings page.
 * Product events are mirrored to it by src/lib/analytics/client.ts.
 */
export function GoogleAnalytics() {
  const { settings } = useSettings();
  const [consent, setConsentState] = useState<ConsentState>('unset');

  useEffect(() => {
    setConsentState(getConsent());
    const onChange = (e: Event) => setConsentState((e as CustomEvent<ConsentState>).detail);
    window.addEventListener(CONSENT_EVENT, onChange);
    return () => window.removeEventListener(CONSENT_EVENT, onChange);
  }, []);

  const gaId = process.env.NEXT_PUBLIC_GA_ID || settings.googleAnalyticsId;

  if (consent !== 'granted') return null;
  if (!gaId || typeof gaId !== 'string' || !gaId.trim() || gaId.trim() === 'undefined') {
    return null;
  }

  const cleanGaId = gaId.trim();

  // The ID is interpolated into an inline script, so accept only real GA/GTM IDs.
  if (!/^(G|UA|GT|AW)-[A-Z0-9-]{4,20}$/i.test(cleanGaId)) {
    return null;
  }

  return (
    <>
      <Script
        src={`https://www.googletagmanager.com/gtag/js?id=${cleanGaId}`}
        strategy="afterInteractive"
      />
      <Script id="google-analytics" strategy="afterInteractive">
        {`
          window.dataLayer = window.dataLayer || [];
          function gtag(){dataLayer.push(arguments);}
          gtag('js', new Date());
          gtag('config', '${cleanGaId}', {
            page_path: window.location.pathname,
            anonymize_ip: true,
          });
        `}
      </Script>
    </>
  );
}
