import React, { useEffect, useState } from 'react';
import { Clock } from 'lucide-react';
import { MONTH_NAMES } from '../types';
import { INDONESIAN_DAY_NAMES } from '../utils/holidays';

interface LiveClockProps {
  variant?: 'header' | 'sidebar' | 'pill';
}

function getIndonesianZoneLabel(date: Date): string {
  const offset = date.getTimezoneOffset();
  if (offset === -420) return 'WIB';
  if (offset === -480) return 'WITA';
  if (offset === -540) return 'WIT';
  return '';
}

function formatClockParts(date: Date) {
  const hours = String(date.getHours()).padStart(2, '0');
  const minutes = String(date.getMinutes()).padStart(2, '0');
  const seconds = String(date.getSeconds()).padStart(2, '0');
  const dayName = INDONESIAN_DAY_NAMES[date.getDay()] || '';
  const day = date.getDate();
  const monthName = MONTH_NAMES[date.getMonth()] || '';
  const year = date.getFullYear();
  const zone = getIndonesianZoneLabel(date);

  return {
    timeText: `${hours}:${minutes}:${seconds}`,
    hours,
    minutes,
    seconds,
    dateText: `${dayName}, ${day} ${monthName} ${year}`,
    zone,
  };
}

export const LiveClock: React.FC<LiveClockProps> = ({ variant = 'header' }) => {
  const [now, setNow] = useState<Date>(() => new Date());

  useEffect(() => {
    const timer = window.setInterval(() => {
      setNow(new Date());
    }, 1000);
    return () => window.clearInterval(timer);
  }, []);

  const { timeText, dateText, zone } = formatClockParts(now);

  if (variant === 'sidebar') {
    return (
      <div
        className="border-b border-white/10 px-5 py-3"
        aria-label={`Waktu saat ini ${timeText} ${zone}`}
      >
        <div className="flex items-center justify-between gap-2">
          <div className="flex items-center gap-2 text-blue-100">
            <Clock className="h-3.5 w-3.5 shrink-0 text-blue-300" />
            <span className="font-mono text-sm font-bold tracking-wider tabular-nums text-white">
              {timeText}
            </span>
          </div>
          {zone && (
            <span className="font-mono text-[11px] font-semibold text-blue-200/85">{zone}</span>
          )}
        </div>
        <p className="mt-1 truncate text-[11px] text-blue-200/80">{dateText}</p>
      </div>
    );
  }

  if (variant === 'pill') {
    return (
      <div
        className="inline-flex h-10 shrink-0 items-center gap-2 whitespace-nowrap rounded-full border border-slate-200/80 bg-white px-4 text-navy-900 shadow-[0_6px_20px_-6px_rgba(15,41,74,0.1)]"
        title={`${dateText} | ${timeText} ${zone}`}
        aria-label={`Tanggal dan jam saat ini ${dateText}, pukul ${timeText} ${zone}`}
      >
        <Clock className="h-3.5 w-3.5 shrink-0 text-teal-700" aria-hidden="true" />
        <span className="hidden text-xs font-medium text-slate-600 sm:inline">
          {dateText}
        </span>
        <span aria-hidden="true" className="hidden text-slate-300 sm:inline">
          |
        </span>
        <span className="font-mono text-xs font-bold tracking-wide tabular-nums text-navy-950 sm:text-[13px]">
          {timeText}
        </span>
        {zone && (
          <span className="font-mono text-[11px] font-semibold text-slate-500">
            {zone}
          </span>
        )}
      </div>
    );
  }

  return (
    <div
      className="inline-flex h-10 shrink-0 items-center gap-2 whitespace-nowrap rounded-lg border border-slate-200 bg-slate-50 px-3 text-navy-900"
      title={`${dateText} · ${timeText} ${zone}`}
      aria-label={`Tanggal dan jam saat ini ${dateText}, pukul ${timeText} ${zone}`}
    >
      <Clock className="h-4 w-4 shrink-0 text-navy-700" />
      <span className="hidden text-xs font-medium text-slate-600 md:inline">
        {dateText}
      </span>
      <span aria-hidden="true" className="hidden text-slate-300 md:inline">
        ·
      </span>
      <span className="font-mono text-sm font-bold tracking-wide tabular-nums text-navy-900">
        {timeText}
      </span>
      {zone && (
        <span className="font-mono text-[11px] font-semibold text-slate-500">
          {zone}
        </span>
      )}
    </div>
  );
};
