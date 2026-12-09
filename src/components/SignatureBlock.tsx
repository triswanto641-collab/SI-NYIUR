import React from 'react';
import type { ClassName, HomeroomTeacher, SchoolSettings } from '../types';
import { PrincipalSignatureImage } from './PrincipalSignatureImage';

interface SignatureBlockProps {
  settings: SchoolSettings;
  activeClass: ClassName;
  teacher?: HomeroomTeacher;
  dateDisplayText: string;
  compactBorder?: boolean;
}

export const SignatureBlock: React.FC<SignatureBlockProps> = ({
  settings,
  activeClass,
  teacher,
  dateDisplayText,
  compactBorder = false,
}) => {
  const city = settings.city || 'Tempat';

  return (
    <div
      className={`signature-block ${
        compactBorder
          ? 'mt-8 pt-2'
          : 'rounded-xl border border-slate-200 bg-white px-6 py-6 sm:px-10'
      }`}
    >
      <div className="signature-grid grid grid-cols-1 gap-8 sm:grid-cols-2">
        <div className="text-sm text-slate-800">
          <p>Mengetahui,</p>
          <p className="font-medium">Kepala Sekolah</p>
          <PrincipalSignatureImage settings={settings} align="left" />
          <p className="font-bold underline decoration-slate-400 underline-offset-4">
            {settings.principalName || '........................................'}
          </p>
          <p className="mt-0.5 font-mono text-xs text-slate-600">
            {settings.principalNip ? `NIP. ${settings.principalNip}` : 'NIP. -'}
          </p>
        </div>
        <div className="text-sm text-slate-800 sm:pl-12 lg:pl-24">
          <p>
            {city}, {dateDisplayText}
          </p>
          <p className="font-medium">Wali {activeClass}</p>
          <div className="h-16" />
          <p className="font-bold underline decoration-slate-400 underline-offset-4">
            {teacher?.name || '........................................'}
          </p>
          <p className="mt-0.5 font-mono text-xs text-slate-600">
            {teacher?.nip ? `NIP. ${teacher.nip}` : 'NIP. -'}
          </p>
        </div>
      </div>
    </div>
  );
};
