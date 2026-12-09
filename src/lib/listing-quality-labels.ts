// Shared by server code and admin pages (no server-only imports here).
export const QUALITY_FLAG_LABELS: Record<string, string> = {
  DUPLICATE_OWN: 'Same owner already has a matching listing',
  POSSIBLE_DUPLICATE: 'Looks like another owner’s listing',
  DUPLICATE_PHOTOS: 'Photos already used on another owner’s listing',
  REPEATED_PHOTOS: 'Same photo uploaded more than once',
  NO_PHOTOS: 'No photos',
  FEW_PHOTOS: 'Fewer than 3 photos',
  PRICE_OUTLIER: 'Price far from similar listings',
  RERA_UNVERIFIED: 'Agent/builder RERA not checked yet',
  REPORTED: 'Reported by users',
};

export const REPORT_REASONS = {
  SOLD_OR_RENTED: 'Already sold or rented out',
  BROKER: 'Broker posing as owner',
  WRONG_PRICE: 'Wrong price or details',
  WRONG_PHOTOS: 'Photos are not of this property',
  DUPLICATE: 'Duplicate listing',
  FRAUD: 'Fraud or asked for money upfront',
  OFFENSIVE: 'Offensive content',
  OTHER: 'Something else',
} as const;

