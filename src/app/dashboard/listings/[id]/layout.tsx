import type { Metadata } from 'next';

export const metadata: Metadata = { title: 'Listing Details | ListMe' };

export default function ListingDetailsLayout({ children }: { children: React.ReactNode }) {
  return children;
}
