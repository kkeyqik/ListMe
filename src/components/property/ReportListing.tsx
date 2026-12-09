'use client';

import React, { useState } from 'react';
import { Flag } from 'lucide-react';
import { Modal, Button, useToast } from '@/components/ui';
import styles from './PropertyExtras.module.css';

const REASONS: { value: string; label: string }[] = [
  { value: 'SOLD_OR_RENTED', label: 'Already sold or rented out' },
  { value: 'BROKER', label: 'Broker posing as owner' },
  { value: 'WRONG_PRICE', label: 'Wrong price or details' },
  { value: 'WRONG_PHOTOS', label: 'Photos are not of this property' },
  { value: 'DUPLICATE', label: 'Duplicate listing' },
  { value: 'FRAUD', label: 'Fraud or asked for money upfront' },
  { value: 'OFFENSIVE', label: 'Offensive content' },
  { value: 'OTHER', label: 'Something else' },
];

export function ReportListing({ listingId }: { listingId: string }) {
  const { showToast } = useToast();
  const [open, setOpen] = useState(false);
  const [reason, setReason] = useState('');
  const [details, setDetails] = useState('');
  const [sending, setSending] = useState(false);
  const [done, setDone] = useState(false);

  const submit = async () => {
    if (!reason) {
      showToast('Choose a reason', 'Pick what is wrong with this listing.', 'warning');
      return;
    }
    if (reason === 'OTHER' && !details.trim()) {
      showToast('Add a few words', 'Tell us what is wrong.', 'warning');
      return;
    }
    setSending(true);
    try {
      const res = await fetch(`/api/listings/${listingId}/report`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ reason, details }),
      });
      const data = await res.json().catch(() => ({}));
      if (res.ok) {
        setDone(true);
        setOpen(false);
        showToast('Report sent', data.message || 'Our team will review this listing.', 'success');
      } else {
        showToast('Could not send report', data.message || 'Please try again.', 'error');
      }
    } catch {
      showToast('Could not send report', 'Check your connection and try again.', 'error');
    } finally {
      setSending(false);
    }
  };

  return (
    <>
      <button
        type="button"
        className={styles.reportButton}
        onClick={() => setOpen(true)}
        disabled={done}
      >
        <Flag size={14} aria-hidden="true" /> {done ? 'Reported. Thank you' : 'Report this listing'}
      </button>
      <Modal
        isOpen={open}
        onClose={() => setOpen(false)}
        title="Report this listing"
        size="sm"
        footer={
          <div style={{ display: 'flex', gap: '0.5rem', justifyContent: 'flex-end' }}>
            <Button type="button" variant="ghost" onClick={() => setOpen(false)}>Cancel</Button>
            <Button type="button" variant="primary" onClick={submit} loading={sending}>Send report</Button>
          </div>
        }
      >
        <fieldset className={styles.reportFieldset}>
          <legend className={styles.reportLegend}>What is wrong?</legend>
          {REASONS.map((r) => (
            <label key={r.value} className={styles.reportOption}>
              <input type="radio" name="report-reason" value={r.value} checked={reason === r.value} onChange={() => setReason(r.value)} />
              <span>{r.label}</span>
            </label>
          ))}
        </fieldset>
        <label className={styles.reportLegend} htmlFor="report-details">Details (optional)</label>
        <textarea
          id="report-details"
          className={styles.reportTextarea}
          value={details}
          maxLength={1000}
          rows={3}
          onChange={(e) => setDetails(e.target.value)}
          placeholder="Anything that helps us check, e.g. the owner asked for a token amount"
        />
        <p className={styles.reportNote}>Never pay any money before visiting a property and checking original documents.</p>
      </Modal>
    </>
  );
}
