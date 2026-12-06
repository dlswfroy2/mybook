'use client';

import React, { useState, useEffect, useMemo, useRef } from 'react';
import { useRouter } from 'next/navigation';
import {
  Sparkles,
  CheckCircle2,
  FileUp,
  FolderOpen,
  BookOpen,
  ClipboardList,
  Loader2,
  Printer,
  Save,
  Copy,
  ArrowLeft,
  FileText,
  Search,
  CheckSquare,
  Columns,
  Type,
  SlidersHorizontal,
} from 'lucide-react';
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogFooter } from '@/components/ui/dialog';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Textarea } from '@/components/ui/textarea';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import { Badge } from '@/components/ui/badge';
import { useToast } from '@/hooks/use-toast';
import { BankQuestion } from '@/lib/question-bank-storage';
import { CHAPTERS_DATA } from '@/lib/subject-chapters';
import { formatMathToHtml, repairCorruptedLatex, isMarkdownTableLine, renderMarkdownTableBlock } from '@/lib/math-formatter';
import { toBengaliNumber, cn } from '@/lib/utils';
import {
  solveAnswerSheetQuestions,
  solveAnswerSheetFromImages,
  solveAnswerSheetByChapter,
  extractQuestionsForAnswerSheetFromImages,
  extractQuestionsForAnswerSheetFromText,
  AnswerSheetQuestionItem,
  SolvedQaItem,
} from '@/ai/flows/solve-answer-sheet-flow';
import {
  collection,
  query,
  where,
  getDocs,
  addDoc,
  serverTimestamp,
  type Firestore,
} from 'firebase/firestore';

type InputSourceMode = 'selected' | 'chapter' | 'saved' | 'upload' | 'paste';
type McqAnswerStyle = 'with_explanation' | 'key_only';

interface SavedProjectFile {
  id: string;
  source: 'questions' | 'lecture-sheets' | 'pdf-sheets';
  title: string;
  classId: string;
  subject: string;
  chapter: string;
  questionCount?: number;
  pdfUrl?: string;
  fileName?: string;
  subType?: string;
  rawDoc: any;
}

interface AnswerSheetMeta {
  institution: string;
  classId: string;
  classLabel: string;
  subject: string;
  chapter: string;
  questionType: string;
}

export interface AnswerSheetAiDialogProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  selectedClass: string;
  selectedSubject: string;
  selectedChapter: string;
  selectedQuestions: BankQuestion[];
  chapterFilteredQuestions: BankQuestion[];
  institutionName?: string;
  db: Firestore | null;
  userId?: string;
}

const CLASSES_LIST = [
  { id: '6', label: '৬ষ্ঠ শ্রেণি' },
  { id: '7', label: '৭ম শ্রেণি' },
  { id: '8', label: '৮ম শ্রেণি' },
  { id: '9', label: '৯ম শ্রেণি' },
  { id: '10', label: '১০ম শ্রেণি' },
];

const CLASS_LABEL_MAP: Record<string, string> = {
  '6': '৬ষ্ঠ শ্রেণি',
  '7': '৭ম শ্রেণি',
  '8': '৮ম শ্রেণি',
  '9': '৯ম শ্রেণি',
  '10': '১০ম শ্রেণি',
};

const PRINT_FONT_OPTIONS: Array<{ id: string; label: string; css: string }> = [
  { id: 'kalpurush', label: 'কালপুরুষ (Kalpurush - ডিফল্ট)', css: "'Kalpurush', 'Noto Sans Bengali', sans-serif" },
  { id: 'solaiman', label: 'সোলাইমান লিপি (SolaimanLipi)', css: "'SolaimanLipi', 'Noto Sans Bengali', sans-serif" },
  { id: 'nikosh', label: 'নিকোশ (Nikosh)', css: "'Nikosh', 'Noto Sans Bengali', sans-serif" },
  { id: 'noto', label: 'নোটো স্যান্স বাংলা (Noto Sans Bengali)', css: "'Noto Sans Bengali', 'Inter', sans-serif" },
];

const PRINT_SIZE_OPTIONS = ['9', '10', '10.5', '11', '12', '13', '14'];

function canonicalizeText(s?: string): string {
  if (!s) return '';
  return s
    .normalize('NFC')
    .trim()
    .toLowerCase()
    .replace(/অধ্যায়/g, 'অধ্যায়')
    .replace(/^.*?(?:অধ্যায়|chapter|unit|lesson)\s*[০-৯\d]*\s*[:.\-–]?\s*/i, '')
    .replace(/[:.\-–\s]+/g, ' ')
    .trim();
}

function escapeHtml(text: string): string {
  return text
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;');
}

function stripHtmlToReadableText(html: string): string {
  if (!html) return '';
  if (typeof window === 'undefined') {
    return html.replace(/<[^>]+>/g, ' ').replace(/\s+/g, ' ').trim();
  }
  const tmp = document.createElement('div');
  tmp.innerHTML = html
    .replace(/<\/(p|div|li|h[1-6]|tr)>/gi, '\n')
    .replace(/<br\s*\/?>/gi, '\n');
  return (tmp.textContent || tmp.innerText || '').replace(/\n{3,}/g, '\n\n').trim();
}

function splitPastedTextIntoItems(rawText: string): AnswerSheetQuestionItem[] {
  const cleaned = repairCorruptedLatex(rawText).trim();
  if (!cleaned) return [];

  // Handle structured HTML wrappers if raw HTML was passed
  if (typeof window !== 'undefined' && /class=["'][^"']*(?:cq-item|mcq-item|short-item|question-block)/i.test(cleaned)) {
    const tmp = document.createElement('div');
    tmp.innerHTML = cleaned;
    const nodes = Array.from(tmp.querySelectorAll('.cq-item, .mcq-item, .short-item, .question-block'));
    if (nodes.length > 0) {
      const domItems: AnswerSheetQuestionItem[] = [];
      nodes.forEach((node, idx) => {
        const text = stripHtmlToReadableText(node.innerHTML);
        if (!text) return;
        const img = node.querySelector('img')?.getAttribute('src') || undefined;
        const t: 'creative' | 'mcq' | 'short' | 'other' = node.classList.contains('cq-item')
          ? 'creative'
          : node.classList.contains('mcq-item')
          ? 'mcq'
          : node.classList.contains('short-item')
          ? 'short'
          : /\(ক\).*\(খ\)/.test(text)
          ? 'mcq'
          : /\n\s*ক[.)]/.test(text)
          ? 'creative'
          : 'other';
        domItems.push({ index: idx + 1, type: t, text, imageUrl: img });
      });
      if (domItems.length > 0) return domItems;
    }
  }

  const plain = /<[a-z][\s\S]*>/i.test(cleaned) ? stripHtmlToReadableText(cleaned) : cleaned;
  const chunks = plain
    .split(/\n(?=(?:(?:প্রশ্ন\s*[-–]?\s*|সৃজনশীল\s*প্রশ্ন\s*|সংক্ষিপ্ত\s*প্রশ্ন\s*|বহুনির্বাচনী\s*প্রশ্ন\s*|Q\.?\s*)?[০-৯0-9]{1,3}\s*[।.):\-]|(?:প্রশ্ন|সৃজনশীল\s*প্রশ্ন)\s*[০-৯0-9]{1,3}\b))/i)
    .map(c => c.trim())
    .filter(c => c.length > 4);

  if (chunks.length > 1) {
    return chunks.map((chunk, idx) => ({
      index: idx + 1,
      type: /\(ক\).*\(খ\)/.test(chunk) ? 'mcq' : /\n\s*ক[.)]/.test(chunk) ? 'creative' : 'other',
      text: chunk,
    }));
  }

  return [{ index: 1, type: 'other', text: plain }];
}

function formatRichLinesToHtml(raw: string): string {
  if (!raw) return '';
  const repaired = repairCorruptedLatex(raw.trim());
  const lines = repaired.split(/\r?\n/);
  const rendered: string[] = [];

  for (let i = 0; i < lines.length; i++) {
    if (isMarkdownTableLine(lines[i])) {
      const tableBlock: string[] = [lines[i]];
      let j = i + 1;
      while (j < lines.length && isMarkdownTableLine(lines[j])) {
        tableBlock.push(lines[j]);
        j++;
      }
      if (tableBlock.length >= 2) {
        rendered.push(renderMarkdownTableBlock(tableBlock));
        i = j - 1;
        continue;
      }
    }

    const t = lines[i].trim();
    if (!t) {
      rendered.push('<div style="height: 3px;"></div>');
      continue;
    }
    rendered.push(`<p style="margin: 0 0 3px 0; line-height: 1.55;">${formatMathToHtml(t)}</p>`);
  }

  return rendered.join('\n');
}

function formatAnswerLinesAsBorderedStrips(raw: string, headerLabel = 'উত্তর বা সমাধানঃ'): string {
  const repaired = repairCorruptedLatex((raw || '').trim());
  const lines = repaired.split(/\r?\n/);
  const blocksHtml: string[] = [];

  for (let i = 0; i < lines.length; i++) {
    if (isMarkdownTableLine(lines[i])) {
      const tableBlock: string[] = [lines[i]];
      let j = i + 1;
      while (j < lines.length && isMarkdownTableLine(lines[j])) {
        tableBlock.push(lines[j]);
        j++;
      }
      if (tableBlock.length >= 2) {
        blocksHtml.push(renderMarkdownTableBlock(tableBlock));
        i = j - 1;
        continue;
      }
    }

    const t = lines[i].trim();
    if (!t) continue;
    blocksHtml.push(formatMathToHtml(t));
  }

  if (blocksHtml.length === 0) {
    blocksHtml.push('<span style="color:#475569;">(সমাধান সংযুক্ত করা হয়নি)</span>');
  }

  const headerStrip = `<div class="answer-a-header" style="border-left: 1px solid #000; border-right: 1px solid #000; padding: 5px 8px 2px 8px; font-weight: bold; text-decoration: underline; break-after: avoid; page-break-after: avoid; color: #000;">${escapeHtml(headerLabel)}</div>`;

  const lineStrips = blocksHtml.map((innerHtml, idx) => {
    const isLast = idx === blocksHtml.length - 1;
    const bottomStyle = isLast
      ? 'border-bottom: 1px solid #000; padding-bottom: 6px; margin-bottom: 8px;'
      : '';
    return `<div class="answer-a-line" style="border-left: 1px solid #000; border-right: 1px solid #000; padding: 1.5px 8px; line-height: 1.5; color: #000; break-inside: avoid; page-break-inside: avoid; ${bottomStyle}">${innerHtml}</div>`;
  });

  return `${headerStrip}\n${lineStrips.join('\n')}`;
}

function buildBoxedAnswerSheetHeaderHtml(meta: AnswerSheetMeta, includeInstitutionTitle = true): string {
  const instHtml = includeInstitutionTitle
    ? `<div style="text-align: center; font-weight: bold; font-size: 1.35em; line-height: 1.25; color: #000;">${escapeHtml(meta.institution || 'টপ গ্রেড টিউটোরিয়ালস')}</div>`
    : '';
  return `<div class="answer-sheet-header" style="margin-bottom: 8px; column-span: all; -webkit-column-span: all;">
  ${instHtml}
  <div style="text-align: center; font-weight: bold; text-decoration: underline; font-size: 1.08em; margin: 2px 0 6px 0; color: #000;">উত্তরপত্র</div>
  <table class="answer-meta-table" style="width: 100%; border-collapse: collapse; table-layout: auto; font-size: 0.9em; color: #000; column-span: all; -webkit-column-span: all;">
    <tbody>
      <tr>
        <td style="border: 1px solid #000; padding: 3px 5px; font-weight: bold;">বিষয়</td>
        <td style="border: 1px solid #000; padding: 3px 5px;">${escapeHtml(meta.subject || '-')}</td>
        <td style="border: 1px solid #000; padding: 3px 5px; font-weight: bold;">অধ্যায়</td>
        <td style="border: 1px solid #000; padding: 3px 5px;">${escapeHtml(meta.chapter || 'সকল অধ্যায়')}</td>
        <td style="border: 1px solid #000; padding: 3px 5px; font-weight: bold;">শ্রেণি</td>
        <td style="border: 1px solid #000; padding: 3px 5px;">${escapeHtml(meta.classLabel || '-')}</td>
        <td style="border: 1px solid #000; padding: 3px 5px; font-weight: bold;">প্রশ্নের ধরন</td>
        <td style="border: 1px solid #000; padding: 3px 5px;">${escapeHtml(meta.questionType || 'সৃজনশীল ও সংক্ষিপ্ত')}</td>
      </tr>
    </tbody>
  </table>
</div>`;
}

function isSupportedRasterUri(url?: string): boolean {
  if (!url) return false;
  const lower = url.trim().toLowerCase();
  return (
    lower.startsWith('data:image/jpeg;base64,') ||
    lower.startsWith('data:image/jpg;base64,') ||
    lower.startsWith('data:image/png;base64,') ||
    lower.startsWith('data:image/webp;base64,') ||
    ((lower.startsWith('https://') || lower.startsWith('http://')) && !lower.endsWith('.svg'))
  );
}

async function prepareImageForAi(url?: string): Promise<string | undefined> {
  if (!url) return undefined;
  const trimmed = url.trim();
  if (isSupportedRasterUri(trimmed)) return trimmed;

  // Rasterize SVG data URIs to PNG so Gemini Vision can read geometry/science diagrams cleanly
  if (trimmed.toLowerCase().startsWith('data:image/svg+xml') && typeof window !== 'undefined') {
    return new Promise((resolve) => {
      const img = new Image();
      const timer = setTimeout(() => resolve(undefined), 2000);
      img.onload = () => {
        clearTimeout(timer);
        try {
          const w = Math.max(240, img.naturalWidth || img.width || 480);
          const h = Math.max(180, img.naturalHeight || img.height || 360);
          const canvas = document.createElement('canvas');
          canvas.width = w;
          canvas.height = h;
          const ctx = canvas.getContext('2d');
          if (!ctx) {
            resolve(undefined);
            return;
          }
          ctx.fillStyle = '#ffffff';
          ctx.fillRect(0, 0, w, h);
          ctx.drawImage(img, 0, 0, w, h);
          resolve(canvas.toDataURL('image/png'));
        } catch {
          resolve(undefined);
        }
      };
      img.onerror = () => {
        clearTimeout(timer);
        resolve(undefined);
      };
      img.src = trimmed;
    });
  }

  return undefined;
}

