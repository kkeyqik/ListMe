// Owner-facing wording for listing statuses. Owners see "Processing" with a
// promised turnaround instead of "Pending review" / "Awaiting approval".
export type OwnerStatusVariant = 'success' | 'warning' | 'error' | 'neutral';

export const PROCESSING_PROMISE = 'Live within 24 hours';

const LABELS: Record<string, string> = {
  DRAFT: 'Draft',
  PENDING_REVIEW: 'Processing',
  ACTIVE: 'Live',
  REJECTED: 'Needs changes',
  EXPIRED: 'Expired',
  DEACTIVATED: 'Paused',
};

export function ownerStatusLabel(status: string): string {
  return LABELS[status] ?? status.replace(/_/g, ' ').toLowerCase();
}

export function ownerStatusVariant(status: string): OwnerStatusVariant {
  if (status === 'ACTIVE') return 'success';
  if (status === 'PENDING_REVIEW') return 'warning';
  if (status === 'REJECTED') return 'error';
  return 'neutral';
}
