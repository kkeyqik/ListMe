'use client';

import React, { useCallback, useEffect, useState } from 'react';
import Link from 'next/link';
import { useToast } from '@/components/ui';
import { QUALITY_FLAG_LABELS } from '@/lib/listing-quality-labels';
import styles from './review.module.css';

type Status = 'OPEN' | 'RESOLVED' | 'DISMISSED';

interface Report {
  id: string;
  reason: string;
  reasonLabel: string;
  details: string | null;
  status: Status;
  resolvedNote: string | null;
  createdAt: string;
  listing: { id: string; title: string; city: string; locality: string; status: string; qualityFlags: string[] };
  reporter: { id: string; name: string; phone: string | null } | null;
}

export default function AdminReports() {
  const { showToast } = useToast();
  const [status, setStatus] = useState<Status>('OPEN');
  const [reports, setReports] = useState<Report[]>([]);
  const [counts, setCounts] = useState<Partial<Record<Status, number>>>({});
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [notes, setNotes] = useState<Record<string, string>>({});
  const [busy, setBusy] = useState<string | null>(null);

  const load = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const res = await fetch(`/api/admin/reports?status=${status}`);
      const data = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(data.message || `Error ${res.status}`);
      setReports(data.reports || []);
      setCounts(data.counts || {});
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not load reports');
    } finally {
      setLoading(false);
    }
  }, [status]);

  useEffect(() => {
    load();
  }, [load]);

  const act = async (r: Report, next: 'RESOLVED' | 'DISMISSED', deactivateListing = false) => {
    setBusy(r.id);
    try {
      const res = await fetch('/api/admin/reports', {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ id: r.id, status: next, note: notes[r.id] || '', deactivateListing }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(data.message || 'Failed');
      showToast('Saved', deactivateListing ? 'Listing taken down and owner notified' : 'Report updated', 'success');
      load();
    } catch (err) {
      showToast('Could not save', err instanceof Error ? err.message : 'Try again', 'error');
    } finally {
      setBusy(null);
    }
  };

  return (
    <div className={styles.page}>
      <div className={styles.header}>
        <h1>Listing reports</h1>
        <p>Reports from seekers. Check the listing, then take it down or dismiss the report.</p>
      </div>

      <div className={styles.tabs} role="tablist" aria-label="Report status">
        {(['OPEN', 'RESOLVED', 'DISMISSED'] as Status[]).map((s) => (
          <button
            key={s}
            type="button"
            role="tab"
            aria-selected={status === s}
            className={`${styles.tab} ${status === s ? styles.tabActive : ''}`}
            onClick={() => setStatus(s)}
          >
            {s === 'OPEN' ? 'Open' : s === 'RESOLVED' ? 'Resolved' : 'Dismissed'}
            {counts[s] ? ` (${counts[s]})` : ''}
          </button>
        ))}
      </div>

      {loading ? (
        <div className={styles.empty}>Loading reports…</div>
      ) : error ? (
        <div className={styles.empty} role="alert">{error}</div>
      ) : reports.length === 0 ? (
        <div className={styles.empty}>No {status.toLowerCase()} reports.</div>
      ) : (
        <ul className={styles.list}>
          {reports.map((r) => (
            <li key={r.id} className={styles.item}>
              <div className={styles.itemTop}>
                <Link href={`/property/${r.listing.id}`} className={styles.itemTitle} target="_blank">
                  {r.listing.title}
                </Link>
                <span className={styles.meta}>{new Date(r.createdAt).toLocaleString('en-IN')}</span>
              </div>
              <div className={styles.meta}>
                <span>{r.listing.locality}, {r.listing.city}</span>
                <span>Listing: {r.listing.status.replace('_', ' ').toLowerCase()}</span>
                <span>Reported by: {r.reporter ? `${r.reporter.name}${r.reporter.phone ? ` (${r.reporter.phone})` : ''}` : 'Visitor (not signed in)'}</span>
              </div>
              <div className={styles.reason}>
                <strong>{r.reasonLabel}</strong>
                {r.details ? `: ${r.details}` : ''}
              </div>
              {r.listing.qualityFlags.length > 0 && (
                <div className={styles.chips}>
                  {r.listing.qualityFlags.map((f) => (
                    <span key={f} className={styles.chip}>{QUALITY_FLAG_LABELS[f] || f}</span>
                  ))}
                </div>
              )}
              {r.status === 'OPEN' ? (
                <div className={styles.actions}>
                  <input
                    className={styles.note}
                    placeholder="Note (sent to the owner if you take it down)"
                    aria-label="Note"
                    value={notes[r.id] || ''}
                    onChange={(e) => setNotes((n) => ({ ...n, [r.id]: e.target.value }))}
                    maxLength={500}
                  />
                  <button type="button" className={`${styles.btn} ${styles.btnDanger}`} disabled={busy === r.id} onClick={() => act(r, 'RESOLVED', true)}>
                    Take listing down
                  </button>
                  <button type="button" className={`${styles.btn} ${styles.btnPrimary}`} disabled={busy === r.id} onClick={() => act(r, 'RESOLVED')}>
                    Resolved
                  </button>
                  <button type="button" className={styles.btn} disabled={busy === r.id} onClick={() => act(r, 'DISMISSED')}>
                    Dismiss
                  </button>
                </div>
              ) : r.resolvedNote ? (
                <div className={styles.meta}>Note: {r.resolvedNote}</div>
              ) : null}
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}