function buildMcqGridTableHtml(mcqItems: SolvedQaItem[], cellsPerRow = 12): string {
  if (mcqItems.length === 0) return '';
  const safeCols = Math.max(1, Math.min(cellsPerRow, mcqItems.length));
  const rows: string[] = [];

  for (let i = 0; i < mcqItems.length; i += safeCols) {
    const chunk = mcqItems.slice(i, i + safeCols);
    const tds = chunk
      .map((item, cIdx) => {
        const num = toBengaliNumber(i + cIdx + 1);
        const opt = escapeHtml(item.mcqOption || '-');
        return `<td style="border: 1px solid #000; padding: 5px 6px; text-align: center; font-weight: bold; white-space: nowrap; color: #000;">${num}। ${opt}</td>`;
      })
      .join('');
    // Fill trailing empty cells only if multiple rows exist so border stays rectangular
    const emptyCount = rows.length > 0 || mcqItems.length > safeCols ? safeCols - chunk.length : 0;
    const emptyTds = Array.from({ length: emptyCount })
      .map(() => `<td style="border: 1px solid #000; padding: 5px 6px;"></td>`)
      .join('');
    rows.push(`<tr>${tds}${emptyTds}</tr>`);
  }

  return `<div class="mcq-answer-grid-section" style="margin: 8px 0 10px 0; break-inside: avoid; page-break-inside: avoid; column-span: all; -webkit-column-span: all; color: #000;">
  <div style="font-weight: bold; text-decoration: underline; margin-bottom: 5px; font-size: 1.05em;">বহুনির্বাচনীর উত্তরঃ</div>
  <table class="mcq-answer-table" style="width: 100%; border-collapse: collapse; color: #000;">
    <tbody>
      ${rows.join('\n      ')}
    </tbody>
  </table>
</div>`;
}

function buildBoxedQaItemsHtml(
  items: SolvedQaItem[],
  mcqStyle: McqAnswerStyle = 'key_only',
  mcqCellsPerRow = 12
): string {
  const mcqItems = items.filter(it => it.questionType === 'mcq' && it.mcqOption);
  const nonMcqItems = items.filter(it => !(it.questionType === 'mcq' && it.mcqOption));

  const sections: string[] = [];

  if (nonMcqItems.length > 0) {
    const qaBoxes = nonMcqItems
      .map((item, idx) => {
        const qNo = toBengaliNumber(idx + 1);
        const qHtml = item.questionText
          ? formatRichLinesToHtml(item.questionText)
          : '<span style="color:#475569;">(প্রদত্ত প্রশ্ন)</span>';
        const imgHtml =
          item.imageUrl && (item.imageUrl.startsWith('data:image') || item.imageUrl.startsWith('http'))
            ? `<div style="margin: 6px 0; text-align: center;"><img src="${item.imageUrl}" alt="প্রশ্ন চিত্র" style="max-width: 85%; max-height: 150px; object-fit: contain;" /></div>`
            : '';

        return `<div class="answer-qa-card" style="color: #000;">
  <div class="answer-q-row" style="border: 1px solid #000; padding: 5px 8px; background: transparent; break-inside: avoid; page-break-inside: avoid; color: #000;">
    <div style="font-weight: bold; margin-bottom: 2px;">প্রশ্ন-${qNo}:</div>
    <div class="qa-question-body">${qHtml}${imgHtml}</div>
  </div>
  ${formatAnswerLinesAsBorderedStrips(item.answerText, 'উত্তর বা সমাধানঃ')}
</div>`;
      })
      .join('\n');
    sections.push(qaBoxes);
  }

  if (mcqItems.length > 0) {
    sections.push(buildMcqGridTableHtml(mcqItems, mcqCellsPerRow));

    if (mcqStyle === 'with_explanation') {
      const explainBoxes = mcqItems
        .map((item, idx) => {
          const qNo = toBengaliNumber(idx + 1);
          const qHtml = item.questionText ? formatRichLinesToHtml(item.questionText) : '';
          return `<div class="answer-qa-card" style="color: #000;">
  <div class="answer-q-row" style="border: 1px solid #000; padding: 4px 8px; background: transparent; break-inside: avoid; page-break-inside: avoid; color: #000;">
    <div style="font-weight: bold; margin-bottom: 2px;">বহুনির্বাচনী প্রশ্ন-${qNo}:</div>
    <div class="qa-question-body">${qHtml}</div>
  </div>
  ${formatAnswerLinesAsBorderedStrips(item.answerText, 'ব্যাখ্যা ও উত্তরঃ')}
</div>`;
        })
        .join('\n');
      sections.push(explainBoxes);
    }
  }

  return sections.join('\n');
}

function detectQuestionTypeLabel(items: Array<{ type?: string }>): string {
  const types = new Set(items.map(i => i.type).filter(t => t && t !== 'other'));
  if (types.size === 0) return 'সৃজনশীল ও সংক্ষিপ্ত';
  if (types.size > 1) return 'মিশ্র (CQ / MCQ)';
  const only = Array.from(types)[0];
  if (only === 'creative') return 'সৃজনশীল';
  if (only === 'mcq') return 'বহুনির্বাচনী (MCQ)';
  if (only === 'short') return 'সংক্ষিপ্ত';
  return 'সৃজনশীল ও সংক্ষিপ্ত';
}

