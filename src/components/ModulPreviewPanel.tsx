import React, { useMemo, useRef, useState } from 'react';
import {
  AlertTriangle,
  Archive,
  Check,
  ClipboardPen,
  Copy,
  Eye,
  FileDown,
  Info,
  ListChecks,
  Loader2,
  Pencil,
  Printer,
  Wand2,
} from 'lucide-react';
import { SCHOOL_LOGO_URL } from '../types';
import { type ModulFormData } from '../types/modul';
import { callModulAssist } from '../utils/modulApi';
import { sanitizeModulMarkdown } from '../utils/modulPrompts';
import { usePrint } from './PrintProvider';
import { useToast } from './Toast';

interface ModulPreviewPanelProps {
  markdown: string;
  onMarkdownChange: (next: string) => void;
  isGenerating: boolean;
  errorMessage: string | null;
  formData: ModulFormData;
  onUseSampleData: () => void;
  onArchiveModul?: () => void;
  isArchiving?: boolean;
}

interface ListItemEntry {
  text: string;
  indented: boolean;
}

type DocBlock =
  | { type: 'h1' | 'h2' | 'h3' | 'h4' | 'h5' | 'h6'; text: string }
  | { type: 'hr' }
  | { type: 'blockquote'; lines: string[] }
  | { type: 'ul'; items: ListItemEntry[] }
  | { type: 'ol'; items: ListItemEntry[] }
  | { type: 'table'; headers: string[]; rows: string[][] }
  | { type: 'paragraph'; text: string };

function stripCodeFences(raw: string): string {
  let cleaned = raw.replace(/\r\n/g, '\n').trim();
  if (/^```(?:markdown|md)?\s*\n/i.test(cleaned)) {
    cleaned = cleaned.replace(/^```(?:markdown|md)?\s*\n/i, '');
  }
  if (/\n```\s*$/.test(cleaned)) {
    cleaned = cleaned.replace(/\n```\s*$/, '');
  }
  return cleaned;
}

function isTableSeparatorRow(line: string): boolean {
  const trimmed = line.trim();
  if (!trimmed.includes('|') || !trimmed.includes('-')) return false;
  const cells = trimmed
    .replace(/^\|/, '')
    .replace(/\|$/, '')
    .split('|');
  return cells.length >= 2 && cells.every((cell) => /^:?-{1,}:?$/.test(cell.trim()));
}

function splitRowIgnoringEscapedPipes(line: string): string[] {
  const safeLine = line.replace(/\\\|/g, '__ESCAPED_PIPE__');
  return safeLine
    .trim()
    .replace(/^\|/, '')
    .replace(/\|$/, '')
    .split('|')
    .map((c) => c.replace(/__ESCAPED_PIPE__/g, '|').trim());
}

function parseTableCells(line: string, expectedLength?: number): string[] {
  const rawCells = splitRowIgnoringEscapedPipes(line);

  if (!expectedLength || expectedLength <= 0) {
    return rawCells;
  }

  if (rawCells.length === expectedLength) {
    return rawCells;
  }

  if (rawCells.length < expectedLength) {
    return [...rawCells, ...Array.from({ length: expectedLength - rawCells.length }, () => '')];
  }

  return [
    ...rawCells.slice(0, expectedLength - 1),
    rawCells.slice(expectedLength - 1).join(' | '),
  ];
}

function isKepalaSekolahIdentityRow(row: string[]): boolean {
  if (row.length < 2) return false;
  const label = row[0].toLowerCase().replace(/[*_`]/g, '').trim();
  return (
    label.includes('kepala sekolah') ||
    label === 'nip kepala sekolah' ||
    label === 'nama kepala sekolah'
  );
}

function stripDuplicateTopHeading(blocks: DocBlock[]): DocBlock[] {
  if (blocks.length === 0) return blocks;
  const first = blocks[0];
  if (first.type === 'h1' && /^modul\s+ajar/i.test(first.text.replace(/[*_`]/g, '').trim())) {
    const rest = blocks.slice(1);
    while (rest.length > 0 && rest[0].type === 'hr') {
      rest.shift();
    }
    return rest;
  }
  return blocks;
}

