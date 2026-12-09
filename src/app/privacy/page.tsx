'use client';

import React from 'react';
import { Header, Footer } from '@/components/layout';
import styles from '../static.module.css';

export default function Privacy() {
  return (
    <div style={{ display: 'flex', flexDirection: 'column', minHeight: '100vh' }}>
      <Header />
      <main className={`${styles.container} container`} style={{ flex: 1 }}>
        <h1 className={styles.title}>Privacy Policy</h1>
        <span className={styles.lastUpdated}>Last updated: December 2026</span>

        <div className={styles.content}>
          <p>
            At ListMe, accessible from listme.in, one of our main priorities is the privacy of our visitors. 
            This Privacy Policy document contains types of information that is collected and recorded by ListMe 
            and how we use it.
          </p>

          <h2 className={styles.heading2}>1. Information We Collect</h2>
          <p>
            We collect personal information that you voluntarily provide to us when registering, listing a property, 
            or expressing interest in a property:
          </p>
          <ul className={styles.list}>
            <li><strong>Profile Information:</strong> Name, email address, phone number, and mailing address.</li>
            <li><strong>Listing Specifications:</strong> Title, description, photos, pricing, locality, pin code, RERA number, and verification documents.</li>
            <li><strong>Auth Credentials:</strong> Mobile phone number for OTP (One-Time Password) generation.</li>
          </ul>

          <h2 className={styles.heading2}>2. How We Protect Your Privacy</h2>
          <p>
            We implement strict privacy layers to keep your contact details secure and prevent spam:
          </p>
          <ul className={styles.list}>
            <li>
              <strong>Obfuscated Phone Numbers:</strong> Listing details public view hides phone numbers and emails. 
              Only verified home seekers who explicitly press "I'm Interested" and pass a mobile verification step can view them.
            </li>
            <li>
              <strong>Obfuscated Addresses:</strong> Flat numbers and specific house coordinates are private. 
              Public maps and description lists only reference approximate locality points.
            </li>
            <li>
              <strong>Private Verification Docs:</strong> Uploaded ownership deeds or tax forms are strictly restricted 
              to our admin auditing team for trust-checking and are never exposed publicly.
            </li>
          </ul>

          <h2 className={styles.heading2}>3. Third-Party Services</h2>
          <p>
            We utilize secure third-party services such as Supabase (database storage and authentication provider) 
            and Vercel (frontend deployment hosting provider) to maintain and scale our service securely. 
            All data transfers use SSL/TLS encryption.
          </p>
          <p>
            <strong>Location:</strong> we only ask for your device location when you tap &quot;Use current
            location&quot; in search. Your browser may then send the approximate coordinates to BigDataCloud, a
            reverse-geocoding service, to work out your city. The coordinates are not sent to or stored on
            ListMe&apos;s servers; only the detected city name is kept in your browser.
          </p>

          <h2 id="analytics" className={styles.heading2}>4. Analytics, Cookies and Your Choice</h2>
          <p>
            When you first visit, we ask whether you allow analytics. You can change your answer at any time from
            &quot;Cookie preferences&quot; at the bottom of every page; withdrawing is as easy as agreeing.
          </p>
          <ul className={styles.list}>
            <li>
              <strong>Always on (needed to run the service):</strong> error reports (what broke and on which page, without
              the page&apos;s query string), a count of views for each listing so owners can see how their listing is doing
              (no visitor identifier and no IP address is stored with it), and Vercel Web Analytics and Speed Insights,
              which use no cookies and give us only totals and page-speed figures.
            </li>
            <li>
              <strong>Only if you accept analytics:</strong> a random visitor identifier kept in your browser, the pages you
              open, the searches and filters you use, saves, enquiry and listing-form steps, page-speed measurements, and
              which link or campaign (UTM tags) brought you to ListMe. If a Google Analytics ID is configured, Google
              Analytics is loaded too. We store your approximate city and device type, never your IP address.
            </li>
            <li>
              <strong>What we use it for:</strong> fixing problems, improving search and the listing form, and showing
              owners how their listings perform. We do not sell analytics data or use it for advertising profiles.
            </li>
            <li>
              <strong>How long:</strong> detailed analytics events are kept for up to 13 months, then deleted or
              reduced to totals.
            </li>
            <li>
              <strong>Your rights:</strong> under the Digital Personal Data Protection Act, 2023 you can ask us to access,
              correct or erase your data, or withdraw consent, by writing to the contact address on our Contact page.
            </li>
          </ul>
          <p>
            We also use your browser&apos;s storage (not advertising cookies) to remember your saved properties, recently
            viewed listings and your analytics choice.
          </p>
        </div>
      </main>
      <Footer />
    </div>
  );
}
