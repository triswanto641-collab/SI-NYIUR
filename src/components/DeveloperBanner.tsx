import React from 'react';
import {
  DEFAULT_DEVELOPER_PROFILE,
  DEVELOPER_PHOTO_URL,
  type DeveloperProfile,
} from '../types';

interface DeveloperBannerProps {
  className?: string;
  compact?: boolean;
  developerProfile?: DeveloperProfile;
}

function renderGreetingWithHighlightedName(greeting: string, fullName: string): React.ReactNode {
  const cleanGreeting = (greeting || '').trim() || DEFAULT_DEVELOPER_PROFILE.greeting;
  const cleanName = (fullName || '').trim();
  if (!cleanName) return cleanGreeting;
  const idx = cleanGreeting.indexOf(cleanName);
  if (idx === -1) return cleanGreeting;
  const before = cleanGreeting.slice(0, idx);
  const after = cleanGreeting.slice(idx + cleanName.length);
  return (
    <>
      {before}
      <strong className="font-semibold text-navy-900">{cleanName}</strong>
      {after}
    </>
  );
}

export const DeveloperBanner: React.FC<DeveloperBannerProps> = ({
  className = '',
  compact = false,
  developerProfile,
}) => {
  const profile = developerProfile || DEFAULT_DEVELOPER_PROFILE;
  const displayName = profile.fullName || DEFAULT_DEVELOPER_PROFILE.fullName;

  if (compact) {
    return (
      <section
        aria-label="Sambutan Inisiator Aplikasi"
        className={`no-print rounded-xl border border-sky-200/80 bg-[linear-gradient(135deg,#FFFFFF_0%,#F4F8FF_60%,#EEFAF7_100%)] px-3.5 py-2.5 sm:px-4 sm:py-3 ${className}`}
      >
        <div className="flex items-start gap-3">
          <div className="h-11 w-9 shrink-0 overflow-hidden rounded-lg border border-sky-200 bg-[linear-gradient(180deg,#E0F2FE_0%,#CCFBF1_100%)] shadow-xs">
            <img
              src={DEVELOPER_PHOTO_URL}
              alt={`Foto Inisiator Aplikasi ${displayName}`}
              className="h-full w-full object-cover object-top"
            />
          </div>

          <div className="min-w-0 flex-1">
            <div className="flex flex-wrap items-baseline gap-x-1.5 gap-y-0.5">
              <p className="text-[10px] font-bold uppercase tracking-wide text-teal-800">
                Sambutan Inisiator Aplikasi
              </p>
              <span aria-hidden="true" className="hidden text-slate-300 sm:inline">
                ·
              </span>
              <h2 className="text-[11px] font-bold text-navy-900">{displayName}</h2>
            </div>

            <p className="mt-0.5 whitespace-pre-line text-[11px] leading-snug text-slate-600">
              {renderGreetingWithHighlightedName(profile.greeting, displayName)}
            </p>
          </div>
        </div>
      </section>
    );
  }

  return (
    <section
      aria-label="Sambutan Inisiator Aplikasi"
      className={`no-print rounded-xl border border-sky-200/80 bg-[linear-gradient(135deg,#FFFFFF_0%,#F4F8FF_60%,#EEFAF7_100%)] p-5 sm:p-6 ${className}`}
    >
      <div className="flex flex-col gap-4 sm:flex-row sm:items-start sm:gap-5">
        <div className="flex shrink-0 items-center gap-3.5 sm:block">
          <div className="h-28 w-24 overflow-hidden rounded-xl border border-sky-200 bg-[linear-gradient(180deg,#E0F2FE_0%,#CCFBF1_100%)] shadow-xs sm:h-36 sm:w-28">
            <img
              src={DEVELOPER_PHOTO_URL}
              alt={`Foto Inisiator Aplikasi ${displayName}`}
              className="h-full w-full object-cover object-top"
            />
          </div>
          <div className="sm:hidden">
            <p className="text-[11px] font-semibold uppercase tracking-wide text-teal-800">
              Sambutan Inisiator Aplikasi
            </p>
            <h2 className="mt-0.5 text-sm font-bold text-navy-900">{displayName}</h2>
          </div>
        </div>

        <div className="min-w-0 flex-1">
          <div className="hidden sm:block">
            <p className="text-xs font-semibold uppercase tracking-wide text-teal-800">
              Sambutan Inisiator Aplikasi
            </p>
            <h2 className="mt-0.5 text-base font-bold text-navy-900">{displayName}</h2>
          </div>

          <p className="mt-2.5 whitespace-pre-line text-sm leading-relaxed text-slate-700">
            {renderGreetingWithHighlightedName(profile.greeting, displayName)}
          </p>
        </div>
      </div>
    </section>
  );
};
