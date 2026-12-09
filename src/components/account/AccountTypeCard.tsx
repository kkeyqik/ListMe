'use client';

import React, { useEffect, useState } from 'react';
import { Building2, Briefcase, Home, BadgeCheck, Clock, AlertTriangle } from 'lucide-react';
import { Card, Button, Input, Select, useToast } from '@/components/ui';
import styles from './AccountTypeCard.module.css';

type AccountType = 'OWNER' | 'AGENT' | 'BUILDER';
type ReraStatus = 'NOT_REQUIRED' | 'PENDING' | 'VERIFIED' | 'REJECTED';

interface Account {
  accountType: AccountType;
  companyName: string | null;
  reraNumber: string | null;
  reraState: string | null;
  reraStatus: ReraStatus;
  reraNote: string | null;
}

const STATES = [
  'Andhra Pradesh', 'Assam', 'Bihar', 'Chandigarh', 'Chhattisgarh', 'Delhi', 'Goa', 'Gujarat', 'Haryana',
  'Himachal Pradesh', 'Jammu and Kashmir', 'Jharkhand', 'Karnataka', 'Kerala', 'Madhya Pradesh', 'Maharashtra',
  'Odisha', 'Puducherry', 'Punjab', 'Rajasthan', 'Tamil Nadu', 'Telangana', 'Uttar Pradesh', 'Uttarakhand', 'West Bengal',
];

const TYPES: { value: AccountType; label: string; hint: string; icon: React.ReactNode }[] = [
  { value: 'OWNER', label: 'Owner', hint: 'I own the property I list', icon: <Home size={20} aria-hidden="true" /> },
  { value: 'AGENT', label: 'Agent', hint: 'I list properties for owners (RERA registered)', icon: <Briefcase size={20} aria-hidden="true" /> },
  { value: 'BUILDER', label: 'Builder', hint: 'I list my own projects (RERA registered)', icon: <Building2 size={20} aria-hidden="true" /> },
];

export function AccountTypeCard() {
  const { showToast } = useToast();
  const [account, setAccount] = useState<Account | null>(null);
  const [type, setType] = useState<AccountType>('OWNER');
  const [company, setCompany] = useState('');
  const [rera, setRera] = useState('');
  const [state, setState] = useState('');
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    let cancelled = false;
    fetch('/api/users/account-type')
      .then((r) => (r.ok ? r.json() : null))
      .then((d) => {
        if (cancelled || !d?.account) return;
        const a = d.account as Account;
        setAccount(a);
        setType(a.accountType);
        setCompany(a.companyName || '');
        setRera(a.reraNumber || '');
        setState(a.reraState || '');
      })
      .catch(() => {});
    return () => {
      cancelled = true;
    };
  }, []);

  const save = async (e: React.FormEvent) => {
    e.preventDefault();
    setSaving(true);
    try {
      const res = await fetch('/api/users/account-type', {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ accountType: type, companyName: company, reraNumber: rera, reraState: state }),
      });
      const data = await res.json().catch(() => ({}));
      if (res.ok) {
        setAccount(data.account);
        showToast('Saved', data.message || 'Account type updated', 'success');
      } else {
        showToast('Could not save', data.message || 'Please check the details', 'error');
      }
    } catch {
      showToast('Could not save', 'Check your connection and try again.', 'error');
    } finally {
      setSaving(false);
    }
  };

  if (!account) return null;
  const needsRera = type !== 'OWNER';

  return (
    <Card padding="lg" style={{ marginBottom: '2rem' }}>
      <form onSubmit={save} className={styles.form}>
        <div>
          <h2 className={styles.title}>I am listing as</h2>
          <p className={styles.sub}>Seekers see this on your listings. Agents and builders need a RERA registration.</p>
        </div>

        <div className={styles.typeGrid} role="radiogroup" aria-label="Account type">
          {TYPES.map((t) => (
            <label key={t.value} className={`${styles.typeOption} ${type === t.value ? styles.typeActive : ''}`}>
              <input
                type="radio"
                name="account-type"
                value={t.value}
                checked={type === t.value}
                onChange={() => setType(t.value)}
                className={styles.srOnly}
              />
              {t.icon}
              <span className={styles.typeLabel}>{t.label}</span>
              <span className={styles.typeHint}>{t.hint}</span>
            </label>
          ))}
        </div>

        {needsRera && (
          <div className={styles.fields}>
            <Input
              label={type === 'BUILDER' ? 'Company or project name' : 'Agency name (optional)'}
              value={company}
              onChange={(e) => setCompany(e.target.value)}
              maxLength={120}
              fullWidth
            />
            <Input
              label="RERA registration number"
              value={rera}
              onChange={(e) => setRera(e.target.value)}
              maxLength={60}
              placeholder="e.g. A51800012345"
              fullWidth
              required
            />
            <Select
              label="RERA state"
              value={state}
              onChange={(e) => setState(e.target.value)}
              fullWidth
              required
              options={[{ value: '', label: 'Choose state' }, ...STATES.map((s) => ({ value: s, label: s }))]}
            />
          </div>
        )}

        {account.accountType !== 'OWNER' && account.accountType === type && (
          <div className={styles.status} role="status">
            {account.reraStatus === 'VERIFIED' && (<><BadgeCheck size={16} aria-hidden="true" /> RERA number checked. It shows on your listings.</>)}
            {account.reraStatus === 'PENDING' && (<><Clock size={16} aria-hidden="true" /> RERA check in progress, usually within 24 hours.</>)}
            {account.reraStatus === 'REJECTED' && (<><AlertTriangle size={16} aria-hidden="true" /> We could not confirm this RERA number.{account.reraNote ? ` ${account.reraNote}` : ''} Fix it and save again.</>)}
          </div>
        )}

        <div>
          <Button type="submit" variant="primary" loading={saving}>Save</Button>
        </div>
      </form>
    </Card>
  );
}
