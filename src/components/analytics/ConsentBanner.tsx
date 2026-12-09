'use client';

import React, { useEffect, useState } from 'react';
import Link from 'next/link';
import { getConsent, OPEN_CONSENT_EVENT, setConsent } from '@/lib/analytics/consent';
import { track } from '@/lib/analytics/client';
import styles from './ConsentBanner.module.css';

/**
 * Asks once whether the visitor allows analytics. "Only necessary" is as easy
 * as "Accept", and the footer's "Cookie preferences" link reopens it.
 */
export function ConsentBanner() {
  const [open, setOpen] = useState(false);

  useEffect(() => {
    if (getConsent() === 'unset') setOpen(true);
    const reopen = () => setOpen(true);
    window.addEventListener(OPEN_CONSENT_EVENT, reopen);
    return () => window.removeEventListener(OPEN_CONSENT_EVENT, reopen);
  }, []);

  if (!open) return null;

  const choose = (analytics: boolean) => {
    setConsent(analytics);
    if (analytics) track('consent_update', { analytics: true });
    setOpen(false);
  };

  return (
    <div className={styles.banner} role="dialog" aria-modal="false" aria-labelledby="consent-title" aria-describedby="consent-text">
      <p id="consent-title" className={styles.title}>Help us improve ListMe</p>
      <p id="consent-text" className={styles.text}>
        We&apos;d like to measure how ListMe is used (pages visited, searches, which ad or link brought you here) to
        improve it. We never sell this data or use it for ads. You can change this any time from &quot;Cookie
        preferences&quot; in the footer. <Link href="/privacy#analytics">Privacy Policy</Link>
      </p>
      <div className={styles.actions}>
        <button type="button" className={`${styles.button} ${styles.secondary}`} onClick={() => choose(false)}>
          Only necessary
        </button>
        <button type="button" className={`${styles.button} ${styles.primary}`} onClick={() => choose(true)}>
          Accept analytics
        </button>
      </div>
    </div>
  );
}
