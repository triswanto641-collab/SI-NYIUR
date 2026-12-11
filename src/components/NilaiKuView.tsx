import React from 'react';
import { Hourglass } from 'lucide-react';

export const NilaiKuView: React.FC = () => {
  return (
    <section
      aria-labelledby="nilaiku-dev-title"
      className="flex min-h-[60vh] items-center justify-center py-8"
    >
      <div className="w-full max-w-xl rounded-2xl border border-slate-200 bg-white px-6 py-10 text-center shadow-xs sm:px-10 sm:py-12">
        <div className="mx-auto flex h-16 w-16 items-center justify-center rounded-2xl border border-navy-200 bg-navy-50 text-navy-800 shadow-xs">
          <Hourglass className="animate-hourglass h-8 w-8 text-navy-800" aria-hidden="true" />
        </div>

        <p className="mt-5 text-xs font-bold uppercase tracking-wider text-navy-700">
          NilaiKu
        </p>

        <h2
          id="nilaiku-dev-title"
          className="mt-1.5 font-display text-xl font-bold tracking-tight text-navy-900 sm:text-2xl"
        >
          Informasi Pengembangan Fitur
        </h2>

        <p className="mx-auto mt-3 max-w-md text-sm leading-relaxed text-slate-600">
          Menu Penginputan Nilai Siswa saat ini berada dalam proses pengembangan sistem. Pembaruan
          akan diinformasikan setelah fitur selesai diuji dan siap digunakan.
        </p>
      </div>
    </section>
  );
};
