'use client';

/**
 * Browser-side event tracking.
 *
 *   import { track } from '@/lib/analytics/client';
 *   track('search', { city: 'Pune', results: 12 });
 *
 * Events are sent to /api/track (first-party, stored in Postgres) in small
 * batches, and mirrored to Google Analytics when it is loaded. Nothing is sent
 * until the visitor accepts analytics; events from before the choice wait in
 * memory and are sent on accept or dropped on decline.
 */

import { CONSENT_EVENT, getConsent, type ConsentState } from './consent';
import type { AnalyticsEventName, AnalyticsProps } from './events';

const ANON_KEY = 'listme_aid';
const SESSION_KEY = 'listme_sid';
const FIRST_TOUCH_KEY = 'listme_ft';
const SESSION_TOUCH_KEY = 'listme_st';
const SESSION_IDLE_MS = 30 * 60 * 1000;
const FLUSH_DELAY_MS = 2000;
const MAX_BATCH = 20;
const MAX_PENDING = 50;

export interface Attribution {
  source?: string;
  medium?: string;
  campaign?: string;
  term?: string;
  content?: string;
  referrer?: string;
  landing?: string;
}

interface QueuedEvent {
  name: AnalyticsEventName;
  ts: number;
  path: string;
  listingId?: string;
  props?: AnalyticsProps;
}

const queue: QueuedEvent[] = [];
let pending: QueuedEvent[] = []; // waiting for a consent choice
let flushTimer: number | null = null;
let listenersReady = false;

function randomId(): string {
  try {
    return crypto.randomUUID().replace(/-/g, '');
  } catch {
    return `${Date.now().toString(36)}${Math.random().toString(36).slice(2, 12)}`;
  }
}

function safeGet(storage: Storage, key: string): string | null {
  try {
    return storage.getItem(key);
  } catch {
    return null;
  }
}

function safeSet(storage: Storage, key: string, value: string) {
  try {
    storage.setItem(key, value);
  } catch {
    // Storage blocked: ids last for this page only.
  }
}

function getAnonId(): string {
  let id = safeGet(localStorage, ANON_KEY);
  if (!id) {
    id = randomId();
    safeSet(localStorage, ANON_KEY, id);
  }
  return id;
}

/** Session = 30 minutes without activity, per tab. */
function getSessionId(): string {
  const now = Date.now();
  const raw = safeGet(sessionStorage, SESSION_KEY);
  let id: string | null = null;
  if (raw) {
    const [sid, last] = raw.split('.');
    if (sid && Number(last) > now - SESSION_IDLE_MS) id = sid;
  }
  if (!id) id = randomId();
  safeSet(sessionStorage, SESSION_KEY, `${id}.${now}`);
  return id;
}

function clip(value: string | null | undefined, max = 100): string | undefined {
  const v = (value || '').trim();
  return v ? v.slice(0, max) : undefined;
}

function externalReferrer(): string | undefined {
  if (!document.referrer) return undefined;
  try {
    const ref = new URL(document.referrer);
    if (ref.hostname === window.location.hostname) return undefined;
    return ref.hostname.replace(/^www\./, '');
  } catch {
    return undefined;
  }
}

function readAttributionFromUrl(): Attribution | null {
  const params = new URLSearchParams(window.location.search);
  const referrer = externalReferrer();
  const source =
    clip(params.get('utm_source')) ||
    (params.get('gclid') ? 'google' : undefined) ||
    (params.get('fbclid') ? 'facebook' : undefined);
  const medium = clip(params.get('utm_medium')) || (params.get('gclid') ? 'cpc' : params.get('fbclid') ? 'social' : undefined);
  if (!source && !referrer) return null;
  return {
    source: source || referrer,
    medium: medium || (referrer ? 'referral' : undefined),
    campaign: clip(params.get('utm_campaign')),
    term: clip(params.get('utm_term')),
    content: clip(params.get('utm_content')),
    referrer,
    landing: window.location.pathname.slice(0, 200),
  };
}

function readJson<T>(storage: Storage, key: string): T | null {
  const raw = safeGet(storage, key);
  if (!raw) return null;
  try {
    return JSON.parse(raw) as T;
  } catch {
    return null;
  }
}

/**
 * Records where this visit came from (UTM tags, ad click ids, referring site).
 * Call once per page load. Stored only with analytics consent.
 */
