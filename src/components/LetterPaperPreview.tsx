import React, { useState } from 'react';
import {
  LETTER_SIGNATURE_LAYOUT,
  MARGIN_PRESET_SPECS,
  PAPER_SIZE_SPECS,
  type LetterFormatSettings,
  type LetterheadConfig,
  type LetterKeyValueRow,
  type LetterStructuredContent,
} from '../data/letterTemplates';
import type { SchoolSettings } from '../types';

interface LetterPaperPreviewProps {
  letterhead: LetterheadConfig;
  content: LetterStructuredContent;
  format: LetterFormatSettings;
  manualBodyEnabled: boolean;
  manualBody: string;
  schoolSettings?: Pick<
    SchoolSettings,
    'ttdKepsek' | 'ttdKepsekScale' | 'ttdKepsekOffsetX' | 'ttdKepsekOffsetY' | 'principalName'
  > | null;
  previewScale?: number;
  forPrintRoot?: boolean;
}

const LogoImageWithFallback: React.FC<{
  src: string;
  alt: string;
  fallbackLabel: string;
}> = ({ src, alt, fallbackLabel }) => {
  const [failed, setFailed] = useState(false);

  if (!src || failed) {
    return (
      <div
        className="flex h-[20mm] w-[20mm] shrink-0 flex-col items-center justify-center rounded-full border border-slate-500 text-center text-[7pt] font-bold leading-tight text-slate-700"
        aria-label={alt}
      >
        <span>{fallbackLabel}</span>
      </div>
    );
  }

  return (
    <img
      src={src}
      alt={alt}
      referrerPolicy="no-referrer"
      onError={() => setFailed(true)}
      className="h-[20mm] w-[20mm] shrink-0 object-contain"
    />
  );
};

const KeyValueTable: React.FC<{ rows: LetterKeyValueRow[]; labelWidthClass?: string }> = ({
  rows,
  labelWidthClass = 'w-[46mm]',
}) => (
  <table className="my-[2.5mm] ml-[3mm] w-[calc(100%-3mm)] border-collapse break-inside-avoid">
    <tbody>
      {rows.map((row) => (
        <tr key={row.label}>
          <td className={`${labelWidthClass} py-[0.65mm] pr-[2mm] align-top whitespace-nowrap`}>
            {row.label}
          </td>
          <td className="w-[4mm] py-[0.65mm] align-top">:</td>
          <td
            className={`py-[0.65mm] align-top whitespace-pre-wrap break-words ${
              row.bold ? 'font-bold' : 'font-normal'
            }`}
          >
            {row.value}
          </td>
        </tr>
      ))}
    </tbody>
  </table>
);

