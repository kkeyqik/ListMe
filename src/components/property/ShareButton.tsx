'use client';

import React, { useEffect, useRef, useState } from 'react';
import { Share2, Link2, MessageCircle, Mail, X as CloseIcon } from 'lucide-react';
import { useToast } from '@/components/ui';
import { track } from '@/lib/analytics/client';
import styles from './PropertyExtras.module.css';

interface ShareButtonProps {
  url: string;
  title: string;
  text: string;
  className?: string;
}

/**
 * Share a listing: the phone's native share sheet when available,
 * otherwise a small menu (WhatsApp, Facebook, X, email, copy link).
 */
export function ShareButton({ url, title, text, className }: ShareButtonProps) {
  const { showToast } = useToast();
  const [open, setOpen] = useState(false);
  const wrapRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!open) return;
    const onDown = (e: MouseEvent | TouchEvent) => {
      if (wrapRef.current && !wrapRef.current.contains(e.target as Node)) setOpen(false);
    };
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setOpen(false);
    };
    document.addEventListener('mousedown', onDown);
    document.addEventListener('touchstart', onDown);
    document.addEventListener('keydown', onKey);
    return () => {
      document.removeEventListener('mousedown', onDown);
      document.removeEventListener('touchstart', onDown);
      document.removeEventListener('keydown', onKey);
    };
  }, [open]);

  const listingId = url.match(/\/property\/([0-9a-f-]{36})/i)?.[1];
  const trackShare = (method: string) => track('listing_share', { listingId, method });

  const absoluteUrl = () => (typeof window !== 'undefined' ? new URL(url, window.location.origin).toString() : url);

  const handleClick = async () => {
    const shareUrl = absoluteUrl();
    if (typeof navigator !== 'undefined' && typeof navigator.share === 'function') {
      try {
        await navigator.share({ title, text, url: shareUrl });
        trackShare('native');
        return;
      } catch (err) {
        // User closed the sheet: do nothing. Any other failure falls back to the menu.
        if (err instanceof DOMException && err.name === 'AbortError') return;
      }
    }
    setOpen((v) => !v);
  };

  const copyLink = async () => {
    try {
      await navigator.clipboard.writeText(absoluteUrl());
      trackShare('copy_link');
      showToast('Link copied', 'Paste it anywhere to share this property.', 'success');
    } catch {
      showToast('Could not copy', absoluteUrl(), 'warning');
    }
    setOpen(false);
  };

  const shareUrl = absoluteUrl();
  const encodedUrl = encodeURIComponent(shareUrl);
  const encodedText = encodeURIComponent(`${text} ${shareUrl}`);

  return (
    <div className={`${styles.shareWrap} ${className || ''}`} ref={wrapRef}>
      <button
        type="button"
        className={styles.shareButton}
        onClick={handleClick}
        aria-haspopup="menu"
        aria-expanded={open}
      >
        <Share2 size={16} aria-hidden="true" />
        <span>Share</span>
      </button>
      {open && (
        <div className={styles.shareMenu} role="menu" aria-label="Share this property">
          <div className={styles.shareMenuHeader}>
            <span>Share this property</span>
            <button type="button" className={styles.shareClose} onClick={() => setOpen(false)} aria-label="Close share menu">
              <CloseIcon size={16} />
            </button>
          </div>
          <a role="menuitem" className={styles.shareItem} href={`https://wa.me/?text=${encodedText}`} target="_blank" rel="noopener noreferrer" onClick={() => { trackShare('whatsapp'); setOpen(false); }}>
            <MessageCircle size={16} aria-hidden="true" /> WhatsApp
          </a>
          <a role="menuitem" className={styles.shareItem} href={`https://www.facebook.com/sharer/sharer.php?u=${encodedUrl}`} target="_blank" rel="noopener noreferrer" onClick={() => { trackShare('facebook'); setOpen(false); }}>
            <span className={styles.shareGlyph} aria-hidden="true">f</span> Facebook
          </a>
          <a role="menuitem" className={styles.shareItem} href={`https://twitter.com/intent/tweet?url=${encodedUrl}&text=${encodeURIComponent(text)}`} target="_blank" rel="noopener noreferrer" onClick={() => { trackShare('x'); setOpen(false); }}>
            <span className={styles.shareGlyph} aria-hidden="true">𝕏</span> X (Twitter)
          </a>
          <a role="menuitem" className={styles.shareItem} href={`mailto:?subject=${encodeURIComponent(title)}&body=${encodedText}`} onClick={() => { trackShare('email'); setOpen(false); }}>
            <Mail size={16} aria-hidden="true" /> Email
          </a>
          <button type="button" role="menuitem" className={styles.shareItem} onClick={copyLink}>
            <Link2 size={16} aria-hidden="true" /> Copy link
          </button>
        </div>
      )}
    </div>
  );
}
