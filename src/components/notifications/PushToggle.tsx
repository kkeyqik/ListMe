'use client';

import React, { useEffect, useState } from 'react';
import { Bell, BellOff } from 'lucide-react';
import { useToast } from '@/components/ui';
import styles from './PushToggle.module.css';

type State = 'loading' | 'unsupported' | 'denied' | 'off' | 'on' | 'busy';

function urlBase64ToUint8Array(base64String: string): Uint8Array<ArrayBuffer> {
  const padding = '='.repeat((4 - (base64String.length % 4)) % 4);
  const base64 = (base64String + padding).replace(/-/g, '+').replace(/_/g, '/');
  const raw = window.atob(base64);
  const out = new Uint8Array(new ArrayBuffer(raw.length));
  for (let i = 0; i < raw.length; i++) out[i] = raw.charCodeAt(i);
  return out;
}

async function getRegistration(): Promise<ServiceWorkerRegistration> {
  const existing = await navigator.serviceWorker.getRegistration('/');
  return existing || navigator.serviceWorker.register('/sw.js', { scope: '/' });
}

/**
 * Turns phone / browser alerts on or off for this device.
 * `compact` renders a banner-style prompt (dashboard), otherwise a settings row.
 */
export function PushToggle({ compact = false }: { compact?: boolean }) {
  const { showToast } = useToast();
  const [state, setState] = useState<State>('loading');
  const [dismissed, setDismissed] = useState(false);

  useEffect(() => {
    let cancelled = false;
    (async () => {
      if (typeof window === 'undefined' || !('serviceWorker' in navigator) || !('PushManager' in window) || !('Notification' in window)) {
        if (!cancelled) setState('unsupported');
        return;
      }
      if (Notification.permission === 'denied') {
        if (!cancelled) setState('denied');
        return;
      }
      try {
        const reg = await navigator.serviceWorker.getRegistration('/');
        const sub = reg ? await reg.pushManager.getSubscription() : null;
        if (!cancelled) setState(sub ? 'on' : 'off');
      } catch {
        if (!cancelled) setState('off');
      }
      try {
        if (!cancelled) setDismissed(localStorage.getItem('listme_push_prompt_dismissed') === '1');
      } catch {
        /* private mode */
      }
    })();
    return () => {
      cancelled = true;
    };
  }, []);

  const turnOn = async () => {
    setState('busy');
    try {
      const permission = await Notification.requestPermission();
      if (permission !== 'granted') {
        setState(permission === 'denied' ? 'denied' : 'off');
        return;
      }
      const keyRes = await fetch('/api/push/subscribe');
      const { publicKey } = await keyRes.json();
      if (!keyRes.ok || !publicKey) throw new Error('no key');
      const reg = await getRegistration();
      await navigator.serviceWorker.ready;
      let sub = await reg.pushManager.getSubscription();
      if (!sub) {
        sub = await reg.pushManager.subscribe({ userVisibleOnly: true, applicationServerKey: urlBase64ToUint8Array(publicKey) });
      }
      const res = await fetch('/api/push/subscribe', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ subscription: sub.toJSON(), test: true }),
      });
      if (!res.ok) throw new Error(String(res.status));
      setState('on');
      showToast('Alerts are on', 'You will get an alert on this device for every new enquiry.', 'success');
    } catch (err) {
      console.error('[push] enable failed:', err);
      setState('off');
      showToast('Could not turn on alerts', 'Please try again in a moment.', 'error');
    }
  };

  const turnOff = async () => {
    setState('busy');
    try {
      const reg = await navigator.serviceWorker.getRegistration('/');
      const sub = reg ? await reg.pushManager.getSubscription() : null;
      if (sub) {
        await fetch('/api/push/subscribe', {
          method: 'DELETE',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ endpoint: sub.endpoint }),
        });
        await sub.unsubscribe();
      }
      setState('off');
    } catch {
      setState('on');
    }
  };

  if (compact) {
    if (state !== 'off' || dismissed) return null;
    return (
      <div className={styles.banner} role="region" aria-label="Enquiry alerts">
        <Bell size={20} aria-hidden="true" className={styles.bannerIcon} />
        <div className={styles.bannerText}>
          <strong>Get an alert for every enquiry</strong>
          <span>Turn on alerts on this device so you never miss an interested buyer or tenant.</span>
        </div>
        <div className={styles.bannerActions}>
          <button type="button" className={styles.primary} onClick={turnOn}>Turn on alerts</button>
          <button
            type="button"
            className={styles.ghost}
            onClick={() => {
              setDismissed(true);
              try {
                localStorage.setItem('listme_push_prompt_dismissed', '1');
              } catch {
                /* ignore */
              }
            }}
          >
            Not now
          </button>
        </div>
      </div>
    );
  }

  return (
    <div className={styles.row}>
      <div className={styles.rowText}>
        <strong>Alerts on this device</strong>
        <span>
          {state === 'unsupported'
            ? 'This browser does not support alerts. On iPhone, add ListMe to your Home Screen first.'
            : state === 'denied'
              ? 'Alerts are blocked for this site. Allow notifications in your browser settings, then reload.'
              : state === 'on'
                ? 'On. You get an alert for every new enquiry and listing update.'
                : 'Get an alert for every new enquiry and listing update.'}
        </span>
      </div>
      {(state === 'off' || state === 'on' || state === 'busy') && (
        <button
          type="button"
          className={state === 'on' ? styles.ghost : styles.primary}
          onClick={state === 'on' ? turnOff : turnOn}
          disabled={state === 'busy'}
          aria-pressed={state === 'on'}
        >
          {state === 'on' ? <><BellOff size={16} aria-hidden="true" /> Turn off</> : <><Bell size={16} aria-hidden="true" /> Turn on</>}
        </button>
      )}
    </div>
  );
}