export function captureAttribution() {
  if (typeof window === 'undefined' || getConsent() !== 'granted') return;
  const touch = readAttributionFromUrl();
  if (!touch) return;
  safeSet(sessionStorage, SESSION_TOUCH_KEY, JSON.stringify(touch));
  if (!safeGet(localStorage, FIRST_TOUCH_KEY)) {
    safeSet(localStorage, FIRST_TOUCH_KEY, JSON.stringify({ ...touch, at: new Date().toISOString() }));
  }
}

export function getSessionAttribution(): Attribution | null {
  if (typeof window === 'undefined') return null;
  return readJson<Attribution>(sessionStorage, SESSION_TOUCH_KEY);
}

export function getFirstTouch(): Attribution | null {
  if (typeof window === 'undefined') return null;
  return readJson<Attribution>(localStorage, FIRST_TOUCH_KEY);
}

type Gtag = (...args: unknown[]) => void;

function mirrorToGoogle(event: QueuedEvent) {
  const gtag = (window as unknown as { gtag?: Gtag }).gtag;
  if (typeof gtag !== 'function' || event.name === 'page_view') return; // GA counts page views itself
  gtag('event', event.name, { ...(event.props || {}), listing_id: event.listingId });
}

function send(events: QueuedEvent[]) {
  if (events.length === 0) return;
  const touch = getSessionAttribution();
  const body = JSON.stringify({
    anonId: getAnonId(),
    sessionId: getSessionId(),
    utm: touch ? { source: touch.source, medium: touch.medium, campaign: touch.campaign } : undefined,
    referrer: externalReferrer(),
    events,
  });
  try {
    const blob = new Blob([body], { type: 'application/json' });
    if (navigator.sendBeacon && navigator.sendBeacon('/api/track', blob)) return;
  } catch {
    // Fall back to fetch below.
  }
  fetch('/api/track', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body,
    keepalive: true,
  }).catch(() => {});
}

export function flush() {
  if (flushTimer !== null) {
    window.clearTimeout(flushTimer);
    flushTimer = null;
  }
  while (queue.length > 0) send(queue.splice(0, MAX_BATCH));
}

function scheduleFlush() {
  if (queue.length >= MAX_BATCH) {
    flush();
    return;
  }
  if (flushTimer === null) flushTimer = window.setTimeout(flush, FLUSH_DELAY_MS);
}

function ensureListeners() {
  if (listenersReady) return;
  listenersReady = true;
  window.addEventListener('pagehide', flush);
  document.addEventListener('visibilitychange', () => {
    if (document.visibilityState === 'hidden') flush();
  });
  window.addEventListener(CONSENT_EVENT, (e) => {
    const state = (e as CustomEvent<ConsentState>).detail;
    const waiting = pending;
    pending = [];
    if (state === 'granted') {
      captureAttribution();
      waiting.forEach((ev) => {
        queue.push(ev);
        mirrorToGoogle(ev);
      });
      scheduleFlush();
    }
  });
}

/** Records one product event. Safe to call anywhere; never throws. */
export function track(name: AnalyticsEventName, props?: AnalyticsProps & { listingId?: string }) {
  if (typeof window === 'undefined') return;
  try {
    // Admin screens are internal use, not product traffic.
    if (window.location.pathname.startsWith('/admin')) return;
    ensureListeners();
    const { listingId, ...rest } = props || {};
    const event: QueuedEvent = {
      name,
      ts: Date.now(),
      path: window.location.pathname,
      listingId: typeof listingId === 'string' ? listingId : undefined,
      props: Object.keys(rest).length ? (rest as AnalyticsProps) : undefined,
    };
    const consent = getConsent();
    if (consent === 'denied') return;
    if (consent === 'unset') {
      if (pending.length < MAX_PENDING) pending.push(event);
      return;
    }
    queue.push(event);
    mirrorToGoogle(event);
    scheduleFlush();
  } catch {
    // Analytics must never break the page.
  }
}

/**
 * Counts a public view of a listing for the owner's stats. Not tied to a
 * visitor (no id, no IP stored), so it runs without analytics consent, like
 * the existing view counter.
 */
export function recordListingView(listingId: string) {
  if (typeof window === 'undefined') return;
  const touch = getConsent() === 'granted' ? getSessionAttribution() : null;
  const body = JSON.stringify({ source: touch?.source, referrer: externalReferrer() });
  fetch(`/api/listings/${encodeURIComponent(listingId)}/view`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body,
    keepalive: true,
  }).catch(() => {});
}
