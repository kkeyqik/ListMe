import type { Metadata } from 'next';

export const metadata: Metadata = { title: 'Log In | ListMe' };

export default function LoginLayout({ children }: { children: React.ReactNode }) {
  return children;
}