function stripTrailingDuplicateSignature(blocks: DocBlock[]): DocBlock[] {
  const cutIndex = blocks.findIndex((b) => {
    if (b.type === 'h2' || b.type === 'h3' || b.type === 'h4') {
      const normalized = b.text.toLowerCase().replace(/[*_`]/g, '').trim();
      return (
        normalized.includes('lembar pengesahan') ||
        normalized.includes('pengesahan modul') ||
        normalized === 'tanda tangan' ||
        normalized.startsWith('mengetahui')
      );
    }
    if (b.type === 'table' && b.headers.some((h) => /mengetahui|kepala sekolah/i.test(h))) {
      return true;
    }
    return false;
  });

  if (cutIndex === -1) return blocks;
  if (cutIndex >= Math.max(0, blocks.length - 6)) {
    const sliced = blocks.slice(0, cutIndex);
    while (sliced.length > 0 && sliced[sliced.length - 1].type === 'hr') {
      sliced.pop();
    }
    return sliced;
  }
  return blocks;
}

function parseMarkdownBlocks(raw: string): DocBlock[] {
  const lines = sanitizeModulMarkdown(stripCodeFences(raw)).split('\n');
  const blocks: DocBlock[] = [];
  let i = 0;

  while (i < lines.length) {
    const line = lines[i];
    const trimmed = line.trim();

    if (!trimmed) {
      i++;
      continue;
    }

    if (/^(-{3,}|\*{3,}|_{3,})$/.test(trimmed)) {
      blocks.push({ type: 'hr' });
      i++;
      continue;
    }

    const headingMatch = /^(#{1,6})\s+(.+)$/.exec(trimmed);
    if (headingMatch) {
      const level = headingMatch[1].length as 1 | 2 | 3 | 4 | 5 | 6;
      blocks.push({
        type: `h${level}` as 'h1' | 'h2' | 'h3' | 'h4' | 'h5' | 'h6',
        text: headingMatch[2].trim(),
      });
      i++;
      continue;
    }

    // Markdown table
    if (
      trimmed.includes('|') &&
      i + 1 < lines.length &&
      isTableSeparatorRow(lines[i + 1])
    ) {
      const headers = parseTableCells(line);
      i += 2;
      const rows: string[][] = [];
      while (i < lines.length && lines[i].trim().includes('|')) {
        if (isTableSeparatorRow(lines[i])) {
          i++;
          continue;
        }
        const parsedRow = parseTableCells(lines[i], headers.length);
        if (!isKepalaSekolahIdentityRow(parsedRow)) {
          rows.push(parsedRow);
        }
        i++;
      }
      blocks.push({ type: 'table', headers, rows });
      continue;
    }

    // Blockquote
    if (trimmed.startsWith('>')) {
      const quoteLines: string[] = [];
      while (i < lines.length && lines[i].trim().startsWith('>')) {
        quoteLines.push(lines[i].trim().replace(/^>\s?/, ''));
        i++;
      }
      blocks.push({ type: 'blockquote', lines: quoteLines });
      continue;
    }

    // Unordered list (preserving nested indentation)
    if (/^[-*+]\s+/.test(trimmed)) {
      const items: ListItemEntry[] = [];
      while (i < lines.length && /^[-*+]\s+/.test(lines[i].trim())) {
        const leadingSpaces = lines[i].search(/\S|$/);
        items.push({
          text: lines[i].trim().replace(/^[-*+]\s+/, ''),
          indented: leadingSpaces >= 2,
        });
        i++;
      }
      blocks.push({ type: 'ul', items });
      continue;
    }

    // Ordered list (preserving nested indentation)
    if (/^\d+[.)]\s+/.test(trimmed)) {
      const items: ListItemEntry[] = [];
      while (i < lines.length && /^\d+[.)]\s+/.test(lines[i].trim())) {
        const leadingSpaces = lines[i].search(/\S|$/);
        items.push({
          text: lines[i].trim().replace(/^\d+[.)]\s+/, ''),
          indented: leadingSpaces >= 2,
        });
        i++;
      }
      blocks.push({ type: 'ol', items });
      continue;
    }

    // Paragraph
    const paraLines: string[] = [];
    while (
      i < lines.length &&
      lines[i].trim() !== '' &&
      !/^(#{1,6})\s+/.test(lines[i].trim()) &&
      !/^(-{3,}|\*{3,}|_{3,})$/.test(lines[i].trim()) &&
      !lines[i].trim().startsWith('>') &&
      !/^[-*+]\s+/.test(lines[i].trim()) &&
      !/^\d+[.)]\s+/.test(lines[i].trim()) &&
      !(
        lines[i].trim().includes('|') &&
        i + 1 < lines.length &&
        isTableSeparatorRow(lines[i + 1])
      )
    ) {
      paraLines.push(lines[i].trim());
      i++;
    }
    if (paraLines.length > 0) {
      blocks.push({ type: 'paragraph', text: paraLines.join(' ') });
    }
  }

  return stripTrailingDuplicateSignature(stripDuplicateTopHeading(blocks));
}

function normalizeCheckboxes(text: string): string {
  return text
    .replace(/^\[ \]\s*/g, '☐ ')
    .replace(/^\[[xX]\]\s*/g, '☑ ')
    .replace(/\s\[ \]\s/g, ' ☐ ')
    .replace(/\s\[[xX]\]\s/g, ' ☑ ');
}

function renderInlineFormatted(text: string): React.ReactNode {
  const normalized = normalizeCheckboxes(text);
  const segments = normalized.split(/(<br\s*\/?>)/gi);
  return segments.map((segment, segIdx) => {
    if (/^<br\s*\/?>$/i.test(segment)) {
      return <br key={`br-${segIdx}`} />;
    }
    const parts = segment.split(/(\*\*\*[^*]+\*\*\*|\*\*[^*]+\*\*|`[^`]+`|\*(?!\s)[^*]+?(?<!\s)\*)/g);
    return (
      <React.Fragment key={`seg-${segIdx}`}>
        {parts.map((part, idx) => {
          if (part.startsWith('***') && part.endsWith('***') && part.length > 6) {
            return (
              <strong key={idx} className="font-semibold italic text-slate-900">
                {part.slice(3, -3)}
              </strong>
            );
          }
          if (part.startsWith('**') && part.endsWith('**') && part.length > 4) {
            return (
              <strong key={idx} className="font-semibold text-slate-900">
                {part.slice(2, -2)}
              </strong>
            );
          }
          if (part.startsWith('`') && part.endsWith('`') && part.length > 2) {
            return (
              <code
                key={idx}
                className="rounded bg-slate-100 px-1 py-0.5 font-mono text-[11px] text-blue-900"
              >
                {part.slice(1, -1)}
              </code>
            );
          }
          if (part.startsWith('*') && part.endsWith('*') && part.length > 2) {
            return (
              <em key={idx} className="italic">
                {part.slice(1, -1)}
              </em>
            );
          }
          return <React.Fragment key={idx}>{part}</React.Fragment>;
        })}
      </React.Fragment>
    );
  });
}

function escapeWordHtml(str: string): string {
  return str
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;');
}

function inlineMarkdownToWordHtml(text: string): string {
  const normalized = normalizeCheckboxes(text);
  const withPlaceholder = normalized.replace(/<br\s*\/?>/gi, '___BR_TOKEN___');
  return escapeWordHtml(withPlaceholder)
    .replace(/___BR_TOKEN___/g, '<br />')
    .replace(/\*\*\*([^*]+)\*\*\*/g, '<strong><em>$1</em></strong>')
    .replace(/\*\*([^*]+)\*\*/g, '<strong>$1</strong>')
    .replace(/\*(?!\s)([^*]+?)(?<!\s)\*/g, '<em>$1</em>')
    .replace(/`([^`]+)`/g, '<code>$1</code>');
}

async function fetchLogoDataUrl(): Promise<string> {
  try {
    const absUrl = new URL(SCHOOL_LOGO_URL, window.location.origin).href;
    const response = await fetch(absUrl);
    if (!response.ok) return absUrl;
    const blob = await response.blob();
    return await new Promise<string>((resolve) => {
      const reader = new FileReader();
      reader.onloadend = () =>
        resolve(typeof reader.result === 'string' ? reader.result : absUrl);
      reader.onerror = () => resolve(absUrl);
      reader.readAsDataURL(blob);
    });
  } catch {
    return '';
  }
}

function buildWordDocHtml(
  markdown: string,
  formData: ModulFormData,
  logoDataUrl: string
): string {
  const blocks = parseMarkdownBlocks(markdown);
  const bodyHtml = blocks
    .map((b) => {
      if (b.type === 'h1') {
        return `<h1 style="font-size:15pt;color:#0f294a;border-bottom:2px solid #0f294a;padding-bottom:4px;margin:14px 0 8px;">${inlineMarkdownToWordHtml(b.text)}</h1>`;
      }
      if (b.type === 'h2') {
        return `<h2 style="font-size:12.5pt;color:#1e3a8a;margin:14px 0 6px;border-bottom:1px solid #dbeafe;padding-bottom:3px;">${inlineMarkdownToWordHtml(b.text)}</h2>`;
      }
      if (b.type === 'h3') {
        return `<h3 style="font-size:11.5pt;color:#0f172a;margin:10px 0 4px;">${inlineMarkdownToWordHtml(b.text)}</h3>`;
      }
      if (b.type === 'h4') {
        return `<h4 style="font-size:11pt;color:#334155;margin:8px 0 4px;">${inlineMarkdownToWordHtml(b.text)}</h4>`;
      }
      if (b.type === 'h5' || b.type === 'h6') {
        return `<h5 style="font-size:10.5pt;color:#475569;margin:6px 0 3px;">${inlineMarkdownToWordHtml(b.text)}</h5>`;
      }
      if (b.type === 'hr') {
        return '<hr style="border:none;border-top:1px solid #cbd5e1;margin:12px 0;" />';
      }
      if (b.type === 'blockquote') {
        return `<blockquote style="border-left:3px solid #2563eb;background:#f8fafc;padding:8px 12px;margin:8px 0;">${b.lines
          .map((l) => `<p style="margin:2px 0;">${inlineMarkdownToWordHtml(l)}</p>`)
          .join('')}</blockquote>`;
      }
      if (b.type === 'ul') {
        return `<ul style="margin:4px 0 8px 20px;">${b.items
          .map(
            (item) =>
              `<li style="margin:2px 0;${item.indented ? 'margin-left:18px;list-style-type:circle;' : ''}">${inlineMarkdownToWordHtml(item.text)}</li>`
          )
          .join('')}</ul>`;
      }
      if (b.type === 'ol') {
        return `<ol style="margin:4px 0 8px 20px;">${b.items
          .map(
            (item) =>
              `<li style="margin:2px 0;${item.indented ? 'margin-left:18px;' : ''}">${inlineMarkdownToWordHtml(item.text)}</li>`
          )
          .join('')}</ol>`;
      }
      if (b.type === 'table') {
        const isTwoCol = b.headers.length === 2;
        const thead = `<thead><tr>${b.headers
          .map(
            (h, idx) =>
              `<th style="border:1px solid #475569;background:#eff6ff;color:#0f294a;padding:6px 8px;text-align:left;${
                isTwoCol ? (idx === 0 ? 'width:32%;' : 'width:68%;') : ''
              }">${inlineMarkdownToWordHtml(h)}</th>`
          )
          .join('')}</tr></thead>`;
        const tbody = `<tbody>${b.rows
          .map(
            (row, rIdx) =>
              `<tr style="page-break-inside:avoid;${rIdx % 2 === 1 ? 'background:#f8fafc;' : ''}">${b.headers
                .map(
                  (_, cIdx) =>
                    `<td style="border:1px solid #64748b;padding:6px 8px;vertical-align:top;${
                      isTwoCol && cIdx === 0 ? 'font-weight:bold;background:#f8fafc;' : ''
                    }">${inlineMarkdownToWordHtml(row[cIdx] || '')}</td>`
                )
                .join('')}</tr>`
          )
          .join('')}</tbody>`;
        return `<table style="width:100%;border-collapse:collapse;margin:10px 0;font-size:10.5pt;">${thead}${tbody}</table>`;
      }
      return `<p style="margin:6px 0;line-height:1.55;">${inlineMarkdownToWordHtml(b.text)}</p>`;
    })
    .join('\n');

  const kepalaSekolah = formData.namaKepalaSekolah.trim() || '.........................................';
  const nipKepala = formData.nipKepalaSekolah.trim() || '.........................................';
  const namaPenyusun = formData.namaPenyusun.trim() || '.........................................';
  const nipPenyusun = formData.nipPenyusun.trim() || '.........................................';

  const headerHtml = `
    <table style="width:100%;border-collapse:collapse;border-bottom:2px solid #0f172a;margin-bottom:14px;">
      <tr>
        ${
          logoDataUrl
            ? `<td style="width:64px;vertical-align:middle;padding-bottom:10px;"><img src="${logoDataUrl}" width="54" height="54" alt="Logo Sekolah" /></td>`
            : ''
        }
        <td style="vertical-align:middle;padding-bottom:10px;">
          <div style="font-size:14pt;font-weight:bold;color:#0f294a;text-transform:uppercase;">Modul Ajar Kurikulum Merdeka</div>
          <div style="font-size:10pt;color:#475569;margin-top:2px;">
            ${escapeWordHtml(formData.namaSekolah || 'Sekolah Dasar')} · ${escapeWordHtml(formData.faseKelas)} · Semester ${escapeWordHtml(formData.semester)} · Tahun Pelajaran ${escapeWordHtml(formData.tahunPenyusunan || '2026/2027')}
          </div>
        </td>
      </tr>
    </table>`;

  const signatureHtml = `
    <br />
    <table style="width:100%;border-collapse:collapse;margin-top:24px;font-size:10.5pt;page-break-inside:avoid;break-inside:avoid;">
      <tr>
        <td style="width:50%;vertical-align:top;padding:8px 16px 8px 0;">
          <div>Mengetahui,</div>
          <div>Kepala Sekolah</div>
          <div style="height:56px;">&nbsp;</div>
          <div style="font-weight:bold;text-decoration:underline;">${escapeWordHtml(kepalaSekolah)}</div>
          <div>NIP. ${escapeWordHtml(nipKepala)}</div>
        </td>
        <td style="width:50%;vertical-align:top;padding:8px 0 8px 16px;">
          <div>Tanggal, .........................................</div>
          <div>Guru Kelas / Penyusun,</div>
          <div style="height:56px;">&nbsp;</div>
          <div style="font-weight:bold;text-decoration:underline;">${escapeWordHtml(namaPenyusun)}</div>
          <div>NIP. ${escapeWordHtml(nipPenyusun)}</div>
        </td>
      </tr>
    </table>`;

  return `<html xmlns:o="urn:schemas-microsoft-com:office:office" xmlns:w="urn:schemas-microsoft-com:office:word" xmlns="http://www.w3.org/TR/REC-html40">
<head>
  <meta charset="utf-8" />
  <title>Modul Ajar - ${escapeWordHtml(formData.topikMateri || 'Kurikulum Merdeka')}</title>
  <style>
    body { font-family: Calibri, Arial, sans-serif; font-size: 11pt; color: #0f172a; line-height: 1.5; }
  </style>
</head>
<body>
  ${headerHtml}
  ${bodyHtml}
  ${signatureHtml}
</body>
</html>`;
}