export const LetterPaperPreview: React.FC<LetterPaperPreviewProps> = ({
  letterhead,
  content,
  format,
  manualBodyEnabled,
  manualBody,
  schoolSettings,
  previewScale = 1,
  forPrintRoot = false,
}) => {
  const paper = PAPER_SIZE_SPECS[format.paperSize];
  const margin = MARGIN_PRESET_SPECS[format.marginPreset];
  const pageClass = `letter-page-${format.paperSize.toLowerCase()}-${format.marginPreset}`;

  const hasDigitalSignature =
    format.showPrincipalSignature && Boolean(schoolSettings?.ttdKepsek?.trim());
  const sigScaleRaw = Number(schoolSettings?.ttdKepsekScale ?? 1);
  const sigScale = Number.isFinite(sigScaleRaw)
    ? Math.min(1.6, Math.max(0.6, sigScaleRaw))
    : 1;
  const sigOffsetXRaw = Number(schoolSettings?.ttdKepsekOffsetX ?? 0);
  const sigOffsetXMm =
    (Number.isFinite(sigOffsetXRaw) ? Math.min(60, Math.max(-60, sigOffsetXRaw)) : 0) *
    LETTER_SIGNATURE_LAYOUT.pxToMm;
  const sigOffsetYRaw = Number(schoolSettings?.ttdKepsekOffsetY ?? 0);
  const sigOffsetYMm =
    (Number.isFinite(sigOffsetYRaw) ? Math.min(24, Math.max(-24, sigOffsetYRaw)) : 0) *
      LETTER_SIGNATURE_LAYOUT.pxToMm +
    LETTER_SIGNATURE_LAYOUT.sigBaseOffsetYMm;

  const paperStyle: React.CSSProperties = {
    width: `${paper.widthMm}mm`,
    minHeight: `${paper.heightMm}mm`,
    paddingTop: `${margin.topMm}mm`,
    paddingRight: `${margin.rightMm}mm`,
    paddingBottom: `${margin.bottomMm}mm`,
    paddingLeft: `${margin.leftMm}mm`,
    fontSize: `${format.fontSizePt}pt`,
    lineHeight: format.lineHeight,
    fontFamily: 'Arial, Helvetica, sans-serif',
    color: '#000000',
    backgroundColor: '#ffffff',
  };

  const sheetNode = (
    <article
      className={`letter-print-sheet ${pageClass} relative box-border border border-slate-300 bg-white text-black shadow-[0_12px_32px_rgba(15,23,42,0.12)]`}
      style={paperStyle}
    >
      {/* KOP SEKOLAH (sesuai referensi): Logo Pemda KIRI, Identitas TENGAH, Logo Sekolah KANAN */}
      {format.showKop && (
        <header className="letter-kop mb-[5.5mm] break-inside-avoid">
          <div className="flex items-center justify-between gap-[3mm]">
            <div className="flex w-[22mm] shrink-0 items-center justify-start">
              <LogoImageWithFallback
                src={letterhead.logoPemdaUrl}
                alt="Logo Pemerintah Daerah"
                fallbackLabel="PEMDA"
              />
            </div>

            <div
              className="min-w-0 flex-1 text-center leading-[1.2]"
              style={{ fontFamily: 'Arial, Helvetica, sans-serif' }}
            >
              {letterhead.pemerintahKabupaten.trim() && (
                <p className="text-[12pt] font-normal tracking-[0.02em] uppercase">
                  {letterhead.pemerintahKabupaten.trim()}
                </p>
              )}
              {letterhead.dinasPendidikan.trim() && (
                <p className="text-[10.8pt] font-normal tracking-[0.02em] uppercase">
                  {letterhead.dinasPendidikan.trim()}
                </p>
              )}
              <p className="mt-[0.5mm] text-[13.5pt] font-bold tracking-[0.01em] uppercase">
                {letterhead.namaSekolah.trim() || 'SEKOLAH DASAR NEGERI 06 NYIUR MELAMBAI'}
              </p>
              {letterhead.alamat.trim() && (
                <p className="mt-[0.5mm] text-[8.8pt] leading-[1.25] text-black">
                  {letterhead.alamat.trim()}
                </p>
              )}
              {letterhead.kontak.trim() && (
                <p className="text-[8.6pt] leading-[1.25] text-black">
                  {letterhead.kontak.trim()}
                </p>
              )}
            </div>

            <div className="flex w-[22mm] shrink-0 items-center justify-end">
              <LogoImageWithFallback
                src={letterhead.logoSekolahUrl}
                alt="Logo Sekolah"
                fallbackLabel="SDN 06"
              />
            </div>
          </div>

          {/* Baris NPSN (kiri) · Akreditasi (tengah) · NSS (kanan) tepat di atas garis ganda */}
          <div
            className="mt-[1.8mm] grid grid-cols-3 items-baseline text-[8.5pt] leading-tight text-black tabular-nums"
            style={{ fontFamily: 'Arial, Helvetica, sans-serif' }}
          >
            <span className="text-left">
              {letterhead.npsn.trim() ? `NPSN: ${letterhead.npsn.trim()}` : ''}
            </span>
            <span className="text-center">
              {letterhead.akreditasi.trim() ? `Akreditasi : ${letterhead.akreditasi.trim()}` : ''}
            </span>
            <span className="text-right">
              {letterhead.nss.trim() ? `NSS: ${letterhead.nss.trim()}` : ''}
            </span>
          </div>

          <div className="mt-[1.5mm] border-b-[2.5px] border-black" />
          <div className="mt-[0.7mm] border-b-[0.9px] border-black" />
        </header>
      )}

      {/* HEADER JUDUL */}
      {content.layout === 'centered-title' && (
        <div className="mb-[5mm] text-center break-inside-avoid">
          <h2 className="inline-block border-b-[1.2px] border-black pb-[0.4mm] text-[1.15em] font-bold tracking-[0.02em] uppercase">
            {content.title}
          </h2>
          {content.subtitleNomor && (
            <p className="mt-[1mm] text-[0.98em] tabular-nums">{content.subtitleNomor}</p>
          )}
        </div>
      )}

      {/* HEADER MEMO RESMI (UNDANGAN / SURAT LAINNYA) */}
      {content.layout === 'official-memo' && (
        <div className="mb-[5mm] break-inside-avoid">
          <div className="flex items-start justify-between gap-[6mm]">
            <table className="border-collapse text-left align-top">
              <tbody>
                {(content.memoRows || []).map((row) => (
                  <tr key={row.label}>
                    <td className="w-[22mm] py-[0.5mm] pr-[2mm] align-top whitespace-nowrap">
                      {row.label}
                    </td>
                    <td className="w-[3.5mm] py-[0.5mm] align-top">:</td>
                    <td className="py-[0.5mm] align-top tabular-nums">{row.value}</td>
                  </tr>
                ))}
              </tbody>
            </table>
            <div className="shrink-0 text-right whitespace-nowrap">
              {content.signaturePlaceDate}
            </div>
          </div>

          {content.recipientLines && content.recipientLines.length > 0 && (
            <div className="mt-[5mm]">
              <p>Kepada Yth.</p>
              {content.recipientLines.map((line, idx) => (
                <p key={`${idx}-${line}`}>{line}</p>
              ))}
            </div>
          )}
        </div>
      )}

      {/* ISI SURAT */}
      <section className="letter-body text-justify">
        {manualBodyEnabled ? (
          <div className="whitespace-pre-wrap break-words">{manualBody}</div>
        ) : (
          <>
            {content.greeting && <p className="mb-[2.8mm]">{content.greeting}</p>}

            {content.openingParagraphs.map((paragraph, idx) => (
              <p key={`open-${idx}`} className="mb-[2.6mm] whitespace-pre-wrap">
                {paragraph}
              </p>
            ))}

            {content.introRows && content.introRows.length > 0 && (
              <KeyValueTable rows={content.introRows} labelWidthClass="w-[44mm]" />
            )}

            {(content.beforeDetailParagraphs || []).map((paragraph, idx) => (
              <p key={`before-${idx}`} className="mt-[2.8mm] mb-[2mm] whitespace-pre-wrap">
                {paragraph}
              </p>
            ))}

            {content.detailRows && content.detailRows.length > 0 && (
              <KeyValueTable rows={content.detailRows} />
            )}

            {content.collectiveTables && content.collectiveTables.length > 0 && (
              <div className="my-[3mm] space-y-[3.5mm]">
                {content.collectiveTables.map((tbl, tIdx) => {
                  const cols =
                    tbl.columns && tbl.columns.length > 0
                      ? tbl.columns
                      : ['Nama Siswa', 'NISN', 'Kelas', 'Tempat, Tgl. Lahir', 'Keterangan'];
                  const dense = cols.length >= 6;
                  return (
                    <div key={tbl.id || `tbl-${tIdx}`} className="overflow-hidden">
                      {tbl.title.trim() && (
                        <p className="mb-[1.4mm] text-left font-bold leading-snug break-after-avoid">
                          {tbl.title.trim()}
                        </p>
                      )}
                      <table
                        className={`w-full border-collapse border border-black leading-[1.25] tabular-nums ${
                          dense ? 'text-[0.78em]' : 'text-[0.86em]'
                        }`}
                      >
                        <thead>
                          <tr className="bg-slate-100">
                            <th className="w-[8mm] border border-black px-[1.5mm] py-[1.4mm] text-center font-bold">
                              No
                            </th>
                            {cols.map((col, cIdx) => (
                              <th
                                key={`${tbl.id}-col-${cIdx}`}
                                className="border border-black px-[1.8mm] py-[1.4mm] text-center font-bold break-words"
                              >
                                {col.trim() || `Kolom ${cIdx + 1}`}
                              </th>
                            ))}
                          </tr>
                        </thead>
                        <tbody>
                          {tbl.rows.length === 0 ? (
                            <tr>
                              <td
                                colSpan={cols.length + 1}
                                className="border border-black px-[2mm] py-[2.5mm] text-center italic text-slate-600"
                              >
                                Tambahkan baris data pada tabel ini melalui panel Daftar Tabel Kolektif di sebelah kiri.
                              </td>
                            </tr>
                          ) : (
                            tbl.rows.map((row, rIdx) => (
                              <tr key={row.id || `row-${tIdx}-${rIdx}`} className="break-inside-avoid">
                                <td className="border border-black px-[1.5mm] py-[1.3mm] text-center align-top">
                                  {rIdx + 1}
                                </td>
                                {cols.map((col, cIdx) => {
                                  const lower = col.toLowerCase();
                                  const isCenter =
                                    lower.includes('nisn') ||
                                    lower.includes('nis') ||
                                    lower.includes('kelas') ||
                                    lower === 'no' ||
                                    lower.includes('jk');
                                  const isName = lower.includes('nama');
                                  return (
                                    <td
                                      key={`${row.id}-cell-${cIdx}`}
                                      className={`border border-black px-[1.8mm] py-[1.3mm] align-top break-words ${
                                        isCenter ? 'text-center' : 'text-left'
                                      } ${isName ? 'font-semibold' : 'font-normal'}`}
                                    >
                                      {row.cells[cIdx] || '-'}
                                    </td>
                                  );
                                })}
                              </tr>
                            ))
                          )}
                        </tbody>
                      </table>
                    </div>
                  );
                })}
              </div>
            )}

            {content.secondaryHeading && (
              <p className="mt-[3mm] mb-[2mm] whitespace-pre-wrap">{content.secondaryHeading}</p>
            )}

            {content.secondaryRows && content.secondaryRows.length > 0 && (
              <KeyValueTable rows={content.secondaryRows} />
            )}

            {(content.middleParagraphs || []).map((paragraph, idx) => (
              <p key={`mid-${idx}`} className="mt-[2.6mm] mb-[2.6mm] whitespace-pre-wrap">
                {paragraph}
              </p>
            ))}

            {content.numberedList && content.numberedList.length > 0 && (
              <div className="my-[2.6mm] break-inside-avoid">
                {content.numberedListTitle && (
                  <p className="mb-[1mm]">{content.numberedListTitle}</p>
                )}
                <ol className="ml-[5mm] list-decimal space-y-[0.7mm] pl-[1.5mm]">
                  {content.numberedList.map((item, idx) => (
                    <li key={`req-${idx}`} className="text-left">
                      {item}
                    </li>
                  ))}
                </ol>
              </div>
            )}

            {content.closingParagraphs.map((paragraph, idx) => (
              <p key={`close-${idx}`} className="mb-[2.6mm] whitespace-pre-wrap">
                {paragraph}
              </p>
            ))}
          </>
        )}
      </section>

      {/* BLOK TANDA TANGAN (posisi identik dengan PDF & digeser rapi ke kanan) */}
      <footer
        className={`letter-signature-block flex justify-end break-inside-avoid ${
          content.replySlip ? 'mt-[5mm]' : 'mt-[8mm]'
        }`}
      >
        <div
          className="text-left"
          style={{
            width: `${LETTER_SIGNATURE_LAYOUT.boxWidthMm}mm`,
            maxWidth: '100%',
          }}
        >
          {content.layout === 'centered-title' && (
            <p className="mb-[0.6mm] whitespace-nowrap">{content.signaturePlaceDate}</p>
          )}
          <p className="mb-0 leading-[1.2]">{content.signatureRole}</p>

          <div
            className="relative my-0 overflow-visible"
            style={{
              width: `${LETTER_SIGNATURE_LAYOUT.boxWidthMm}mm`,
              height: `${LETTER_SIGNATURE_LAYOUT.sigAreaHeightMm}mm`,
            }}
          >
            {hasDigitalSignature && schoolSettings?.ttdKepsek ? (
              <img
                src={schoolSettings.ttdKepsek.trim()}
                alt="Tanda tangan dan stempel Kepala Sekolah"
                className="pointer-events-none select-none"
                style={{
                  position: 'absolute',
                  left: `${sigOffsetXMm}mm`,
                  top: `calc(50% + ${sigOffsetYMm}mm)`,
                  width: `${LETTER_SIGNATURE_LAYOUT.sigImageWidthMm}mm`,
                  height: `${LETTER_SIGNATURE_LAYOUT.sigImageHeightMm}mm`,
                  objectFit: 'contain',
                  objectPosition: 'left center',
                  transform: `translateY(-50%) scale(${sigScale})`,
                  transformOrigin: 'left center',
                  mixBlendMode: 'multiply',
                  zIndex: 10,
                }}
              />
            ) : null}
          </div>

          <p className="inline-block border-b border-black font-bold leading-snug">
            {content.signatureName}
          </p>
          {content.signatureNip.trim() && (
            <p className="mt-[0.6mm] text-[0.94em] tabular-nums">
              NIP. {content.signatureNip.trim()}
            </p>
          )}
        </div>
      </footer>

      {/* LEMBAR ISIAN BALASAN (SURAT PINDAH SEKOLAH) */}
      {content.replySlip && (
        <section className="mt-[6mm] break-inside-avoid text-[0.92em]">
          <p className="mb-[2.5mm] leading-snug">{content.replySlip.instruction}</p>
          <div className="mb-[4mm] border-b border-dashed border-black" />

          <div className="mb-[4mm] flex items-center justify-end gap-[2.5mm]">
            <span className="font-normal">NSS</span>
            <div className="flex">
              {Array.from({ length: content.replySlip.nssBoxesCount }).map((_, idx) => (
                <div
                  key={`nss-box-${idx}`}
                  className={`h-[5.5mm] w-[5.5mm] border border-black ${idx > 0 ? '-ml-px' : ''}`}
                />
              ))}
            </div>
          </div>

          <table className="w-full border-collapse">
            <tbody>
              {content.replySlip.fields.map((label) => (
                <tr key={label}>
                  <td className="w-[46mm] py-[1.1mm] pr-[2mm] align-bottom whitespace-nowrap">
                    {label}
                  </td>
                  <td className="w-[4mm] py-[1.1mm] align-bottom">:</td>
                  <td className="py-[1.1mm] align-bottom text-slate-700">
                    ..........................................................................
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </section>
      )}
    </article>
  );

  if (forPrintRoot || previewScale === 1) {
    return sheetNode;
  }

  return (
    <div
      className="mx-auto origin-top-left"
      style={{
        width: `${paper.widthMm * previewScale}mm`,
        minHeight: `${paper.heightMm * previewScale}mm`,
      }}
    >
      <div
        className="origin-top-left"
        style={{
          transform: `scale(${previewScale})`,
          width: `${paper.widthMm}mm`,
        }}
      >
        {sheetNode}
      </div>
    </div>
  );
};
