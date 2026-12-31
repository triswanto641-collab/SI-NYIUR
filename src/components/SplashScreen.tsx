import React, { useEffect, useState } from 'react';
import { APP_LOGO_URL } from '../types';

const SPLASH_DURATION_MS = 1000;
const SPLASH_FADE_MS = 240;

export const SplashScreen: React.FC = () => {
  const [phase, setPhase] = useState<'visible' | 'leaving' | 'done'>('visible');

  useEffect(() => {
    const leaveTimer = window.setTimeout(() => {
      setPhase('leaving');
    }, SPLASH_DURATION_MS);

    const doneTimer = window.setTimeout(() => {
      setPhase('done');
    }, SPLASH_DURATION_MS + SPLASH_FADE_MS);

    return () => {
      window.clearTimeout(leaveTimer);
      window.clearTimeout(doneTimer);
    };
  }, []);

  if (phase === 'done') return null;

  return (
    <div
      aria-label="Memuat SI-NYIUR"
      role="status"
      className={`no-print fixed inset-0 z-[9999] flex flex-col items-center justify-center overflow-hidden bg-[linear-gradient(160deg,#091A31_0%,#0F294A_52%,#113C5E_100%)] text-white transition-opacity duration-[240ms] ease-out ${
        phase === 'leaving' ? 'pointer-events-none opacity-0' : 'opacity-100'
      }`}
    >
      {/* Ambient cyan-emerald glow matching the new SI-NYIUR emblem */}
      <div
        aria-hidden="true"
        className="pointer-events-none absolute h-80 w-80 rounded-full bg-[radial-gradient(circle,rgba(34,211,238,0.22)_0%,rgba(16,185,129,0.12)_45%,transparent_72%)] blur-2xl"
      />

      <div className="relative flex flex-col items-center px-6 text-center">
        {/* Animated Emblem */}
        <div className="splash-logo-motion relative flex h-36 w-36 items-center justify-center sm:h-40 sm:w-40">
          {/* Rotating outer luminous ring */}
          <div
            aria-hidden="true"
            className="splash-halo-spin absolute inset-0 rounded-[2.25rem] bg-[conic-gradient(from_0deg,rgba(34,211,238,0.9),rgba(16,185,129,0.75),rgba(250,204,21,0.6),rgba(34,211,238,0.12),rgba(34,211,238,0.9))] p-[3px] shadow-[0_0_40px_rgba(34,211,238,0.28)]"
          >
            <div className="h-full w-full rounded-[2.05rem] bg-[#0F294A]" />
          </div>

          {/* Crisp white emblem container with sheen sweep */}
          <div className="relative z-10 flex h-[calc(100%-12px)] w-[calc(100%-12px)] items-center justify-center overflow-hidden rounded-[1.8rem] bg-white p-2.5 shadow-[0_20px_48px_-14px_rgba(9,26,49,0.55)]">
            <img
              src={APP_LOGO_URL}
              alt="Logo SI-NYIUR"
              width={140}
              height={140}
              decoding="sync"
              className="h-full w-full object-contain"
            />
            <span
              aria-hidden="true"
              className="splash-sheen pointer-events-none absolute inset-y-0 left-0 w-1/2 bg-[linear-gradient(90deg,transparent,rgba(255,255,255,0.65),transparent)]"
            />
          </div>
        </div>

        {/* Brand Wordmark */}
        <div className="splash-text-rise mt-6">
          <h1 className="font-display text-2xl font-extrabold tracking-[0.14em] text-white sm:text-[1.75rem]">
            SI-NYIUR
          </h1>
          <p className="mt-1 text-xs font-medium tracking-[0.12em] text-sky-200/90 uppercase">
            Sistem Informasi Nyiur Melambai
          </p>
        </div>

        {/* 1-second progress sweep */}
        <div className="mt-6 h-1 w-44 overflow-hidden rounded-full bg-white/15">
          <div className="splash-progress-bar h-full w-full rounded-full bg-[linear-gradient(90deg,#22D3EE_0%,#10B981_60%,#FACC15_100%)]" />
        </div>
      </div>
    </div>
  );
};
