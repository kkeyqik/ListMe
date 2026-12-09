'use client';

import React, { useState, useEffect, useRef } from 'react';
import Link from 'next/link';
import Image from 'next/image';
import { useRouter, useSearchParams } from 'next/navigation';
import { Phone, ArrowRight, Home, Mail, User, MapPin, ChevronDown, ShieldAlert, Headphones } from 'lucide-react';
import { useAuth } from '@/context/AuthContext';
import { useToast, Button, Input, OtpInput } from '@/components/ui';
import { useSettings } from '@/context/SettingsContext';
import { getFirebaseAuth, isFirebaseConfigured, signOutFirebase } from '@/lib/firebase/client';
import { RecaptchaVerifier, signInWithPhoneNumber } from 'firebase/auth';
import { track } from '@/lib/analytics/client';
import { createClient } from '@/lib/supabase/client';
import { safeRedirectPath } from '@/lib/safe-redirect';
import { MIN_PASSWORD_LENGTH } from '@/lib/validation';
import styles from '../auth.module.css';

const testimonials = [
  {
    name: 'Priya Sharma',
    handle: '@priyasharma',
    initials: 'PS',
    text: 'Found my dream apartment in Bangalore within a week. The direct owner contact saved me lakhs in brokerage!',
  },
  {
    name: 'Rahul Verma',
    handle: '@rahulverma',
    initials: 'RV',
    text: 'Listed my property and got 12 genuine inquiries in 3 days. Clean design, powerful features.',
  },
  {
    name: 'Anita Desai',
    handle: '@anitadesai',
    initials: 'AD',
    text: "Best real estate platform I've used. Intuitive, reliable, and genuinely helpful for both buyers and sellers.",
  },
];

