'use client';

import React, { useEffect } from 'react';
import Link from 'next/link';
import { usePathname } from 'next/navigation';
import { 
  LayoutDashboard, 
  Building2, 
  MapPin, 
  Users, 
  Heart, 
  Settings, 
  ArrowLeft,
  LogOut,
  X,
  FileText,
  User,
  Shield,
  Search,
  Home,
  BarChart3,
  Flag,
  BadgeCheck
} from 'lucide-react';
import { useAuth } from '@/context/AuthContext';
import { hasAdminAccess } from '@/lib/admin-permissions';
import styles from './AdminSidebar.module.css';

interface AdminSidebarProps {
  isOpen?: boolean;
  onClose?: () => void;
}

export const AdminSidebar: React.FC<AdminSidebarProps> = ({
  isOpen = false,
  onClose,
}) => {
  const pathname = usePathname();
  const { profile, signOut } = useAuth();

  // Handle escape key, resize, and prevent body scroll when mobile drawer is open
  useEffect(() => {
    if (!isOpen) return;

    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape' && onClose) {
        onClose();
      }
    };

    const handleResize = () => {
      if (window.innerWidth >= 1024 && onClose) {
        onClose();
      }
    };

    window.addEventListener('keydown', handleKeyDown);
    window.addEventListener('resize', handleResize);
    const originalOverflow = document.body.style.overflow;
    document.body.style.overflow = 'hidden';

    return () => {
      window.removeEventListener('keydown', handleKeyDown);
      window.removeEventListener('resize', handleResize);
      document.body.style.overflow = originalOverflow;
    };
  }, [isOpen, onClose]);

  // Same rules the server enforces (src/lib/admin-permissions.ts).
  const can = (access: Parameters<typeof hasAdminAccess>[1]) => hasAdminAccess(profile, access);

  const navItems = [
    { label: 'Overview', href: '/admin', icon: <LayoutDashboard size={16} className={styles.icon} />, show: true },
    { label: 'All Listings', href: '/admin/listings', icon: <Building2 size={16} className={styles.icon} />, show: can('listings') },
    { label: 'By Pincode', href: '/admin/pincodes', icon: <MapPin size={16} className={styles.icon} />, show: can('listings') },
    { label: 'Reports', href: '/admin/reports', icon: <Flag size={16} className={styles.icon} />, show: can('listings') },
    { label: 'Users', href: '/admin/users', icon: <Users size={16} className={styles.icon} />, show: can('users') },
    { label: 'RERA Checks', href: '/admin/verifications', icon: <BadgeCheck size={16} className={styles.icon} />, show: can('users') },
    { label: 'Role Manager', href: '/admin/roles', icon: <Shield size={16} className={styles.icon} />, show: can('super') },
    { label: 'Interest Tracking', href: '/admin/interests', icon: <Heart size={16} className={styles.icon} />, show: can('interests') },
    { label: 'Activity Log', href: '/admin/activity', icon: <FileText size={16} className={styles.icon} />, show: can('super') },
    { label: 'Analytics', href: '/admin/analytics', icon: <BarChart3 size={16} className={styles.icon} />, show: can('seo') },
    { label: 'SEO Dashboard', href: '/admin/seo', icon: <Search size={16} className={styles.icon} />, show: can('seo') },
    { label: 'Settings', href: '/admin/settings', icon: <Settings size={16} className={styles.icon} />, show: can('super') },
  ].filter(item => item.show);

  const handleLogout = () => {
    if (onClose) onClose();
    signOut();
  };

  const sidebarClasses = [
    styles.sidebar,
    isOpen ? styles.sidebarOpen : '',
  ]
    .filter(Boolean)
    .join(' ');

  const getInitials = (name: string | null) => {
    if (!name) return 'AD';
    const parts = name.trim().split(' ');
    if (parts.length >= 2) {
      return (parts[0].charAt(0) + parts[1].charAt(0)).toUpperCase();
    }
    return parts[0].substring(0, 2).toUpperCase();
  };

  const displayName = profile?.name || 'Admin User';
  const displayRole = profile?.role === 'SUPER_ADMIN' ? 'Super Admin' : 'Admin';
  const initials = getInitials(profile?.name || null);

  return (
    <>
      {/* Mobile Backdrop */}
      {isOpen && (
        <div 
          className={styles.mobileBackdrop} 
          onClick={onClose} 
          aria-hidden="true"
        />
      )}

      {/* Sidebar Panel */}
      <aside 
        id="admin-sidebar"
        className={sidebarClasses}
        aria-label="Admin Sidebar Navigation"
        {...(isOpen ? { role: 'dialog', 'aria-modal': true } : {})}
      >
        {/* Logo and Close Button */}
        <div className={styles.logoContainer}>
          <div className={styles.logoWrapper}>
            <Link href="/" onClick={onClose} className={styles.logo} aria-label="ListMe Home">
              <Home size={22} className={styles.logoIcon} />
              <span className="text-gradient font-bold">ListMe</span>
            </Link>
            <span className={styles.adminBadge}>Admin</span>
          </div>
          <button 
            onClick={onClose} 
            className={styles.closeButton} 
            aria-label="Close admin menu"
          >
            <X size={18} />
          </button>
        </div>

        {/* Navigation Links */}
        <nav className={styles.navSection}>
          {navItems.map((item) => {
            const active = pathname === item.href || (item.href !== '/admin' && pathname.startsWith(item.href));
            return (
              <Link
                key={item.href}
                href={item.href}
                onClick={onClose}
                className={`${styles.navLink} ${active ? styles.activeNavLink : ''}`}
              >
                {item.icon}
                {item.label}
              </Link>
            );
          })}
        </nav>

        {/* Footer User Info */}
        <div className={styles.footer}>
          <div className={styles.adminCard}>
            <div className={styles.avatar}>{initials}</div>
            <div className={styles.adminInfo}>
              <span className={styles.adminName}>{displayName}</span>
              <span className={styles.adminRole}>{displayRole}</span>
            </div>
          </div>
          
          <Link href="/dashboard" className={styles.backLink} onClick={onClose} style={{ borderStyle: 'solid', borderColor: 'var(--color-secondary-light)', color: 'var(--color-secondary)' }}>
            <User size={12} />
            Go to User Dashboard
          </Link>

          <Link href="/" className={styles.backLink} onClick={onClose}>
            <ArrowLeft size={12} />
            Back to Public Site
          </Link>

          <button onClick={handleLogout} className={styles.logoutButton}>
            <LogOut size={14} />
            Logout
          </button>
        </div>
      </aside>
    </>
  );
};

export default AdminSidebar;