export function AnswerSheetAiDialog({
  open,
  onOpenChange,
  selectedClass,
  selectedSubject,
  selectedChapter,
  selectedQuestions,
  chapterFilteredQuestions,
  institutionName,
  db,
  userId,
}: AnswerSheetAiDialogProps) {
  const router = useRouter();
  const { toast } = useToast();
  const uploadInputRef = useRef<HTMLInputElement>(null);

  const [step, setStep] = useState<'input' | 'result'>('input');
  const [sourceMode, setSourceMode] = useState<InputSourceMode>(
    selectedQuestions.length > 0 ? 'selected' : 'chapter'
  );
  const [mcqStyle, setMcqStyle] = useState<McqAnswerStyle>('key_only');

  // Chapter / topic mode state
  const [formClassId, setFormClassId] = useState<string>(selectedClass || '10');
  const [formSubject, setFormSubject] = useState<string>(selectedSubject || 'গণিত');
  const [formChapter, setFormChapter] = useState<string>(
    selectedChapter !== 'all' ? selectedChapter : ''
  );
  const [chapterSubMode, setChapterSubMode] = useState<'bank_items' | 'textbook_ai'>('bank_items');
  const [chapterCustomFocus, setChapterCustomFocus] = useState<string>('');

  // Upload PDF/Image mode state
  const [uploadedFiles, setUploadedFiles] = useState<File[]>([]);
  const [uploadKind, setUploadKind] = useState<'none' | 'pdf' | 'images'>('none');
  const [totalPages, setTotalPages] = useState<number>(0);
  const [startPage, setStartPage] = useState<string>('1');
  const [endPage, setEndPage] = useState<string>('1');

  // Saved project files mode state (Class Dropdown -> Subject Dropdown -> Chapter Dropdown -> Files List)
  const [savedFiles, setSavedFiles] = useState<SavedProjectFile[]>([]);
  const [loadingSavedFiles, setLoadingSavedFiles] = useState<boolean>(false);
  const [savedClassFilter, setSavedClassFilter] = useState<string>('__all__');
  const [savedSubjectFilter, setSavedSubjectFilter] = useState<string>('');
  const [savedChapterFilter, setSavedChapterFilter] = useState<string>('');
  const [savedSearch, setSavedSearch] = useState<string>('');
  const [selectedSavedFile, setSelectedSavedFile] = useState<SavedProjectFile | null>(null);
  const [savedPdfTotalPages, setSavedPdfTotalPages] = useState<number>(0);
  const [savedPdfStartPage, setSavedPdfStartPage] = useState<string>('1');
  const [savedPdfEndPage, setSavedPdfEndPage] = useState<string>('3');

  // Paste text mode state
  const [pastedText, setPastedText] = useState<string>('');
  const [pasteTopic, setPasteTopic] = useState<string>('');

  // Generation & output state
  const [isSolving, setIsSolving] = useState<boolean>(false);
  const [progressPercent, setProgressPercent] = useState<number>(0);
  const [progressText, setProgressText] = useState<string>('');
  const [qaItems, setQaItems] = useState<SolvedQaItem[]>([]);
  const [solutionText, setSolutionText] = useState<string>('');
  const [resultMeta, setResultMeta] = useState<AnswerSheetMeta>({
    institution: institutionName || 'টপ গ্রেড টিউটোরিয়ালস',
    classId: selectedClass || '10',
    classLabel: CLASS_LABEL_MAP[selectedClass || '10'] || '১০ম শ্রেণি',
    subject: selectedSubject || 'গণিত',
    chapter: '',
    questionType: 'সৃজনশীল ও সংক্ষিপ্ত',
  });
  const [customSaveName, setCustomSaveName] = useState<string>('');
  const [isSavingDoc, setIsSavingDoc] = useState<boolean>(false);

  // Print Setup Popup state
  const [printSetupOpen, setPrintSetupOpen] = useState<boolean>(false);
  const [printFontId, setPrintFontId] = useState<string>('kalpurush');
  const [printFontSize, setPrintFontSize] = useState<string>('10.5');
  const [printColumns, setPrintColumns] = useState<1 | 2 | 3>(1);
  const [printColumnRule, setPrintColumnRule] = useState<boolean>(true);
  const [printOrientation, setPrintOrientation] = useState<'portrait' | 'landscape'>('portrait');
  const [printMarginMm, setPrintMarginMm] = useState<string>('10');
  const [printWatermarkEnabled, setPrintWatermarkEnabled] = useState<boolean>(false);
  const [printWatermarkType, setPrintWatermarkType] = useState<'text' | 'image'>('text');
  const [printWatermarkText, setPrintWatermarkText] = useState<string>(institutionName || 'টপ গ্রেড টিউটোরিয়ালস');
  const [printWatermarkOpacity, setPrintWatermarkOpacity] = useState<string>('12');
  const [printWatermarkFontSize, setPrintWatermarkFontSize] = useState<string>('64');
  const [printWatermarkRotation, setPrintWatermarkRotation] = useState<string>('-45');
  const [printWatermarkImageUrl, setPrintWatermarkImageUrl] = useState<string>('');
  const [printWatermarkImageSize, setPrintWatermarkImageSize] = useState<string>('50');
  const watermarkInputRef = useRef<HTMLInputElement>(null);

  // Sync defaults cleanly whenever dialog opens
  useEffect(() => {
    if (!open) return;
    setFormClassId(selectedClass || '10');
    setFormSubject(selectedSubject || 'গণিত');
    const clsChapters = CHAPTERS_DATA[selectedClass || '10']?.[selectedSubject || ''] || [];
    setFormChapter(selectedChapter !== 'all' ? selectedChapter : (clsChapters[0] || ''));
    if (selectedQuestions.length > 0) {
      setSourceMode('selected');
      setChapterSubMode('bank_items');
    } else {
      setSourceMode('chapter');
      setChapterSubMode(chapterFilteredQuestions.length > 0 ? 'bank_items' : 'textbook_ai');
    }
    if (institutionName) {
      setPrintWatermarkText(prev => prev || institutionName);
    }
    setStep('input');
    setPrintSetupOpen(false);
  }, [open, selectedClass, selectedSubject, selectedChapter, selectedQuestions.length, chapterFilteredQuestions.length, institutionName]);

  const availableSubjects = useMemo(() => {
    const clsMap = CHAPTERS_DATA[formClassId] || {};
    const list = Object.keys(clsMap);
    return list.length > 0 ? list : [formSubject || 'গণিত'];
  }, [formClassId, formSubject]);

  const availableChapters = useMemo(() => {
    const clsMap = CHAPTERS_DATA[formClassId] || {};
    return clsMap[formSubject] || [];
  }, [formClassId, formSubject]);

  useEffect(() => {
    const clsMap = CHAPTERS_DATA[formClassId] || {};
    const subs = Object.keys(clsMap);
    if (subs.length > 0 && !subs.includes(formSubject)) {
      setFormSubject(subs[0]);
      setFormChapter(clsMap[subs[0]]?.[0] || '');
    } else if (clsMap[formSubject] && !clsMap[formSubject].includes(formChapter)) {
      setFormChapter(clsMap[formSubject]?.[0] || '');
    }
  }, [formClassId, formSubject, formChapter]);

  // Load saved project files when user opens "saved" tab
  const loadSavedProjectFiles = async () => {
    if (!db) return;
    setLoadingSavedFiles(true);
    try {
      const list: SavedProjectFile[] = [];

      if (userId) {
        const qSnap = await getDocs(query(collection(db, 'questions'), where('userId', '==', userId)));
        qSnap.forEach(d => {
          const data = d.data();
          if (data.isQuestionBank || d.id === 'central_question_bank_items') return;
          const qCount = Array.isArray(data.questions) ? data.questions.length : undefined;
          list.push({
            id: d.id,
            source: 'questions',
            title: `${data.exam || 'সংরক্ষিত প্রশ্নপত্র'}${data.chapter ? ` — ${data.chapter}` : ''}`,
            classId: String(data.classId || ''),
            subject: String(data.subject || ''),
            chapter: String(data.chapter || ''),
            questionCount: qCount,
            rawDoc: data,
          });
        });

        const lSnap = await getDocs(query(collection(db, 'lecture-sheets'), where('userId', '==', userId)));
        lSnap.forEach(d => {
          const data = d.data();
          list.push({
            id: d.id,
            source: 'lecture-sheets',
            title: String(data.topic || 'সংরক্ষিত শিট'),
            classId: String(data.classId || ''),
            subject: String(data.subject || ''),
            chapter: String(data.chapter || data.topic || ''),
            subType: data.subType,
            rawDoc: data,
          });
        });
      }

      const pSnap = await getDocs(collection(db, 'pdf-sheets'));
      pSnap.forEach(d => {
        const data = d.data();
        if (!data.pdfUrl) return;
        list.push({
          id: d.id,
          source: 'pdf-sheets',
          title: `${data.chapterName ? `${data.chapterName} — ` : ''}${data.fileName || data.subject || 'PDF ফাইল'}`,
          classId: String(data.classId || ''),
          subject: String(data.subject || ''),
          chapter: String(data.chapterName || ''),
          pdfUrl: String(data.pdfUrl || ''),
          fileName: String(data.fileName || ''),
          rawDoc: data,
        });
      });

      setSavedFiles(list);
    } catch (err) {
      console.error('Failed to load project files for Answer Sheet AI:', err);
      toast({ variant: 'destructive', title: 'ফাইল লোড ব্যর্থ', description: 'প্রজেক্টের ফাইল তালিকা আনা যায়নি।' });
    } finally {
      setLoadingSavedFiles(false);
    }
  };

  useEffect(() => {
    if (!open || sourceMode !== 'saved' || !db || savedFiles.length > 0) return;
    loadSavedProjectFiles();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open, sourceMode, db, userId]);

  // Saved files matching selected class
  const savedFilesForClass = useMemo(() => {
    if (!savedClassFilter || savedClassFilter === '__all__') return savedFiles;
    return savedFiles.filter(f => String(f.classId || '').trim() === savedClassFilter);
  }, [savedFiles, savedClassFilter]);

  // Class counts for Class dropdown
  const savedClassesWithCounts = useMemo(() => {
    return CLASSES_LIST.map(c => ({
      ...c,
      count: savedFiles.filter(f => String(f.classId || '').trim() === c.id).length,
    }));
  }, [savedFiles]);

  // All subjects available for selected class across saved project files + syllabus
  const savedSubjectsList = useMemo(() => {
    const counts = new Map<string, number>();
    savedFilesForClass.forEach(f => {
      const s = f.subject?.normalize('NFC').trim();
      if (s) counts.set(s, (counts.get(s) || 0) + 1);
    });
    // Also include syllabus subjects for selected class (or all classes)
    if (savedClassFilter && savedClassFilter !== '__all__') {
      const clsMap = CHAPTERS_DATA[savedClassFilter] || {};
      Object.keys(clsMap).forEach(s => {
        const norm = s.normalize('NFC').trim();
        if (norm && !counts.has(norm)) counts.set(norm, 0);
      });
    } else {
      Object.values(CHAPTERS_DATA).forEach(clsMap => {
        Object.keys(clsMap).forEach(s => {
          const norm = s.normalize('NFC').trim();
          if (norm && !counts.has(norm)) counts.set(norm, 0);
        });
      });
    }

    return Array.from(counts.entries())
      .map(([name, count]) => ({ name, count }))
      .sort((a, b) => b.count - a.count || a.name.localeCompare(b.name, 'bn'));
  }, [savedFilesForClass, savedClassFilter]);

  // Chapters for the chosen class + subject in "saved" tab
  const savedChaptersForSubject = useMemo(() => {
    if (!savedSubjectFilter) return [];
    const normSubj = savedSubjectFilter.normalize('NFC').trim().toLowerCase();
    const chapterCountMap = new Map<string, number>();

    const matchingFiles =
      savedSubjectFilter === '__all__'
        ? savedFilesForClass
        : savedFilesForClass.filter(f => f.subject?.normalize('NFC').trim().toLowerCase() === normSubj);

    // Count files per chapter name
    matchingFiles.forEach(f => {
      const ch = f.chapter?.normalize('NFC').trim();
      if (ch) {
        chapterCountMap.set(ch, (chapterCountMap.get(ch) || 0) + 1);
      }
    });

    // Merge canonical chapters from CHAPTERS_DATA for selected class (or across classes)
    if (savedSubjectFilter !== '__all__') {
      const classMaps =
        savedClassFilter && savedClassFilter !== '__all__'
          ? [CHAPTERS_DATA[savedClassFilter] || {}]
          : Object.values(CHAPTERS_DATA);
      classMaps.forEach(clsMap => {
        const matchedKey = Object.keys(clsMap).find(
          k => k.normalize('NFC').trim().toLowerCase() === normSubj
        );
        if (matchedKey) {
          (clsMap[matchedKey] || []).forEach(ch => {
            const normCh = ch.normalize('NFC').trim();
            if (!chapterCountMap.has(normCh)) {
              const canon = canonicalizeText(normCh);
              const matchingCount = matchingFiles.filter(
                f => canonicalizeText(f.chapter) === canon
              ).length;
              chapterCountMap.set(normCh, matchingCount);
            }
          });
        }
      });
    }

    return Array.from(chapterCountMap.entries()).map(([name, count]) => ({ name, count }));
  }, [savedFilesForClass, savedSubjectFilter, savedClassFilter]);

  // Saved files filtered by Class -> Subject Dropdown -> Chapter Dropdown -> Search
  const filteredSavedFiles = useMemo(() => {
    if (!savedSubjectFilter || !savedChapterFilter) return [];
    const normSubj = savedSubjectFilter.normalize('NFC').trim().toLowerCase();
    const canonChap = canonicalizeText(savedChapterFilter);
    const normChap = savedChapterFilter.normalize('NFC').trim().toLowerCase();
    const q = savedSearch.trim().toLowerCase();

    return savedFilesForClass.filter(f => {
      if (savedSubjectFilter !== '__all__') {
        if (f.subject?.normalize('NFC').trim().toLowerCase() !== normSubj) return false;
      }
      if (savedChapterFilter !== '__all__') {
        const fileChNorm = (f.chapter || '').normalize('NFC').trim().toLowerCase();
        const fileChCanon = canonicalizeText(f.chapter);
        const matchesChap =
          fileChNorm === normChap ||
          (canonChap.length > 0 && (fileChCanon === canonChap || fileChCanon.includes(canonChap) || canonChap.includes(fileChCanon)));
        if (!matchesChap) return false;
      }
      if (q) {
        const hay = `${f.title} ${f.subject} ${f.chapter} ${f.fileName || ''}`.toLowerCase();
        if (!hay.includes(q)) return false;
      }
      return true;
    });
  }, [savedFilesForClass, savedSubjectFilter, savedChapterFilter, savedSearch]);

  const getPdfDocumentSource = async (
    source: File | string
  ): Promise<{ data: ArrayBuffer } | { url: string }> => {
    if (typeof source !== 'string') {
      return { data: await source.arrayBuffer() };
    }
    if (source.startsWith('data:')) {
      const resp = await fetch(source);
      return { data: await resp.arrayBuffer() };
    }
    return { url: source };
  };

  const handleSelectSavedFile = async (file: SavedProjectFile) => {
    setSelectedSavedFile(file);
    if (file.source === 'pdf-sheets' && file.pdfUrl) {
      setSavedPdfTotalPages(0);
      try {
        const pdfjsLib = await import('pdfjs-dist');
        pdfjsLib.GlobalWorkerOptions.workerSrc = '/pdf.worker.min.mjs';
        const docSource = await getPdfDocumentSource(file.pdfUrl);
        const pdfDoc = await pdfjsLib.getDocument(docSource).promise;
        const count = pdfDoc.numPages || 1;
        setSavedPdfTotalPages(count);
        setSavedPdfStartPage('1');
        setSavedPdfEndPage(String(count));
      } catch {
        setSavedPdfTotalPages(1);
        setSavedPdfStartPage('1');
        setSavedPdfEndPage('1');
      }
    }
  };

  const isPdfFile = (file: File) =>
    file.type === 'application/pdf' || file.name.toLowerCase().endsWith('.pdf');

  const isImageFile = (file: File) =>
    file.type === 'image/jpeg' ||
    file.type === 'image/jpg' ||
    file.type === 'image/png' ||
    /\.(jpe?g|png)$/i.test(file.name);

  const handleUploadFilesChange = async (fileList: FileList | null) => {
    if (!fileList || fileList.length === 0) return;
    const files = Array.from(fileList);
    const pdfs = files.filter(isPdfFile);
    const images = files.filter(isImageFile);

    if (pdfs.length === 0 && images.length === 0) {
      toast({ variant: 'destructive', title: 'শুধুমাত্র PDF, JPG বা PNG ফাইল আপলোড করুন' });
      return;
    }

    if (pdfs.length > 0) {
      const pdf = pdfs[0];
      setUploadedFiles([pdf]);
      setUploadKind('pdf');
      try {
        const pdfjsLib = await import('pdfjs-dist');
        pdfjsLib.GlobalWorkerOptions.workerSrc = '/pdf.worker.min.mjs';
        const buf = await pdf.arrayBuffer();
        const doc = await pdfjsLib.getDocument({ data: buf }).promise;
        const n = doc.numPages || 1;
        setTotalPages(n);
        setStartPage('1');
        setEndPage(String(n));
      } catch {
        setTotalPages(1);
        setStartPage('1');
        setEndPage('1');
      }
      return;
    }

    setUploadedFiles(images);
    setUploadKind('images');
    setTotalPages(images.length);
    setStartPage('1');
    setEndPage(String(images.length));
  };

  const fileToBase64 = (file: File): Promise<string> =>
    new Promise((resolve, reject) => {
      const reader = new FileReader();
      reader.onload = () => resolve(String(reader.result || ''));
      reader.onerror = () => reject(new Error('ফাইল পড়া যায়নি'));
      reader.readAsDataURL(file);
    });

  const normalizeImageToDataUri = async (file: File): Promise<string> => {
    const rawUri = await fileToBase64(file);
    return new Promise((resolve) => {
      const img = new Image();
      img.onload = () => {
        const w = img.naturalWidth || img.width;
        const h = img.naturalHeight || img.height;
        const maxDim = 2000;
        const scale = Math.max(w, h) > maxDim ? maxDim / Math.max(w, h) : 1;
        const dw = Math.max(1, Math.round(w * scale));
        const dh = Math.max(1, Math.round(h * scale));
        const canvas = document.createElement('canvas');
        canvas.width = dw;
        canvas.height = dh;
        const ctx = canvas.getContext('2d');
        if (!ctx) {
          resolve(rawUri);
          return;
        }
        ctx.fillStyle = '#ffffff';
        ctx.fillRect(0, 0, dw, dh);
        ctx.drawImage(img, 0, 0, dw, dh);
        resolve(canvas.toDataURL('image/jpeg', 0.88));
      };
      img.onerror = () => resolve(rawUri);
      img.src = rawUri;
    });
  };

  const renderPdfSourceToImages = async (
    source: File | string,
    fromPage: number,
    toPage: number
  ): Promise<string[]> => {
    const pdfjsLib = await import('pdfjs-dist');
    pdfjsLib.GlobalWorkerOptions.workerSrc = '/pdf.worker.min.mjs';

    const docSource = await getPdfDocumentSource(source);
    const pdfDoc = await pdfjsLib.getDocument(docSource).promise;
    const safeFrom = Math.max(1, fromPage);
    const safeTo = Math.min(pdfDoc.numPages || 1, toPage);
    const out: string[] = [];

    for (let p = safeFrom; p <= safeTo; p++) {
      const page = await pdfDoc.getPage(p);
      const baseVp = page.getViewport({ scale: 1 });
      const scale = Math.min(2.2, Math.max(1.5, 1650 / Math.max(1, baseVp.width)));
      const viewport = page.getViewport({ scale });
      const canvas = document.createElement('canvas');
      canvas.width = Math.floor(viewport.width);
      canvas.height = Math.floor(viewport.height);
      const ctx = canvas.getContext('2d');
      if (!ctx) continue;
      ctx.fillStyle = '#ffffff';
      ctx.fillRect(0, 0, canvas.width, canvas.height);
      await page.render({ canvas, viewport } as any).promise;
      out.push(canvas.toDataURL('image/jpeg', 0.86));
    }

    return out;
  };

  const solveQuestionsInBatches = async (
    items: AnswerSheetQuestionItem[],
    meta: { className: string; subject: string; chapter?: string }
  ): Promise<{ items: SolvedQaItem[]; text: string }> => {
    const allQa: SolvedQaItem[] = [];
    const textParts: string[] = [];

    // Build adaptive batches: 3 for Creative/Long items, 8 for pure MCQ/Short batches
    const batches: AnswerSheetQuestionItem[][] = [];
    let cursor = 0;
    while (cursor < items.length) {
      const lookahead = items.slice(cursor, cursor + 8);
      const allSimpleMcqOrShort = lookahead.every(it => it.type === 'mcq' || it.type === 'short');
      const step = allSimpleMcqOrShort ? 8 : 3;
      batches.push(items.slice(cursor, cursor + step));
      cursor += step;
    }

    const totalBatches = Math.max(1, batches.length);

    for (let b = 0; b < totalBatches; b++) {
      const rawSlice = batches[b];
      setProgressText(
        `প্রশ্ন ব্যাচ ${toBengaliNumber(b + 1)} / ${toBengaliNumber(totalBatches)} (মোট ${toBengaliNumber(allQa.length)}/${toBengaliNumber(items.length)}টি সম্পন্ন)...`
      );
      setProgressPercent(Math.min(95, 30 + Math.round(((b + 0.5) / totalBatches) * 65)));

      const originalImages = rawSlice.map(it => it.imageUrl);
      const slice = await Promise.all(
        rawSlice.map(async (it) => ({
          ...it,
          imageUrl: await prepareImageForAi(it.imageUrl),
        }))
      );

      const res = await solveAnswerSheetQuestions({
        className: meta.className,
        subject: meta.subject,
        chapter: meta.chapter,
        mcqStyle,
        questions: slice,
      });

      if (!res.success || (!res.qaItems?.length && !res.solutionText)) {
        throw new Error(res.error || 'সমাধান তৈরি ব্যর্থ হয়েছে।');
      }

      const returned = res.qaItems || [];
      returned.forEach((qa, idx) => {
        allQa.push({
          ...qa,
          number: rawSlice[idx]?.index ?? qa.number,
          imageUrl: originalImages[idx] || qa.imageUrl,
        });
      });

      // Zero-drop guarantee: if the AI dropped any question from this batch, solve missing ones individually
      if (returned.length < slice.length) {
        const missingStart = returned.length;
        for (let m = missingStart; m < slice.length; m++) {
          const singleRes = await solveAnswerSheetQuestions({
            className: meta.className,
            subject: meta.subject,
            chapter: meta.chapter,
            mcqStyle,
            questions: [slice[m]],
          });
          if (singleRes.success && singleRes.qaItems && singleRes.qaItems.length > 0) {
            allQa.push({
              ...singleRes.qaItems[0],
              number: rawSlice[m].index,
              imageUrl: originalImages[m] || singleRes.qaItems[0].imageUrl,
            });
          }
        }
      }

      if (res.solutionText) textParts.push(res.solutionText);
    }

    return { items: allQa, text: textParts.join('\n\n') };
  };

  const solveImagesInBatches = async (
    pageImages: string[],
    meta: { className: string; subject: string; chapter?: string },
    startNum: number
  ): Promise<{ items: SolvedQaItem[]; text: string }> => {
    // Two-Pass Architecture:
    // Pass 1: Extract EVERY question from all pages (2 pages at a time) so zero questions are skipped.
    // Pass 2: Solve all extracted questions in adaptive batches of 3 CQ / 8 MCQ.
    const EXTRACT_PAGES_PER_BATCH = 2;
    const totalExtractBatches = Math.max(1, Math.ceil(pageImages.length / EXTRACT_PAGES_PER_BATCH));
    const extractedQuestions: AnswerSheetQuestionItem[] = [];
    let nextQIndex = 1;

    for (let b = 0; b < totalExtractBatches; b++) {
      const slice = pageImages.slice(b * EXTRACT_PAGES_PER_BATCH, (b + 1) * EXTRACT_PAGES_PER_BATCH);
      const fromP = startNum + b * EXTRACT_PAGES_PER_BATCH;
      const toP = fromP + slice.length - 1;
      const rangeLabel = fromP === toP ? `${toBengaliNumber(fromP)} নং পৃষ্ঠা` : `${toBengaliNumber(fromP)}–${toBengaliNumber(toP)} নং পৃষ্ঠা`;

      setProgressText(`ধাপ ১/২: স্ক্যান করা ফাইল (${rangeLabel}) থেকে সব প্রশ্ন শনাক্ত হচ্ছে...`);
      setProgressPercent(Math.min(28, Math.round(((b + 0.6) / totalExtractBatches) * 28)));

      const extRes = await extractQuestionsForAnswerSheetFromImages({
        className: meta.className,
        subject: meta.subject,
        chapter: meta.chapter,
        pageImages: slice,
        pageRangeLabel: rangeLabel,
      });

      if (extRes.success && extRes.questions.length > 0) {
        extRes.questions.forEach((stub) => {
          extractedQuestions.push({
            index: nextQIndex++,
            type: stub.type,
            text: stub.text,
          });
        });
      }
    }

    if (extractedQuestions.length > 0) {
      setProgressText(`মোট ${toBengaliNumber(extractedQuestions.length)}টি প্রশ্ন শনাক্ত হয়েছে! এখন সবগুলোর উত্তর তৈরি হচ্ছে...`);
      return await solveQuestionsInBatches(extractedQuestions, meta);
    }

    // Fallback: Direct page-by-page solving (1 page at a time for maximum completeness)
    const allQa: SolvedQaItem[] = [];
    const textParts: string[] = [];
    let runningQuestionNo = 1;

    for (let pIdx = 0; pIdx < pageImages.length; pIdx++) {
      const pageNum = startNum + pIdx;
      const rangeLabel = `${toBengaliNumber(pageNum)} নং পৃষ্ঠা`;
      setProgressText(`স্ক্যান করা ফাইল (${rangeLabel}) সরাসরি সমাধান হচ্ছে...`);
      setProgressPercent(Math.min(92, Math.round(((pIdx + 0.5) / pageImages.length) * 90)));

      const res = await solveAnswerSheetFromImages({
        className: meta.className,
        subject: meta.subject,
        chapter: meta.chapter,
        mcqStyle,
        pageImages: [pageImages[pIdx]],
        pageRangeLabel: rangeLabel,
        startingQuestionNumber: runningQuestionNo,
      });

      if (!res.success || (!res.qaItems?.length && !res.solutionText)) {
        throw new Error(res.error || 'ছবি/PDF থেকে সমাধান করা যায়নি।');
      }
      if (res.qaItems && res.qaItems.length > 0) {
        res.qaItems.forEach((qa) => {
          allQa.push({
            ...qa,
            number: runningQuestionNo++,
          });
        });
      }
      if (res.solutionText) textParts.push(res.solutionText);
    }

    return { items: allQa, text: textParts.join('\n\n') };
  };

  const ensureAllQuestionsSplitFromText = async (
    rawHtmlOrText: string,
    meta: { className: string; subject: string; chapter?: string }
  ): Promise<AnswerSheetQuestionItem[]> => {
    const initial = splitPastedTextIntoItems(rawHtmlOrText);
    if (initial.length > 1) return initial;

    const plainText = initial[0]?.text || stripHtmlToReadableText(rawHtmlOrText);
    if (plainText.length <= 350) return initial;

    setProgressText('ফাইলের সবগুলো প্রশ্ন আলাদাভাবে শনাক্ত করা হচ্ছে...');
    setProgressPercent(20);
    const extracted = await extractQuestionsForAnswerSheetFromText({
      className: meta.className,
      subject: meta.subject,
      chapter: meta.chapter,
      rawText: plainText,
    });

    if (extracted.success && extracted.questions.length > 1) {
      return extracted.questions.map((q, idx) => ({
        index: idx + 1,
        type: q.type,
        text: q.text,
      }));
    }
    return initial;
  };

  const handleGenerateAnswerSheet = async () => {
    const activeClassLabel = CLASS_LABEL_MAP[formClassId] || `${toBengaliNumber(formClassId)} শ্রেণি`;
    setIsSolving(true);
    setProgressPercent(8);
    setProgressText('তথ্য প্রস্তুত করা হচ্ছে...');

    try {
      let generatedQa: SolvedQaItem[] = [];
      let generatedText = '';
      let nextMeta: AnswerSheetMeta = {
        institution: institutionName || 'টপ গ্রেড টিউটোরিয়ালস',
        classId: formClassId,
        classLabel: activeClassLabel,
        subject: formSubject,
        chapter: formChapter || 'সকল অধ্যায়',
        questionType: 'সৃজনশীল ও সংক্ষিপ্ত',
      };

      if (sourceMode === 'selected') {
        if (selectedQuestions.length === 0) {
          throw new Error('প্রশ্ন ব্যাংকে কোনো প্রশ্ন নির্বাচন করা নেই।');
        }
        const items: AnswerSheetQuestionItem[] = selectedQuestions.map((q, idx) => ({
          index: idx + 1,
          type: q.type,
          text: q.content,
          boardTag: q.board ? `${q.board}${q.year ? ` - ${q.year}` : ''}` : undefined,
          imageUrl: q.imageUrl,
        }));
        const subj = selectedSubject || formSubject;
        const chap = selectedChapter !== 'all' ? selectedChapter : (selectedQuestions[0]?.chapter || 'নির্বাচিত প্রশ্ন');
        const clsId = selectedClass || formClassId;
        const clsLabel = CLASS_LABEL_MAP[clsId] || activeClassLabel;

        nextMeta = {
          institution: institutionName || 'টপ গ্রেড টিউটোরিয়ালস',
          classId: clsId,
          classLabel: clsLabel,
          subject: subj,
          chapter: chap,
          questionType: detectQuestionTypeLabel(selectedQuestions),
        };

        const out = await solveQuestionsInBatches(items, { className: clsLabel, subject: subj, chapter: chap });
        generatedQa = out.items;
        generatedText = out.text;
      } else if (sourceMode === 'chapter') {
        if (!formSubject) throw new Error('বিষয় নির্বাচন করুন।');
        const chapName = formChapter || 'সকল অধ্যায়';

        if (chapterSubMode === 'bank_items') {
          if (chapterFilteredQuestions.length === 0) {
            throw new Error('এই অধ্যায়ে প্রশ্ন ব্যাংকের কোনো প্রশ্ন পাওয়া যায়নি। "পাঠ্যবই/অধ্যায়ের সমাধান" বেছে নিতে পারেন।');
          }
          const items: AnswerSheetQuestionItem[] = chapterFilteredQuestions.map((q, idx) => ({
            index: idx + 1,
            type: q.type,
            text: q.content,
            boardTag: q.board ? `${q.board}${q.year ? ` - ${q.year}` : ''}` : undefined,
            imageUrl: q.imageUrl,
          }));
          nextMeta = {
            institution: institutionName || 'টপ গ্রেড টিউটোরিয়ালস',
            classId: formClassId,
            classLabel: activeClassLabel,
            subject: formSubject,
            chapter: chapName,
            questionType: detectQuestionTypeLabel(chapterFilteredQuestions),
          };
          const out = await solveQuestionsInBatches(items, {
            className: activeClassLabel,
            subject: formSubject,
            chapter: chapName,
          });
          generatedQa = out.items;
          generatedText = out.text;
        } else {
          setProgressText(`${formSubject} (${chapName}) অধ্যায়ের সমাধান তৈরি হচ্ছে...`);
          setProgressPercent(45);
          const res = await solveAnswerSheetByChapter({
            className: activeClassLabel,
            subject: formSubject,
            chapter: chapName,
            customInstruction: chapterCustomFocus,
            mcqStyle,
          });
          if (!res.success || (!res.qaItems?.length && !res.solutionText)) {
            throw new Error(res.error || 'অধ্যায়ভিত্তিক উত্তরপত্র তৈরি হয়নি।');
          }
          nextMeta = {
            institution: institutionName || 'টপ গ্রেড টিউটোরিয়ালস',
            classId: formClassId,
            classLabel: activeClassLabel,
            subject: formSubject,
            chapter: chapName,
            questionType: 'সৃজনশীল ও সংক্ষিপ্ত',
          };
          generatedQa = res.qaItems || [];
          generatedText = res.solutionText;
        }
      } else if (sourceMode === 'saved') {
        if (!selectedSavedFile) {
          throw new Error('প্রজেক্টের তালিকা থেকে একটি ফাইল নির্বাচন করুন।');
        }
        const fClassId = selectedSavedFile.classId || formClassId;
        const fClassLabel = CLASS_LABEL_MAP[fClassId] || activeClassLabel;
        const fSubject = selectedSavedFile.subject || (savedSubjectFilter !== '__all__' ? savedSubjectFilter : formSubject);
        const fChapter = selectedSavedFile.chapter || (savedChapterFilter !== '__all__' ? savedChapterFilter : 'সকল অধ্যায়');

        nextMeta = {
          institution: institutionName || 'টপ গ্রেড টিউটোরিয়ালস',
          classId: fClassId,
          classLabel: fClassLabel,
          subject: fSubject,
          chapter: fChapter,
          questionType: 'সৃজনশীল ও সংক্ষিপ্ত',
        };

        if (selectedSavedFile.source === 'pdf-sheets' && selectedSavedFile.pdfUrl) {
          const sPage = Math.max(1, parseInt(savedPdfStartPage, 10) || 1);
          const ePage = Math.max(sPage, parseInt(savedPdfEndPage, 10) || sPage);
          setProgressText('প্রজেক্টের PDF ফাইল রেন্ডার করা হচ্ছে...');
          const imgs = await renderPdfSourceToImages(selectedSavedFile.pdfUrl, sPage, ePage);
          if (imgs.length === 0) throw new Error('PDF পৃষ্ঠা পড়া যায়নি।');
          const out = await solveImagesInBatches(
            imgs,
            { className: fClassLabel, subject: fSubject, chapter: fChapter },
            sPage
          );
          generatedQa = out.items;
          generatedText = out.text;
        } else if (selectedSavedFile.source === 'questions') {
          const rawArr = Array.isArray(selectedSavedFile.rawDoc?.questions)
            ? selectedSavedFile.rawDoc.questions
            : [];
          let items: AnswerSheetQuestionItem[] = rawArr.map((q: any, idx: number) => ({
            index: idx + 1,
            type: q.type || 'other',
            text: stripHtmlToReadableText(q.formattedText || q.content || ''),
            imageUrl: q.imageUrl || undefined,
          })).filter((it: AnswerSheetQuestionItem) => it.text.length > 0);

          if (items.length === 0 && (selectedSavedFile.rawDoc?.documentContent || selectedSavedFile.rawDoc?.content)) {
            items = await ensureAllQuestionsSplitFromText(
              selectedSavedFile.rawDoc.documentContent || selectedSavedFile.rawDoc.content,
              { className: fClassLabel, subject: fSubject, chapter: fChapter }
            );
          }

          if (items.length === 0) {
            throw new Error('নির্বাচিত প্রশ্নপত্রে সমাধান করার মতো কোনো প্রশ্ন পাওয়া যায়নি।');
          }

          nextMeta.questionType = detectQuestionTypeLabel(items);
          const out = await solveQuestionsInBatches(items, {
            className: fClassLabel,
            subject: fSubject,
            chapter: fChapter,
          });
          generatedQa = out.items;
          generatedText = out.text;
        } else {
          const items = await ensureAllQuestionsSplitFromText(
            selectedSavedFile.rawDoc?.content || '',
            { className: fClassLabel, subject: fSubject, chapter: fChapter }
          );
          if (items.length === 0) {
            throw new Error('এই ফাইলে কোনো লেখা বা প্রশ্ন পাওয়া যায়নি।');
          }
          nextMeta.questionType = detectQuestionTypeLabel(items);
          const out = await solveQuestionsInBatches(items, {
            className: fClassLabel,
            subject: fSubject,
            chapter: fChapter,
          });
          generatedQa = out.items;
          generatedText = out.text;
        }
      } else if (sourceMode === 'upload') {
        if (uploadedFiles.length === 0) {
          throw new Error('প্রথমে একটি স্ক্যান করা PDF বা ছবি আপলোড করুন।');
        }
        const sPage = Math.max(1, parseInt(startPage, 10) || 1);
        const ePage = Math.max(sPage, Math.min(totalPages || sPage, parseInt(endPage, 10) || totalPages || sPage));

        let imgs: string[] = [];
        if (uploadKind === 'images') {
          const slice = uploadedFiles.slice(sPage - 1, ePage);
          setProgressText('ছবি প্রস্তুত করা হচ্ছে...');
          imgs = await Promise.all(slice.map(normalizeImageToDataUri));
        } else {
          setProgressText(`PDF পৃষ্ঠা ${toBengaliNumber(sPage)}–${toBengaliNumber(ePage)} রেন্ডার হচ্ছে...`);
          imgs = await renderPdfSourceToImages(uploadedFiles[0], sPage, ePage);
        }

        if (imgs.length === 0) throw new Error('আপলোডকৃত ফাইল থেকে পৃষ্ঠা পড়া যায়নি।');
        nextMeta = {
          institution: institutionName || 'টপ গ্রেড টিউটোরিয়ালস',
          classId: formClassId,
          classLabel: activeClassLabel,
          subject: formSubject,
          chapter: formChapter || 'সকল অধ্যায়',
          questionType: 'স্ক্যানকৃত প্রশ্নপত্র',
        };
        const out = await solveImagesInBatches(
          imgs,
          { className: activeClassLabel, subject: formSubject, chapter: formChapter },
          sPage
        );
        generatedQa = out.items;
        generatedText = out.text;
      } else if (sourceMode === 'paste') {
        if (!pastedText.trim()) {
          throw new Error('সমাধান করার জন্য প্রশ্ন লিখুন বা পেস্ট করুন।');
        }
        const items = await ensureAllQuestionsSplitFromText(pastedText, {
          className: activeClassLabel,
          subject: formSubject,
          chapter: pasteTopic.trim() || formChapter || 'সকল অধ্যায়',
        });
        nextMeta = {
          institution: institutionName || 'টপ গ্রেড টিউটোরিয়ালস',
          classId: formClassId,
          classLabel: activeClassLabel,
          subject: formSubject,
          chapter: pasteTopic.trim() || formChapter || 'সকল অধ্যায়',
          questionType: detectQuestionTypeLabel(items),
        };
        const out = await solveQuestionsInBatches(items, {
          className: activeClassLabel,
          subject: formSubject,
          chapter: nextMeta.chapter,
        });
        generatedQa = out.items;
        generatedText = out.text;
      }

      if (generatedQa.length === 0 && generatedText) {
        generatedQa = [{ number: 1, questionText: '', answerText: generatedText }];
      }

      setProgressPercent(100);
      setProgressText('সমাধান সম্পন্ন হয়েছে!');
      setQaItems(generatedQa);
      setSolutionText(generatedText);
      setResultMeta(nextMeta);
      setCustomSaveName(
        `${nextMeta.subject}${nextMeta.chapter ? ` - ${nextMeta.chapter}` : ''} - উত্তরপত্র`
      );
      setStep('result');
      toast({
        title: 'উত্তরপত্র তৈরি সম্পন্ন!',
        description: `মোট ${toBengaliNumber(generatedQa.length)}টি প্রশ্নের উত্তরপত্র ফরমেটে প্রস্তুত হয়েছে।`,
      });
    } catch (err: any) {
      toast({
        variant: 'destructive',
        title: 'উত্তরপত্র তৈরি ব্যর্থ হয়েছে',
        description: err?.message || 'আবার চেষ্টা করুন।',
      });
    } finally {
      setIsSolving(false);
    }
  };

  const boxedBodyHtml = useMemo(() => {
    if (qaItems.length === 0 && !solutionText) return '';
    const items = qaItems.length > 0 ? qaItems : [{ number: 1, questionText: '', answerText: solutionText }];
    return buildBoxedQaItemsHtml(items, mcqStyle, 12);
  }, [qaItems, solutionText, mcqStyle]);

  const fullBoxedHtml = useMemo(() => {
    if (!boxedBodyHtml) return '';
    return `${buildBoxedAnswerSheetHeaderHtml(resultMeta, true)}\n${boxedBodyHtml}`;
  }, [boxedBodyHtml, resultMeta]);

  const buildEditorContentHtml = () => {
    if (!boxedBodyHtml) return fullBoxedHtml;
    return `${buildBoxedAnswerSheetHeaderHtml(resultMeta, false)}\n${boxedBodyHtml}`;
  };

  const handleCopySolution = async () => {
    try {
      await navigator.clipboard.writeText(solutionText);
      toast({ title: 'কপি হয়েছে', description: 'সম্পূর্ণ উত্তরপত্র ক্লিপবোর্ডে কপি করা হয়েছে।' });
    } catch {
      toast({ variant: 'destructive', title: 'কপি ব্যর্থ হয়েছে' });
    }
  };

  const handleOpenInLectureEditor = () => {
    const saveTitle = customSaveName.trim() || `${resultMeta.subject} - ${resultMeta.chapter || 'উত্তরপত্র'}`;
    const draftPayload = {
      classId: resultMeta.classId,
      subject: resultMeta.subject,
      topic: saveTitle,
      institution: resultMeta.institution,
      content: buildEditorContentHtml() || fullBoxedHtml,
      autoGenerateRules: false,
    };

    if (typeof window !== 'undefined') {
      sessionStorage.setItem('question_bank_lecture_sheet_draft', JSON.stringify(draftPayload));
    }

    onOpenChange(false);
    const params = new URLSearchParams({
      fromBank: 'true',
      classId: resultMeta.classId,
      subject: resultMeta.subject,
      topic: saveTitle,
    });
    router.push(`/create-lecture-sheet?${params.toString()}`);
  };

  const handleSaveAnswerSheetWithCustomName = async () => {
    const saveTitle = customSaveName.trim();
    if (!saveTitle) {
      toast({ variant: 'destructive', title: 'নাম লিখুন', description: 'সংরক্ষণের জন্য একটি নির্দিষ্ট নাম লিখুন।' });
      return;
    }
    if (!db || !userId) {
      toast({ variant: 'destructive', title: 'লগইন প্রয়োজন', description: 'প্রজেক্টে সেভ করতে লগইন থাকতে হবে।' });
      return;
    }
    setIsSavingDoc(true);
    try {
      await addDoc(collection(db, 'lecture-sheets'), {
        userId,
        classId: resultMeta.classId,
        subject: resultMeta.subject,
        chapter: resultMeta.chapter,
        topic: saveTitle,
        type: 'lecture_sheet',
        subType: 'answer_sheet',
        questionType: resultMeta.questionType,
        institution: resultMeta.institution,
        content: buildEditorContentHtml() || fullBoxedHtml,
        createdAt: serverTimestamp(),
      });

      // Refresh cached saved files list so newly saved file appears immediately
      setSavedFiles([]);
      toast({
        title: 'নির্দিষ্ট নামে সংরক্ষিত হয়েছে!',
        description: `"${saveTitle}" নামে আমার প্রশ্নপত্র/লাইব্রেরিতে সেভ করা হয়েছে।`,
      });
    } catch (err: any) {
      toast({ variant: 'destructive', title: 'সংরক্ষণ ব্যর্থ', description: err?.message || 'সেভ করা যায়নি।' });
    } finally {
      setIsSavingDoc(false);
    }
  };

  const handleExecutePrint = () => {
    const selectedFont = PRINT_FONT_OPTIONS.find(f => f.id === printFontId) || PRINT_FONT_OPTIONS[0];
    const items = qaItems.length > 0 ? qaItems : [{ number: 1, questionText: '', answerText: solutionText }];
    const headerHtml = buildBoxedAnswerSheetHeaderHtml(resultMeta, true);
    const mcqCellsPerRow = printColumns === 1 ? 14 : printColumns === 2 ? 12 : 10;
    const bodyBoxesHtml = buildBoxedQaItemsHtml(items, mcqStyle, mcqCellsPerRow);
    const printTitle = customSaveName.trim() || `${resultMeta.subject} - উত্তরপত্র`;

    // Clone ONLY KaTeX stylesheets/styles so host app Tailwind/modal CSS never conflicts with the print layout
    const katexStylesHtml = Array.from(document.querySelectorAll('link[rel="stylesheet"], style'))
      .filter(el => {
        if (el.tagName === 'LINK') {
          return (el as HTMLLinkElement).href?.toLowerCase().includes('katex');
        }
        return (el.textContent || '').includes('.katex');
      })
      .map(el => el.outerHTML)
      .join('\n');

    const wmOpacity = Math.max(0.03, Math.min(0.6, (parseFloat(printWatermarkOpacity) || 12) / 100));
    const wmRotation = parseFloat(printWatermarkRotation) || 0;
    const wmFontSizePx = Math.max(20, Math.min(140, parseFloat(printWatermarkFontSize) || 64));
    const wmImgSizePct = Math.max(15, Math.min(95, parseFloat(printWatermarkImageSize) || 50));

    let watermarkOverlayHtml = '';
    if (printWatermarkEnabled) {
      if (printWatermarkType === 'image' && printWatermarkImageUrl) {
        watermarkOverlayHtml = `<div class="print-watermark-layer">
    <img src="${printWatermarkImageUrl}" alt="জলছাপ" style="max-width: ${wmImgSizePct}%; max-height: ${wmImgSizePct}%; object-fit: contain; opacity: ${wmOpacity}; transform: rotate(${wmRotation}deg);" />
  </div>`;
      } else if (printWatermarkText.trim()) {
        watermarkOverlayHtml = `<div class="print-watermark-layer">
    <div style="font-family: ${selectedFont.css} !important; font-size: ${wmFontSizePx}px; font-weight: 900; color: #334155; opacity: ${wmOpacity}; transform: rotate(${wmRotation}deg); text-align: center; white-space: nowrap; letter-spacing: 0.04em;">${escapeHtml(printWatermarkText.trim())}</div>
  </div>`;
      }
    }

    const htmlDoc = `<!DOCTYPE html>
<html lang="bn">
<head>
  <meta charset="utf-8" />
  <title>${escapeHtml(printTitle)}</title>
  <link href="https://fonts.googleapis.com/css2?family=Noto+Sans+Bengali:wght@400;600;700&display=swap" rel="stylesheet" />
  <link href="https://fonts.maateen.me/kalpurush/font.css" rel="stylesheet" />
  <link href="https://fonts.maateen.me/solaiman-lipi/font.css" rel="stylesheet" />
  <link href="https://fonts.maateen.me/nikosh/font.css" rel="stylesheet" />
  <link href="https://cdn.jsdelivr.net/npm/katex@0.16.21/dist/katex.min.css" rel="stylesheet" />
  ${katexStylesHtml}
  <style>
    @page {
      size: A4 ${printOrientation};
      margin: ${printMarginMm}mm;
    }
    * {
      box-sizing: border-box;
      -webkit-print-color-adjust: exact;
      print-color-adjust: exact;
    }
    html, body {
      background: #ffffff !important;
      color: #000000 !important;
      margin: 0 !important;
      padding: 0 !important;
      font-family: ${selectedFont.css} !important;
      font-size: ${printFontSize}pt !important;
      line-height: 1.48 !important;
    }
    .print-watermark-layer {
      position: fixed;
      inset: 0;
      display: flex;
      align-items: center;
      justify-content: center;
      pointer-events: none;
      z-index: 0;
      overflow: hidden;
    }
    .print-sheet-wrapper {
      position: relative;
      z-index: 1;
      width: 100%;
      background: transparent;
      font-family: ${selectedFont.css} !important;
      font-size: ${printFontSize}pt !important;
      color: #000000 !important;
    }
    .answer-sheet-header {
      width: 100%;
      margin-bottom: 8px;
      column-span: all;
      -webkit-column-span: all;
    }
    .answer-qa-flow {
      column-count: ${printColumns};
      column-gap: ${printColumns > 1 ? '16px' : '0'};
      column-rule: ${printColumns > 1 && printColumnRule ? '0.6pt solid #334155' : 'none'};
      width: 100%;
    }
    .answer-qa-card {
      display: block;
      width: 100%;
    }
    .answer-q-row {
      border: 1px solid #000;
      padding: 5px 8px;
      break-inside: avoid;
      page-break-inside: avoid;
    }
    .answer-a-header {
      border-left: 1px solid #000;
      border-right: 1px solid #000;
      padding: 5px 8px 2px 8px;
      font-weight: bold;
      text-decoration: underline;
      break-after: avoid;
      page-break-after: avoid;
    }
    .answer-a-line {
      border-left: 1px solid #000;
      border-right: 1px solid #000;
      padding: 1.5px 8px;
      break-inside: avoid;
      page-break-inside: avoid;
    }
    .answer-a-line p {
      margin: 0 0 2px 0;
    }
    .mcq-answer-grid-section {
      column-span: all;
      -webkit-column-span: all;
      break-inside: avoid;
      page-break-inside: avoid;
    }
    .answer-meta-table, .mcq-answer-table {
      width: 100%;
      border-collapse: collapse;
    }
    .answer-meta-table td {
      font-size: ${Math.max(8.5, parseFloat(printFontSize) - 0.5)}pt !important;
    }
    .print-sheet-wrapper p, .print-sheet-wrapper div, .print-sheet-wrapper span:not(.katex *) {
      font-family: ${selectedFont.css} !important;
    }
    .katex {
      font-size: 1.03em !important;
    }
  </style>
</head>
<body>
  ${watermarkOverlayHtml}
  <div class="no-print-toolbar" style="position: sticky; top: 0; z-index: 999; background: #eef2ff; border-bottom: 1px solid #c7d2fe; padding: 8px 14px; display: flex; align-items: center; justify-content: space-between; font-family: sans-serif; margin-bottom: 12px;">
    <span style="font-weight: 700; color: #1e1b4b; font-size: 13px;">${escapeHtml(printTitle)}</span>
    <div style="display: flex; gap: 8px;">
      <button onclick="window.print()" style="background: #4338ca; color: #fff; border: none; padding: 6px 14px; border-radius: 6px; font-weight: 700; cursor: pointer; font-size: 13px;">প্রিন্ট / PDF সেভ করুন</button>
      <button onclick="window.close()" style="background: #fff; color: #334155; border: 1px solid #cbd5e1; padding: 6px 12px; border-radius: 6px; font-weight: 700; cursor: pointer; font-size: 13px;">বন্ধ করুন</button>
    </div>
  </div>
  <div class="print-sheet-wrapper">
    ${headerHtml}
    <div class="answer-qa-flow">
      ${bodyBoxesHtml}
    </div>
  </div>
  <style>@media print { .no-print-toolbar { display: none !important; } }</style>
  <script>
    setTimeout(function () {
      try {
        window.focus();
        window.print();
      } catch (e) {}
    }, 450);
  </script>
</body>
</html>`;

    setPrintSetupOpen(false);

    // Open dedicated print window so Radix Dialog FocusScope never freezes the main tab
    const printWin = window.open('', '_blank', 'width=980,height=820');
    if (printWin) {
      printWin.document.open();
      printWin.document.write(htmlDoc);
      printWin.document.close();
      return;
    }

    toast({
      variant: 'destructive',
      title: 'পপ-আপ ব্লক হয়েছে',
      description: 'ব্রাউজার থেকে পপ-আপ অনুমতি দিন অথবা "এডিটরে খুলুন ↗" বাটন ব্যবহার করে প্রিন্ট করুন।',
    });
  };

  const sourceTabs: Array<{ id: InputSourceMode; label: string; icon: React.ReactNode }> = [
    { id: 'selected', label: `সিলেক্ট করা (${toBengaliNumber(selectedQuestions.length)})`, icon: <CheckSquare className="w-3.5 h-3.5" /> },
    { id: 'chapter', label: 'বিষয় ও অধ্যায়', icon: <BookOpen className="w-3.5 h-3.5" /> },
    { id: 'saved', label: 'প্রজেক্টের ফাইল', icon: <FolderOpen className="w-3.5 h-3.5" /> },
    { id: 'upload', label: 'স্ক্যান PDF / ছবি', icon: <FileUp className="w-3.5 h-3.5" /> },
    { id: 'paste', label: 'প্রশ্ন পেস্ট / লিখুন', icon: <ClipboardList className="w-3.5 h-3.5" /> },
  ];

  return (
    <>
      <Dialog open={open} onOpenChange={(v) => { if (!isSolving) onOpenChange(v); }}>
        <DialogContent className="w-[calc(100vw-16px)] sm:w-[94vw] max-w-4xl top-[54%] sm:top-[calc(50%+34px)] max-h-[82vh] sm:max-h-[calc(100vh-105px)] overflow-y-auto overflow-x-hidden font-kalpurush bg-white p-3 sm:p-6 z-[110]">
          <DialogHeader className="border-b pb-3 min-w-0">
            <DialogTitle className="text-sm sm:text-lg font-black flex items-center gap-2 text-indigo-950 pr-6 leading-snug">
              <Sparkles className="w-4 h-4 sm:w-5 sm:h-5 text-amber-500 shrink-0" />
              <span>উত্তরপত্র AI — যেকোনো বিষয়ের নির্ভুল সমাধান তৈরি</span>
            </DialogTitle>
            <p className="text-[11px] sm:text-xs text-slate-600 font-bold leading-relaxed">
              শুধুমাত্র প্রশ্নের নিখুঁত সমাধান — প্রতিটি প্রশ্ন ও উত্তর ছক-বক্স ফরমেটে তৈরি, কাস্টম নামে সেভ ও কলাম/ফন্ট সেট করে প্রিন্ট করুন।
            </p>
          </DialogHeader>

          {step === 'input' ? (
            <div className="space-y-3 sm:space-y-4 py-2 text-xs w-full min-w-0">
              {/* Source Tabs */}
              <div className="grid grid-cols-2 sm:grid-cols-5 gap-1.5 bg-slate-100 p-1.5 rounded-xl border border-slate-200 w-full min-w-0">
                {sourceTabs.map((tab, idx) => (
                  <button
                    key={tab.id}
                    type="button"
                    onClick={() => setSourceMode(tab.id)}
                    className={cn(
                      'flex items-center justify-center gap-1.5 py-2 px-2 rounded-lg font-black text-[11px] transition-all w-full min-w-0',
                      idx === sourceTabs.length - 1 ? 'col-span-2 sm:col-span-1' : '',
                      sourceMode === tab.id
                        ? 'bg-indigo-600 text-white shadow-sm'
                        : 'text-slate-700 hover:bg-white'
                    )}
                  >
                    <span className="shrink-0">{tab.icon}</span>
                    <span className="truncate">{tab.label}</span>
                  </button>
                ))}
              </div>

              {/* Common Class/Subject Selector (for chapter, upload, paste) */}
              {(sourceMode === 'chapter' || sourceMode === 'upload' || sourceMode === 'paste') && (
                <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5 bg-slate-50 p-3 rounded-xl border border-slate-200">
                  <div className="space-y-1">
                    <label className="font-bold text-slate-700">শ্রেণি</label>
                    <Select value={formClassId} onValueChange={setFormClassId}>
                      <SelectTrigger className="h-8 text-xs font-bold bg-white"><SelectValue /></SelectTrigger>
                      <SelectContent side="bottom" align="start" collisionPadding={{ top: 90, bottom: 16 }} className="z-[200] max-h-56">
                        {CLASSES_LIST.map(c => (
                          <SelectItem key={c.id} value={c.id} className="text-xs font-bold">{c.label}</SelectItem>
                        ))}
                      </SelectContent>
                    </Select>
                  </div>

                  <div className="space-y-1">
                    <label className="font-bold text-slate-700">বিষয়</label>
                    <Select value={formSubject} onValueChange={setFormSubject}>
                      <SelectTrigger className="h-8 text-xs font-bold bg-white"><SelectValue /></SelectTrigger>
                      <SelectContent side="bottom" align="start" collisionPadding={{ top: 90, bottom: 16 }} className="z-[200] max-h-56">
                        {availableSubjects.map(s => (
                          <SelectItem key={s} value={s} className="text-xs font-bold">{s}</SelectItem>
                        ))}
                      </SelectContent>
                    </Select>
                  </div>

                  <div className="space-y-1">
                    <label className="font-bold text-slate-700">অধ্যায় (ঐচ্ছিক/নির্বাচিত)</label>
                    <Select value={formChapter} onValueChange={setFormChapter}>
                      <SelectTrigger className="h-8 text-xs font-bold bg-white">
                        <SelectValue placeholder="অধ্যায় নির্বাচন করুন" />
                      </SelectTrigger>
                      <SelectContent side="bottom" align="start" collisionPadding={{ top: 90, bottom: 16 }} className="z-[200] max-h-56">
                        {availableChapters.map(ch => (
                          <SelectItem key={ch} value={ch} className="text-xs font-bold">{ch}</SelectItem>
                        ))}
                      </SelectContent>
                    </Select>
                  </div>
                </div>
              )}

              {/* Mode 1: Selected Bank Questions */}
              {sourceMode === 'selected' && (
                <div className="p-4 rounded-xl bg-indigo-50 border border-indigo-200 space-y-2.5">
                  <div className="flex items-center justify-between flex-wrap gap-2">
                    <div className="font-black text-indigo-950 text-sm">
                      প্রশ্ন ব্যাংক থেকে নির্বাচিত প্রশ্ন: {toBengaliNumber(selectedQuestions.length)}টি
                    </div>
                    <Badge className="bg-indigo-600 text-white text-[11px]">
                      {selectedSubject} • {CLASS_LABEL_MAP[selectedClass] || ''}
                    </Badge>
                  </div>
                  {selectedQuestions.length === 0 ? (
                    <p className="text-rose-700 font-bold">
                      আপনি এখনো কোনো প্রশ্ন টিক চিহ্ন দিয়ে সিলেক্ট করেননি। প্রশ্ন তালিকা থেকে প্রশ্ন বাছাই করুন অথবা উপরের অন্য ট্যাব ব্যবহার করুন।
                    </p>
                  ) : (
                    <div className="max-h-44 overflow-y-auto space-y-1.5 bg-white p-2.5 rounded-lg border border-indigo-100">
                      {selectedQuestions.map((q, idx) => (
                        <div key={q.id} className="text-[11px] text-slate-700 border-b last:border-b-0 pb-1.5 flex gap-2">
                          <span className="font-black text-indigo-700 shrink-0">{toBengaliNumber(idx + 1)}।</span>
                          <span className="line-clamp-2 font-medium">{q.content.replace(/\s+/g, ' ')}</span>
                          {q.imageUrl && <Badge variant="outline" className="text-[10px] shrink-0 h-5">চিত্রসহ</Badge>}
                        </div>
                      ))}
                    </div>
                  )}
                </div>
              )}

              {/* Mode 2: Class + Subject + Chapter */}
              {sourceMode === 'chapter' && (
                <div className="p-4 rounded-xl bg-emerald-50/70 border border-emerald-200 space-y-3">
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                    <button
                      type="button"
                      onClick={() => setChapterSubMode('bank_items')}
                      className={cn(
                        'p-3 rounded-lg border text-left transition-all',
                        chapterSubMode === 'bank_items'
                          ? 'bg-white border-emerald-500 ring-2 ring-emerald-200 shadow-xs'
                          : 'bg-white/60 border-slate-200 hover:bg-white'
                      )}
                    >
                      <div className="font-black text-emerald-950">
                        প্রশ্ন ব্যাংকের এই অধ্যায়ের প্রশ্নগুলো সমাধান ({toBengaliNumber(chapterFilteredQuestions.length)}টি)
                      </div>
                      <p className="text-[11px] text-slate-600 mt-0.5 font-bold">
                        বর্তমান ফিল্টার করা অধ্যায়ের সব প্রশ্ন একসাথে সমাধান করবে।
                      </p>
                    </button>

                    <button
                      type="button"
                      onClick={() => setChapterSubMode('textbook_ai')}
                      className={cn(
                        'p-3 rounded-lg border text-left transition-all',
                        chapterSubMode === 'textbook_ai'
                          ? 'bg-white border-emerald-500 ring-2 ring-emerald-200 shadow-xs'
                          : 'bg-white/60 border-slate-200 hover:bg-white'
                      )}
                    >
                      <div className="font-black text-emerald-950">
                        পাঠ্যবই / অধ্যায়ের নির্দিষ্ট প্রশ্ন ও অনুশীলনী সমাধান
                      </div>
                      <p className="text-[11px] text-slate-600 mt-0.5 font-bold">
                        নির্বাচিত অধ্যায়ের অনুশীলনী বা বোর্ডের গুরুত্বপূর্ণ প্রশ্নের উত্তরপত্র।
                      </p>
                    </button>
                  </div>

                  {chapterSubMode === 'textbook_ai' && (
                    <div className="space-y-1">
                      <label className="font-bold text-slate-700">
                        নির্দিষ্ট অনুশীলনী বা প্রশ্নের নির্দেশনা (ঐচ্ছিক)
                      </label>
                      <Input
                        value={chapterCustomFocus}
                        onChange={e => setChapterCustomFocus(e.target.value)}
                        placeholder="যেমন: অনুশীলনী ৩.১ এর ১ থেকে ১০ নং অংক অথবা এই অধ্যায়ের সকল জ্ঞান ও অনুধাবনমূলক প্রশ্ন"
                        className="h-9 text-xs font-bold bg-white"
                      />
                    </div>
                  )}
                </div>
              )}

              {/* Mode 3: Saved Project Files (Class Dropdown -> Subject Dropdown -> Chapter Dropdown -> Saved Files List) */}
              {sourceMode === 'saved' && (
                <div className="p-2.5 sm:p-4 rounded-xl bg-amber-50/60 border border-amber-200 space-y-3 w-full min-w-0 overflow-hidden">
                  {loadingSavedFiles ? (
                    <div className="py-8 text-center text-slate-600 font-bold flex items-center justify-center gap-2">
                      <Loader2 className="w-4 h-4 animate-spin text-indigo-600" /> প্রজেক্টের বিষয় ও ফাইল লোড হচ্ছে...
                    </div>
                  ) : (
                    <>
                      {/* Cascading Dropdowns: 1. Class Dropdown -> 2. Subject Dropdown -> 3. Chapter Dropdown */}
                      <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5 bg-white p-2.5 sm:p-3 rounded-xl border border-amber-200 w-full min-w-0">
                        <div className="space-y-1 min-w-0 w-full">
                          <label className="font-black text-slate-800 flex items-center gap-1.5">
                            <BookOpen className="w-3.5 h-3.5 text-emerald-600 shrink-0" />
                            <span>১. শ্রেণি নির্বাচন করুন</span>
                          </label>
                          <Select
                            value={savedClassFilter}
                            onValueChange={(val) => {
                              setSavedClassFilter(val);
                              setSavedSubjectFilter('');
                              setSavedChapterFilter('');
                              setSelectedSavedFile(null);
                              setSavedSearch('');
                            }}
                          >
                            <SelectTrigger className="h-9 w-full min-w-0 text-xs font-bold bg-emerald-50/40 border-emerald-200 [&>span]:truncate">
                              <SelectValue placeholder="শ্রেণি বাছাই করুন..." />
                            </SelectTrigger>
                            <SelectContent side="bottom" align="start" collisionPadding={{ top: 90, bottom: 16 }} className="z-[200] max-h-56 max-w-[90vw]">
                              <SelectItem value="__all__" className="text-xs font-black text-emerald-700">
                                ★ সকল শ্রেণি ({toBengaliNumber(savedFiles.length)}টি ফাইল)
                              </SelectItem>
                              {savedClassesWithCounts.map(c => (
                                <SelectItem key={c.id} value={c.id} className="text-xs font-bold">
                                  {c.label} {c.count > 0 ? `(${toBengaliNumber(c.count)}টি)` : '(০টি)'}
                                </SelectItem>
                              ))}
                            </SelectContent>
                          </Select>
                        </div>

                        <div className="space-y-1 min-w-0 w-full">
                          <label className="font-black text-slate-800 flex items-center gap-1.5">
                            <BookOpen className="w-3.5 h-3.5 text-indigo-600 shrink-0" />
                            <span>২. বিষয় নির্বাচন করুন</span>
                          </label>
                          <Select
                            value={savedSubjectFilter}
                            onValueChange={(val) => {
                              setSavedSubjectFilter(val);
                              setSavedChapterFilter('');
                              setSelectedSavedFile(null);
                              setSavedSearch('');
                            }}
                          >
                            <SelectTrigger className="h-9 w-full min-w-0 text-xs font-bold bg-indigo-50/40 border-indigo-200 [&>span]:truncate">
                              <SelectValue placeholder="বিষয় বাছাই করুন..." />
                            </SelectTrigger>
                            <SelectContent side="bottom" align="start" collisionPadding={{ top: 90, bottom: 16 }} className="z-[200] max-h-56 max-w-[90vw]">
                              <SelectItem value="__all__" className="text-xs font-black text-indigo-700">
                                ★ সকল বিষয় ({toBengaliNumber(savedFilesForClass.length)}টি ফাইল)
                              </SelectItem>
                              {savedSubjectsList.map(s => (
                                <SelectItem key={s.name} value={s.name} className="text-xs font-bold">
                                  {s.name} {s.count > 0 ? `(${toBengaliNumber(s.count)}টি ফাইল)` : '(০টি)'}
                                </SelectItem>
                              ))}
                            </SelectContent>
                          </Select>
                        </div>

                        {savedSubjectFilter ? (
                          <div className="space-y-1 min-w-0 w-full">
                            <label className="font-black text-slate-800 flex items-center gap-1.5">
                              <FolderOpen className="w-3.5 h-3.5 text-amber-600 shrink-0" />
                              <span>৩. অধ্যায় নির্বাচন করুন</span>
                            </label>
                            <Select
                              value={savedChapterFilter}
                              onValueChange={(val) => {
                                setSavedChapterFilter(val);
                                setSelectedSavedFile(null);
                              }}
                            >
                              <SelectTrigger className="h-9 w-full min-w-0 text-xs font-bold bg-amber-50/50 border-amber-300 [&>span]:truncate">
                                <SelectValue placeholder="অধ্যায় বাছাই করুন..." />
                              </SelectTrigger>
                              <SelectContent side="bottom" align="start" collisionPadding={{ top: 90, bottom: 16 }} className="z-[200] max-h-56 max-w-[90vw]">
                                <SelectItem value="__all__" className="text-xs font-black text-amber-800">
                                  ★ এই বিষয়ের সকল অধ্যায়
                                </SelectItem>
                                {savedChaptersForSubject.map(ch => (
                                  <SelectItem key={ch.name} value={ch.name} className="text-xs font-bold">
                                    {ch.name} {ch.count > 0 ? `(${toBengaliNumber(ch.count)}টি)` : ''}
                                  </SelectItem>
                                ))}
                              </SelectContent>
                            </Select>
                          </div>
                        ) : (
                          <div className="flex items-center text-[11px] font-bold text-slate-500 bg-slate-50 px-3 py-2 rounded-lg border border-dashed border-slate-300 min-w-0">
                            বিষয় নির্বাচন করলে এখানে ঐ বিষয়ের অধ্যায়ের ড্রপডাউন আসবে।
                          </div>
                        )}
                      </div>

                      {/* Step 4: All Saved Files inside Selected Class, Subject & Chapter */}
                      {savedSubjectFilter && savedChapterFilter && (
                        <div className="space-y-2 w-full min-w-0">
                          <div className="flex items-center justify-between gap-2 flex-wrap w-full min-w-0">
                            <span className="font-black text-slate-800">
                              ৪. সংরক্ষিত ফাইলের তালিকা ({toBengaliNumber(filteredSavedFiles.length)}টি)
                            </span>
                            <div className="relative w-full sm:w-56 min-w-0">
                              <Search className="w-3.5 h-3.5 text-slate-400 absolute left-2.5 top-2" />
                              <Input
                                value={savedSearch}
                                onChange={e => setSavedSearch(e.target.value)}
                                placeholder="ফাইলের নাম খুঁজুন..."
                                className="h-7 w-full pl-8 text-[11px] font-bold bg-white"
                              />
                            </div>
                          </div>

                          {filteredSavedFiles.length === 0 ? (
                            <div className="py-6 text-center text-slate-600 font-bold bg-white rounded-lg border border-amber-200">
                              এই অধ্যায়ে কোনো সেভ করা ফাইল পাওয়া যায়নি। অন্য অধ্যায় বা &ldquo;সকল অধ্যায়&rdquo; নির্বাচন করে দেখতে পারেন।
                            </div>
                          ) : (
                            <div className="max-h-52 overflow-y-auto overflow-x-hidden space-y-1.5 bg-white p-1.5 sm:p-2 rounded-lg border border-amber-200 w-full min-w-0">
                              {filteredSavedFiles.map(file => {
                                const active = selectedSavedFile?.id === file.id && selectedSavedFile?.source === file.source;
                                return (
                                  <button
                                    key={`${file.source}-${file.id}`}
                                    type="button"
                                    onClick={() => handleSelectSavedFile(file)}
                                    className={cn(
                                      'w-full min-w-0 overflow-hidden text-left p-2 sm:p-2.5 rounded-lg border flex items-center justify-between gap-2 transition-all',
                                      active
                                        ? 'bg-indigo-50 border-indigo-500 ring-1 ring-indigo-300'
                                        : 'border-slate-200 hover:bg-slate-50'
                                    )}
                                  >
                                    <div className="min-w-0 flex-1 overflow-hidden">
                                      <div className="font-black text-slate-900 truncate text-xs">{file.title}</div>
                                      <div className="text-[11px] text-slate-600 font-bold truncate">
                                        {CLASS_LABEL_MAP[file.classId] || ''} {file.subject ? `• ${file.subject}` : ''}
                                        {file.chapter ? ` • ${file.chapter}` : ''}
                                        {file.questionCount ? ` • ${toBengaliNumber(file.questionCount)}টি প্রশ্ন` : ''}
                                      </div>
                                    </div>
                                    <Badge
                                      variant="outline"
                                      className={cn(
                                        'shrink-0 text-[10px] font-black',
                                        file.subType === 'answer_sheet'
                                          ? 'border-amber-400 text-amber-800 bg-amber-50'
                                          : file.source === 'questions'
                                          ? 'border-indigo-300 text-indigo-700 bg-indigo-50'
                                          : file.source === 'pdf-sheets'
                                          ? 'border-rose-300 text-rose-700 bg-rose-50'
                                          : 'border-emerald-300 text-emerald-700 bg-emerald-50'
                                      )}
                                    >
                                      {file.subType === 'answer_sheet'
                                        ? 'উত্তরপত্র'
                                        : file.source === 'questions'
                                        ? 'প্রশ্নপত্র'
                                        : file.source === 'pdf-sheets'
                                        ? 'PDF ফাইল'
                                        : 'শিট'}
                                    </Badge>
                                  </button>
                                );
                              })}
                            </div>
                          )}
                        </div>
                      )}

                      {selectedSavedFile?.source === 'pdf-sheets' && (
                        <div className="flex flex-wrap items-center gap-3 bg-white p-2.5 rounded-lg border border-amber-200">
                          <span className="font-bold text-slate-700">
                            PDF মোট পৃষ্ঠা: {toBengaliNumber(savedPdfTotalPages || 1)}টি — সমাধানের পৃষ্ঠা রেঞ্জ:
                          </span>
                          <div className="flex items-center gap-1.5">
                            <Input
                              value={savedPdfStartPage}
                              onChange={e => setSavedPdfStartPage(e.target.value)}
                              className="w-16 h-7 text-center text-xs font-bold"
                            />
                            <span>থেকে</span>
                            <Input
                              value={savedPdfEndPage}
                              onChange={e => setSavedPdfEndPage(e.target.value)}
                              className="w-16 h-7 text-center text-xs font-bold"
                            />
                          </div>
                        </div>
                      )}
                    </>
                  )}
                </div>
              )}

              {/* Mode 4: Upload Scanned PDF or Images */}
              {sourceMode === 'upload' && (
                <div className="p-4 rounded-xl bg-purple-50/70 border border-purple-200 space-y-3">
                  <div
                    onClick={() => uploadInputRef.current?.click()}
                    className="border-2 border-dashed border-purple-300 bg-white hover:bg-purple-50/40 transition-colors rounded-xl p-6 text-center cursor-pointer space-y-2"
                  >
                    <FileUp className="w-8 h-8 text-purple-600 mx-auto" />
                    <div className="font-black text-purple-950 text-sm">
                      স্ক্যান করা প্রশ্নপত্রের PDF অথবা ছবি (JPG/PNG) নির্বাচন করুন
                    </div>
                    <p className="text-[11px] text-slate-600 font-bold">
                      হাতে লেখা অংক, জ্যামিতিক চিত্র, বোর্ড প্রশ্ন বা গাইডের স্ক্যান করা ফাইল — একসাথে একাধিক ছবি সিলেক্ট করা যাবে।
                    </p>
                    <input
                      ref={uploadInputRef}
                      type="file"
                      accept="application/pdf,image/jpeg,image/jpg,image/png"
                      multiple
                      className="hidden"
                      onChange={e => handleUploadFilesChange(e.target.files)}
                    />
                  </div>

                  {uploadedFiles.length > 0 && (
                    <div className="bg-white p-3 rounded-lg border border-purple-200 flex flex-wrap items-center justify-between gap-3">
                      <div className="flex items-center gap-2 font-black text-slate-800">
                        <FileText className="w-4 h-4 text-purple-600" />
                        <span>
                          {uploadKind === 'pdf'
                            ? `${uploadedFiles[0].name} (মোট ${toBengaliNumber(totalPages)} পৃষ্ঠা)`
                            : `${toBengaliNumber(uploadedFiles.length)}টি ছবি সিলেক্ট হয়েছে`}
                        </span>
                      </div>

                      <div className="flex items-center gap-1.5 font-bold text-slate-700">
                        <span>পৃষ্ঠা:</span>
                        <Input
                          value={startPage}
                          onChange={e => setStartPage(e.target.value)}
                          className="w-14 h-7 text-center text-xs font-bold"
                        />
                        <span>থেকে</span>
                        <Input
                          value={endPage}
                          onChange={e => setEndPage(e.target.value)}
                          className="w-14 h-7 text-center text-xs font-bold"
                        />
                      </div>
                    </div>
                  )}
                </div>
              )}

              {/* Mode 5: Direct Paste / Type Questions */}
              {sourceMode === 'paste' && (
                <div className="space-y-2.5 bg-slate-50 p-3.5 rounded-xl border border-slate-200">
                  <div className="space-y-1">
                    <label className="font-bold text-slate-700">শিরোনাম / অধ্যায় (ঐচ্ছিক)</label>
                    <Input
                      value={pasteTopic}
                      onChange={e => setPasteTopic(e.target.value)}
                      placeholder="যেমন: অর্ধ-বার্ষিক পরীক্ষার সৃজনশীল প্রশ্ন সমাধান"
                      className="h-8 text-xs font-bold bg-white"
                    />
                  </div>
                  <div className="space-y-1">
                    <label className="font-bold text-slate-700">প্রশ্ন বা সম্পূর্ণ প্রশ্নপত্র এখানে পেস্ট / লিখুন</label>
                    <Textarea
                      value={pastedText}
                      onChange={e => setPastedText(e.target.value)}
                      placeholder="১। ...&#10;ক. ...&#10;খ. ...&#10;২। নিচের কোনটি মূলদ সংখ্যা? (ক) √2 (খ) √3 (গ) √4 (ঘ) π"
                      className="min-h-[160px] text-xs font-bold leading-relaxed bg-white"
                    />
                  </div>
                </div>
              )}

              {/* MCQ Style Option */}
              <div className="flex flex-wrap items-center justify-between gap-2 bg-slate-50 p-3 rounded-xl border border-slate-200">
                <span className="font-black text-slate-800">বহুনির্বাচনী (MCQ) উত্তরের ফরমেট:</span>
                <div className="flex items-center gap-2">
                  <button
                    type="button"
                    onClick={() => setMcqStyle('key_only')}
                    className={cn(
                      'px-3 py-1.5 rounded-lg font-bold border text-[11px]',
                      mcqStyle === 'key_only'
                        ? 'bg-indigo-600 text-white border-indigo-600'
                        : 'bg-white text-slate-700 border-slate-300'
                    )}
                  >
                    বোর্ড গ্রিড ছক (১। ক | ২। খ)
                  </button>
                  <button
                    type="button"
                    onClick={() => setMcqStyle('with_explanation')}
                    className={cn(
                      'px-3 py-1.5 rounded-lg font-bold border text-[11px]',
                      mcqStyle === 'with_explanation'
                        ? 'bg-indigo-600 text-white border-indigo-600'
                        : 'bg-white text-slate-700 border-slate-300'
                    )}
                  >
                    ছক + সংক্ষিপ্ত ব্যাখ্যা
                  </button>
                </div>
              </div>

              {isSolving && (
                <div className="p-3.5 rounded-xl bg-indigo-50 border border-indigo-200 space-y-2">
                  <div className="flex items-center justify-between font-black text-indigo-900">
                    <span className="flex items-center gap-2">
                      <Loader2 className="w-4 h-4 animate-spin text-indigo-600" />
                      {progressText || 'উত্তরপত্র তৈরি হচ্ছে...'}
                    </span>
                    <span>{toBengaliNumber(progressPercent)}%</span>
                  </div>
                  <div className="w-full bg-indigo-200/70 h-2 rounded-full overflow-hidden">
                    <div
                      className="bg-indigo-600 h-full transition-all duration-300"
                      style={{ width: `${progressPercent}%` }}
                    />
                  </div>
                </div>
              )}
            </div>
          ) : (
            <div className="space-y-3 py-2 text-xs">
              <div className="flex flex-wrap items-center justify-between gap-2 bg-emerald-50 border border-emerald-200 p-2.5 rounded-xl">
                <div className="flex items-center gap-2 font-black text-emerald-950">
                  <CheckCircle2 className="w-4 h-4 text-emerald-600" />
                  <span>
                    {resultMeta.subject} ({resultMeta.classLabel}) — {toBengaliNumber(qaItems.length)}টি প্রশ্ন ও উত্তর
                  </span>
                </div>
                <Button
                  variant="outline"
                  size="sm"
                  onClick={() => setStep('input')}
                  className="h-7 text-[11px] font-bold gap-1 bg-white"
                >
                  <ArrowLeft className="w-3.5 h-3.5" /> নতুন প্রশ্ন সমাধান করুন
                </Button>
              </div>

              {/* Save Name & Question Type Bar */}
              <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5 bg-slate-50 p-3 rounded-xl border border-slate-200">
                <div className="sm:col-span-2 space-y-1">
                  <label className="font-black text-slate-800">নির্দিষ্ট সংরক্ষণের নাম (ফাইল / PDF নাম)</label>
                  <Input
                    value={customSaveName}
                    onChange={e => setCustomSaveName(e.target.value)}
                    placeholder="উত্তরপত্রের নাম লিখুন..."
                    className="h-8 text-xs font-bold bg-white"
                  />
                </div>
                <div className="space-y-1">
                  <label className="font-black text-slate-800">প্রশ্নের ধরন (ছকের জন্য)</label>
                  <Input
                    value={resultMeta.questionType}
                    onChange={e => setResultMeta(prev => ({ ...prev, questionType: e.target.value }))}
                    placeholder="সৃজনশীল / MCQ / মিশ্র"
                    className="h-8 text-xs font-bold bg-white"
                  />
                </div>
              </div>

              {/* Boxed Answer Sheet Live Preview */}
              <div className="max-h-[50vh] overflow-y-auto p-4 sm:p-6 rounded-xl border border-slate-300 bg-white shadow-inner text-[13px] text-black math-rendered">
                <div dangerouslySetInnerHTML={{ __html: fullBoxedHtml }} />
              </div>
            </div>
          )}

          <DialogFooter className="border-t pt-3 gap-2 flex-wrap">
            {step === 'input' ? (
              <>
                <Button variant="outline" size="sm" onClick={() => onOpenChange(false)} disabled={isSolving}>
                  বাতিল
                </Button>
                <Button
                  size="sm"
                  onClick={handleGenerateAnswerSheet}
                  disabled={isSolving}
                  className="bg-indigo-600 hover:bg-indigo-700 text-white font-black px-5 gap-1.5"
                >
                  {isSolving ? <Loader2 className="w-4 h-4 animate-spin" /> : <Sparkles className="w-4 h-4" />}
                  {isSolving ? 'সমাধান তৈরি হচ্ছে...' : 'উত্তরপত্র তৈরি করুন'}
                </Button>
              </>
            ) : (
              <>
                <Button variant="outline" size="sm" onClick={handleCopySolution} className="font-bold gap-1.5">
                  <Copy className="w-3.5 h-3.5" /> কপি
                </Button>
                <Button
                  variant="outline"
                  size="sm"
                  onClick={handleSaveAnswerSheetWithCustomName}
                  disabled={isSavingDoc}
                  className="font-black gap-1.5 border-emerald-400 text-emerald-800 bg-emerald-50 hover:bg-emerald-100"
                >
                  {isSavingDoc ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Save className="w-3.5 h-3.5" />}
                  নির্দিষ্ট নামে সেভ করুন
                </Button>
                <Button
                  variant="outline"
                  size="sm"
                  onClick={handleOpenInLectureEditor}
                  className="font-bold gap-1.5 border-indigo-300 text-indigo-800 hover:bg-indigo-50"
                >
                  <BookOpen className="w-3.5 h-3.5" /> এডিটরে খুলুন ↗
                </Button>
                <Button
                  size="sm"
                  onClick={() => setPrintSetupOpen(true)}
                  className="bg-indigo-600 hover:bg-indigo-700 text-white font-black px-5 gap-1.5"
                >
                  <Printer className="w-4 h-4" /> প্রিন্ট করুন
                </Button>
              </>
            )}
          </DialogFooter>
        </DialogContent>
      </Dialog>

      {/* Print Setup Popup (Font, Columns & Watermark Configuration before Printing) */}
      <Dialog open={printSetupOpen} onOpenChange={setPrintSetupOpen}>
        <DialogContent className="w-[calc(100vw-16px)] sm:w-full max-w-md top-[54%] sm:top-[calc(50%+34px)] max-h-[82vh] sm:max-h-[calc(100vh-105px)] overflow-y-auto font-kalpurush bg-white p-5 z-[160]">
          <DialogHeader className="border-b pb-2.5">
            <DialogTitle className="text-base font-black flex items-center gap-2 text-indigo-950">
              <SlidersHorizontal className="w-4 h-4 text-indigo-600" />
              উত্তরপত্র প্রিন্ট সেটআপ (ফন্ট, কলাম ও জলছাপ)
            </DialogTitle>
          </DialogHeader>

          <div className="space-y-4 py-2 text-xs">
            <div className="space-y-1">
              <label className="font-black text-slate-800">PDF / প্রিন্ট ফাইলের নাম</label>
              <Input
                value={customSaveName}
                onChange={e => setCustomSaveName(e.target.value)}
                className="h-8 text-xs font-bold"
              />
            </div>

            <div className="grid grid-cols-2 gap-3">
              <div className="space-y-1">
                <label className="font-black text-slate-800 flex items-center gap-1">
                  <Type className="w-3.5 h-3.5 text-indigo-600" /> ফন্ট নির্বাচন
                </label>
                <Select value={printFontId} onValueChange={setPrintFontId}>
                  <SelectTrigger className="h-9 text-xs font-bold"><SelectValue /></SelectTrigger>
                  <SelectContent side="bottom" align="start" collisionPadding={{ top: 90, bottom: 16 }} className="z-[200] max-h-56">
                    {PRINT_FONT_OPTIONS.map(f => (
                      <SelectItem key={f.id} value={f.id} className="text-xs font-bold">
                        {f.label}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </div>

              <div className="space-y-1">
                <label className="font-black text-slate-800">ফন্ট সাইজ (pt)</label>
                <Select value={printFontSize} onValueChange={setPrintFontSize}>
                  <SelectTrigger className="h-9 text-xs font-bold"><SelectValue /></SelectTrigger>
                  <SelectContent side="bottom" align="start" collisionPadding={{ top: 90, bottom: 16 }} className="z-[200] max-h-56">
                    {PRINT_SIZE_OPTIONS.map(sz => (
                      <SelectItem key={sz} value={sz} className="text-xs font-bold">
                        {sz} pt
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </div>
            </div>

            <div className="space-y-1.5">
              <label className="font-black text-slate-800 flex items-center gap-1">
                <Columns className="w-3.5 h-3.5 text-indigo-600" /> কলাম সংখ্যা নির্বাচন
              </label>
              <div className="grid grid-cols-3 gap-2">
                {([1, 2, 3] as const).map(cols => (
                  <button
                    key={cols}
                    type="button"
                    onClick={() => setPrintColumns(cols)}
                    className={cn(
                      'py-2 px-3 rounded-lg border font-black text-xs transition-all',
                      printColumns === cols
                        ? 'bg-indigo-600 text-white border-indigo-600 shadow-xs'
                        : 'bg-slate-50 text-slate-700 border-slate-300 hover:bg-slate-100'
                    )}
                  >
                    {toBengaliNumber(cols)} কলাম
                  </button>
                ))}
              </div>
              {printColumns > 1 && (
                <label className="flex items-center gap-2 pt-1 cursor-pointer select-none font-bold text-slate-700">
                  <input
                    type="checkbox"
                    checked={printColumnRule}
                    onChange={e => setPrintColumnRule(e.target.checked)}
                    className="w-4 h-4 accent-indigo-600 rounded"
                  />
                  কলামের মাঝে বিভাজক দাগ দেখান
                </label>
              )}
            </div>

            <div className="grid grid-cols-2 gap-3">
              <div className="space-y-1">
                <label className="font-black text-slate-800">কাগজের দিক (A4)</label>
                <Select value={printOrientation} onValueChange={(v: 'portrait' | 'landscape') => setPrintOrientation(v)}>
                  <SelectTrigger className="h-8 text-xs font-bold"><SelectValue /></SelectTrigger>
                  <SelectContent side="bottom" align="start" collisionPadding={{ top: 90, bottom: 16 }} className="z-[200] max-h-56">
                    <SelectItem value="portrait" className="text-xs font-bold">খাড়া (Portrait)</SelectItem>
                    <SelectItem value="landscape" className="text-xs font-bold">আড়াআড়ি (Landscape)</SelectItem>
                  </SelectContent>
                </Select>
              </div>

              <div className="space-y-1">
                <label className="font-black text-slate-800">চারপাশের মার্জিন</label>
                <Select value={printMarginMm} onValueChange={setPrintMarginMm}>
                  <SelectTrigger className="h-8 text-xs font-bold"><SelectValue /></SelectTrigger>
                  <SelectContent side="bottom" align="start" collisionPadding={{ top: 90, bottom: 16 }} className="z-[200] max-h-56">
                    <SelectItem value="6" className="text-xs font-bold">সরু (৬ mm)</SelectItem>
                    <SelectItem value="10" className="text-xs font-bold">সাধারণ (১০ mm)</SelectItem>
                    <SelectItem value="14" className="text-xs font-bold">প্রশস্ত (১৪ mm)</SelectItem>
                  </SelectContent>
                </Select>
              </div>
            </div>

            {/* Watermark Settings Section */}
            <div className="p-3 rounded-xl bg-slate-50 border border-slate-200 space-y-2.5">
              <label className="flex items-center justify-between cursor-pointer select-none">
                <span className="font-black text-slate-800">জলছাপ (Watermark) যুক্ত করুন</span>
                <input
                  type="checkbox"
                  checked={printWatermarkEnabled}
                  onChange={e => setPrintWatermarkEnabled(e.target.checked)}
                  className="w-4 h-4 accent-indigo-600 rounded cursor-pointer"
                />
              </label>

              {printWatermarkEnabled && (
                <div className="space-y-2.5 pt-1 border-t border-slate-200">
                  <div className="grid grid-cols-2 gap-2">
                    <button
                      type="button"
                      onClick={() => setPrintWatermarkType('text')}
                      className={cn(
                        'py-1.5 px-2 rounded-lg border font-bold text-[11px]',
                        printWatermarkType === 'text'
                          ? 'bg-indigo-600 text-white border-indigo-600'
                          : 'bg-white text-slate-700 border-slate-300'
                      )}
                    >
                      টেক্সট জলছাপ
                    </button>
                    <button
                      type="button"
                      onClick={() => setPrintWatermarkType('image')}
                      className={cn(
                        'py-1.5 px-2 rounded-lg border font-bold text-[11px]',
                        printWatermarkType === 'image'
                          ? 'bg-indigo-600 text-white border-indigo-600'
                          : 'bg-white text-slate-700 border-slate-300'
                      )}
                    >
                      লোগো / ছবি জলছাপ
                    </button>
                  </div>

                  {printWatermarkType === 'text' ? (
                    <div className="space-y-2">
                      <div className="space-y-1">
                        <label className="font-bold text-slate-700">জলছাপের লেখা</label>
                        <Input
                          value={printWatermarkText}
                          onChange={e => setPrintWatermarkText(e.target.value)}
                          placeholder="যেমন: টপ গ্রেড টিউটোরিয়ালস"
                          className="h-8 text-xs font-bold bg-white"
                        />
                      </div>
                      <div className="grid grid-cols-3 gap-2">
                        <div className="space-y-1">
                          <label className="font-bold text-slate-700">সাইজ</label>
                          <Select value={printWatermarkFontSize} onValueChange={setPrintWatermarkFontSize}>
                            <SelectTrigger className="h-8 text-xs font-bold bg-white"><SelectValue /></SelectTrigger>
                            <SelectContent side="bottom" align="start" collisionPadding={{ top: 90, bottom: 16 }} className="z-[200] max-h-56">
                              <SelectItem value="44" className="text-xs font-bold">ছোট (44px)</SelectItem>
                              <SelectItem value="64" className="text-xs font-bold">মাঝারি (64px)</SelectItem>
                              <SelectItem value="84" className="text-xs font-bold">বড় (84px)</SelectItem>
                              <SelectItem value="104" className="text-xs font-bold">অতি বড় (104px)</SelectItem>
                            </SelectContent>
                          </Select>
                        </div>
                        <div className="space-y-1">
                          <label className="font-bold text-slate-700">ঘূর্ণন</label>
                          <Select value={printWatermarkRotation} onValueChange={setPrintWatermarkRotation}>
                            <SelectTrigger className="h-8 text-xs font-bold bg-white"><SelectValue /></SelectTrigger>
                            <SelectContent side="bottom" align="start" collisionPadding={{ top: 90, bottom: 16 }} className="z-[200] max-h-56">
                              <SelectItem value="-45" className="text-xs font-bold">বাঁকা (-45°)</SelectItem>
                              <SelectItem value="-30" className="text-xs font-bold">হালকা বাঁকা</SelectItem>
                              <SelectItem value="0" className="text-xs font-bold">সোজা (0°)</SelectItem>
                            </SelectContent>
                          </Select>
                        </div>
                        <div className="space-y-1">
                          <label className="font-bold text-slate-700">স্বচ্ছতা</label>
                          <Select value={printWatermarkOpacity} onValueChange={setPrintWatermarkOpacity}>
                            <SelectTrigger className="h-8 text-xs font-bold bg-white"><SelectValue /></SelectTrigger>
                            <SelectContent side="bottom" align="start" collisionPadding={{ top: 90, bottom: 16 }} className="z-[200] max-h-56">
                              <SelectItem value="6" className="text-xs font-bold">হালকা (৬%)</SelectItem>
                              <SelectItem value="12" className="text-xs font-bold">স্বাভাবিক (১২%)</SelectItem>
                              <SelectItem value="20" className="text-xs font-bold">গাঢ় (২০%)</SelectItem>
                              <SelectItem value="30" className="text-xs font-bold">অধিক (৩০%)</SelectItem>
                            </SelectContent>
                          </Select>
                        </div>
                      </div>
                    </div>
                  ) : (
                    <div className="space-y-2">
                      <div className="flex items-center gap-2">
                        <Button
                          type="button"
                          variant="outline"
                          size="sm"
                          onClick={() => watermarkInputRef.current?.click()}
                          className="h-8 text-xs font-bold bg-white gap-1.5"
                        >
                          <FileUp className="w-3.5 h-3.5 text-indigo-600" />
                          {printWatermarkImageUrl ? 'অন্য ছবি বাছাই' : 'লোগো / ছবি আপলোড'}
                        </Button>
                        {printWatermarkImageUrl && (
                          <span className="text-[11px] font-bold text-emerald-700">ছবি যুক্ত হয়েছে</span>
                        )}
                        <input
                          ref={watermarkInputRef}
                          type="file"
                          accept="image/png,image/jpeg,image/jpg,image/webp"
                          className="hidden"
                          onChange={async (e) => {
                            const f = e.target.files?.[0];
                            if (!f) return;
                            try {
                              const dataUri = await normalizeImageToDataUri(f);
                              setPrintWatermarkImageUrl(dataUri);
                            } catch {
                              toast({ variant: 'destructive', title: 'ছবি পড়া যায়নি' });
                            }
                          }}
                        />
                      </div>
                      <div className="grid grid-cols-3 gap-2">
                        <div className="space-y-1">
                          <label className="font-bold text-slate-700">ছবির আকার</label>
                          <Select value={printWatermarkImageSize} onValueChange={setPrintWatermarkImageSize}>
                            <SelectTrigger className="h-8 text-xs font-bold bg-white"><SelectValue /></SelectTrigger>
                            <SelectContent side="bottom" align="start" collisionPadding={{ top: 90, bottom: 16 }} className="z-[200] max-h-56">
                              <SelectItem value="35" className="text-xs font-bold">ছোট (৩৫%)</SelectItem>
                              <SelectItem value="50" className="text-xs font-bold">মাঝারি (৫০%)</SelectItem>
                              <SelectItem value="70" className="text-xs font-bold">বড় (৭০%)</SelectItem>
                            </SelectContent>
                          </Select>
                        </div>
                        <div className="space-y-1">
                          <label className="font-bold text-slate-700">ঘূর্ণন</label>
                          <Select value={printWatermarkRotation} onValueChange={setPrintWatermarkRotation}>
                            <SelectTrigger className="h-8 text-xs font-bold bg-white"><SelectValue /></SelectTrigger>
                            <SelectContent side="bottom" align="start" collisionPadding={{ top: 90, bottom: 16 }} className="z-[200] max-h-56">
                              <SelectItem value="0" className="text-xs font-bold">সোজা (0°)</SelectItem>
                              <SelectItem value="-45" className="text-xs font-bold">বাঁকা (-45°)</SelectItem>
                            </SelectContent>
                          </Select>
                        </div>
                        <div className="space-y-1">
                          <label className="font-bold text-slate-700">স্বচ্ছতা</label>
                          <Select value={printWatermarkOpacity} onValueChange={setPrintWatermarkOpacity}>
                            <SelectTrigger className="h-8 text-xs font-bold bg-white"><SelectValue /></SelectTrigger>
                            <SelectContent side="bottom" align="start" collisionPadding={{ top: 90, bottom: 16 }} className="z-[200] max-h-56">
                              <SelectItem value="8" className="text-xs font-bold">হালকা (৮%)</SelectItem>
                              <SelectItem value="12" className="text-xs font-bold">স্বাভাবিক (১২%)</SelectItem>
                              <SelectItem value="20" className="text-xs font-bold">গাঢ় (২০%)</SelectItem>
                            </SelectContent>
                          </Select>
                        </div>
                      </div>
                    </div>
                  )}
                </div>
              )}
            </div>
          </div>

          <DialogFooter className="border-t pt-3 gap-2">
            <Button variant="outline" size="sm" onClick={() => setPrintSetupOpen(false)}>
              বাতিল
            </Button>
            <Button
              size="sm"
              onClick={handleExecutePrint}
              className="bg-indigo-600 hover:bg-indigo-700 text-white font-black px-5 gap-1.5"
            >
              <Printer className="w-4 h-4" /> প্রিন্ট / PDF সেভ করুন
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </>
  );
}