export const ModulPreviewPanel: React.FC<ModulPreviewPanelProps> = ({
  markdown,
  onMarkdownChange,
  isGenerating,
  errorMessage,
  formData,
  onUseSampleData,
  onArchiveModul,
  isArchiving = false,
}) => {
  const { printDocument } = usePrint();
  const { showToast } = useToast();
  const [activeViewTab, setActiveViewTab] = useState<'preview' | 'edit'>('preview');
  const [copied, setCopied] = useState(false);
  const [exportingWord, setExportingWord] = useState(false);
  const [assistTask, setAssistTask] = useState<'improve' | 'mcq' | null>(null);
  const editorRef = useRef<HTMLTextAreaElement>(null);

  const blocks = useMemo(() => parseMarkdownBlocks(markdown), [markdown]);
  const hasContent = markdown.trim().length > 0;

  const kepalaSekolahDisplay =
    formData.namaKepalaSekolah.trim() || '.........................................';
  const nipKepalaDisplay =
    formData.nipKepalaSekolah.trim() || '.........................................';
  const namaPenyusunDisplay =
    formData.namaPenyusun.trim() || '.........................................';
  const nipPenyusunDisplay =
    formData.nipPenyusun.trim() || '.........................................';

  const handleCopyMarkdown = async () => {
    if (!hasContent) return;
    const pengesahanText = `\n\n---\nMengetahui,\nKepala Sekolah: ${kepalaSekolahDisplay} (NIP. ${nipKepalaDisplay})\n\nTanggal, .........................................\nGuru Kelas / Penyusun: ${namaPenyusunDisplay} (NIP. ${nipPenyusunDisplay})`;
    const fullText = sanitizeModulMarkdown(markdown) + pengesahanText;
    try {
      if (navigator.clipboard?.writeText) {
        await navigator.clipboard.writeText(fullText);
      } else {
        throw new Error('Clipboard API tidak tersedia');
      }
      setCopied(true);
      showToast('Teks modul ajar berhasil disalin ke clipboard.', 'success');
      window.setTimeout(() => setCopied(false), 1800);
    } catch {
      try {
        const ta = document.createElement('textarea');
        ta.value = fullText;
        ta.setAttribute('readonly', '');
        ta.style.position = 'fixed';
        ta.style.opacity = '0';
        document.body.appendChild(ta);
        ta.select();
        const ok = document.execCommand('copy');
        document.body.removeChild(ta);
        if (!ok) throw new Error('Copy failed');
        setCopied(true);
        showToast('Teks modul ajar berhasil disalin ke clipboard.', 'success');
        window.setTimeout(() => setCopied(false), 1800);
      } catch {
        showToast('Gagal menyalin otomatis. Silakan buka tab Edit Teks untuk menyalin manual.', 'error');
      }
    }
  };

  const handleDownloadWord = async () => {
    if (!hasContent || exportingWord) return;
    setExportingWord(true);
    try {
      const logoDataUrl = await fetchLogoDataUrl();
      const docHtml = buildWordDocHtml(markdown, formData, logoDataUrl);
      const blob = new Blob(['\ufeff', docHtml], {
        type: 'application/msword;charset=utf-8',
      });
      const url = URL.createObjectURL(blob);
      const safeTopic = (formData.topikMateri || 'Modul_Ajar_SD')
        .trim()
        .replace(/[^\w\s-]/g, '')
        .replace(/\s+/g, '_')
        .slice(0, 60);
      const a = document.createElement('a');
      a.href = url;
      a.download = `Modul_Ajar_${safeTopic || 'SD'}.doc`;
      document.body.appendChild(a);
      a.click();
      document.body.removeChild(a);
      window.setTimeout(() => URL.revokeObjectURL(url), 1000);
      showToast('Dokumen Modul Ajar (.doc) berhasil diunduh.', 'success');
    } catch (err) {
      showToast(
        err instanceof Error
          ? `Gagal mengunduh dokumen Word: ${err.message}`
          : 'Gagal mengunduh dokumen Word (.doc). Silakan coba kembali.',
        'error'
      );
    } finally {
      setExportingWord(false);
    }
  };

  const handlePrintModul = () => {
    if (!hasContent) return;
    setActiveViewTab('preview');
    window.requestAnimationFrame(() => {
      window.setTimeout(() => {
        printDocument({
          title: `Modul Ajar ${formData.mataPelajaran || 'SD'} - ${formData.topikMateri || 'Kurikulum Merdeka'}`,
          orientation: 'portrait',
          paperSize: 'A4',
        });
      }, 120);
    });
  };

  const handleGenerateMcq5 = async () => {
    if (isGenerating || assistTask) return;
    if (!formData.topikMateri.trim() && !hasContent) {
      showToast('Isi Topik / Materi Pokok terlebih dahulu atau susun modul ajar.', 'error');
      return;
    }

    setAssistTask('mcq');
    try {
      const result = await callModulAssist({
        action: 'generate_mcq_5',
        faseKelas: formData.faseKelas,
        mataPelajaran: formData.mataPelajaran,
        bab: formData.bab,
        topikMateri: formData.topikMateri,
        text: markdown,
      });
      const base = markdown.trimEnd();
      const nextMarkdown = base ? `${base}\n\n${result.text}` : result.text;
      onMarkdownChange(nextMarkdown);
      setActiveViewTab('preview');
      showToast('5 soal pilihan ganda beserta kunci jawaban berhasil ditambahkan.', 'success');
    } catch (err) {
      showToast(
        err instanceof Error ? err.message : 'Gagal membuat 5 soal pilihan ganda.',
        'error'
      );
    } finally {
      setAssistTask(null);
    }
  };

  const handleImproveModulText = async () => {
    if (isGenerating || assistTask || !hasContent) return;

    let targetStart = -1;
    let targetEnd = -1;
    let selectedSlice = '';

    if (activeViewTab === 'edit' && editorRef.current) {
      const el = editorRef.current;
      const start = el.selectionStart ?? 0;
      const end = el.selectionEnd ?? 0;
      if (end > start) {
        targetStart = start;
        targetEnd = end;
        selectedSlice = markdown.slice(start, end);
      } else {
        // Ambil paragraf di sekitar kursor
        const before = markdown.lastIndexOf('\n\n', Math.max(0, start - 1));
        const after = markdown.indexOf('\n\n', start);
        const blockStart = before === -1 ? 0 : before + 2;
        const blockEnd = after === -1 ? markdown.length : after;
        const candidate = markdown.slice(blockStart, blockEnd);
        if (candidate.trim().length >= 8 && candidate.trim().length <= 2800) {
          targetStart = blockStart;
          targetEnd = blockEnd;
          selectedSlice = candidate;
        }
      }
    } else if (activeViewTab === 'preview') {
      const highlighted = window.getSelection()?.toString().trim() || '';
      if (highlighted.length >= 6) {
        const idx = markdown.indexOf(highlighted);
        if (idx !== -1) {
          targetStart = idx;
          targetEnd = idx + highlighted.length;
          selectedSlice = highlighted;
        }
      }
    }

    if (!selectedSlice.trim()) {
      setActiveViewTab('edit');
      showToast(
        'Blok/sorot kalimat di tab Edit Teks (atau letakkan kursor di paragraf yang dituju), lalu klik Perbaiki Kalimat.',
        'info'
      );
      window.setTimeout(() => editorRef.current?.focus(), 60);
      return;
    }

    setAssistTask('improve');
    try {
      const result = await callModulAssist({
        action: 'improve_text',
        targetField: 'modul_text',
        text: selectedSlice,
        faseKelas: formData.faseKelas,
        mataPelajaran: formData.mataPelajaran,
        topikMateri: formData.topikMateri,
      });
      if (targetStart >= 0 && targetEnd > targetStart) {
        const updated =
          markdown.slice(0, targetStart) + result.text + markdown.slice(targetEnd);
        onMarkdownChange(updated);
        showToast('Kalimat pada modul berhasil diperbaiki.', 'success');
      }
    } catch (err) {
      showToast(
        err instanceof Error ? err.message : 'Gagal memperbaiki kalimat modul.',
        'error'
      );
    } finally {
      setAssistTask(null);
    }
  };

  return (
    <div className="print-card bg-white rounded-xl border border-slate-200 shadow-sm overflow-hidden print:border-0 print:rounded-none print:shadow-none print:overflow-visible">
      {/* Toolbar Pratinjau & Aksi */}
      <div className="no-print px-5 py-3.5 border-b border-slate-200 bg-slate-50/70 flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-1.5 rounded-lg border border-slate-200 bg-white p-1">
          <button
            type="button"
            onClick={() => setActiveViewTab('preview')}
            className={`inline-flex items-center gap-1.5 rounded-md px-3 py-1.5 text-xs font-semibold transition-colors cursor-pointer ${
              activeViewTab === 'preview'
                ? 'bg-blue-700 text-white shadow-sm'
                : 'text-slate-600 hover:bg-slate-100'
            }`}
          >
            <Eye className="h-3.5 w-3.5" />
            <span>Pratinjau Dokumen</span>
          </button>

          <button
            type="button"
            onClick={() => setActiveViewTab('edit')}
            className={`inline-flex items-center gap-1.5 rounded-md px-3 py-1.5 text-xs font-semibold transition-colors cursor-pointer ${
              activeViewTab === 'edit'
                ? 'bg-blue-700 text-white shadow-sm'
                : 'text-slate-600 hover:bg-slate-100'
            }`}
          >
            <Pencil className="h-3.5 w-3.5" />
            <span>Edit Teks</span>
          </button>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          {isGenerating && (
            <span className="inline-flex items-center gap-1.5 rounded-md border border-blue-200 bg-blue-50 px-2.5 py-1 text-xs font-semibold text-blue-800">
              <Loader2 className="h-3.5 w-3.5 animate-spin" />
              <span>Sedang menulis modul...</span>
            </span>
          )}

          <button
            type="button"
            disabled={isGenerating || assistTask !== null || (!hasContent && !formData.topikMateri.trim())}
            onClick={handleGenerateMcq5}
            title="Buat 5 soal pilihan ganda dan kunci jawaban dengan AI ringan"
            className="h-8 inline-flex items-center gap-1.5 rounded-lg border border-blue-200 bg-blue-50 px-3 text-xs font-semibold text-blue-800 hover:bg-blue-100 transition-colors disabled:opacity-45 cursor-pointer"
          >
            {assistTask === 'mcq' ? (
              <Loader2 className="h-3.5 w-3.5 animate-spin" />
            ) : (
              <ListChecks className="h-3.5 w-3.5" />
            )}
            <span>{assistTask === 'mcq' ? 'Menyusun Soal...' : 'Buat 5 Soal PG'}</span>
          </button>

          <button
            type="button"
            disabled={!hasContent || isGenerating || assistTask !== null}
            onClick={handleImproveModulText}
            title="Perbaiki kalimat yang dipilih/disorot atau paragraf aktif"
            className="h-8 inline-flex items-center gap-1.5 rounded-lg border border-indigo-200 bg-indigo-50 px-3 text-xs font-semibold text-indigo-800 hover:bg-indigo-100 transition-colors disabled:opacity-45 cursor-pointer"
          >
            {assistTask === 'improve' ? (
              <Loader2 className="h-3.5 w-3.5 animate-spin" />
            ) : (
              <Wand2 className="h-3.5 w-3.5" />
            )}
            <span>{assistTask === 'improve' ? 'Memperbaiki...' : 'Perbaiki Kalimat'}</span>
          </button>

          <button
            type="button"
            disabled={!hasContent}
            onClick={handleCopyMarkdown}
            className="h-8 inline-flex items-center gap-1.5 rounded-lg border border-slate-300 bg-white px-3 text-xs font-semibold text-slate-700 hover:bg-slate-50 transition-colors disabled:opacity-45 cursor-pointer"
          >
            {copied ? (
              <>
                <Check className="h-3.5 w-3.5 text-emerald-600" />
                <span className="text-emerald-700">Tersalin</span>
              </>
            ) : (
              <>
                <Copy className="h-3.5 w-3.5" />
                <span>Salin Teks</span>
              </>
            )}
          </button>

          <button
            type="button"
            disabled={!hasContent || isGenerating || exportingWord}
            onClick={handleDownloadWord}
            className="h-8 inline-flex items-center gap-1.5 rounded-lg border border-emerald-200 bg-emerald-50 px-3 text-xs font-semibold text-emerald-800 hover:bg-emerald-100 transition-colors disabled:opacity-45 cursor-pointer"
          >
            <FileDown className="h-3.5 w-3.5" />
            <span>{exportingWord ? 'Menyiapkan...' : 'Unduh Word (.doc)'}</span>
          </button>

          {onArchiveModul && (
            <button
              type="button"
              disabled={!hasContent || isGenerating || isArchiving}
              onClick={onArchiveModul}
              title="Simpan dan arsipkan modul ajar ini agar dapat dibuka kembali kapan saja"
              className="h-8 inline-flex items-center gap-1.5 rounded-lg border border-amber-300 bg-amber-50 px-3 text-xs font-semibold text-amber-900 hover:bg-amber-100 transition-colors disabled:opacity-45 cursor-pointer"
            >
              {isArchiving ? (
                <Loader2 className="h-3.5 w-3.5 animate-spin" />
              ) : (
                <Archive className="h-3.5 w-3.5" />
              )}
              <span>{isArchiving ? 'Mengarsipkan...' : 'Arsipkan Modul'}</span>
            </button>
          )}

          <button
            type="button"
            disabled={!hasContent || isGenerating}
            onClick={handlePrintModul}
            className="h-8 inline-flex items-center gap-1.5 rounded-lg bg-slate-900 px-3 text-xs font-semibold text-white hover:bg-slate-800 transition-colors disabled:opacity-45 cursor-pointer"
          >
            <Printer className="h-3.5 w-3.5" />
            <span>Cetak / Simpan PDF</span>
          </button>
        </div>
      </div>

      {/* Pesan Error API */}
      {errorMessage && (
        <div
          role="alert"
          className="no-print m-5 mb-0 flex items-start gap-3 rounded-lg border border-amber-200 bg-amber-50 p-3.5 text-xs text-amber-900"
        >
          <AlertTriangle className="h-4 w-4 shrink-0 mt-0.5 text-amber-600" />
          <div className="leading-relaxed">{errorMessage}</div>
        </div>
      )}

      {/* Konten Dokumen */}
      <div className="p-5 sm:p-7 print:p-0">
        {!hasContent && !isGenerating ? (
          <div className="no-print rounded-xl border border-dashed border-slate-300 bg-slate-50/70 px-6 py-14 text-center">
            <div className="mx-auto flex h-14 w-14 items-center justify-center rounded-xl bg-white border border-slate-200 p-1.5 shadow-sm">
              <img
                src={SCHOOL_LOGO_URL}
                alt="Logo Sekolah"
                className="h-full w-full object-contain"
              />
            </div>
            <h3 className="mt-4 font-display text-base font-bold text-slate-900">
              Pratinjau Modul Ajar Siap Cetak
            </h3>
            <p className="mx-auto mt-1.5 max-w-md text-xs leading-relaxed text-slate-600">
              Isi identitas guru, fase/kelas, pilih mata pelajaran, isi bab, serta topik di panel sebelah kiri, lalu klik{' '}
              <strong>Buat Modul Ajar Sekarang</strong> untuk menyusun modul ajar Kurikulum Merdeka secara otomatis.
            </p>
            <button
              type="button"
              onClick={onUseSampleData}
              className="mt-5 inline-flex items-center gap-1.5 rounded-lg border border-blue-200 bg-blue-50 px-3.5 py-2 text-xs font-semibold text-blue-800 hover:bg-blue-100 transition-colors cursor-pointer"
            >
              <ClipboardPen className="h-3.5 w-3.5" />
              <span>Coba Isi Contoh Data</span>
            </button>
          </div>
        ) : activeViewTab === 'edit' ? (
          <div className="no-print space-y-3">
            <div className="flex items-start gap-2 rounded-lg border border-blue-200 bg-blue-50/70 px-3 py-2 text-[11px] text-blue-900">
              <Info className="h-4 w-4 shrink-0 mt-0.5 text-blue-700" />
              <span>
                Kop sekolah dan kolom tanda tangan pengesahan di bagian bawah dokumen mengikuti data pada formulir sebelah kiri secara otomatis.
              </span>
            </div>
            <label htmlFor="mk-raw-editor" className="block text-xs font-semibold text-slate-700">
              Sunting Teks Modul Ajar (Format Markdown)
            </label>
            <textarea
              ref={editorRef}
              id="mk-raw-editor"
              rows={24}
              value={markdown}
              onChange={(e) => onMarkdownChange(e.target.value)}
              className="w-full rounded-lg border border-slate-300 bg-slate-50/60 p-4 font-mono text-xs leading-relaxed text-slate-900 focus:border-blue-600 focus:bg-white focus:outline-none focus:ring-2 focus:ring-blue-600/15"
            />
          </div>
        ) : (
          <article className="print-card modulku-doc space-y-4 text-slate-800">
            {/* Kop Dokumen Resmi dengan Logo Sekolah (tanpa Nama/NIP Kepala Sekolah) */}
            <div className="flex items-center gap-3.5 border-b-2 border-slate-900 pb-3.5 mb-4">
              <img
                src={SCHOOL_LOGO_URL}
                alt="Logo Sekolah"
                className="h-12 w-12 sm:h-14 sm:w-14 object-contain shrink-0"
              />
              <div className="min-w-0 flex-1">
                <div className="flex flex-wrap items-baseline justify-between gap-2">
                  <h2 className="font-display text-base sm:text-lg font-extrabold uppercase tracking-tight text-slate-900">
                    Modul Ajar Kurikulum Merdeka
                  </h2>
                  <span className="text-xs font-semibold text-blue-800">
                    {formData.faseKelas} · Semester {formData.semester}
                  </span>
                </div>
                <p className="mt-0.5 text-xs text-slate-600">
                  {formData.namaSekolah || 'Sekolah Dasar'} · {formData.mataPelajaran || 'Mata Pelajaran'} · Tahun Pelajaran {formData.tahunPenyusunan || '2026/2027'}
                </p>
              </div>
            </div>

            {isGenerating && !hasContent && (
              <div className="flex items-center gap-2.5 py-8 text-xs font-medium text-blue-800">
                <Loader2 className="h-4 w-4 animate-spin" />
                <span>Sedang menyiapkan struktur lengkap Modul Ajar Kurikulum Merdeka...</span>
              </div>
            )}

            <div className="space-y-3 text-[13px] leading-relaxed text-slate-800">
              {blocks.map((block, idx) => {
                if (block.type === 'h1') {
                  return (
                    <h1
                      key={idx}
                      className="font-display text-lg font-extrabold text-slate-900 border-b border-slate-200 pb-1.5 pt-2"
                    >
                      {renderInlineFormatted(block.text)}
                    </h1>
                  );
                }
                if (block.type === 'h2') {
                  return (
                    <h2
                      key={idx}
                      className="font-display text-base font-bold text-blue-900 pt-3 border-b border-blue-100 pb-1"
                    >
                      {renderInlineFormatted(block.text)}
                    </h2>
                  );
                }
                if (block.type === 'h3') {
                  return (
                    <h3 key={idx} className="font-display text-sm font-bold text-slate-900 pt-2">
                      {renderInlineFormatted(block.text)}
                    </h3>
                  );
                }
                if (block.type === 'h4') {
                  return (
                    <h4 key={idx} className="text-[13px] font-bold text-slate-800 pt-1">
                      {renderInlineFormatted(block.text)}
                    </h4>
                  );
                }
                if (block.type === 'h5' || block.type === 'h6') {
                  return (
                    <h5 key={idx} className="text-xs font-bold text-slate-700 pt-1">
                      {renderInlineFormatted(block.text)}
                    </h5>
                  );
                }
                if (block.type === 'hr') {
                  return <hr key={idx} className="my-4 border-slate-200" />;
                }
                if (block.type === 'blockquote') {
                  return (
                    <blockquote
                      key={idx}
                      className="rounded-r-lg border-l-4 border-blue-600 bg-blue-50/60 px-4 py-2.5 text-xs text-slate-800 space-y-1"
                    >
                      {block.lines.map((line, lineIdx) => (
                        <p key={lineIdx}>{renderInlineFormatted(line)}</p>
                      ))}
                    </blockquote>
                  );
                }
                if (block.type === 'ul') {
                  return (
                    <ul key={idx} className="list-disc pl-5 space-y-1">
                      {block.items.map((item, itemIdx) => (
                        <li
                          key={itemIdx}
                          className={item.indented ? 'ml-5 list-[circle]' : undefined}
                        >
                          {renderInlineFormatted(item.text)}
                        </li>
                      ))}
                    </ul>
                  );
                }
                if (block.type === 'ol') {
                  return (
                    <ol key={idx} className="list-decimal pl-5 space-y-1">
                      {block.items.map((item, itemIdx) => (
                        <li key={itemIdx} className={item.indented ? 'ml-5' : undefined}>
                          {renderInlineFormatted(item.text)}
                        </li>
                      ))}
                    </ol>
                  );
                }
                if (block.type === 'table') {
                  const isTwoCol = block.headers.length === 2;
                  return (
                    <div
                      key={idx}
                      className="print-table-wrap overflow-x-auto rounded-lg border border-slate-300 my-3 bg-white"
                    >
                      <table className="print-table w-full border-collapse text-left text-xs">
                        <thead className="bg-blue-50/90 text-navy-900 font-bold">
                          <tr>
                            {block.headers.map((header, hIdx) => (
                              <th
                                key={hIdx}
                                className={`border border-slate-300 px-3 py-2 align-top ${
                                  isTwoCol ? (hIdx === 0 ? 'w-[32%] min-w-[140px]' : 'w-[68%]') : ''
                                }`}
                              >
                                {renderInlineFormatted(header)}
                              </th>
                            ))}
                          </tr>
                        </thead>
                        <tbody className="divide-y divide-slate-200">
                          {block.rows.map((row, rIdx) => (
                            <tr key={rIdx} className="even:bg-slate-50/60">
                              {block.headers.map((_, cIdx) => (
                                <td
                                  key={cIdx}
                                  className={`border border-slate-300 px-3 py-2 align-top leading-relaxed ${
                                    isTwoCol && cIdx === 0
                                      ? 'font-semibold bg-slate-50/80 text-slate-900'
                                      : 'text-slate-800'
                                  }`}
                                >
                                  {renderInlineFormatted(row[cIdx] || '')}
                                </td>
                              ))}
                            </tr>
                          ))}
                        </tbody>
                      </table>
                    </div>
                  );
                }
                return <p key={idx}>{renderInlineFormatted(block.text)}</p>;
              })}
            </div>

            {/* Kolom Pengesahan & Tanda Tangan Kepala Sekolah & Guru (Otomatis dari Form) */}
            {hasContent && (
              <div className="signature-block mt-8 border-t border-slate-300 pt-6">
                <div className="signature-grid grid grid-cols-1 sm:grid-cols-2 gap-8 text-xs text-slate-900">
                  <div className="space-y-1">
                    <p className="text-slate-700">Mengetahui,</p>
                    <p className="font-semibold text-slate-900">Kepala Sekolah</p>
                    <div className="h-16" aria-hidden="true" />
                    <p className="font-bold underline underline-offset-2 text-slate-900">
                      {kepalaSekolahDisplay}
                    </p>
                    <p className="font-mono text-[11px] text-slate-700">
                      NIP. {nipKepalaDisplay}
                    </p>
                  </div>

                  <div className="space-y-1">
                    <p className="text-slate-700">
                      Tanggal, .........................................
                    </p>
                    <p className="font-semibold text-slate-900">Guru Kelas / Penyusun,</p>
                    <div className="h-16" aria-hidden="true" />
                    <p className="font-bold underline underline-offset-2 text-slate-900">
                      {namaPenyusunDisplay}
                    </p>
                    <p className="font-mono text-[11px] text-slate-700">
                      NIP. {nipPenyusunDisplay}
                    </p>
                  </div>
                </div>
              </div>
            )}
          </article>
        )}
      </div>
    </div>
  );
};
