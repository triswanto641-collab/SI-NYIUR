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
import type { SchoolSettings } from '../types';
import { type ModulFormData } from '../types/modul';
import { callModulAssist } from '../utils/modulApi';
import { sanitizeModulMarkdown } from '../utils/modulPrompts';
import { getSchoolLogoSrc } from '../utils/schoolMedia';
import {
  buildWordColGroupHtml,
  buildWordDocumentShell,
  computeWordTableColumnSizes,
  downloadWordDocHtml,
  escapeWordHtml,
  fitImageDimensions,
  formatWordCheckboxes,
  getWordPrintableWidthPt,
  measureRenderedTableColumnRatios,
  normalizeImageForWord,
  type WordImageAsset,
} from '../utils/wordDocExport';
import { PrincipalSignatureImage } from './PrincipalSignatureImage';
import { usePrint } from './PrintProvider';
import { useToast } from './Toast';

interface ModulPreviewPanelProps {
  markdown: string;
  onMarkdownChange: (next: string) => void;
  isGenerating: boolean;
  errorMessage: string | null;
  formData: ModulFormData;
  settings?: SchoolSettings;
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

type InlineToken =
  | { type: 'br' }
  | { type: 'bold-italic'; text: string }
  | { type: 'bold'; text: string }
  | { type: 'code'; text: string }
  | { type: 'italic'; text: string }
  | { type: 'text'; text: string };

interface NestedListEntry {
  text: string;
  children: string[];
}

function tokenizeInlineMarkdown(text: string): InlineToken[] {
  const normalized = normalizeCheckboxes(text);
  const segments = normalized.split(/(<br\s*\/?>)/gi);
  const tokens: InlineToken[] = [];

  segments.forEach((segment) => {
    if (!segment) return;
    if (/^<br\s*\/?>$/i.test(segment)) {
      tokens.push({ type: 'br' });
      return;
    }
    const parts = segment.split(
      /(\*\*\*[^*]+\*\*\*|\*\*[^*]+\*\*|`[^`]+`|\*(?!\s)[^*]+?(?<!\s)\*)/g
    );
    parts.forEach((part) => {
      if (!part) return;
      if (part.startsWith('***') && part.endsWith('***') && part.length > 6) {
        tokens.push({ type: 'bold-italic', text: part.slice(3, -3) });
      } else if (part.startsWith('**') && part.endsWith('**') && part.length > 4) {
        tokens.push({ type: 'bold', text: part.slice(2, -2) });
      } else if (part.startsWith('`') && part.endsWith('`') && part.length > 2) {
        tokens.push({ type: 'code', text: part.slice(1, -1) });
      } else if (part.startsWith('*') && part.endsWith('*') && part.length > 2) {
        tokens.push({ type: 'italic', text: part.slice(1, -1) });
      } else {
        tokens.push({ type: 'text', text: part });
      }
    });
  });

  return tokens;
}

function groupNestedListItems(items: ListItemEntry[]): NestedListEntry[] {
  const grouped: NestedListEntry[] = [];
  items.forEach((item) => {
    if (item.indented && grouped.length > 0) {
      grouped[grouped.length - 1].children.push(item.text);
    } else {
      grouped.push({ text: item.text, children: [] });
    }
  });
  return grouped;
}

function renderInlineFormatted(text: string): React.ReactNode {
  const tokens = tokenizeInlineMarkdown(text);
  return tokens.map((token, idx) => {
    if (token.type === 'br') {
      return <br key={idx} />;
    }
    if (token.type === 'bold-italic') {
      return (
        <strong key={idx} className="font-semibold italic text-slate-900">
          {token.text}
        </strong>
      );
    }
    if (token.type === 'bold') {
      return (
        <strong key={idx} className="font-semibold text-slate-900">
          {token.text}
        </strong>
      );
    }
    if (token.type === 'code') {
      return (
        <code
          key={idx}
          className="rounded bg-slate-100 px-1 py-0.5 font-mono text-[11px] text-blue-900"
        >
          {token.text}
        </code>
      );
    }
    if (token.type === 'italic') {
      return (
        <em key={idx} className="italic">
          {token.text}
        </em>
      );
    }
    return <React.Fragment key={idx}>{token.text}</React.Fragment>;
  });
}

function inlineMarkdownToWordHtml(text: string): string {
  const tokens = tokenizeInlineMarkdown(text);
  return tokens
    .map((token) => {
      if (token.type === 'br') return '<br />';
      if (token.type === 'bold-italic') {
        return `<strong style="font-weight:bold;color:#0f172a;"><em style="font-style:italic;">${formatWordCheckboxes(escapeWordHtml(token.text))}</em></strong>`;
      }
      if (token.type === 'bold') {
        return `<strong style="font-weight:bold;color:#0f172a;">${formatWordCheckboxes(escapeWordHtml(token.text))}</strong>`;
      }
      if (token.type === 'code') {
        return `<code style="font-family:Consolas,'Courier New',monospace;font-size:8.5pt;background-color:#f1f5f9;color:#1e3a8a;padding:1pt 3pt;">${escapeWordHtml(token.text)}</code>`;
      }
      if (token.type === 'italic') {
        return `<em style="font-style:italic;">${formatWordCheckboxes(escapeWordHtml(token.text))}</em>`;
      }
      return formatWordCheckboxes(escapeWordHtml(token.text));
    })
    .join('');
}

function buildWordListHtml(tag: 'ul' | 'ol', items: ListItemEntry[]): string {
  const grouped = groupNestedListItems(items);
  const outerListStyle =
    tag === 'ul'
      ? 'margin:3pt 0 7pt 18pt;padding:0;list-style-type:disc;'
      : 'margin:3pt 0 7pt 18pt;padding:0;list-style-type:decimal;';
  const itemsHtml = grouped
    .map((entry) => {
      const subHtml =
        entry.children.length > 0
          ? `<ul style="margin:2pt 0 2pt 16pt;padding:0;list-style-type:circle;">${entry.children
              .map(
                (child) =>
                  `<li style="margin:1.5pt 0;font-size:9.75pt;line-height:1.46;color:#1e293b;">${inlineMarkdownToWordHtml(child)}</li>`
              )
              .join('')}</ul>`
          : '';
      return `<li style="margin:1.5pt 0;font-size:9.75pt;line-height:1.46;color:#1e293b;">${inlineMarkdownToWordHtml(entry.text)}${subHtml}</li>`;
    })
    .join('');
  return `<${tag} style="${outerListStyle}">${itemsHtml}</${tag}>`;
}

function buildWordDocHtml(params: {
  markdown: string;
  formData: ModulFormData;
  logoAsset: WordImageAsset | null;
  ttdAsset: WordImageAsset | null;
  settings?: SchoolSettings;
  measuredTableRatios: number[][];
}): string {
  const { markdown, formData, logoAsset, ttdAsset, settings, measuredTableRatios } = params;
  const blocks = parseMarkdownBlocks(markdown);
  const marginMm = { top: 14, right: 15, bottom: 14, left: 15 };
  const totalWidthPt = getWordPrintableWidthPt({
    paperSize: 'A4',
    orientation: 'portrait',
    marginLeftMm: marginMm.left,
    marginRightMm: marginMm.right,
  });

  let tableCursor = 0;

  const bodyHtml = blocks
    .map((b) => {
      if (b.type === 'h1') {
        return `<h1 style="font-size:13.5pt;font-weight:bold;color:#0f172a;border-bottom:1pt solid #e2e8f0;padding:4pt 0 4pt 0;margin:10pt 0 6pt 0;page-break-after:avoid;line-height:1.3;">${inlineMarkdownToWordHtml(b.text)}</h1>`;
      }
      if (b.type === 'h2') {
        return `<h2 style="font-size:12pt;font-weight:bold;color:#1e3a8a;border-bottom:1pt solid #dbeafe;padding:5pt 0 3pt 0;margin:11pt 0 5pt 0;page-break-after:avoid;line-height:1.32;">${inlineMarkdownToWordHtml(b.text)}</h2>`;
      }
      if (b.type === 'h3') {
        return `<h3 style="font-size:10.5pt;font-weight:bold;color:#0f172a;margin:8pt 0 3pt 0;page-break-after:avoid;line-height:1.35;">${inlineMarkdownToWordHtml(b.text)}</h3>`;
      }
      if (b.type === 'h4') {
        return `<h4 style="font-size:9.75pt;font-weight:bold;color:#1e293b;margin:6pt 0 2.5pt 0;page-break-after:avoid;line-height:1.38;">${inlineMarkdownToWordHtml(b.text)}</h4>`;
      }
      if (b.type === 'h5' || b.type === 'h6') {
        return `<h5 style="font-size:9pt;font-weight:bold;color:#334155;margin:5pt 0 2pt 0;page-break-after:avoid;line-height:1.38;">${inlineMarkdownToWordHtml(b.text)}</h5>`;
      }
      if (b.type === 'hr') {
        return '<table border="0" cellspacing="0" cellpadding="0" width="100%" style="width:100%;border-collapse:collapse;margin:8pt 0;"><tr><td style="border-top:0.75pt solid #e2e8f0;font-size:1pt;line-height:1pt;height:1pt;">&nbsp;</td></tr></table>';
      }
      if (b.type === 'blockquote') {
        // Use a 1-cell table because Microsoft Word preserves border-left & background reliably on tables
        const inner = b.lines
          .map(
            (l, lIdx) =>
              `<p style="margin:${lIdx === b.lines.length - 1 ? '0' : '0 0 2.5pt 0'};font-size:9pt;color:#1e293b;line-height:1.45;">${inlineMarkdownToWordHtml(l)}</p>`
          )
          .join('');
        return `<table border="0" cellspacing="0" cellpadding="0" width="100%" style="width:100%;border-collapse:collapse;margin:6pt 0 8pt 0;mso-table-lspace:0pt;mso-table-rspace:0pt;"><tr><td style="border-left:3pt solid #2563eb;border-top:0.5pt solid #dbeafe;border-right:0.5pt solid #dbeafe;border-bottom:0.5pt solid #dbeafe;background-color:#eff6ff;padding:6pt 9pt;">${inner}</td></tr></table>`;
      }
      if (b.type === 'ul') {
        return buildWordListHtml('ul', b.items);
      }
      if (b.type === 'ol') {
        return buildWordListHtml('ol', b.items);
      }
      if (b.type === 'table') {
        const measuredRatios = measuredTableRatios[tableCursor++];
        const isTwoCol = b.headers.length === 2;
        const colSizes = computeWordTableColumnSizes(
          b.headers,
          b.rows,
          totalWidthPt,
          measuredRatios
        );
        const colGroup = buildWordColGroupHtml(colSizes);
        const thead = `<thead style="display:table-header-group;"><tr style="mso-yfti-irow:0;mso-yfti-firstrow:yes;page-break-inside:avoid;">${b.headers
          .map((h, idx) => {
            const col = colSizes[idx];
            return `<th width="${col.percent}%" valign="top" style="width:${col.pt}pt;border:0.75pt solid #cbd5e1;mso-border-alt:solid #cbd5e1 .75pt;background-color:#eff6ff;color:#0f294a;font-weight:bold;font-size:9pt;padding:4.5pt 6.5pt;mso-padding-alt:4.5pt 6.5pt 4.5pt 6.5pt;text-align:left;vertical-align:top;line-height:1.4;word-wrap:break-word;overflow-wrap:break-word;">${inlineMarkdownToWordHtml(h)}</th>`;
          })
          .join('')}</tr></thead>`;
        const tbody = `<tbody>${b.rows
          .map((row, rIdx) => {
            const isEven = rIdx % 2 === 1;
            return `<tr style="mso-yfti-irow:${rIdx + 1};${
              rIdx === b.rows.length - 1 ? 'mso-yfti-lastrow:yes;' : ''
            }page-break-inside:avoid;break-inside:avoid;">${b.headers
              .map((_, cIdx) => {
                const col = colSizes[cIdx];
                const isIdentityLabel = isTwoCol && cIdx === 0;
                const cellBg = isIdentityLabel
                  ? '#f8fafc'
                  : isEven
                  ? '#f8fafc'
                  : '#ffffff';
                const cellColor = isIdentityLabel ? '#0f172a' : '#1e293b';
                const cellWeight = isIdentityLabel ? 'font-weight:bold;' : '';
                return `<td width="${col.percent}%" valign="top" style="width:${col.pt}pt;border:0.75pt solid #cbd5e1;mso-border-alt:solid #cbd5e1 .75pt;background-color:${cellBg};color:${cellColor};${cellWeight}font-size:9pt;padding:4.5pt 6.5pt;mso-padding-alt:4.5pt 6.5pt 4.5pt 6.5pt;vertical-align:top;line-height:1.45;word-wrap:break-word;overflow-wrap:break-word;">${inlineMarkdownToWordHtml(row[cIdx] || '')}</td>`;
              })
              .join('')}</tr>`;
          })
          .join('')}</tbody>`;
        return `<table border="1" cellspacing="0" cellpadding="0" width="100%" style="width:100%;max-width:${totalWidthPt.toFixed(1)}pt;border-collapse:collapse;table-layout:fixed;margin:6pt 0 9pt 0;font-size:9pt;mso-table-lspace:0pt;mso-table-rspace:0pt;">${colGroup}${thead}${tbody}</table>`;
      }
      return `<p style="margin:0 0 6pt 0;font-size:9.75pt;color:#1e293b;line-height:1.48;">${inlineMarkdownToWordHtml(b.text)}</p>`;
    })
    .join('\n');

  const kepalaSekolah = formData.namaKepalaSekolah.trim() || '.........................................';
  const nipKepala = formData.nipKepalaSekolah.trim() || '.........................................';
  const namaPenyusun = formData.namaPenyusun.trim() || '.........................................';
  const nipPenyusun = formData.nipPenyusun.trim() || '.........................................';

  // Kop logo sized identically to preview (h-14 w-14 object-contain ≈ 42pt / 56px)
  const logoMaxPx = 56;
  const logoBox = logoAsset
    ? fitImageDimensions(logoAsset.naturalWidth, logoAsset.naturalHeight, logoMaxPx, logoMaxPx)
    : null;

  const kopLogoWidthPt = 50;
  const kopFaseWidthPt = 135;
  const kopTitleWidthPt = Math.max(200, totalWidthPt - (logoAsset ? kopLogoWidthPt : 0) - kopFaseWidthPt);
  const kopRightAreaPt = Number((logoAsset ? kopTitleWidthPt + kopFaseWidthPt : totalWidthPt).toFixed(1));
  const ptToPx = (pt: number) => Math.max(1, Math.round((pt * 96) / 72));

  const headerHtml = `
    <table border="0" cellspacing="0" cellpadding="0" width="100%" style="width:100%;max-width:${totalWidthPt.toFixed(1)}pt;border-collapse:collapse;table-layout:fixed;border-bottom:1.5pt solid #0f172a;margin:0 0 12pt 0;mso-table-lspace:0pt;mso-table-rspace:0pt;">
      <colgroup>
        ${logoAsset && logoBox ? `<col width="${ptToPx(kopLogoWidthPt)}" style="width:${kopLogoWidthPt}pt;" />` : ''}
        <col width="${ptToPx(kopRightAreaPt)}" style="width:${kopRightAreaPt}pt;" />
      </colgroup>
      <tr>
        ${
          logoAsset && logoBox
            ? `<td width="${ptToPx(kopLogoWidthPt)}" valign="middle" style="width:${kopLogoWidthPt}pt;vertical-align:middle;padding:0 10pt 9pt 0;border-bottom:1.5pt solid #0f172a;">
                <img src="${logoAsset.dataUrl}" width="${logoBox.width}" height="${logoBox.height}" alt="Logo Sekolah" style="width:${(logoBox.width * 0.75).toFixed(1)}pt;height:${(logoBox.height * 0.75).toFixed(1)}pt;display:block;" />
              </td>`
            : ''
        }
        <td width="${ptToPx(kopRightAreaPt)}" valign="middle" style="width:${kopRightAreaPt}pt;vertical-align:middle;padding:0 0 9pt 0;border-bottom:1.5pt solid #0f172a;">
          <table border="0" cellspacing="0" cellpadding="0" width="100%" style="width:100%;border-collapse:collapse;table-layout:fixed;">
            <colgroup>
              <col width="${ptToPx(Math.max(120, kopRightAreaPt - kopFaseWidthPt))}" style="width:${Math.max(120, kopRightAreaPt - kopFaseWidthPt).toFixed(1)}pt;" />
              <col width="${ptToPx(kopFaseWidthPt)}" style="width:${kopFaseWidthPt}pt;" />
            </colgroup>
            <tr>
              <td valign="bottom" style="vertical-align:bottom;padding:0 6pt 0 0;">
                <p style="margin:0;font-size:13pt;font-weight:bold;color:#0f172a;text-transform:uppercase;line-height:1.2;">Modul Ajar Kurikulum Merdeka</p>
              </td>
              <td width="${ptToPx(kopFaseWidthPt)}" align="right" valign="bottom" style="width:${kopFaseWidthPt}pt;text-align:right;vertical-align:bottom;padding:0;">
                <p style="margin:0;font-size:9pt;font-weight:bold;color:#1e40af;white-space:nowrap;line-height:1.2;">${escapeWordHtml(formData.faseKelas)} &middot; Semester ${escapeWordHtml(formData.semester)}</p>
              </td>
            </tr>
            <tr>
              <td colspan="2" style="padding:2.5pt 0 0 0;">
                <p style="margin:0;font-size:9pt;color:#475569;line-height:1.35;">${escapeWordHtml(formData.namaSekolah || 'Sekolah Dasar')} &middot; ${escapeWordHtml(formData.mataPelajaran || 'Mata Pelajaran')} &middot; Tahun Ajaran ${escapeWordHtml(formData.tahunPenyusunan || '2026/2027')}</p>
              </td>
            </tr>
          </table>
        </td>
      </tr>
    </table>`;

  // Principal stamped signature sized proportionally from Pengaturan Sekolah
  const scaleRaw = Number(settings?.ttdKepsekScale ?? 1);
  const sigScale = Number.isFinite(scaleRaw) ? Math.min(1.6, Math.max(0.6, scaleRaw)) : 1;
  const offsetXRaw = Number(settings?.ttdKepsekOffsetX ?? 0);
  const sigOffsetXPt = Number.isFinite(offsetXRaw)
    ? Math.max(0, Math.min(45, offsetXRaw * 0.75))
    : 0;
  const offsetYRaw = Number(settings?.ttdKepsekOffsetY ?? 0);
  const sigOffsetYPt = Number.isFinite(offsetYRaw)
    ? Math.max(-10, Math.min(14, offsetYRaw * 0.75))
    : 0;

  const sigBox = ttdAsset
    ? fitImageDimensions(
        ttdAsset.naturalWidth,
        ttdAsset.naturalHeight,
        Math.min(220, Math.round(145 * sigScale)),
        Math.min(82, Math.round(52 * sigScale))
      )
    : null;
  const sigSlotHeightPt = sigBox
    ? Math.max(38, Math.round(sigBox.height * 0.75) + 4)
    : 38;
  const sigPadTopPt = Math.max(2, Math.round(2 + sigOffsetYPt));
  const halfColPt = Number((totalWidthPt / 2).toFixed(1));

  const signatureHtml = `
    <table border="0" cellspacing="0" cellpadding="0" width="100%" style="width:100%;max-width:${totalWidthPt.toFixed(1)}pt;border-collapse:collapse;table-layout:fixed;margin-top:20pt;border-top:0.75pt solid #cbd5e1;font-size:9pt;page-break-inside:avoid;break-inside:avoid;mso-table-lspace:0pt;mso-table-rspace:0pt;">
      <colgroup>
        <col width="${ptToPx(halfColPt)}" style="width:${halfColPt}pt;" />
        <col width="${ptToPx(halfColPt)}" style="width:${halfColPt}pt;" />
      </colgroup>
      <tr>
        <td width="50%" valign="top" style="width:${halfColPt}pt;vertical-align:top;padding:12pt 16pt 4pt 0;border-top:0.75pt solid #cbd5e1;">
          <p style="margin:0;font-size:9pt;color:#334155;line-height:1.38;">Mengetahui,</p>
          <p style="margin:0;font-size:9pt;font-weight:bold;color:#0f172a;line-height:1.38;">Kepala Sekolah</p>
          <div style="height:${sigSlotHeightPt}pt;padding-top:${sigPadTopPt}pt;padding-left:${sigOffsetXPt.toFixed(1)}pt;padding-bottom:2pt;">
            ${
              ttdAsset && sigBox
                ? `<img src="${ttdAsset.dataUrl}" width="${sigBox.width}" height="${sigBox.height}" alt="TTD Kepala Sekolah" style="width:${(sigBox.width * 0.75).toFixed(1)}pt;height:${(sigBox.height * 0.75).toFixed(1)}pt;display:block;" />`
                : '&nbsp;'
            }
          </div>
          <p style="margin:0;font-size:9pt;font-weight:bold;text-decoration:underline;color:#0f172a;line-height:1.38;">${escapeWordHtml(kepalaSekolah)}</p>
          <p style="margin:1pt 0 0 0;font-family:Consolas,'Courier New',monospace;font-size:8.25pt;color:#334155;line-height:1.35;">NIP. ${escapeWordHtml(nipKepala)}</p>
        </td>
        <td width="50%" valign="top" style="width:${halfColPt}pt;vertical-align:top;padding:12pt 0 4pt 16pt;border-top:0.75pt solid #cbd5e1;">
          <p style="margin:0;font-size:9pt;color:#334155;line-height:1.38;">Tanggal, .........................................</p>
          <p style="margin:0;font-size:9pt;font-weight:bold;color:#0f172a;line-height:1.38;">Guru Kelas / Penyusun,</p>
          <div style="height:${sigSlotHeightPt}pt;padding-top:${sigPadTopPt}pt;padding-bottom:2pt;">&nbsp;</div>
          <p style="margin:0;font-size:9pt;font-weight:bold;text-decoration:underline;color:#0f172a;line-height:1.38;">${escapeWordHtml(namaPenyusun)}</p>
          <p style="margin:1pt 0 0 0;font-family:Consolas,'Courier New',monospace;font-size:8.25pt;color:#334155;line-height:1.35;">NIP. ${escapeWordHtml(nipPenyusun)}</p>
        </td>
      </tr>
    </table>`;

  return buildWordDocumentShell({
    title: `Modul Ajar - ${formData.topikMateri || 'Kurikulum Merdeka'}`,
    bodyHtml: `${headerHtml}\n${bodyHtml}\n${signatureHtml}`,
    paperSize: 'A4',
    orientation: 'portrait',
    marginMm,
    fontFamily: "'Segoe UI', Calibri, Arial, sans-serif",
    baseFontSizePt: 9.75,
  });
}

export const ModulPreviewPanel: React.FC<ModulPreviewPanelProps> = ({
  markdown,
  onMarkdownChange,
  isGenerating,
  errorMessage,
  formData,
  settings,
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
  const docArticleRef = useRef<HTMLElement>(null);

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
      const measuredTableRatios =
        activeViewTab === 'preview'
          ? measureRenderedTableColumnRatios(docArticleRef.current, 'table.print-table')
          : [];
      const [logoAsset, ttdAsset] = await Promise.all([
        normalizeImageForWord(getSchoolLogoSrc(settings)),
        normalizeImageForWord(settings?.ttdKepsek),
      ]);
      const docHtml = buildWordDocHtml({
        markdown,
        formData,
        logoAsset,
        ttdAsset,
        settings,
        measuredTableRatios,
      });
      const safeTopic = (formData.topikMateri || 'Modul_Ajar_SD')
        .trim()
        .replace(/[^\w\s-]/g, '')
        .replace(/\s+/g, '_')
        .slice(0, 60);
      downloadWordDocHtml(docHtml, `Modul_Ajar_${safeTopic || 'SD'}.doc`);
      showToast('Dokumen Modul Ajar (.doc) berhasil diunduh sesuai desain di aplikasi.', 'success');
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
                src={getSchoolLogoSrc(settings)}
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
          <article ref={docArticleRef} className="print-card modulku-doc space-y-4 text-slate-800">
            {/* Kop Dokumen Resmi dengan Logo Sekolah (tanpa Nama/NIP Kepala Sekolah) */}
            <div className="flex items-center gap-3.5 border-b-2 border-slate-900 pb-3.5 mb-4">
              <img
                src={getSchoolLogoSrc(settings)}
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
                  {formData.namaSekolah || 'Sekolah Dasar'} · {formData.mataPelajaran || 'Mata Pelajaran'} · Tahun Ajaran {formData.tahunPenyusunan || '2026/2027'}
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
                  const grouped = groupNestedListItems(block.items);
                  return (
                    <ul key={idx} className="list-disc pl-5 space-y-1">
                      {grouped.map((entry, entryIdx) => (
                        <li key={entryIdx}>
                          {renderInlineFormatted(entry.text)}
                          {entry.children.length > 0 && (
                            <ul className="list-[circle] pl-5 mt-1 space-y-0.5">
                              {entry.children.map((child, cIdx) => (
                                <li key={cIdx}>{renderInlineFormatted(child)}</li>
                              ))}
                            </ul>
                          )}
                        </li>
                      ))}
                    </ul>
                  );
                }
                if (block.type === 'ol') {
                  const grouped = groupNestedListItems(block.items);
                  return (
                    <ol key={idx} className="list-decimal pl-5 space-y-1">
                      {grouped.map((entry, entryIdx) => (
                        <li key={entryIdx}>
                          {renderInlineFormatted(entry.text)}
                          {entry.children.length > 0 && (
                            <ul className="list-[circle] pl-5 mt-1 space-y-0.5">
                              {entry.children.map((child, cIdx) => (
                                <li key={cIdx}>{renderInlineFormatted(child)}</li>
                              ))}
                            </ul>
                          )}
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
                  <div>
                    <p className="text-slate-700">Mengetahui,</p>
                    <p className="font-semibold text-slate-900">Kepala Sekolah</p>
                    <PrincipalSignatureImage settings={settings} align="left" />
                    <p className="font-bold underline underline-offset-2 text-slate-900">
                      {kepalaSekolahDisplay}
                    </p>
                    <p className="font-mono text-[11px] text-slate-700">
                      NIP. {nipKepalaDisplay}
                    </p>
                  </div>

                  <div>
                    <p className="text-slate-700">
                      Tanggal, .........................................
                    </p>
                    <p className="font-semibold text-slate-900">Guru Kelas / Penyusun,</p>
                    <div className="h-10" aria-hidden="true" />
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
