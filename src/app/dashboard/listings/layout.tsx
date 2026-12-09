import type { Metadata } from 'next';

export const metadata: Metadata = { title: 'My Properties | ListMe' };

export default function MyPropertiesLayout({ children }: { children: React.ReactNode }) {
  return children;
}
