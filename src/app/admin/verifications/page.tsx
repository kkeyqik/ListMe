'use client';

import React, { useCallback, useEffect, useState } from 'react';
import { useToast } from '@/components/ui';
import styles from '../reports/review.module.css';

type ReraStatus = 'PENDING' | 'VERIFIED' | 'REJECTED';

interface AgentUser {
  id: string;
  name: string;
  phone: string | null;
  email: string | null;
  accountType: 'AGENT' | 'BUILDER';
  companyName: string | null;
  reraNumber: string | null;
  reraState: string | null;
  reraStatus: ReraStatus | 'NOT_REQUIRED';
  reraNote: string | null;
  reraReviewedAt: string | null;
  portalUrl: string | null;
  _count: { listings: number };
}

export default function AdminVerifications() {
  const { showToast } = useToast();
  const [status, setStatus] = useState<ReraStatus>('PENDING');
  const [users, setUsers] = useState<AgentUser[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [notes, setNotes] = useState<Record<string, string>>({});
  const [busy, setBusy] = useState<string | null>(null);

  const load = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const res = await fetch(`/api/admin/rera?status=${status}`);
      const data = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(data.message || `Error ${res.status}`);
      setUsers(data.users || []);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not load');
    } finally {
      setLoading(false);
    }
  }, [status]);

  useEffect(() => {
    load();
  }, [load]);

  const decide = async (u: AgentUser, decision: 'VERIFIED' | 'REJECTED') => {
    setBusy(u.id);
    try {
      const res = await fetch('/api/admin/rera', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ userId: u.id, decision, note: notes[u.id] || '' }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(data.message || 'Failed');
      showToast('Saved', decision === 'VERIFIED' ? 'RERA confirmed. The user was notified.' : 'Marked not confirmed. The user was notified.', 'success');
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
        <h1>RERA checks</h1>
        <p>Agents and builders. Open the state RERA portal, search the number, and confirm the name matches.</p>
      </div>

      <div className={styles.tabs} role="tablist" aria-label="RERA status">
        {(['PENDING', 'VERIFIED', 'REJECTED'] as ReraStatus[]).map((s) => (
          <button
            key={s}
            type="button"
            role="tab"
            aria-selected={status === s}
            className={`${styles.tab} ${status === s ? styles.tabActive : ''}`}
            onClick={() => setStatus(s)}
          >
            {s === 'PENDING' ? 'To check' : s === 'VERIFIED' ? 'Confirmed' : 'Not confirmed'}
          </button>
        ))}
      </div>

      {loading ? (
        <div className={styles.empty}>Loading…</div>
      ) : error ? (
        <div className={styles.empty} role="alert">{error}</div>
      ) : users.length === 0 ? (
        <div className={styles.empty}>Nothing here.</div>
      ) : (
        <ul className={styles.list}>
          {users.map((u) => (
            <li key={u.id} className={styles.item}>
              <div className={styles.itemTop}>
                <span className={styles.itemTitle}>
                  {u.name} · {u.accountType === 'AGENT' ? 'Agent' : 'Builder'}
                  {u.companyName ? ` · ${u.companyName}` : ''}
                </span>
                <span className={`${styles.chip} ${u.reraStatus === 'VERIFIED' ? styles.chipOk : u.reraStatus === 'REJECTED' ? styles.chipBad : ''}`}>
                  {u.reraStatus === 'VERIFIED' ? 'Confirmed' : u.reraStatus === 'REJECTED' ? 'Not confirmed' : 'To check'}
                </span>
              </div>
              <div className={styles.meta}>
                <span>RERA: <strong>{u.reraNumber || '-'}</strong> ({u.reraState || 'no state'})</span>
                {u.portalUrl && (
                  <a className={styles.portal} href={u.portalUrl} target="_blank" rel="noopener noreferrer">
                    Open {u.reraState} RERA portal
                  </a>
                )}
                <span>{u.phone || u.email || ''}</span>
                <span>{u._count.listings} listing{u._count.listings === 1 ? '' : 's'}</span>
              </div>
              {u.reraNote && <div className={styles.meta}>Note: {u.reraNote}</div>}
              <div className={styles.actions}>
                <input
                  className={styles.note}
                  placeholder="Reason (required to mark not confirmed)"
                  aria-label="Reason"
                  value={notes[u.id] || ''}
                  onChange={(e) => setNotes((n) => ({ ...n, [u.id]: e.target.value }))}
                  maxLength={500}
                />
                <button type="button" className={`${styles.btn} ${styles.btnPrimary}`} disabled={busy === u.id} onClick={() => decide(u, 'VERIFIED')}>
                  Confirm RERA
                </button>
                <button type="button" className={`${styles.btn} ${styles.btnDanger}`} disabled={busy === u.id} onClick={() => decide(u, 'REJECTED')}>
                  Not confirmed
                </button>
              </div>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}
