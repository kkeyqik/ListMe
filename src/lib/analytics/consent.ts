/**
 * Visitor consent for analytics (India DPDP Act 2023: consent must be free,
 * specific, informed and as easy to withdraw as to give).
 *
 * "necessary" always runs: error reports, the per-listing view counter (no
 * visitor id), and cookieless Vercel Web Analytics / Speed Insights.
 * "analytics" is opt-in: first-party product events with a random visitor id,
 * campaign (UTM) attribution, and Google Analytics.
 *
 * Browser-only module; every function is a no-op on the server.
 */

export const CONSENT_KEY = 'listme_consent';
export const CONSENT_EVENT = 'listme:consent';
export const OPEN_CONSENT_EVENT = 'listme:open-consent';
const CONSENT_VERSION = 1;

export type ConsentState = 'granted' | 'denied' | 'unset';

interface StoredConsent {
  v: number;
  analytics: boolean;
  at: string;
}

export function getConsent(): ConsentState {
  if (typeof window === 'undefined') return 'unset';
  try {
    const raw = window.localStorage.getItem(CONSENT_KEY);
    if (!raw) return 'unset';
    const parsed = JSON.parse(raw) as Partial<StoredConsent>;
    if (parsed.v !== CONSENT_VERSION || typeof parsed.analytics !== 'boolean') return 'unset';
    return parsed.analytics ? 'granted' : 'denied';
  } catch {
    return 'unset';
  }
}

export function hasAnalyticsConsent(): boolean {
  return getConsent() === 'granted';
}

export function setConsent(analytics: boolean) {
  if (typeof window === 'undefined') return;
  try {
    const value: StoredConsent = { v: CONSENT_VERSION, analytics, at: new Date().toISOString() };
    window.localStorage.setItem(CONSENT_KEY, JSON.stringify(value));
  } catch {
    // Private mode or full storage: the choice lasts for this page only.
  }
  window.dispatchEvent(new CustomEvent<ConsentState>(CONSENT_EVENT, { detail: analytics ? 'granted' : 'denied' }));
}

/** Opens the consent banner again (footer "Cookie preferences" link). */
export function openConsentSettings() {
  if (typeof window === 'undefined') return;
  window.dispatchEvent(new Event(OPEN_CONSENT_EVENT));
}