function LoginContent() {
  const { user, profile, loading: authLoading, signInWithOtp, verifyOtp, signInWithEmail, verifyEmailOtp, signInWithPhoneAndPassword, signInWithGoogle, signInWithPassword, refreshProfile, signUp } = useAuth();
  const { showToast } = useToast();
  const router = useRouter();
  const searchParams = useSearchParams();
  const { settings } = useSettings();

  const [phone, setPhone] = useState('');
  const [otp, setOtp] = useState('');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [name, setName] = useState('');
  const [identifier, setIdentifier] = useState('');
  const [identifierType, setIdentifierType] = useState<'email' | 'phone'>('email');
  const [countryCode, setCountryCode] = useState('+91');
  const [isPhoneDetected, setIsPhoneDetected] = useState(false);

  // Firebase auth state variables
  const [recaptchaVerifier, setRecaptchaVerifier] = useState<RecaptchaVerifier | null>(null);
  const [confirmationResult, setConfirmationResult] = useState<any>(null);
  const [loginMethod, setLoginMethod] = useState<'password' | 'otp'>('password');
  const [step, setStep] = useState<'identifier' | 'credential' | 'otp' | 'email' | 'email-otp' | 'signup' | 'signup-otp'>('identifier');
  const [timer, setTimer] = useState(0);
  const [loading, setLoading] = useState(false);
  const [identifierError, setIdentifierError] = useState('');
  const [selectedCity, setSelectedCity] = useState('');
  const [citiesList, setCitiesList] = useState<any[]>([]);

  const [isCityDropdownOpen, setIsCityDropdownOpen] = useState(false);
  const [isCountryDropdownOpen, setIsCountryDropdownOpen] = useState(false);
  const [isSignupCountryDropdownOpen, setIsSignupCountryDropdownOpen] = useState(false);
  const cityDropdownRef = useRef<HTMLDivElement>(null);
  const countryDropdownRef = useRef<HTMLDivElement>(null);
  const signupCountryDropdownRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    // Cleared on unmount / close: otherwise reCAPTCHA keeps running against a
    // removed container and throws "Cannot read properties of null (reading 'style')".
    let verifier: RecaptchaVerifier | null = null;
    if (isFirebaseConfigured) {
      try {
        const auth = getFirebaseAuth();
        if (auth) {
          const container = document.getElementById('recaptcha-container');
          if (container) container.innerHTML = '';
          verifier = new RecaptchaVerifier(auth, 'recaptcha-container', {
            size: 'invisible',
            callback: () => {},
          });
          verifier.render().catch(() => {});
          setRecaptchaVerifier(verifier);
        }
      } catch (err) {
        console.error('Failed to init recaptcha', err);
      }
    }
    return () => {
      try {
        verifier?.clear();
      } catch {
        // already gone
      }
    };
  }, []);

  // Click outside to close dropdowns
  useEffect(() => {
    function handleClickOutside(e: MouseEvent) {
      if (cityDropdownRef.current && !cityDropdownRef.current.contains(e.target as Node)) {
        setIsCityDropdownOpen(false);
      }
      if (countryDropdownRef.current && !countryDropdownRef.current.contains(e.target as Node)) {
        setIsCountryDropdownOpen(false);
      }
      if (signupCountryDropdownRef.current && !signupCountryDropdownRef.current.contains(e.target as Node)) {
        setIsSignupCountryDropdownOpen(false);
      }
    }
    document.addEventListener('mousedown', handleClickOutside);
    return () => document.removeEventListener('mousedown', handleClickOutside);
  }, []);

  // Load cities list
  useEffect(() => {
    const loadCities = async () => {
      try {
        const res = await fetch('/api/cities');
        if (res.ok) {
          const data = await res.json();
          setCitiesList(data.cities || []);
        }
      } catch (err) {
        console.error('Failed to load cities:', err);
      }
    };
    loadCities();
  }, []);

  const timerRef = useRef<NodeJS.Timeout | null>(null);
  const redirectPath = safeRedirectPath(searchParams.get('redirect'));

  // Sign-in funnel: page seen -> code sent -> signed in (and new accounts).
  const signedOutOnArrival = useRef<boolean | null>(null);
  useEffect(() => {
    if (authLoading || signedOutOnArrival.current !== null) return;
    signedOutOnArrival.current = !user;
    if (!user) track('login_view', { redirect: redirectPath.split('?')[0].slice(0, 100) });
  }, [authLoading, user, redirectPath]);

  useEffect(() => {
    if (step === 'otp' || step === 'email-otp' || step === 'signup-otp') track('login_otp_sent', { channel: step === 'email-otp' ? 'email' : 'phone' });
  }, [step]);

  useEffect(() => {
    if (!user || !profile || signedOutOnArrival.current !== true) return;
    signedOutOnArrival.current = false;
    track('login_success', { role: profile.role === 'USER' ? 'user' : 'admin' });
    const created = Date.parse(profile.createdAt);
    if (Number.isFinite(created) && Date.now() - created < 10 * 60 * 1000) track('signup_complete', { from: 'login_page' });
  }, [user, profile]);

  // Redirect if already logged in
  useEffect(() => {
    if (!authLoading && user) {
      const role = profile?.role || 'USER';
      if (role === 'ADMIN' || role === 'SUPER_ADMIN') {
        router.push('/admin');
      } else {
        router.push(redirectPath);
      }
    }
  }, [user, profile, authLoading, redirectPath, router]);

  // Read searchParams or secure sessionStorage on mount
  useEffect(() => {
    const queryPhone = searchParams.get('phone');
    const queryEmail = searchParams.get('email');
    const queryStep = searchParams.get('step');
    const queryCountry = searchParams.get('countryCode');

    if (queryStep === 'signup') {
      setStep('signup');
    }
    if (queryEmail) {
      setEmail(queryEmail);
      setIdentifier(queryEmail);
    }
    if (queryCountry) {
      setCountryCode(queryCountry);
    }

    if (queryPhone) {
      setPhone(queryPhone);
      setIdentifier(queryPhone);
    } else if (typeof window !== 'undefined') {
      const storedPhone = window.sessionStorage.getItem('onboarding_phone');
      if (storedPhone) {
        setPhone(storedPhone);
        window.sessionStorage.removeItem('onboarding_phone');
      }
    }
  }, [searchParams]);

  // Handle timer countdown
  useEffect(() => {
    if (timer > 0) {
      timerRef.current = setTimeout(() => {
        setTimer((prev) => prev - 1);
      }, 1000);
    }
    return () => {
      if (timerRef.current) clearTimeout(timerRef.current);
    };
  }, [timer]);

  const finishLogin = async () => {
    let role = 'USER';
    try {
      const res = await fetch('/api/users/profile');
      if (res.ok) {
        const data = await res.json();
        role = data?.profile?.role || data?.role || 'USER';
      } else {
        const meRes = await fetch('/api/auth/me');
        if (meRes.ok) {
          const meData = await meRes.json();
          role = meData?.profile?.role || 'USER';
        }
      }
    } catch (err) {}

    if (role === 'ADMIN' || role === 'SUPER_ADMIN') {
      window.location.href = '/admin';
    } else {
      window.location.href = redirectPath || '/dashboard';
    }
  };

  const handleCredentialSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setLoading(true);

    if (loginMethod === 'password') {
      let error;
      if (identifierType === 'email') {
        const res = await signInWithPassword(email, password);
        error = res.error;
      } else {
        const res = await signInWithPhoneAndPassword(phone, password);
        error = res.error;
      }

      if (error) {
        showToast('Failed', error.message || 'Invalid login credentials', 'error');
      } else {
        showToast('Welcome!', 'You are now logged in.', 'success');
        finishLogin();
      }
    } else {
      let error;
      if (identifierType === 'email') {
        const res = await signInWithEmail(email);
        if (res.error) {
          showToast('Failed to send OTP', res.error.message || 'Something went wrong', 'error');
        } else {
          setStep('otp');
          setTimer(30);
        }
      } else {
        if (isFirebaseConfigured) {
          const auth = getFirebaseAuth();
          if (auth && recaptchaVerifier) {
            try {
              const result = await signInWithPhoneNumber(auth, phone, recaptchaVerifier);
              setConfirmationResult(result);
              setStep('otp');
              setTimer(30);
            } catch (error: any) {
              console.error('Firebase send SMS error:', error);
              showToast('Failed to send OTP', error.message || 'OTP delivery error', 'error');
            }
          } else {
            showToast('Error', 'Firebase Auth system is not ready', 'error');
          }
        } else {
          setStep('otp');
          setTimer(30);
        }
      }
    }
    setLoading(false);
  };

  // Phone submission handler
  const handleIdentifierChange = (val: string) => {
    setIdentifier(val);
    if (identifierError) setIdentifierError('');
    const clean = val.trim();
    if (!clean) {
      setIsPhoneDetected(false);
      return;
    }

    const hasLettersOrAt = /[a-zA-Z@]/.test(clean);
    const startsWithPlusOrDigit = /^[+\d]/.test(clean);

    if (startsWithPlusOrDigit && !hasLettersOrAt) {
      setIsPhoneDetected(true);
      // Auto-detect and switch selected country code
      if (clean.startsWith('+91')) {
        setCountryCode('+91');
      } else if (clean.startsWith('+1')) {
        setCountryCode('+1');
      } else if (clean.startsWith('91') && clean.length > 10) {
        setCountryCode('+91');
      } else if (clean.startsWith('1') && clean.length > 10) {
        setCountryCode('+1');
      }
    } else {
      setIsPhoneDetected(false);
    }
  };

  // Unified email/phone submission handler
  const handleIdentifierSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setIdentifierError('');
    const val = identifier.trim();
    if (!val) {
      setIdentifierError('Please enter your email or phone number');
      return;
    }

    setLoading(true);
    let finalIdentifier = val;
    let type: 'email' | 'phone' = 'email';

    // Detect if it's a phone number
    if (/^[+\d]/.test(val) && !/[a-zA-Z@]/.test(val)) {
      type = 'phone';
      const cleanPhone = val.replace(/\D/g, '');
      if (cleanPhone.length !== 10) {
        setIdentifierError('Please enter a valid 10-digit mobile number');
        setLoading(false);
        return;
      }
      const localNum = cleanPhone.slice(-10);
      finalIdentifier = countryCode + localNum;
      setPhone(finalIdentifier);
    } else {
      setEmail(finalIdentifier);
    }
    
    setIdentifierType(type);

    if (loginMethod === 'password') {
      // Direct password login: bypass SMS dispatch entirely
      setStep('credential');
      setLoading(false);
      return;
    }

    if (type === 'phone') {
      setLoginMethod('otp');

      // Check registration first: a new number goes to sign-up, so no SMS is
      // sent (and paid for) that would never be used. The identifier travels
      // in the POST body so it stays out of request logs.
      const checkUserData: { registered?: boolean } = await fetch('/api/auth/check-user', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ identifier: finalIdentifier }),
      })
        .then((res) => (res.ok ? res.json() : { registered: true }))
        .catch(() => ({ registered: true }));

      if (!checkUserData.registered) {
        showToast('Welcome!', 'Redirecting you to complete your profile registration...', 'info');
        setStep('signup');
        setLoading(false);
        return;
      }

      if (isFirebaseConfigured) {
        const auth = getFirebaseAuth();
        if (auth && recaptchaVerifier) {
          try {
            const result = await signInWithPhoneNumber(auth, finalIdentifier, recaptchaVerifier);
            setConfirmationResult(result);
            setStep('otp');
            setTimer(30);
          } catch (error: any) {
            console.error('Firebase send SMS error:', error);
            showToast('OTP Unavailable', 'Please log in with your password instead.', 'info');
            setLoginMethod('password');
            setStep('credential');
          }
        } else {
          showToast('OTP Unavailable', 'Please log in with your password.', 'info');
          setLoginMethod('password');
          setStep('credential');
        }
      } else {
        // Mock flow
        setStep('otp');
        setTimer(30);
      }
    } else {
      // Email flow
      setLoginMethod('password');
      setStep('credential');
    }
    setLoading(false);
  };

  // OTP verification handler
  const handleOtpSubmit = async (e: React.FormEvent, otpVal?: string) => {
    e.preventDefault();
    const activeOtp = otpVal || otp;
    if (!activeOtp || activeOtp.length !== 6) {
      showToast('Error', 'Please enter a valid 6-digit code', 'error');
      return;
    }

    setLoading(true);
    let verifySuccess = false;
    let firebaseIdToken: string | undefined;

    if (identifierType === 'email') {
      const res = await verifyEmailOtp(email, activeOtp);
      if (!res.error) {
        verifySuccess = true;
      } else {
        showToast('Failed', res.error.message || 'Incorrect OTP code', 'error');
      }
    } else if (isFirebaseConfigured && confirmationResult) {
      try {
        const credential = await confirmationResult.confirm(activeOtp);
        firebaseIdToken = await credential.user.getIdToken();

        verifySuccess = true;

      } catch (error: any) {

        const msg = error.message?.includes('invalid-verification-code') ? 'Incorrect OTP. Please try again.' : error.message || 'Incorrect OTP code';

        showToast('Failed', msg, 'error');

      }
    } else if (process.env.NEXT_PUBLIC_ENABLE_MOCK_AUTH === 'true' && process.env.NODE_ENV !== 'production') {
      if (activeOtp === '123456') {
        verifySuccess = true;
      } else {
        showToast('Failed', 'Incorrect simulated OTP. Use 123456.', 'error');
      }
    } else {
      showToast('Error', 'Phone verification service is not configured. Please contact support.', 'error');
    }

    if (verifySuccess) {
      if (identifierType === 'phone') {
        try {
          const res = await fetch('/api/auth/firebase-login', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({
              idToken: firebaseIdToken,
              phone: phone.startsWith('+') ? phone : `+91${phone}`,
            }),
          });
          // The ID token has been exchanged for a ListMe session; the Firebase
          // browser session is no longer needed.
          await signOutFirebase();
          if (res.ok) {
            await finishLogin();
          } else {
            const errData = await res.json();
            showToast('Failed to start session', errData.message || 'Database sync error', 'error');
          }
        } catch (err) {
          console.error('Failed to auth session in postgres:', err);
          showToast('Error', 'Verification session sync failed', 'error');
        }
      } else {
        await finishLogin();
      }
    }
    setLoading(false);
  };

  const handleOtpChange = (val: string) => {
    setOtp(val);
    if (val.length === 6) {
      const fakeEvent = { preventDefault: () => {} } as React.FormEvent;
      handleOtpSubmit(fakeEvent, val);
    }
  };

  // Resend OTP handler
  const handleResendOtp = async () => {
    if (timer > 0) return;
    setLoading(true);
    if (identifierType === 'email') {
      const res = await signInWithEmail(email);
      if (!res.error) setTimer(30);
    } else {
      const formattedPhone = phone.startsWith('+') ? phone : `+91${phone}`;
      if (isFirebaseConfigured) {
        const auth = getFirebaseAuth();
        if (auth && recaptchaVerifier) {
          try {
            const result = await signInWithPhoneNumber(auth, formattedPhone, recaptchaVerifier);
            setConfirmationResult(result);
            setTimer(30);
          } catch (error: any) {
            showToast('Failed to resend OTP', error.message || 'Telephony error', 'error');
          }
        }
      } else {
        setTimer(30);
      }
    }
    setLoading(false);
  };

  // Google login
  const handleGoogleLogin = async () => {
    const { error } = await signInWithGoogle(redirectPath);
    if (error) {
      showToast('Failed', error.message || 'Google login failed', 'error');
    }
  };

  
  // ── Signup Handlers ──
  const handleSignupSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!name.trim()) {
      showToast('Error', 'Please enter your name', 'error');
      return;
    }
    const cleanPhone = phone.replace(/\D/g, '');
    if (cleanPhone.length < 10) {
      showToast('Error', 'Please enter a valid 10-digit mobile number', 'error');
      return;
    }
    if (!email.trim() || !/\S+@\S+\.\S+/.test(email)) {
      showToast('Error', 'Please enter a valid email address', 'error');
      return;
    }
    if (!password || password.length < MIN_PASSWORD_LENGTH) {
      showToast('Error', `Password must be at least ${MIN_PASSWORD_LENGTH} characters`, 'error');
      return;
    }
    if (!selectedCity) {
      showToast('Error', 'Please select your preferred city', 'error');
      return;
    }

    const localNum = cleanPhone.slice(-10);
    const formattedPhone = countryCode + localNum;
    setPhone(formattedPhone);

    setLoading(true);

    const { error } = await signUp(name, formattedPhone, email, password, selectedCity);
    setLoading(false);

    if (error) {
      showToast('Registration Failed', typeof error === 'string' ? error : error.message || 'Something went wrong', 'error');
    } else {
      showToast('Welcome!', 'Registration successful! You are now logged in.', 'success');
      await finishLogin();
    }
  };

  const handleSignupOtpSubmit = async (e: React.FormEvent, otpVal?: string) => {
    e.preventDefault();
    const activeOtp = otpVal || otp;
    if (!activeOtp || activeOtp.length !== 6) {
      showToast('Error', 'Please enter a valid 6-digit code', 'error');
      return;
    }

    setLoading(true);
    const { error } = await verifyOtp(phone, activeOtp);
    setLoading(false);

    if (error) {
      showToast('Verification Failed', error.message || 'Incorrect OTP. Try again.', 'error');
    } else {
      showToast('Account Created', 'Welcome to ListMe! Your account has been set up successfully.', 'success');
      router.push('/dashboard');
    }
  };

  const handleSignupOtpChange = (val: string) => {
    setOtp(val);
    if (val.length === 6) {
      const fakeEvent = { preventDefault: () => {} } as React.FormEvent;
      handleSignupOtpSubmit(fakeEvent, val);
    }
  };

  const handleResendSignupOtp = async () => {
    if (timer > 0) return;
    setLoading(true);
    // OTP resend isn't applicable for password signup, but keeping method signature safe
    const { error } = await signUp(name, phone, email, password);
    setLoading(false);

    if (error) {
      showToast('Failed to resend OTP', typeof error === 'string' ? error : error.message || 'Something went wrong', 'error');
    } else {
      setTimer(30);
    }
  };

  const switchToSignup = () => {
    setStep('signup');
    setOtp('');
  };

  const switchToLogin = () => {
    setStep('identifier');
    setOtp('');
    setName('');
  };

  return (
    <div className={styles.splitContainer}>
      <div id="recaptcha-container" style={{ display: 'none' }} />
      {/* ── Left Panel: Hero Image + Testimonials ── */}
      <div className={styles.heroPanel}>
        <Image
          src="/images/login-hero.png"
          alt="ListMe real estate platform"
          fill
          priority
          className={styles.heroImage}
        />
        <div className={styles.heroOverlay} />
        <Link href="/" className={styles.heroBrandLink}>
          <div className={styles.heroBrandRow}>
            <div className={styles.heroBrandIcon}>
              <Home size={20} />
            </div>
            <span className={styles.heroBrandName}>{settings.brandName}</span>
          </div>
        </Link>
        <div className={styles.heroContent}>
          <h2 className={styles.heroTagline}>
            Find your perfect home, directly from owners across India.
          </h2>
          <div className={styles.testimonials}>
            {testimonials.map((t) => (
              <div key={t.handle} className={styles.testimonialCard}>
                <div className={styles.testimonialHeader}>
                  <div className={styles.testimonialAvatar}>{t.initials}</div>
                  <div>
                    <div className={styles.testimonialName}>{t.name}</div>
                    <div className={styles.testimonialHandle}>{t.handle}</div>
                  </div>
                </div>
                <p className={styles.testimonialText}>{t.text}</p>
              </div>
            ))}
          </div>
        </div>
      </div>

      {/* ── Right Panel: Login Form ── */}
      <div className={styles.formPanel}>
        <div className={styles.formInner}>

          {/* ── MAIN VIEW: Unified Email/Phone + Social ── */}
          {step === 'identifier' && (
            <>
              <div className={styles.header}>
                <h1 className={styles.title}>Welcome</h1>
                <p className={styles.subtitle}>
                  Access your account and continue your journey with us
                </p>
              </div>

              {(searchParams.get('error') === 'auth_failed' || searchParams.get('error') === 'no_code') && (
                <p role="alert" style={{ color: 'var(--color-error)', fontSize: '0.9rem', marginBottom: '1rem' }}>
                  Google sign-in did not complete. Please try again, or use your email or mobile number.
                </p>
              )}

              {searchParams.get('error') === 'suspended' && (
                <div className={styles.suspendedAlertBox}>
                  <ShieldAlert size={28} className={styles.suspendedAlertIcon} />
                  <div>
                    <h4 className={styles.suspendedAlertTitle}>
                      Account Suspended or Banned
                    </h4>
                    <p className={styles.suspendedAlertText}>
                      Your account has been suspended or banned due to policy enforcement. Please contact support to resolve this issue.
                    </p>
                    <Link href="/contact" className={styles.contactSupportBtn}>
                      <Headphones size={16} />
                      Contact Support
                    </Link>
                  </div>
                </div>
              )}

              <form onSubmit={handleIdentifierSubmit} className={styles.form}>
                <div style={{ display: 'flex', gap: '6px', marginBottom: '16px', background: 'var(--color-neutral-100)', padding: '4px', borderRadius: '10px' }}>
                  <button
                    type="button"
                    onClick={() => setLoginMethod('password')}
                    style={{
                      flex: 1,
                      padding: '8px 12px',
                      borderRadius: '8px',
                      border: 'none',
                      fontWeight: 600,
                      fontSize: '0.85rem',
                      cursor: 'pointer',
                      background: loginMethod === 'password' ? '#ffffff' : 'transparent',
                      color: loginMethod === 'password' ? 'var(--color-primary)' : 'var(--color-neutral-600)',
                      boxShadow: loginMethod === 'password' ? '0 1px 3px rgba(0,0,0,0.1)' : 'none',
                      transition: 'all 0.2s ease',
                    }}
                  >
                    Password Login
                  </button>
                  <button
                    type="button"
                    onClick={() => setLoginMethod('otp')}
                    style={{
                      flex: 1,
                      padding: '8px 12px',
                      borderRadius: '8px',
                      border: 'none',
                      fontWeight: 600,
                      fontSize: '0.85rem',
                      cursor: 'pointer',
                      background: loginMethod === 'otp' ? '#ffffff' : 'transparent',
                      color: loginMethod === 'otp' ? 'var(--color-primary)' : 'var(--color-neutral-600)',
                      boxShadow: loginMethod === 'otp' ? '0 1px 3px rgba(0,0,0,0.1)' : 'none',
                      transition: 'all 0.2s ease',
                    }}
                  >
                    OTP Login
                  </button>
                </div>

                  <div>
                    <label className={styles.inputLabel}>Email or Mobile Number</label>
                    <div className={styles.customInputContainer}>
                      {isPhoneDetected && (
                        <>
                          <div className={styles.countryCodeSelector} ref={countryDropdownRef} style={{ position: 'relative' }}>
                            <button
                              type="button"
                              className={styles.customCountryPane}
                              onClick={() => setIsCountryDropdownOpen(!isCountryDropdownOpen)}
                              disabled={loading}
                            >
                              <span>{countryCode === '+91' ? '🇮🇳 +91' : '🇺🇸 +1'}</span>
                              <ChevronDown size={14} style={{ color: 'var(--color-neutral-500)', opacity: 0.8 }} />
                            </button>
                            {isCountryDropdownOpen && (
                              <div className={styles.customCountryDropdown}>
                                <button type="button" className={styles.customDropdownOption} onClick={() => { setCountryCode('+91'); setIsCountryDropdownOpen(false); }}>🇮🇳 +91</button>
                                <button type="button" className={styles.customDropdownOption} onClick={() => { setCountryCode('+1'); setIsCountryDropdownOpen(false); }}>🇺🇸 +1</button>
                              </div>
                            )}
                            <div className={styles.selectorDivider} />
                          </div>
                        </>
                      )}
                      <input
                        type="text"
                        value={identifier}
                        onChange={(e) => handleIdentifierChange(e.target.value)}
                        placeholder="Enter email or 10-digit number"
                        className={styles.customInputField}
                        required
                        disabled={loading}
                      />
                    </div>
                    {identifierError && <p style={{ color: 'var(--color-error)', fontSize: '0.875rem', marginTop: '0.25rem' }}>{identifierError}</p>}
                  </div>
                  <Button type="submit" variant="primary" size="lg" fullWidth loading={loading} rightIcon={<ArrowRight size={18} />}>
                    {loginMethod === 'password' ? 'Continue with Password' : 'Send OTP'}
                  </Button>
                </form>

              {/* Divider */}
              <div className={styles.divider}>
                <span className={styles.dividerLine} />
                <span className={styles.dividerText}>or</span>
                <span className={styles.dividerLine} />
              </div>

              {/* Social Buttons */}
              <div className={styles.socialButtons}>
                <button
                  type="button"
                  className={styles.googleBtn}
                  onClick={handleGoogleLogin}
                >
                  <svg width="20" height="20" viewBox="0 0 24 24">
                    <path d="M22.56 12.25c0-.78-.07-1.53-.2-2.25H12v4.26h5.92a5.06 5.06 0 0 1-2.2 3.32v2.77h3.57c2.08-1.92 3.28-4.74 3.28-8.1z" fill="#4285F4"/>
                    <path d="M12 23c2.97 0 5.46-.98 7.28-2.66l-3.57-2.77c-.98.66-2.23 1.06-3.71 1.06-2.86 0-5.29-1.93-6.16-4.53H2.18v2.84C3.99 20.53 7.7 23 12 23z" fill="#34A853"/>
                    <path d="M5.84 14.09c-.22-.66-.35-1.36-.35-2.09s.13-1.43.35-2.09V7.07H2.18C1.43 8.55 1 10.22 1 12s.43 3.45 1.18 4.93l2.85-2.22.81-.62z" fill="#FBBC05"/>
                    <path d="M12 5.38c1.62 0 3.06.56 4.21 1.64l3.15-3.15C17.45 2.09 14.97 1 12 1 7.7 1 3.99 3.47 2.18 7.07l3.66 2.84c.87-2.6 3.3-4.53 6.16-4.53z" fill="#EA4335"/>
                  </svg>
                  <span>Continue with Google</span>
                </button>
              </div>

              <div className={styles.footer}>
                <p>
                  New to {settings.brandName}?{' '}
                  <button
                    type="button"
                    onClick={switchToSignup}
                    className={styles.link}
                    style={{ background: 'none', border: 'none', cursor: 'pointer', padding: 0, font: 'inherit' }}
                  >
                    Create Account
                  </button>
                </p>
                <p style={{ marginTop: '0.5rem' }}>
                  <Link
                    href={`/forgot-password${identifier ? `?prefill=${encodeURIComponent(identifier)}` : ''}`}
                    style={{ color: 'var(--color-neutral-500)', fontSize: '0.875rem', textDecoration: 'none', minHeight: '44px', display: 'inline-flex', alignItems: 'center', justifyContent: 'center' }}
                  >
                    Forgot password?
                  </Link>
                </p>
              </div>

              <p className={styles.terms}>
                By continuing, you agree to our{' '}
                <a href="/terms">Terms of Service</a> &{' '}
                <a href="/privacy">Privacy Policy</a>
              </p>
            </>
          )}

          {/* ── CREDENTIAL VIEW ── */}
          {step === 'credential' && (
            <>
              <div className={styles.header}>
                <h1 className={styles.title}>Welcome Back</h1>
                <p className={styles.subtitle}>
                  {identifierType === 'email' ? email : phone}
                </p>
              </div>
              
              <button
                type="button"
                onClick={() => { setStep('identifier'); }}
                className={styles.backButton}
              >
                ← Change {identifierType === 'email' ? 'email' : 'number'}
              </button>

              <form onSubmit={handleCredentialSubmit} className={styles.form}>
                {loginMethod === 'password' && (
                  <Input
                    label="Password"
                    type="password"
                    placeholder="Enter your password"
                    value={password}
                    onChange={(e) => setPassword(e.target.value)}
                    fullWidth
                    required
                  />
                )}
                <Button
                  type="submit"
                  variant="primary"
                  size="lg"
                  fullWidth
                  loading={loading}
                  rightIcon={<ArrowRight size={18} />}
                >
                  {loginMethod === 'password' ? 'Login' : 'Send OTP'}
                </Button>
                
                <div style={{ marginTop: 12, textAlign: 'center' }}>
                  <button type="button" onClick={() => setLoginMethod(loginMethod === 'password' ? 'otp' : 'password')} style={{ background: 'none', border: 'none', color: 'var(--color-primary-500)', cursor: 'pointer', fontWeight: 500, minHeight: '44px', display: 'inline-flex', alignItems: 'center', justifyContent: 'center' }}>
                    Login with {loginMethod === 'password' ? 'OTP' : 'Password'} instead
                  </button>
                </div>

                {loginMethod === 'password' && (
                  <div style={{ textAlign: 'center' }}>
                    <Link
                      href={`/forgot-password?prefill=${encodeURIComponent(identifierType === 'email' ? email : phone)}`}
                      style={{ color: 'var(--color-neutral-500)', fontSize: '0.875rem', textDecoration: 'none', minHeight: '44px', display: 'inline-flex', alignItems: 'center', justifyContent: 'center' }}
                    >
                      Forgot password?
                    </Link>
                  </div>
                )}
              </form>
            </>
          )}

          {/* ── OTP VIEW ── */}
          {step === 'otp' && (
            <>
              <div className={styles.header}>
                <h1 className={styles.title}>{identifierType === 'email' ? 'Verify Email' : 'Verify Phone'}</h1>
                <p className={styles.subtitle}>
                  Enter the 6-digit code sent to {identifierType === 'email' ? email : phone}
                </p>
              </div>

              <button
                type="button"
                onClick={() => { setStep('identifier'); setOtp(''); }}
                className={styles.backButton}
              >
                ← Change {identifierType === 'email' ? 'email' : 'number'}
              </button>

              <form onSubmit={(e) => handleOtpSubmit(e)} className={styles.form}>
                <OtpInput
                  value={otp}
                  onChange={handleOtpChange}
                  numInputs={6}
                  disabled={loading}
                />
                <Button
                  type="submit"
                  variant="primary"
                  size="lg"
                  fullWidth
                  loading={loading}
                >
                  Verify & Sign In
                </Button>
              </form>

              <div className={styles.resendContainer}>
                {timer > 0 ? (
                  <span>Resend OTP in {timer}s</span>
                ) : (
                  <>
                    <span>Didn&apos;t receive code?</span>
                    <button
                      type="button"
                      onClick={handleResendOtp}
                      disabled={loading}
                      className={styles.resendButton}
                    >
                      Resend OTP
                    </button>
                  </>
                )}
                <div style={{ marginTop: 12, textAlign: 'center', width: '100%' }}>
                  <button
                    type="button"
                    onClick={() => {
                      setLoginMethod('password');
                      setStep('credential');
                    }}
                    style={{ background: 'none', border: 'none', color: 'var(--color-primary-500)', cursor: 'pointer', fontWeight: 500 }}
                  >
                    Login with Password instead
                  </button>
                </div>
              </div>
            </>
          )}

          

          {/* ── SIGNUP VIEW ── */}
          {step === 'signup' && (
            <>
              <div className={styles.header}>
                <h1 className={styles.title}>Create Account</h1>
                <p className={styles.subtitle}>
                  Join {settings.brandName} today. Post listings for free and connect directly with buyers.
                </p>
              </div>

              <form onSubmit={handleSignupSubmit} className={styles.form}>
                <Input
                  label="Full Name"
                  type="text"
                  value={name}
                  onChange={(e) => setName(e.target.value)}
                  placeholder="John Doe"
                  leftIcon={<User size={18} />}
                  required
                  disabled={loading}
                  fullWidth
                />
                <div>
                  <label className={styles.inputLabel}>Mobile Number</label>
                  <div className={styles.customInputContainer}>
                    <div className={styles.countryCodeSelector} ref={signupCountryDropdownRef} style={{ position: 'relative' }}>
                      <button
                        type="button"
                        className={styles.customCountryPane}
                        onClick={() => setIsSignupCountryDropdownOpen(!isSignupCountryDropdownOpen)}
                        disabled={loading}
                      >
                        <span>{countryCode === '+91' ? '🇮🇳 +91' : '🇺🇸 +1'}</span>
                        <ChevronDown size={14} style={{ color: 'var(--color-neutral-500)', opacity: 0.8 }} />
                      </button>
                      {isSignupCountryDropdownOpen && (
                        <div className={styles.customCountryDropdown}>
                          <button
                            type="button"
                            className={styles.customDropdownOption}
                            onClick={() => {
                              setCountryCode('+91');
                              setIsSignupCountryDropdownOpen(false);
                            }}
                          >
                            🇮🇳 +91
                          </button>
                          <button
                            type="button"
                            className={styles.customDropdownOption}
                            onClick={() => {
                              setCountryCode('+1');
                              setIsSignupCountryDropdownOpen(false);
                            }}
                          >
                            🇺🇸 +1
                          </button>
                        </div>
                      )}
                      <div className={styles.selectorDivider} />
                    </div>
                    <input
                      type="tel"
                      value={phone.replace(/^\+91|^\+1/, '')}
                      onChange={(e) => setPhone(e.target.value.replace(/\D/g, '').slice(0, 10))}
                      placeholder="Enter 10-digit number"
                      className={styles.customInputField}
                      required
                      disabled={loading}
                    />
                  </div>
                </div>
                <Input
                  label="Email Address"
                  type="email"
                  value={email}
                  onChange={(e) => setEmail(e.target.value)}
                  placeholder="you@example.com"
                  leftIcon={<Mail size={18} />}
                  required
                  disabled={loading}
                  fullWidth
                />
                <Input
                  label="Password"
                  type="password"
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                  placeholder={`Minimum ${MIN_PASSWORD_LENGTH} characters`}
                  required
                  disabled={loading}
                  fullWidth
                />
                <div>
                  <label className={styles.inputLabel}>Preferred City</label>
                  <div className={styles.customDropdownWrapper} ref={cityDropdownRef}>
                    <button
                      type="button"
                      className={styles.customDropdownPane}
                      onClick={() => setIsCityDropdownOpen(!isCityDropdownOpen)}
                      disabled={loading}
                    >
                      <div style={{ display: 'flex', alignItems: 'center', gap: '10px' }}>
                        <MapPin size={18} style={{ color: 'var(--color-text-secondary)', flexShrink: 0 }} />
                        <span style={{ color: selectedCity ? 'var(--color-text)' : 'var(--color-text-muted)' }}>
                          {selectedCity || 'Select preferred city'}
                        </span>
                      </div>
                      <ChevronDown size={16} style={{ color: 'var(--color-neutral-500)', flexShrink: 0 }} />
                    </button>
                    {isCityDropdownOpen && (
                      <div className={styles.customDropdownList}>
                        {citiesList.map((c) => (
                          <button
                            key={c.id}
                            type="button"
                            className={styles.customDropdownOption}
                            onClick={() => {
                              setSelectedCity(c.name);
                              setIsCityDropdownOpen(false);
                            }}
                          >
                            {c.name}
                          </button>
                        ))}
                      </div>
                    )}
                  </div>
                </div>
                <Button
                  type="submit"
                  variant="primary"
                  size="lg"
                  loading={loading}
                  rightIcon={<ArrowRight size={18} />}
                  fullWidth
                >
                  Sign Up
                </Button>
              </form>

              <div className={styles.footer}>
                <p>
                  Already have an account?{' '}
                  <button
                    type="button"
                    onClick={switchToLogin}
                    className={styles.link}
                    style={{ background: 'none', border: 'none', cursor: 'pointer', padding: 0, font: 'inherit' }}
                  >
                    Log In
                  </button>
                </p>
              </div>

              <p className={styles.terms}>
                By continuing, you agree to our{' '}
                <a href="/terms">Terms of Service</a> &{' '}
                <a href="/privacy">Privacy Policy</a>
              </p>
            </>
          )}

          {/* ── SIGNUP OTP VIEW ── */}
          {step === 'signup-otp' && (
            <>
              <div className={styles.header}>
                <h1 className={styles.title}>Verify Phone</h1>
                <p className={styles.subtitle}>
                  Enter the 6-digit code sent to +91 {phone.replace(/\D/g, '').slice(-10)}
                </p>
              </div>

              <button
                type="button"
                onClick={() => { setStep('signup'); setOtp(''); }}
                className={styles.backButton}
              >
                ← Back to registration
              </button>

              <form onSubmit={(e) => handleSignupOtpSubmit(e)} className={styles.form}>
                <OtpInput
                  value={otp}
                  onChange={handleSignupOtpChange}
                  numInputs={6}
                  disabled={loading}
                />
                <Button
                  type="submit"
                  variant="primary"
                  size="lg"
                  fullWidth
                  loading={loading}
                >
                  Verify & Complete Signup
                </Button>
              </form>

              <div className={styles.resendContainer}>
                {timer > 0 ? (
                  <span>Resend OTP in {timer}s</span>
                ) : (
                  <>
                    <span>Didn&apos;t receive code?</span>
                    <button
                      type="button"
                      onClick={handleResendSignupOtp}
                      disabled={loading}
                      className={styles.resendButton}
                    >
                      Resend OTP
                    </button>
                  </>
                )}
              </div>
            </>
          )}

        </div>
      </div>
    </div>
  );
}

export default function Login() {
  return (
    <React.Suspense fallback={
      <div className={styles.splitContainer}>
        <div className={styles.heroPanel}>
          <Image
            src="/images/login-hero.png"
            alt="ListMe real estate platform"
            fill
            priority
            className={styles.heroImage}
          />
          <div className={styles.heroOverlay} />
        </div>
        <div className={styles.formPanel}>
          <div className={styles.formInner}>
            <div className={styles.header}>
              <h1 className={styles.title}>Welcome</h1>
            </div>
            <div style={{ textAlign: 'center', padding: '2rem 0', color: 'var(--color-text-secondary)' }}>
              Loading auth portal...
            </div>
          </div>
        </div>
      </div>
    }>
      <LoginContent />
    </React.Suspense>
  );
}
