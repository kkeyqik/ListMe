'use client';

import React, { useState, useEffect, useRef } from 'react';
import Image from 'next/image';
import Link from 'next/link';
import {
  Search,
  Calculator,
  Percent,
  Home,
  MapPin,
  Building,
  Key,
  PlaySquare,
  Lightbulb,
  ArrowRight,
  Sparkles
} from 'lucide-react';
import { SaveButton } from '@/components/ui/SaveButton';
import styles from './MobileHome.module.css';

const MOBILE_CITY_CARDS = [
  { city: 'Bangalore', image: 'https://images.unsplash.com/photo-1545324418-cc1a3fa10c00?auto=format&fit=crop&w=400&q=80' },
  { city: 'Hyderabad', image: 'https://images.unsplash.com/photo-1512917774080-9991f1c4c750?auto=format&fit=crop&w=400&q=80' },
  { city: 'Mumbai', image: 'https://images.unsplash.com/photo-1613977257363-707ba9348227?auto=format&fit=crop&w=400&q=80' },
];

const MOBILE_LOCALITIES = [
  { name: 'Koramangala', city: 'bangalore', cityLabel: 'Bangalore', query: 'Koramangala' },
  { name: 'Hauz Khas', city: 'delhi', cityLabel: 'Delhi', query: 'Hauz Khas' },
  { name: 'Bandra West', city: 'mumbai', cityLabel: 'Mumbai', query: 'Bandra' },
];
import { useMobileMenu } from '@/context/MobileMenuContext';
import { useSettings } from '@/context/SettingsContext';
import { useToast } from '@/components/ui';
import { formatPlace } from '@/lib/format-place';


interface ListingItem {
  id: string;
  title: string;
  locality: string;
  city: string;
  askingPrice: number | string;
  listingFor: string;
  bedrooms?: number | null;
  carpetArea?: number | null;
  builtUpArea?: number | null;
  images?: { imageUrl: string }[];
}

const DEFAULT_PROPERTIES: ListingItem[] = [
  {
    id: 'prop-1',
    title: 'Luxury 3 BHK Flat in Whitefield',
    locality: 'Whitefield',
    city: 'Bangalore',
    askingPrice: 28500000,
    listingFor: 'SALE',
    bedrooms: 3,
    carpetArea: 1500,
    images: [{ imageUrl: 'https://images.unsplash.com/photo-1613977257363-707ba9348227?auto=format&fit=crop&w=600&q=80' }]
  },
  {
    id: 'prop-2',
    title: 'Modern 3BHK Apartment in Hitec City',
    locality: 'Hitec City',
    city: 'Hyderabad',
    askingPrice: 45000,
    listingFor: 'RENT',
    bedrooms: 3,
    carpetArea: 1650,
    images: [{ imageUrl: 'https://images.unsplash.com/photo-1545324418-cc1a3fa10c00?auto=format&fit=crop&w=600&q=80' }]
  },
  {
    id: 'prop-3',
    title: 'Independent Villa near EPIP Zone',
    locality: 'Whitefield',
    city: 'Bangalore',
    askingPrice: 32000000,
    listingFor: 'SALE',
    bedrooms: 4,
    carpetArea: 3400,
    images: [{ imageUrl: 'https://images.unsplash.com/photo-1512917774080-9991f1c4c750?auto=format&fit=crop&w=600&q=80' }]
  }
];

const formatPrice = (price: number | string | null | undefined, listingFor?: string) => {
  if (!price) return 'Price on Request';
  const numericPrice = typeof price === 'string' ? parseFloat(price) : Number(price);
  if (isNaN(numericPrice) || numericPrice <= 0) return 'Price on Request';

  if (listingFor?.toUpperCase() === 'SALE') {
    if (numericPrice >= 10000000) {
      return `₹${(numericPrice / 10000000).toFixed(2)} Cr`;
    }
    if (numericPrice >= 100000) {
      return `₹${(numericPrice / 100000).toFixed(2)} Lakh`;
    }
    return `₹${numericPrice.toLocaleString('en-IN')}`;
  } else {
    if (numericPrice >= 100000) {
      return `₹${(numericPrice / 100000).toFixed(2)} Lakh/mo`;
    }
    return `₹${numericPrice.toLocaleString('en-IN')} /month`;
  }
};

