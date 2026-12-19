import React, { useEffect, useState } from 'react';
import { useLocation } from 'react-router-dom';
import './IntroSplash.css';

// Shown once per browser tab session when a customer opens the website.
const STORAGE_KEY = 'srivari_intro_seen_v1';
const SKIP_PATH_PREFIXES = ['/admin', '/reset-password'];
const TITLE_WORDS = ['Srivari', 'Milk', 'Farms'];
const TAGLINE = 'Pure A2 Milk & Dairy Products';

const CHAR_START_MS = 350;
const CHAR_STAGGER_MS = 45;
const HOLD_MS = 2700;
const HOLD_REDUCED_MS = 1200;
const LEAVE_MS = 600;

const prefersReducedMotion = () => {
  try {
    return window.matchMedia('(prefers-reduced-motion: reduce)').matches;
  } catch {
    return false;
  }
};

const shouldShowIntro = (pathname) => {
  if (typeof window === 'undefined') return false;
  if (SKIP_PATH_PREFIXES.some((prefix) => pathname.startsWith(prefix))) return false;
  try {
    return window.sessionStorage.getItem(STORAGE_KEY) !== '1';
  } catch {
    return true;
  }
};

export const IntroSplash = () => {
  const { pathname } = useLocation();
  const [phase, setPhase] = useState(() => (shouldShowIntro(pathname) ? 'show' : 'done'));

  useEffect(() => {
    if (phase !== 'show') return undefined;
    try {
      window.sessionStorage.setItem(STORAGE_KEY, '1');
    } catch {
      // Storage unavailable (private mode); intro may repeat, which is harmless.
    }
    const timer = window.setTimeout(
      () => setPhase('leaving'),
      prefersReducedMotion() ? HOLD_REDUCED_MS : HOLD_MS
    );
    return () => window.clearTimeout(timer);
  }, [phase]);

  useEffect(() => {
    if (phase !== 'leaving') return undefined;
    const timer = window.setTimeout(() => setPhase('done'), LEAVE_MS);
    return () => window.clearTimeout(timer);
  }, [phase]);

  useEffect(() => {
    if (phase === 'done') return undefined;
    const root = document.documentElement;
    const previousOverflow = root.style.overflow;
    root.style.overflow = 'hidden';
    const onKey = (event) => {
      if (event.key === 'Escape' || event.key === 'Enter' || event.key === ' ') {
        setPhase((current) => (current === 'show' ? 'leaving' : current));
      }
    };
    window.addEventListener('keydown', onKey);
    return () => {
      root.style.overflow = previousOverflow;
      window.removeEventListener('keydown', onKey);
    };
  }, [phase]);

  if (phase === 'done') return null;

  let charIndex = 0;

  return (
    <div
      className={`srv-intro${phase === 'leaving' ? ' srv-intro--leaving' : ''}`}
      onClick={() => setPhase((current) => (current === 'show' ? 'leaving' : current))}
      aria-hidden="true"
    >
      <div className="srv-intro__glow" />
      <div className="srv-intro__logo">
        <img
          src={`${import.meta.env.BASE_URL}images/logo_Main.webp`}
          alt=""
          draggable={false}
        />
      </div>
      <h1 className="srv-intro__title">
        {TITLE_WORDS.map((word) => (
          <span className="srv-intro__word" key={word}>
            {word.split('').map((char) => {
              const delay = CHAR_START_MS + charIndex * CHAR_STAGGER_MS;
              charIndex += 1;
              return (
                <span
                  className="srv-intro__char"
                  key={`${word}-${delay}`}
                  style={{ animationDelay: `${delay}ms` }}
                >
                  {char}
                </span>
              );
            })}
          </span>
        ))}
      </h1>
      <div className="srv-intro__line" />
      <p className="srv-intro__tagline">{TAGLINE}</p>
      <p className="srv-intro__skip">Tap to skip</p>
    </div>
  );
};

export default IntroSplash;
