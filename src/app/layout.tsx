import type { Metadata, Viewport } from "next";
import { Inter, Outfit, JetBrains_Mono } from "next/font/google";
import { ToastProvider } from '@/components/ui/Toast';
import { ErrorMonitor } from '@/components/ErrorMonitor';
import { MobileMenuProvider } from '@/context/MobileMenuContext';
import { MobileMenuDrawer } from '@/components/layout/MobileMenuDrawer';
import { MobileSearchDrawer } from '@/components/search/MobileSearchDrawer';
import { AuthProvider } from "@/context/AuthContext";
import { SavedListingsProvider } from "@/context/SavedListingsContext";
import { SettingsProvider } from "@/context/SettingsContext";
import { SITE_URL } from "@/lib/site-url";
import { DEFAULT_OG_IMAGE } from "@/lib/page-metadata";
import "./globals.css";

const inter = Inter({
  subsets: ["latin"],
  variable: "--font-inter",
  display: "swap",
});

const outfit = Outfit({
  subsets: ["latin"],
  variable: "--font-outfit",
  display: "swap",
});

const jetbrainsMono = JetBrains_Mono({
  subsets: ["latin"],
  variable: "--font-jetbrains-mono",
  display: "swap",
  // Only used by a couple of admin views; don't preload it on every page.
  preload: false,
});

export const metadata: Metadata = {
  metadataBase: new URL(SITE_URL),
  title: "ListMe — List it. Find it. Own it. | Free Real Estate Platform",
  description: "Browse, sell, or rent properties across India for free. Direct owner listing, verified phone numbers, and interest-based connection with zero brokerage.",
  keywords: "real estate, free listing, direct owner, no brokerage, property buy, rent apartment, land, commercial property, India real estate, ListMe",
  authors: [{ name: "ListMe Tech Team" }],
  openGraph: {
    title: "ListMe — List it. Find it. Own it.",
    description: "Browse, sell, or rent properties across India for free with direct owner listings and zero brokerage.",
    siteName: "ListMe",
    locale: "en_IN",
    type: "website",
    images: [DEFAULT_OG_IMAGE],
  },
  twitter: {
    card: "summary_large_image",
    title: "ListMe — List it. Find it. Own it.",
    description: "Free real estate platform across India. No brokers, no spam.",
    images: [DEFAULT_OG_IMAGE.url],
  },
  manifest: '/manifest.json',
  // Search Console / Bing Webmaster ownership checks (set the env vars in Vercel to enable).
  verification: {
    google: process.env.NEXT_PUBLIC_GOOGLE_SITE_VERIFICATION || undefined,
    other: process.env.NEXT_PUBLIC_BING_SITE_VERIFICATION
      ? { 'msvalidate.01': process.env.NEXT_PUBLIC_BING_SITE_VERIFICATION }
      : undefined,
  },
};

export const viewport: Viewport = {
  themeColor: '#ffffff',
  width: 'device-width',
  initialScale: 1,
  viewportFit: 'cover',
};

import { MobileBottomNav } from "@/components/layout/MobileBottomNav";
import { GoogleAnalytics } from "@/components/analytics/GoogleAnalytics";
import { AnalyticsProvider } from "@/components/analytics/AnalyticsProvider";
import { ConsentBanner } from "@/components/analytics/ConsentBanner";
import { Analytics } from "@vercel/analytics/next";
import { SpeedInsights } from "@vercel/speed-insights/next";

export default function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  return (
    <html 
      lang="en"
      data-scroll-behavior="smooth"
      className={`${inter.variable} ${outfit.variable} ${jetbrainsMono.variable}`}
      style={{
        "--font-body": "var(--font-inter)",
        "--font-heading": "var(--font-outfit)",
        "--font-mono": "var(--font-jetbrains-mono)",
      } as React.CSSProperties}
    >
      <body>
        <SettingsProvider>
          <GoogleAnalytics />
          <AuthProvider>
            <SavedListingsProvider>
            <ToastProvider>
              <MobileMenuProvider>
                <ErrorMonitor />
                <AnalyticsProvider />
                {children}
                <div className="mobileOnly">
                  <MobileBottomNav />
                  <MobileMenuDrawer />
                  <MobileSearchDrawer />
                </div>
              </MobileMenuProvider>
            </ToastProvider>
            </SavedListingsProvider>
          </AuthProvider>
        </SettingsProvider>
        <ConsentBanner />
        <Analytics />
        <SpeedInsights />
      </body>
    </html>
  );
}
