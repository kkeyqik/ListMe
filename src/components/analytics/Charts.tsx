'use client';

import React from 'react';
import styles from './charts.module.css';

export interface DailyPoint {
  date: string; // YYYY-MM-DD
  primary: number;
  secondary?: number;
}

function shortDate(date: string) {
  const [y, m, d] = date.split('-').map(Number);
  return new Date(Date.UTC(y, m - 1, d)).toLocaleDateString('en-IN', { day: 'numeric', month: 'short', timeZone: 'UTC' });
}

/** Daily columns (CSS only). The secondary series is drawn as a navy bar beside the sage one. */
export function DailyBars({
  points,
  primaryLabel,
  secondaryLabel,
}: {
  points: DailyPoint[];
  primaryLabel: string;
  secondaryLabel?: string;
}) {
  const max = Math.max(1, ...points.map((p) => Math.max(p.primary, p.secondary ?? 0)));
  const total = points.reduce((s, p) => s + p.primary, 0);
  const summary = `${primaryLabel}: ${total} over ${points.length} days`;
  return (
    <div>
      <div className={styles.legend}>
        <span className={styles.legendItem}>
          <span className={styles.swatch} aria-hidden="true" />
          {primaryLabel}
        </span>
        {secondaryLabel && (
          <span className={styles.legendItem}>
            <span className={`${styles.swatch} ${styles.swatchSecondary}`} aria-hidden="true" />
            {secondaryLabel}
          </span>
        )}
      </div>
      <div className={styles.chart} role="img" aria-label={summary}>
        {points.map((p) => {
          const tip = `${shortDate(p.date)}: ${p.primary} ${primaryLabel.toLowerCase()}${
            secondaryLabel ? `, ${p.secondary ?? 0} ${secondaryLabel.toLowerCase()}` : ''
          }`;
          return (
            <div key={p.date} className={styles.barCol} title={tip}>
              <div className={styles.bar} style={{ height: `${(p.primary / max) * 100}%` }} />
              {secondaryLabel && (
                <div
                  className={`${styles.bar} ${styles.barSecondary}`}
                  style={{ height: `${((p.secondary ?? 0) / max) * 100}%` }}
                />
              )}
            </div>
          );
        })}
      </div>
      {points.length > 0 && (
        <div className={styles.axis} aria-hidden="true">
          <span>{shortDate(points[0].date)}</span>
          <span>{shortDate(points[points.length - 1].date)}</span>
        </div>
      )}
    </div>
  );
}

/** Ranked horizontal bars: label, value, and a proportional track. */
export function RankedBars({
  rows,
  empty = 'No data yet',
  format = (n: number) => n.toLocaleString('en-IN'),
}: {
  rows: { label: string; value: number }[];
  empty?: string;
  format?: (n: number) => string;
}) {
  if (rows.length === 0) return <p className={styles.empty}>{empty}</p>;
  const max = Math.max(1, ...rows.map((r) => r.value));
  return (
    <ul className={styles.hbarList}>
      {rows.map((r) => (
        <li key={r.label} className={styles.hbarRow}>
          <span className={styles.hbarLabel} title={r.label}>
            {r.label}
          </span>
          <span className={styles.hbarValue}>{format(r.value)}</span>
          <span className={styles.hbarTrack} aria-hidden="true">
            <span className={styles.hbarFill} style={{ width: `${(r.value / max) * 100}%` }} />
          </span>
        </li>
      ))}
    </ul>
  );
}
