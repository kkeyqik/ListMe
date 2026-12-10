import type { Metadata } from 'next';
import NotFoundView from './NotFoundView';

export const metadata: Metadata = {
  title: 'Page Not Found | ListMe',
  robots: { index: false, follow: true },
};

export default function NotFound() {
  return <NotFoundView />;
}
