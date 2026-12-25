import React from 'react';
import type { SchoolSettings } from '../types';

interface PrincipalSignatureImageProps {
  settings?: Pick<
    SchoolSettings,
    'ttdKepsek' | 'ttdKepsekScale' | 'ttdKepsekOffsetX' | 'ttdKepsekOffsetY'
  > | null;
  align?: 'left' | 'center';
  heightClass?: string;
  className?: string;
}

export const PrincipalSignatureImage: React.FC<PrincipalSignatureImageProps> = ({
  settings,
  align = 'left',
  heightClass = 'h-10',
  className = '',
}) => {
  const src = typeof settings?.ttdKepsek === 'string' ? settings.ttdKepsek.trim() : '';
  const scaleRaw = Number(settings?.ttdKepsekScale ?? 1);
  const scale = Number.isFinite(scaleRaw) ? Math.min(1.6, Math.max(0.6, scaleRaw)) : 1;
  const offsetXRaw = Number(settings?.ttdKepsekOffsetX ?? 0);
  const offsetX = Number.isFinite(offsetXRaw) ? Math.min(60, Math.max(-60, offsetXRaw)) : 0;
  const offsetYRaw = Number(settings?.ttdKepsekOffsetY ?? 0);
  const offsetY = Number.isFinite(offsetYRaw) ? Math.min(24, Math.max(-24, offsetYRaw)) : 0;

  return (
    <div
      className={`relative z-10 flex ${heightClass} items-center overflow-visible ${
        align === 'center' ? 'justify-center' : 'justify-start'
      } ${className}`}
    >
      {src ? (
        <img
          src={src}
          alt="Tanda tangan dan stempel Kepala Sekolah"
          className="pointer-events-none max-h-[58px] w-auto max-w-[190px] object-contain select-none"
          style={{
            mixBlendMode: 'multiply',
            transform: `translate(${offsetX}px, ${offsetY - 2}px) scale(${scale})`,
            transformOrigin: align === 'center' ? 'center center' : 'left center',
          }}
        />
      ) : null}
    </div>
  );
};
