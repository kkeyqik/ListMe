'use client';

import React, { useState, useEffect } from 'react';
import Link from 'next/link';
import { useRouter, usePathname } from 'next/navigation';
import { Menu, Home } from 'lucide-react';
import { useAuth } from '@/context/AuthContext';
import { DashboardSidebar } from '@/components/layout';
import styles from './layout.module.css';

// Browser tab titles for dashboard pages (they are client pages without their own metadata).
function dashboardTitle(pathname: string): string {
  if (pathname === '/dashboard') return 'Dashboard';
  if (pathname === '/dashboard/listings/new') return 'Post a Property';
  if (/^\/dashboard\/listings\/[^/]+\/edit$/.test(pathname)) return 'Edit Listing';
  if (/^\/dashboard\/listings\/[^/]+$/.test(pathname)) return 'Listing Details';
  if (pathname.startsWith('/dashboard/listings')) return 'My Properties';
  if (pathname.startsWith('/dashboard/interests')) return 'Enquiries';
  if (pathname.startsWith('/dashboard/saved')) return 'Saved Properties';
  if (pathname.startsWith('/dashboard/notifications')) return 'Notifications';
  if (pathname.startsWith('/dashboard/profile')) return 'Profile Settings';
  return 'Dashboard';
}

export default function DashboardLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  const { user, loading } = useAuth();
  const router = useRouter();
  const pathname = usePathname() || '/dashboard';
  const [sidebarOpen, setSidebarOpen] = useState(false);

  // Tab title per dashboard page (these client pages have no metadata of their own).
  useEffect(() => {
    document.title = `${dashboardTitle(pathname)} | ListMe`;
  }, [pathname]);

  // Client-side authentication check
  useEffect(() => {
    if (!loading && !user) {
      const currentPath = window.location.pathname + window.location.search;
      router.push(`/login?redirect=${encodeURIComponent(currentPath)}`);
    }
  }, [user, loading, router]);

  return (
    <div className={styles.dashboardLayout}>
      {/* Sidebar Navigation */}
      <DashboardSidebar isOpen={sidebarOpen} onClose={() => setSidebarOpen(false)} />

      {/* Main Content Area */}
      <div className={styles.mainContent}>
        {/* Mobile Top Bar */}
        <div className={styles.mobileTopBar}>
          <Link href="/" className={styles.logo} aria-label="ListMe Home">
            <Home className={styles.logoIcon} size={24} />
            <span className={styles.logoText}>ListMe</span>
          </Link>
          <button
            onClick={() => setSidebarOpen(true)}
            className={styles.menuButton}
            aria-label="Open navigation menu"
            aria-expanded={sidebarOpen}
            aria-controls="dashboard-sidebar"
          >
            <Menu size={24} />
          </button>
        </div>

        {/* Dynamic page contents */}
        <main className={styles.pageContainer}>
          {loading || !user ? (
            <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'center', minHeight: '60vh' }}>
              <div className={styles.spinner} role="status" aria-label="loading" />
            </div>
          ) : (
            children
          )}
        </main>
      </div>
    </div>
  );
}
