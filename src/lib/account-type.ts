import type { AccountType, ReraStatus } from '@prisma/client';

export const ACCOUNT_TYPE_LABELS: Record<AccountType, string> = {
  OWNER: 'Owner',
  AGENT: 'Agent',
  BUILDER: 'Builder',
};

export const RERA_STATUS_LABELS: Record<ReraStatus, string> = {
  NOT_REQUIRED: 'Not required',
  PENDING: 'RERA check pending',
  VERIFIED: 'RERA checked',
  REJECTED: 'RERA not confirmed',
};

/** State RERA portals for the admin's manual check (no official national API). */
export const RERA_PORTALS: Record<string, string> = {
  'Andhra Pradesh': 'https://rera.ap.gov.in',
  'Assam': 'https://rera.assam.gov.in',
  'Bihar': 'https://rera.bihar.gov.in',
  'Chhattisgarh': 'https://rera.cgstate.gov.in',
  'Delhi': 'https://rera.delhi.gov.in',
  'Goa': 'https://rera.goa.gov.in',
  'Gujarat': 'https://gujrera.gujarat.gov.in',
  'Haryana': 'https://haryanarera.gov.in',
  'Himachal Pradesh': 'https://hprera.nic.in',
  'Jharkhand': 'https://jharera.jharkhand.gov.in',
  'Karnataka': 'https://rera.karnataka.gov.in',
  'Kerala': 'https://rera.kerala.gov.in',
  'Madhya Pradesh': 'https://www.rera.mp.gov.in',
  'Maharashtra': 'https://maharera.maharashtra.gov.in',
  'Odisha': 'https://rera.odisha.gov.in',
  'Punjab': 'https://rera.punjab.gov.in',
  'Rajasthan': 'https://rera.rajasthan.gov.in',
  'Tamil Nadu': 'https://www.rera.tn.gov.in',
  'Telangana': 'https://rera.telangana.gov.in',
  'Uttar Pradesh': 'https://www.up-rera.in',
  'Uttarakhand': 'https://ukrera.uk.gov.in',
  'West Bengal': 'https://rera.wb.gov.in',
  'Chandigarh': 'https://rera.punjab.gov.in',
  'Puducherry': 'https://prera.py.gov.in',
  'Jammu and Kashmir': 'https://jkrera.jk.gov.in',
};

export const RERA_STATES = Object.keys(RERA_PORTALS).sort();

export function isAccountType(v: unknown): v is AccountType {
  return v === 'OWNER' || v === 'AGENT' || v === 'BUILDER';
}

/** RERA numbers are state-specific; accept letters, digits and common separators. */
export function cleanReraNumber(v: unknown): string | null {
  if (typeof v !== 'string') return null;
  const s = v.trim().toUpperCase().replace(/\s+/g, '');
  if (s.length < 5 || s.length > 60) return null;
  if (!/^[A-Z0-9/\-_.()]+$/.test(s)) return null;
  return s;
}

/** Map the search filter "posted_by" to account types. */
export function postedByToAccountTypes(postedBy: string | null | undefined): AccountType[] | null {
  const v = (postedBy || '').toLowerCase();
  if (!v || v === 'any' || v === 'all') return null;
  if (v === 'owner') return ['OWNER'];
  if (v === 'agent' || v === 'dealer' || v === 'broker') return ['AGENT'];
  if (v === 'builder' || v === 'developer') return ['BUILDER'];
  return [];
}