export const MobileHome: React.FC = () => {
  const { openMenu, openSearch } = useMobileMenu();
  const { settings } = useSettings();
  const { showToast } = useToast();

  const [listings, setListings] = useState<ListingItem[]>([]);
  const [loadingListings, setLoadingListings] = useState(true);
  const [isSticky, setIsSticky] = useState(false);
  const heroRef = useRef<HTMLElement | null>(null);
  const sentinelRef = useRef<HTMLDivElement | null>(null);

  // Monitor sticky status accurately for safe-area elevation, solid/glass backdrop, and zero scroll clashes
  useEffect(() => {
    if (typeof window === 'undefined') return;

    const sentinel = sentinelRef.current;
    let observer: IntersectionObserver | null = null;

    if ('IntersectionObserver' in window && sentinel) {
      observer = new IntersectionObserver(
        ([entry]) => {
          setIsSticky(!entry.isIntersecting);
        },
        { root: null, threshold: 0 }
      );
      observer.observe(sentinel);
    }

    const handleScroll = () => {
      if (!heroRef.current) return;
      const heroRect = heroRef.current.getBoundingClientRect();
      // Hero overlaps search bar by 24px; hits top: 0 when heroRect.bottom <= 24
      setIsSticky(heroRect.bottom <= 24);
    };

    window.addEventListener('scroll', handleScroll, { passive: true });
    window.addEventListener('resize', handleScroll, { passive: true });
    handleScroll();

    return () => {
      if (observer) observer.disconnect();
      window.removeEventListener('scroll', handleScroll);
      window.removeEventListener('resize', handleScroll);
    };
  }, []);

  // Fetch live properties from database
  useEffect(() => {
    let isMounted = true;
    async function fetchLiveListings() {
      try {
        const res = await fetch('/api/listings?limit=6&source=home');
        if (res.ok) {
          const data = await res.json();
          if (isMounted && Array.isArray(data.listings) && data.listings.length > 0) {
            setListings(data.listings);
          }
        }
      } catch (err) {
        console.warn('Failed to fetch live mobile listings:', err);
      } finally {
        if (isMounted) setLoadingListings(false);
      }
    }
    fetchLiveListings();
    return () => {
      isMounted = false;
    };
  }, []);

  const heroImage = settings?.mobileHeroImage || 'https://images.unsplash.com/photo-1512917774080-9991f1c4c750?auto=format&fit=crop&w=800&q=80';
  // Show skeleton cards while loading instead of flashing the sample cards first
  const displayedProperties = listings.length > 0 ? listings : loadingListings ? [] : DEFAULT_PROPERTIES;

  return (
    <div className={styles.mobileHomeContainer}>
      {/* 0. Mobile Header */}
      <header className={styles.mobileHeader}>
        <div className={styles.mobileHeaderTop}>
          <Link href="/" className={styles.mobileLogo} aria-label="ListMe Home">
            <Home className={styles.mobileLogoIcon} size={26} strokeWidth={2.2} aria-hidden="true" />
            <span className={styles.mobileLogoText}>ListMe</span>
          </Link>
          <Link href="/post-property" className={styles.mobilePostPropertyBtn}>
            Post Property <span className={styles.freeBadge}>FREE</span>
          </Link>
        </div>
      </header>

      <h1 className="visually-hidden">ListMe: buy, rent and sell property directly with owners</h1>

      {/* 1. Hero Search Area */}
      <section className={styles.heroSection} ref={heroRef}>
        <Image
          src={heroImage}
          alt="ListMe Hero Property"
          width={800}
          height={400}
          className={styles.heroImageEl}
          priority
        />
        <div className={styles.heroOverlay} />
        <div ref={sentinelRef} className={styles.stickySentinel} aria-hidden="true" />
      </section>

      {/* Interactive Sticky Search Bar */}
      <div className={`${styles.stickySearchContainer} ${isSticky ? styles.isSticky : ''}`}>
        <button
          type="button"
          onClick={(e) => {
            e.preventDefault();
            e.stopPropagation();
            openSearch();
          }}
          className={styles.searchWrapper}
          aria-label="Open property search"
        >
          <Search className={styles.searchIcon} size={20} aria-hidden="true" />
          <span className={styles.searchInputPlaceholder} aria-hidden="true">
            Search &quot;3 BHK flats for sale in Noida&quot;
          </span>
        </button>
      </div>

      {/* 2. Get Started Section */}
      <section className={`${styles.section} ${styles.getStartedSection}`}>
        <h2 className={styles.getStartedTitle}>Get started with</h2>
        <p className={styles.getStartedSubtitle}>Explore real estate options in top cities</p>

        <div className={styles.navCardsRow}>
          <Link href="/listings?type=sale" className={styles.navCard}>
            <div className={styles.iconCircle}>
              <Home size={22} color="#3182ce" />
            </div>
            <span>Buy</span>
          </Link>

          <Link href="/listings?type=rent" className={styles.navCard}>
            <div className={styles.iconCircle}>
              <Key size={22} color="#3182ce" />
            </div>
            <span>Rent</span>
          </Link>

          <Link href="/listings?type=sale&possession=under_construction" className={styles.navCard}>
            <div className={styles.iconCircle}>
              <PlaySquare size={22} color="#3182ce" />
            </div>
            <span>New Projects</span>
          </Link>

          <Link href="/blog" className={styles.navCard}>
            <div className={styles.iconCircle}>
              <Lightbulb size={22} color="#3182ce" />
            </div>
            <span>Insights</span>
          </Link>

          <Link href="/listings?type=commercial" className={styles.navCard}>
            <div className={styles.iconCircle}>
              <Building size={22} color="#3182ce" />
            </div>
            <span>Commercial</span>
          </Link>

          <button type="button" className={`${styles.navCard} ${styles.navCardButton}`} onClick={openMenu} aria-haspopup="dialog">
            <div className={styles.iconCircle}>
              <ArrowRight size={22} color="#3182ce" />
            </div>
            <span style={{ color: 'var(--color-navy)' }}>View all</span>
          </button>
        </div>
      </section>

      {/* Quick Search Tags */}
      <div className={styles.recentSearchRowWrapper}>
        <div className={styles.recentSearchRow}>
          <Link href="/listings?type=sale&city=gurgaon" className={styles.recentSearchPill}>
            Buy in Gurgaon
          </Link>
          <Link href="/listings?type=rent&city=delhi" className={styles.recentSearchPill}>
            Rent in Delhi
          </Link>
          <Link href="/listings?type=commercial&city=noida" className={styles.recentSearchPill}>
            Commercial in Noida
          </Link>
          <Link href="/listings?type=sale&city=bangalore" className={styles.recentSearchPill}>
            Buy in Bangalore
          </Link>
        </div>
      </div>

      {/* 2. Recommended Properties Carousel (Connected to Live DB) */}
      <section className={styles.section}>
        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-end', marginBottom: '0.25rem' }}>
          <div>
            <h2 className={styles.sectionTitle}>Recommended Properties</h2>
            <p className={styles.sectionSubtitle}>
              {listings.length > 0 ? 'Live verified properties across top locations' : 'Handpicked properties for you'}
            </p>
          </div>
          <Link href="/listings" style={{ fontSize: '0.812rem', color: 'var(--color-primary-light)', fontWeight: 600, display: 'flex', alignItems: 'center', gap: '2px', paddingBottom: '0.5rem' }}>
            View All →
          </Link>
        </div>

        <div className={styles.carousel} aria-busy={loadingListings}>
          {loadingListings && listings.length === 0 && [0, 1, 2].map((i) => (
            <div key={`skeleton-${i}`} className={`${styles.propertyCard} ${styles.propertyCardSkeleton}`} aria-hidden="true">
              <div className={styles.propertyImageWrapper} />
              <div className={styles.propertyInfo}>
                <span className={styles.skeletonLine} />
                <span className={`${styles.skeletonLine} ${styles.skeletonLineShort}`} />
              </div>
            </div>
          ))}
          {displayedProperties.map((property) => {
            const primaryImg = property.images?.[0]?.imageUrl || 'https://images.unsplash.com/photo-1613977257363-707ba9348227?auto=format&fit=crop&w=400&q=80';
            const isLive = !property.id.startsWith('prop-');
            const targetHref = isLive ? `/property/${property.id}` : '/listings';

            return (
              <Link key={property.id} href={targetHref} className={styles.propertyCard}>
                <div className={styles.propertyImageWrapper}>
                  <Image
                    src={primaryImg}
                    alt={property.title}
                    fill
                    sizes="(max-width: 768px) 80vw, 300px"
                    className={styles.propertyImage}
                  />
                  {isLive && (
                    <SaveButton listingId={property.id} className={styles.heartIcon} size={16} />
                  )}
                  <div className={styles.priceTag}>
                    {formatPrice(property.askingPrice, property.listingFor)}
                  </div>
                </div>
                <div className={styles.propertyInfo}>
                  <h3 className={styles.propertyTitle}>{property.title}</h3>
                  <span className={styles.propertyMeta}>{formatPlace(property.locality, property.city)}</span>
                  <div className={styles.propertyFooter}>
                    {property.bedrooms ? `${property.bedrooms} BHK • ` : ''}
                    {property.carpetArea
                      ? `${property.carpetArea} sqft`
                      : property.builtUpArea
                      ? `${property.builtUpArea} sqft`
                      : 'Ready to Move'}
                  </div>
                </div>
              </Link>
            );
          })}
        </div>
      </section>

      {/* 3. Property Categories */}
      <section className={styles.section}>
        <h2 className={styles.sectionTitle}>Apartments, Villas and more</h2>
        <div className={styles.tallCardCarousel}>
          <Link href="/listings?property_type=APARTMENT" className={styles.tallCard} style={{ backgroundColor: '#f0f9ff' }}>
            <h3 className={styles.tallCardTitle}>Residential<br/>Apartment</h3>
            <span className={styles.tallCardSub}>Explore Units</span>
            <img loading="lazy" decoding="async" src="https://images.unsplash.com/photo-1545324418-cc1a3fa10c00?auto=format&fit=crop&w=200&q=80" alt="Apt" className={styles.tallCardImg} />
          </Link>
          <Link href="/listings?property_type=VILLA" className={styles.tallCard} style={{ backgroundColor: '#fff5f5' }}>
            <h3 className={styles.tallCardTitle}>Independent<br/>House/Villa</h3>
            <span className={styles.tallCardSub}>Explore Villas</span>
            <img loading="lazy" decoding="async" src="https://images.unsplash.com/photo-1512917774080-9991f1c4c750?auto=format&fit=crop&w=200&q=80" alt="Villa" className={styles.tallCardImg} />
          </Link>
          <Link href="/listings?property_type=BUILDER_FLOOR" className={styles.tallCard} style={{ backgroundColor: '#f0fdf4' }}>
            <h3 className={styles.tallCardTitle}>Builder<br/>Floor</h3>
            <span className={styles.tallCardSub}>Explore Floors</span>
            <img loading="lazy" decoding="async" src="https://images.unsplash.com/photo-1613977257363-707ba9348227?auto=format&fit=crop&w=200&q=80" alt="Floor" className={styles.tallCardImg} />
          </Link>
        </div>
      </section>

      {/* 4. Filter Pills */}
      <section className={styles.filterPillsSection}>
        <div className={styles.filterPillsRow}>
          <Link href="/listings?bhk=2" className={styles.filterPillCard}>
            <Home className={styles.filterPillIcon} size={20} />
            <h4 className={styles.filterPillTitle}>BHK choice in mind?</h4>
            <span className={styles.filterPillSub}>1 BHK, 2 BHK, 3 BHK</span>
          </Link>
          <Link href="/listings" className={styles.filterPillCard}>
            <MapPin className={styles.filterPillIcon} size={20} />
            <h4 className={styles.filterPillTitle}>Properties posted by</h4>
            <span className={styles.filterPillSub}>Owners directly</span>
          </Link>
        </div>
      </section>

      {/* 5. Popular cities (no made-up projects, RERA badges or brand names) */}
      <section className={styles.section}>
        <h2 className={styles.sectionTitle}>Popular cities</h2>
        <div className={styles.carousel}>
          {MOBILE_CITY_CARDS.map((card) => (
            <Link key={card.city} href={`/listings?city=${encodeURIComponent(card.city.toLowerCase())}`} className={styles.projectCard}>
              <img loading="lazy" decoding="async" src={card.image} alt="" className={styles.projectImage} />
              <div className={styles.projectInfo}>
                <h3 className={styles.projectTitle}>{card.city}</h3>
                <p className={styles.projectMeta}>Homes direct from owners</p>
                <span className={styles.projectPrice}>Browse listings</span>
              </div>
            </Link>
          ))}
        </div>
      </section>

      {/* 6. Localities (names only: no invented ratings, prices or growth) */}
      <section className={styles.section} style={{ backgroundColor: '#f8fafc' }}>
        <h2 className={styles.sectionTitle}>Localities you may like</h2>
        <div className={styles.carousel}>
          {MOBILE_LOCALITIES.map((loc) => (
            <Link
              key={loc.name}
              href={`/listings?city=${encodeURIComponent(loc.city)}&query=${encodeURIComponent(loc.query)}`}
              className={styles.localityCard}
            >
              <div className={styles.localityHeader}>
                <span className={styles.localityIcon} aria-hidden="true"><MapPin size={18} /></span>
                <div>
                  <h4 className={styles.localityName}>{loc.name}</h4>
                  <span className={styles.localityPrice}>{loc.cityLabel}</span>
                </div>
              </div>
              <div className={styles.localityStats}>
                <span className={styles.localityLink}>View properties →</span>
              </div>
            </Link>
          ))}
        </div>
      </section>

      {/* 7. App Banner */}
      <div className={styles.appBanner}>
        <h3 className={styles.bannerTitle}>Find homes directly from owners</h3>
        <ul className={styles.bannerList}>
          <li>Zero brokerage, always free</li>
          <li>Every listing reviewed before it goes live</li>
        </ul>
        <Link href="/listings" className={styles.bannerBtn}>Explore Listings</Link>
        <img loading="lazy" decoding="async" src="https://images.unsplash.com/photo-1512917774080-9991f1c4c750?auto=format&fit=crop&w=200&q=80" alt="Phone" className={styles.bannerImg} style={{ clipPath: 'circle(50% at 50% 50%)' }} />
      </div>

      {/* 8. Tools */}
      <section className={styles.section}>
        <h2 className={styles.sectionTitle}>Use popular tools</h2>
        <p className={styles.sectionSubtitle}>Make informed decisions</p>
        <div className={styles.toolsRow}>
          <button
            type="button"
            className={styles.toolCard}
            onClick={() => showToast('Budget Calculator', 'Interactive Calculator is coming soon in the next update!', 'info')}
          >
            <div className={styles.toolIconWrapper}>
              <Calculator size={24} />
            </div>
            <span className={styles.toolTitle}>Budget Calculator</span>
          </button>

          <button
            type="button"
            className={styles.toolCard}
            onClick={() => showToast('EMI Calculator', 'Interactive EMI Calculator is coming soon in the next update!', 'info')}
          >
            <div className={styles.toolIconWrapper}>
              <Percent size={24} />
            </div>
            <span className={styles.toolTitle}>EMI Calculator</span>
          </button>
        </div>
      </section>

      {/* 9. Compact footer: info and legal pages (the desktop Footer is hidden on phones) */}
      <footer className={styles.mobileFooter}>
        <nav aria-label="Site information" className={styles.mobileFooterLinks}>
          <Link href="/about">About</Link>
          <Link href="/faq">FAQ</Link>
          <Link href="/blog">Blog</Link>
          <Link href="/tips">Tips</Link>
          <Link href="/contact">Contact</Link>
          <Link href="/privacy">Privacy</Link>
          <Link href="/terms">Terms</Link>
        </nav>
        <p className={styles.mobileFooterCopy}>© {new Date().getFullYear()} ListMe</p>
      </footer>

    </div>
  );
};
