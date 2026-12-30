'use client';

import React, { useState, useEffect, useMemo, useCallback } from 'react';
import { useRouter } from 'next/navigation';
import Link from 'next/link';
import { 
  FileText, 
  Printer, 
  ArrowLeft, 
  CheckSquare, 
  Square, 
  Plus, 
  Trash2, 
  BrainCircuit, 
  Sparkles, 
  Filter, 
  BookOpen, 
  Download, 
  CheckCircle2, 
  Layers, 
  Search,
  Settings2,
  Columns,
  Type,
  SlidersHorizontal,
  Split,
  Cloud,
  RefreshCw,
  FileUp,
  Hash,
  Droplets,
  Pencil,
  X,
  Eye,
  Save,
  ShieldAlert,
  AlertTriangle,
  ArrowRightLeft
} from 'lucide-react';
import { BoardPdfUploadDialog } from '@/components/question-bank/BoardPdfUploadDialog';
import { AnswerSheetAiDialog } from '@/components/question-bank/AnswerSheetAiDialog';
import { QuestionAuditDialog } from '@/components/question-bank/QuestionAuditDialog';
import {
  auditBankQuestions,
  getExtraDuplicateIds,
  normalizeUnicodeBn,
  QuestionAuditIssue,
  QuestionAuditResult,
} from '@/lib/question-bank-audit';
import { Button } from '@/components/ui/button';
import { Card, CardContent } from '@/components/ui/card';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import { Input } from '@/components/ui/input';
import { useAuth } from '@/hooks/useAuth';
import { PermissionNotice } from '@/components/PermissionNotice';
import { Textarea } from '@/components/ui/textarea';
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogFooter } from '@/components/ui/dialog';
import { useToast } from '@/hooks/use-toast';
import { 
  BankQuestion, 
  getBankQuestions, 
  loadBankFromIndexedDbCacheAsync,
  loadLocalApiBankSeedAsync,
  addQuestionsToBank, 
  addQuestionsToBankAsync,
  updateQuestionInBank,
  updateQuestionInBankAsync,
  batchUpdateQuestionsChapterInBank,
  deleteQuestionFromBank,
  deleteQuestionFromBankAsync,
  batchDeleteQuestionsFromBank,
  batchDeleteQuestionsFromBankDetailed,
  syncPendingBankQuestionsInBackground,
  syncBankWithServerDetailed,
  subscribeToBankQuestions,
  normalizeText 
} from '@/lib/question-bank-storage';
import { getSubjectCategory } from '@/lib/subject-utils';
import { isSameCurriculumClass } from '@/lib/question-bank-serials';
import { CHAPTERS_DATA } from '@/lib/subject-chapters';
import { toBengaliNumber, cn } from '@/lib/utils';
import { useFirestore, useDoc, useUser } from '@/firebase';
import { doc, addDoc, collection, serverTimestamp } from 'firebase/firestore';
import { generatePdfDataUriFromElements } from '@/lib/dom-to-pdf';
import 'katex/dist/katex.min.css';
import { formatMathToHtml, isMarkdownTableLine, renderMarkdownTableBlock } from '@/lib/math-formatter';

// Font & Typography configuration for board print - starts from 8px as requested!
const FONT_SIZE_CONFIG: Record<string, { label: string; font: string; line: string; serial: string }> = {
  '8': { label: '৮ px (অতি ক্ষুদ্র)', font: '8px', line: '1.2', serial: '9px' },
  '9': { label: '৯ px (ক্ষুদ্র)', font: '9px', line: '1.25', serial: '10px' },
  '10': { label: '১০ px (খুব ছোট)', font: '10px', line: '1.3', serial: '11px' },
  '11': { label: '১১ px (ছোট)', font: '11px', line: '1.35', serial: '12px' },
  '12': { label: '১২ px (পরিমিত)', font: '12px', line: '1.4', serial: '13px' },
  '13': { label: '১৩ px (স্বাভাবিক - বোর্ড মান)', font: '13px', line: '1.45', serial: '14px' },
  '14': { label: '১৪ px (বড়)', font: '14px', line: '1.5', serial: '15px' },
  '15': { label: '১৫ px (অনেক বড়)', font: '15px', line: '1.55', serial: '16px' },
  '16': { label: '১৬ px (সর্বোচ্চ বড়)', font: '16px', line: '1.6', serial: '17px' },
};

const FONT_FAMILY_CONFIG = {
  kalpurush: { label: 'কালপুরুষ (Kalpurush - ডিফল্ট)', font: "'Kalpurush', 'Inter', sans-serif" },
  solaiman: { label: 'সোলাইমান লিপি (SolaimanLipi)', font: "'SolaimanLipi', 'Kalpurush', sans-serif" },
  nikosh: { label: 'নিকোশ (Nikosh)', font: "'Nikosh', 'Kalpurush', sans-serif" },
  sans: { label: 'আধুনিক বাংলা (System Sans)', font: "'Inter', -apple-system, BlinkMacSystemFont, sans-serif" }
};

const LINE_SPACING_CONFIG = {
  compact: { label: 'আঁটসাঁট / কম্প্যাক্ট', line: '1.25' },
  normal: { label: 'স্বাভাবিক (বোর্ড মান)', line: '1.45' },
  relaxed: { label: 'আরামদায়ক (বেশি ফাঁকা)', line: '1.65' }
};

const MATH_SCIENCE_SYMBOLS: Array<{ label: string; insert: string; title: string }> = [
  { label: '+', insert: '+', title: 'যোগ' },
  { label: '−', insert: '-', title: 'বিয়োগ' },
  { label: '×', insert: '×', title: 'গুণ' },
  { label: '÷', insert: '÷', title: 'ভাগ' },
  { label: '=', insert: '=', title: 'সমান' },
  { label: '≠', insert: '≠', title: 'অসমান' },
  { label: '≤', insert: '≤', title: 'ক্ষুদ্রতর বা সমান' },
  { label: '≥', insert: '≥', title: 'বৃহত্তর বা সমান' },
  { label: '±', insert: '±', title: 'প্লাস-মাইনাস' },
  { label: '√', insert: '√', title: 'বর্গমূল' },
  { label: '∛', insert: '∛', title: 'ঘনমূল' },
  { label: 'π', insert: 'π', title: 'পাই' },
  { label: 'θ', insert: 'θ', title: 'থিটা' },
  { label: 'α', insert: 'α', title: 'আলফা' },
  { label: 'β', insert: 'β', title: 'বিটা' },
  { label: 'γ', insert: 'γ', title: 'গামা' },
  { label: 'Δ', insert: 'Δ', title: 'ডেল্টা' },
  { label: 'Σ', insert: 'Σ', title: 'সামেশন' },
  { label: 'Ω', insert: 'Ω', title: 'ওহম' },
  { label: '∞', insert: '∞', title: 'অসীম' },
  { label: '∫', insert: '∫', title: 'ইন্টিগ্রাল' },
  { label: '∠', insert: '∠', title: 'কোণ' },
  { label: '°', insert: '°', title: 'ডিগ্রি' },
  { label: '⊥', insert: '⊥', title: 'লম্ব' },
  { label: '∥', insert: '∥', title: 'সমান্তরাল' },
  { label: '△', insert: '△', title: 'ত্রিভুজ' },
  { label: '≈', insert: '≈', title: 'প্রায় সমান' },
  { label: '≡', insert: '≡', title: 'সর্বসম' },
  { label: '∈', insert: '∈', title: 'উপাদান' },
  { label: '∪', insert: '∪', title: 'সংযোগ' },
  { label: '∩', insert: '∩', title: 'ছেদ' },
  { label: '→', insert: '→', title: 'তীর চিহ্ন' },
  { label: '⇒', insert: '⇒', title: 'ইমপ্লাইজ' },
  { label: '⇔', insert: '⇔', title: 'উভমুখী' },
  { label: '²', insert: '²', title: 'বর্গ (Square)' },
  { label: '³', insert: '³', title: 'ঘন (Cube)' },
  { label: '₀', insert: '₀', title: 'সাবস্ক্রিপ্ট ০' },
  { label: '₁', insert: '₁', title: 'সাবস্ক্রিপ্ট ১' },
  { label: '₂', insert: '₂', title: 'সাবস্ক্রিপ্ট ২' },
  { label: '₃', insert: '₃', title: 'সাবস্ক্রিপ্ট ৩' },
  { label: '₄', insert: '₄', title: 'সাবস্ক্রিপ্ট ৪' },
  { label: 'H₂O', insert: 'H₂O', title: 'পানি' },
  { label: 'CO₂', insert: 'CO₂', title: 'কার্বন ডাই অক্সাইড' },
  { label: 'H₂SO₄', insert: 'H₂SO₄', title: 'সালফিউরিক এসিড' },
  { label: 'ভগ্নাংশ', insert: '$\\frac{a}{b}$', title: 'LaTeX ভগ্নাংশ' },
  { label: 'রুট', insert: '$\\sqrt{x}$', title: 'LaTeX বর্গমূল' },
  { label: 'পাওয়ার', insert: '$x^{n}$', title: 'LaTeX পাওয়ার' },
  { label: '$...$', insert: '$  $', title: 'LaTeX সূত্র ব্লক' },
];

const CLASSES = [
  { id: '6', label: '৬ষ্ঠ' },
  { id: '7', label: '৭ম' },
  { id: '8', label: '৮ম' },
  { id: '9', label: '৯ম' },
  { id: '10', label: '১০ম' },
];

/**
 * Intelligent chapter normalization and matching.
 * Handles variations like:
 * "১ম অধ্যায়: বাস্তব সংখ্যা" <-> "প্রথম অধ্যায়: বাস্তব সংখ্যা" <-> "বাস্তব সংখ্যা"
 */
function canonicalizeChapter(ch?: string): string {
  if (!ch) return '';
  let s = normalizeUnicodeBn(ch).trim().toLowerCase();

  // Standardize ordinal numbers and words into digits
  s = s
    .replace(/(^|[^০-৯0-9])(প্রথম|১ম|1st|১|1)([^০-৯0-9]|$)/g, '$1#1#$3')
    .replace(/(^|[^০-৯0-9])(দ্বিতীয়|২য়|2nd|২|2)([^০-৯0-9]|$)/g, '$1#2#$3')
    .replace(/(^|[^০-৯0-9])(তৃতীয়|৩য়|3rd|৩|3)([^০-৯0-9]|$)/g, '$1#3#$3')
    .replace(/(^|[^০-৯0-9])(চতুর্থ|৪র্থ|4th|৪|4)([^০-৯0-9]|$)/g, '$1#4#$3')
    .replace(/(^|[^০-৯0-9])(পঞ্চম|৫ম|5th|৫|5)([^০-৯0-9]|$)/g, '$1#5#$3')
    .replace(/(^|[^০-৯0-9])(ষষ্ঠ|৬ষ্ঠ|6th|৬|6)([^০-৯0-9]|$)/g, '$1#6#$3')
    .replace(/(^|[^০-৯0-9])(সপ্তম|৭ম|7th|৭|7)([^০-৯0-9]|$)/g, '$1#7#$3')
    .replace(/(^|[^০-৯0-9])(অষ্টম|৮ম|8th|৮|8)([^০-৯0-9]|$)/g, '$1#8#$3')
    .replace(/(^|[^০-৯0-9])(নবম|৯ম|9th|৯|9)([^০-৯0-9]|$)/g, '$1#9#$3')
    .replace(/(^|[^০-৯0-9])(দশম|১০ম|10th|১০|10)([^০-৯0-9]|$)/g, '$1#10#$3')
    .replace(/(^|[^০-৯0-9])(একাদশ|১১শ|11th|১১|11)([^০-৯0-9]|$)/g, '$1#11#$3')
    .replace(/(^|[^০-৯0-9])(দ্বাদশ|১২শ|12th|১২|12)([^০-৯0-9]|$)/g, '$1#12#$3')
    .replace(/(^|[^০-৯0-9])(ত্রয়োদশ|ত্রয়োদশ|১৩শ|13th|১৩|13)([^০-৯0-9]|$)/g, '$1#13#$3')
    .replace(/(^|[^০-৯0-9])(চতুর্দশ|১৪শ|14th|১৪|14)([^০-৯0-9]|$)/g, '$1#14#$3')
    .replace(/(^|[^০-৯0-9])(পঞ্চদশ|১৫শ|15th|১৫|15)([^০-৯0-9]|$)/g, '$1#15#$3')
    .replace(/(^|[^০-৯0-9])(ষোড়শ|ষোড়শ|১৬শ|16th|১৬|16)([^০-৯0-9]|$)/g, '$1#16#$3')
    .replace(/(^|[^০-৯0-9])(সপ্তদশ|১৭শ|17th|১৭|17)([^০-৯0-9]|$)/g, '$1#17#$3');

  // Strip prefixes like "অধ্যায়", "অধ্যায়", "chapter", colons, and spaces
  s = s.replace(/অধ্যায়|অধ্যায়|chapter|lesson/gi, '');
  s = s.replace(/[:\-–—.,]/g, ' ');
  s = s.replace(/\s+/g, ' ').trim();
  return s;
}

function isSameChapter(a?: string, b?: string): boolean {
  if (!a || !b) return false;
  if (a === b) return true;
  const ca = canonicalizeChapter(a);
  const cb = canonicalizeChapter(b);
  if (ca === cb) return true;
  const strippedA = ca.replace(/#[0-9]+#/g, '').trim();
  const strippedB = cb.replace(/#[0-9]+#/g, '').trim();
  if (strippedA && strippedB && (strippedA === strippedB || strippedA.includes(strippedB) || strippedB.includes(strippedA))) {
    return true;
  }
  return false;
}

/**
 * Format questions for board display:
 * - Separates sub-questions (ক, খ, গ, ঘ) and aligns their marks (২, ৪, ৪)
 * - Math CQ standard marks: ক=২, খ=৪, গ=৪
 * - Science / Other subjects CQ standard marks: ক=১, খ=২, গ=৩, ঘ=৪
 * - For Short Questions (isShortQuestion = true): Trailing marks like [২] are completely stripped as per board standard!
 */
function formatContentWithBoardMarks(
  content: string, 
  options?: { subject?: string; isShortQuestion?: boolean; trailingMark?: string }
): string {
  if (!content) return '';
  // Strip any duplicate leading serial number like "১। " or "১. " or "1. " from start
    // Strip HTML from content (handles old data saved as HTML from DOM)
  const stripHtml = (s: string) => s
    .replace(/<br\s*\/?>/gi, '\n')
    .replace(/<div[^>]*>/gi, '\n')
    .replace(/<\/div>/gi, '')
    .replace(/<[^>]+>/g, '')
    .replace(/&amp;/g, '&')
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>')
    .replace(/&nbsp;/g, ' ');
  let cleaned = stripHtml(content).replace(/^[\u09E6-\u09EF0-9]+[\u09F7.)]/g, '').trim();

  // Strip ALL embedded bracket marks [২], [2] etc. ALWAYS to prevent double marks in display
  cleaned = cleaned.replace(/\[\s*[০-৯0-9]+\s*\]/g, '').trim();

  // For short questions, also strip trailing digit marks
  if (options?.isShortQuestion) {
    cleaned = cleaned
      .replace(/\(\s*[০-৯0-9]+\s*\)/g, '')
      .replace(/([।.])\s*[১-৯1-9][০-৯0-9]?\s*$/gm, '$1')
      .trim();
  }

  // Pre-process: merge orphan number-only lines (broken fraction remnants from old data)
  // e.g. content line "ক. x +" then next line "1" then "x" → join to "ক. x + 1 x"
  const rawParts = cleaned.split(/\r?\n/).map(l => l.trim());
  const mergedParts: string[] = [];
  for (let i = 0; i < rawParts.length; i++) {
    const part = rawParts[i];
    if (!part) continue;
    // If this line is ONLY digits/numbers (orphan fraction line), join with previous
    const isOrphan = /^[০-৯\d]+$/.test(part) || (/^[০-৯\d\s+\-*/=.]+$/.test(part) && part.trim().length <= 5);
    const isSubQ = /^[ক-ঘa-d][.)।]/.test(part);
    if (isOrphan && !isSubQ && !isMarkdownTableLine(part) && mergedParts.length > 0 && !isMarkdownTableLine(mergedParts[mergedParts.length - 1])) {
      mergedParts[mergedParts.length - 1] += ' ' + part;
    } else {
      mergedParts.push(part);
    }
  }
  const rawLines = mergedParts.filter(Boolean);

  const rendered: string[] = [];
  let shortMarkAppended = false;
  for (let i = 0; i < rawLines.length; i++) {
    if (isMarkdownTableLine(rawLines[i])) {
      const tableBlock: string[] = [rawLines[i]];
      let j = i + 1;
      while (j < rawLines.length && isMarkdownTableLine(rawLines[j])) {
        tableBlock.push(rawLines[j]);
        j++;
      }
      if (tableBlock.length >= 2) {
        rendered.push(renderMarkdownTableBlock(tableBlock));
        i = j - 1;
        continue;
      }
    }

    const line = rawLines[i];
    // Short Question: render clean text without any trailing marks
    if (options?.isShortQuestion) {
      const strippedLine = line
        .replace(/\[\s*[০-৯0-9]+\s*\]/g, '')
        .replace(/\(\s*[০-৯0-9]+\s*\)/g, '')
        .replace(/([।.])\s*[১-৯1-9][০-৯0-9]?\s*$/, '$1')
        .replace(/\s+/g, ' ')
        .trim();
      const markText = (!shortMarkAppended && options.trailingMark && options.trailingMark.trim()) ? options.trailingMark.trim() : '';
      const markSuffix = markText ? ` <span class="float-right font-black text-black whitespace-nowrap ml-2">${markText}</span>` : '';
      if (markText) shortMarkAppended = true;
      rendered.push(`<div class="leading-relaxed text-justify my-0.5 math-rendered${markText ? ' flow-root' : ''}">${formatMathToHtml(strippedLine)}${markSuffix}</div>`);
      continue;
    }

    // Check if line is an MCQ options line with multiple options like "(ক) ... (খ) ..."
    const isMcqOptionsLine = /\([খ-ঘb-d]\)|\b[খ-ঘb-d]\./i.test(line);

    // Check if line is a sub-question: e.g. "ক. ... [২]" or "(ক) ... [৪]" or "ক. ...। ২"
    const subMatch = line.match(/^([ক-ঘa-d]\.|\([ক-ঘa-d]\))\s*(.*)$/i);
    if (subMatch && !isMcqOptionsLine) {
      const prefix = subMatch[1];
      let rest = subMatch[2].trim();
      let mark = '';

      // 1. Bracketed mark e.g. [2], [২], (2), (২)
      const bracketMatch = rest.match(/(?:\[|\()\s*([০-৯0-9]+)\s*(?:\]|\))\s*$/);
      if (bracketMatch) {
        mark = toBengaliNumber(bracketMatch[1]);
        rest = rest.slice(0, bracketMatch.index).trim();
      } else {
        // 2. Bare trailing mark e.g. '। ২', '। 2', ' 2', ' 4', '। ৪'
        const bareMatch = rest.match(/(?:(।|\.)\s*|\s+)([১-৯1-9][০-৯0-9]?)\s*$/);
        if (bareMatch) {
          mark = toBengaliNumber(bareMatch[2]);
          const punct = bareMatch[1] || '';
          rest = rest.slice(0, bareMatch.index).trim() + punct;
        }
      }

      const norm = prefix.replace(/[^ক-ঘa-d]/gi, '').toLowerCase();
      const isMath = !options?.subject || /গণিত|math/i.test(options.subject);

      if (isMath) {
        // Math standard board marks: ক=২, খ=৪, গ=৪
        if (!mark) {
          if (norm === 'ক' || norm === 'a') mark = '২';
          else if (norm === 'খ' || norm === 'b') mark = '৪';
          else if (norm === 'গ' || norm === 'c') mark = '৪';
          else if (norm === 'ঘ' || norm === 'd') mark = '৪';
        }
      } else {
        // Other subjects (Science, Arts, Business, etc. Board CQ): ক=১, খ=২, গ=৩, ঘ=৪
        if (norm === 'ক' || norm === 'a') mark = '১';
        else if (norm === 'খ' || norm === 'b') mark = '২';
        else if (norm === 'গ' || norm === 'c') mark = '৩';
        else if (norm === 'ঘ' || norm === 'd') mark = '৪';
        else if (!mark) mark = '১';
      }

      const formattedText = formatMathToHtml(`${prefix} ${rest}`);
      rendered.push(`<div class="flex items-start justify-between gap-2 w-full my-0.5"><div class="flex-1 leading-relaxed text-justify math-rendered">${formattedText}</div>${mark ? `<div class="w-6 text-right font-black text-slate-950 shrink-0 select-none pl-1 text-sm">${mark}</div>` : ''}</div>`);
      continue;
    }

    // Normal stimulus or MCQ line
    rendered.push(`<div class="leading-relaxed text-justify my-0.5 math-rendered">${formatMathToHtml(line)}</div>`);
  }

  return rendered.join('');
}

/**
 * Intelligent MCQ Options Formatter:
 * - Automatically detects options (ক, খ, গ, ঘ) from content or options array.
 * - Formats in strict Board Standard Grid layouts:
 *     * 1 Line (4 columns): Short options all fit on 1 line.
 *     * 2 Lines (2 columns: 2 on row 1, 2 on row 2): Medium options.
 *     * 4 Lines (1 column: 1 per row): Long sentences.
 *     * STRICT RULE: Never 3 lines!
 *     * Ensures (ক) aligns under (ক), (খ) under (খ), etc.
 */
function splitInlineMcqOptionsFromText(text: string): string[] {
  const splitRegex = /(?:^|\s+)(?:\(([ক-ঘa-d])\)|([ক-ঘa-d])[.)।])\s*/gi;
  const matches = [...text.matchAll(splitRegex)];
  if (matches.length < 2) return [];
  const extracted: string[] = [];
  for (let i = 0; i < matches.length; i++) {
    const cur = matches[i];
    const start = (cur.index || 0) + cur[0].length;
    const end = i + 1 < matches.length ? matches[i + 1].index : text.length;
    const val = text.slice(start, end).trim();
    if (val) extracted.push(val);
  }
  return extracted;
}

function renderMcqFormatted(
  content: string,
  rawOptions?: string[],
  imageUrl?: string,
  renderOpts?: { isPreviewTable?: boolean }
) {
  // Strip duplicate leading serial like "১। " or "1. " from start
  let cleaned = content.replace(/^[০-৯0-9]+[।.)]\s*/, '').trim();

  let stem = cleaned;
  let options: Array<{ letter: string; text: string }> = [];
  const letters = ['(ক)', '(খ)', '(গ)', '(ঘ)'];
  const cleanOptText = (opt: string) => opt.replace(/^\(?[ক-ঘa-d]\)?[.)।]?\s*/i, '').trim();

  if (rawOptions && rawOptions.length > 0) {
    const expanded: string[] = [];
    for (const raw of rawOptions) {
      const s = String(raw || '').trim();
      if (!s) continue;
      const inline = splitInlineMcqOptionsFromText(s);
      if (inline.length >= 2) {
        expanded.push(...inline.map(cleanOptText).filter(Boolean));
      } else {
        const c = cleanOptText(s);
        if (c) expanded.push(c);
      }
    }
    if (expanded.length >= 2) {
      options = expanded.slice(0, 4).map((text, i) => ({
        letter: letters[i] || `(${i + 1})`,
        text,
      }));
    }
  }

  if (options.length < 4) {
    // Also check if options are embedded inside cleaned text
    const marker = /(?:^|\n|\s)(?:\(([কaA])\)|([কaA])[.)।])\s*/;
    const match = cleaned.match(marker);
    if (match && match.index !== undefined) {
      const candidateStem = cleaned.slice(0, match.index).trim();
      const optionsPart = cleaned.slice(match.index).trim();
      const parts = splitInlineMcqOptionsFromText(optionsPart).map(cleanOptText).filter(Boolean);
      if (parts.length >= Math.max(2, options.length)) {
        stem = candidateStem;
        options = parts.slice(0, 4).map((text, i) => ({
          letter: letters[i] || `(${i + 1})`,
          text,
        }));
      }
    }
  }

  // If we could not extract at least 2 distinct options, fallback to standard markdown renderer
  if (options.length < 2) {
    return (
      <div className="space-y-1">
        <div 
          className="leading-relaxed text-justify my-0.5 math-rendered break-words"
          dangerouslySetInnerHTML={{ __html: formatMathToHtml(cleaned) }}
        />
        {imageUrl && (
          <div className="my-1.5 flex justify-center break-inside-avoid">
            <img src={imageUrl} alt="প্রশ্নের চিত্র" className="print-diagram-img max-w-full max-h-36 print:max-h-28 object-contain" />
          </div>
        )}
      </div>
    );
  }

  // Clean and measure visible text length
  const cleanOptionLengths = options.map(o => {
    const plain = o.text
      .replace(/\\(?:sqrt|frac|text|dot|vec|log)\b/g, '')
      .replace(/[{}\[\]$()\\_]/g, '')
      .replace(/\s+/g, ' ')
      .trim();
    return plain.length;
  });
  const maxLen = Math.max(...cleanOptionLengths);
  const totalLen = cleanOptionLengths.reduce((a, b) => a + b, 0);

  const isPreview = Boolean(renderOpts?.isPreviewTable);
  let gridClass = 'grid-cols-4';
  let isNowrap = false;

  if (isPreview) {
    // In interactive Question Bank table: allow clean wrapping so options never clip off-screen on mobile
    if (maxLen <= 5 && totalLen <= 20) {
      gridClass = 'grid-cols-2 sm:grid-cols-4';
    } else if (maxLen <= 18 && totalLen <= 72) {
      gridClass = 'grid-cols-1 sm:grid-cols-2';
    } else {
      gridClass = 'grid-cols-1';
    }
    isNowrap = false;
  } else {
    // Strict Board Standard Layout selection for Print View:
    if (maxLen <= 4 && totalLen <= 16) {
      gridClass = 'grid-cols-4'; // 1 Line (4 options across)
      isNowrap = true;
    } else if (maxLen <= 16 && totalLen <= 60) {
      gridClass = 'grid-cols-2'; // 2 Lines (2 options per row: row 1 (ক, খ), row 2 (গ, ঘ))
      isNowrap = true;
    } else {
      gridClass = 'grid-cols-1'; // 4 Lines (1 option per line)
      isNowrap = false;
    }
  }

  return (
    <div className="w-full min-w-0">
      {/* Question stem */}
      <div 
        className="font-medium text-justify my-0.5 math-rendered break-words [overflow-wrap:anywhere]"
        dangerouslySetInnerHTML={{ __html: formatMathToHtml(stem) }}
      />
      {imageUrl && (
        <div className="my-1.5 flex justify-center break-inside-avoid">
          <img src={imageUrl} alt="প্রশ্নের চিত্র" className="print-diagram-img max-w-full sm:max-w-[92%] max-h-36 print:max-h-28 object-contain" />
        </div>
      )}
      {/* Options grid */}
      <div className={cn("grid gap-x-3 gap-y-1 mt-1 text-slate-900 select-none min-w-0", gridClass)}>
        {options.map((opt, i) => (
          <div key={i} className={cn("flex items-start gap-1 math-rendered min-w-0", isNowrap && "whitespace-nowrap")}>
            <span className="font-bold shrink-0">{opt.letter}</span>
            <span 
              className={cn("flex-1 text-left min-w-0 break-words [overflow-wrap:anywhere]", isNowrap && "whitespace-nowrap")}
              dangerouslySetInnerHTML={{ __html: formatMathToHtml(opt.text) }}
            />
          </div>
        ))}
      </div>
    </div>
  );
}

/**
 * Renders Creative question content placing its verbatim diagram right between stimulus and ক, খ, গ, ঘ sub-questions.
 */
function renderCreativeWithDiagram(content: string, subject: string, imageUrl?: string) {
  if (!imageUrl) {
    return (
      <div
        className="math-rendered space-y-0.5"
        dangerouslySetInnerHTML={{ __html: formatContentWithBoardMarks(content, { subject }) }}
      />
    );
  }

  const subIdx = content.search(/(?:^|\n)\s*ক\s*[।.)]/);
  if (subIdx > 0) {
    const stimulus = content.slice(0, subIdx).trim();
    const subQuestions = content.slice(subIdx).trim();
    return (
      <div className="math-rendered space-y-1">
        {stimulus && (
          <div dangerouslySetInnerHTML={{ __html: formatContentWithBoardMarks(stimulus, { subject }) }} />
        )}
        <div className="my-1.5 flex justify-center break-inside-avoid">
          <img src={imageUrl} alt="উদ্দীপকের চিত্র" className="print-diagram-img max-w-[95%] max-h-44 print:max-h-36 object-contain" />
        </div>
        {subQuestions && (
          <div dangerouslySetInnerHTML={{ __html: formatContentWithBoardMarks(subQuestions, { subject }) }} />
        )}
      </div>
    );
  }

  return (
    <div className="math-rendered space-y-1">
      <div dangerouslySetInnerHTML={{ __html: formatContentWithBoardMarks(content, { subject }) }} />
      <div className="my-1.5 flex justify-center break-inside-avoid">
        <img src={imageUrl} alt="প্রশ্নের চিত্র" className="print-diagram-img max-w-[95%] max-h-44 print:max-h-36 object-contain" />
      </div>
    </div>
  );
}

const QuestionRowMeta = React.memo(function QuestionRowMeta({
  q,
  canManage,
  onDelete,
}: {
  q: BankQuestion;
  canManage: boolean;
  onDelete: (id: string) => void;
}) {
  const boardTag = (q.board || q.year) ? `${q.board || 'বোর্ড পরীক্ষা'}${q.year ? ` - ${q.year}` : ''}` : '';
  return (
    <div className="text-[10px] text-slate-500 font-bold mt-1.5 flex flex-wrap items-center justify-between gap-2">
      <div className="flex flex-wrap items-center gap-1.5">
        <span>অধ্যায়: {q.chapter}</span>
        {boardTag && (
          <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md bg-amber-50 text-amber-900 border border-amber-300 font-black text-[10px]">
            📌 {boardTag}
          </span>
        )}
      </div>
      {canManage && (
        <button
          type="button"
          onClick={(e) => {
            e.stopPropagation();
            onDelete(q.id);
          }}
          className="text-red-500 hover:text-red-700 hover:underline text-[10px]"
        >
          মুছুন
        </button>
      )}
    </div>
  );
});

const ProgressiveTableSentinel = React.memo(function ProgressiveTableSentinel({
  onLoadMore,
}: {
  onLoadMore: () => void;
}) {
  const sentinelRef = React.useRef<HTMLTableRowElement | null>(null);
  React.useEffect(() => {
    const el = sentinelRef.current;
    if (!el || typeof IntersectionObserver === 'undefined') return;
    const obs = new IntersectionObserver(
      (entries) => {
        if (entries.some((e) => e.isIntersecting)) {
          onLoadMore();
        }
      },
      { rootMargin: '600px 0px' }
    );
    obs.observe(el);
    return () => obs.disconnect();
  }, [onLoadMore]);
  return (
    <tr ref={sentinelRef} aria-hidden="true">
      <td colSpan={3} className="h-1 p-0 border-0" />
    </tr>
  );
});

function inferQuestionDifficulty(q: BankQuestion): 'easy' | 'medium' | 'hard' {
  if (q.difficulty === 'easy' || q.difficulty === 'medium' || q.difficulty === 'hard') {
    return q.difficulty;
  }
  const txt = String(q.content || '').trim();
  const len = txt.length;
  if (q.type === 'short') {
    if (len <= 110 && /(?:কাকে বলে|কী\?|কত\?|কোনটি|সংজ্ঞা|লিখ)/i.test(txt)) return 'easy';
    if (len >= 200 || /(?:বিশ্লেষণ|তুলনা|পার্থক্য|ব্যাখ্যা কর|প্রমাণ)/i.test(txt)) return 'hard';
    return 'medium';
  }
  if (q.type === 'mcq') {
    if (/i,\s*ii\s*ও\s*iii|নিচের উদ্দীপক|কোনটি সঠিক|সঠিক নয়/i.test(txt) || len >= 160) return 'hard';
    if (len <= 85 && !/\\frac|\\sqrt|\\angle|\\triangle/.test(txt)) return 'easy';
    return 'medium';
  }
  // creative
  if (/(?:বিশ্লেষণ|মূল্যায়ন|যথার্থতা|মতামত|প্রমাণ কর|সমীকরণ প্রতিষ্ঠা)/i.test(txt) || len >= 340) return 'hard';
  if (len <= 180) return 'easy';
  return 'medium';
}

const AuditRowIssuesBar = React.memo(function AuditRowIssuesBar({
  questionId,
  currentChapter,
  auditIssues,
  canManage,
  availableChapters,
  onMoveToChapter,
}: {
  questionId: string;
  currentChapter: string;
  auditIssues?: QuestionAuditIssue[];
  canManage: boolean;
  availableChapters?: string[];
  onMoveToChapter?: (id: string, chapter: string) => void;
}) {
  if (!auditIssues || auditIssues.length === 0) return null;
  const wrongChapterIssue = auditIssues.find((i) => i.kind === 'wrong-chapter');
  return (
    <div className="mb-1.5 space-y-1" onClick={(e) => e.stopPropagation()}>
      <div className="flex flex-wrap gap-1">
        {auditIssues.map((iss, iIdx) => (
          <span key={iIdx} className="inline-flex items-center gap-1 px-2 py-0.5 rounded bg-red-100 text-red-700 border border-red-400 text-[10px] font-black" title={iss.detail}>
            ⚠️ {iss.label}{iss.suggestedChapter ? ` (সম্ভাব্য: ${iss.suggestedChapter})` : ''}
          </span>
        ))}
      </div>
      {canManage && wrongChapterIssue && onMoveToChapter && (
        <div className="flex flex-wrap items-center gap-1.5 pt-0.5">
          {wrongChapterIssue.suggestedChapter && (
            <button
              type="button"
              onClick={() => onMoveToChapter(questionId, wrongChapterIssue.suggestedChapter!)}
              className="inline-flex items-center gap-1 px-2 py-0.5 rounded bg-amber-100 hover:bg-amber-200 text-amber-950 border border-amber-400 text-[10px] font-black cursor-pointer"
            >
              <ArrowRightLeft className="w-3 h-3" />
              সঠিক অধ্যায়ে পাঠান ({wrongChapterIssue.suggestedChapter})
            </button>
          )}
          {availableChapters && availableChapters.length > 0 && (
            <select
              value=""
              onChange={(e) => {
                if (e.target.value) onMoveToChapter(questionId, e.target.value);
              }}
              className="h-6 rounded border border-red-300 bg-white px-1.5 text-[10px] font-bold text-slate-800"
              title="অন্য যেকোনো অধ্যায়ে পাঠান"
            >
              <option value="">অন্য অধ্যায়ে পাঠান...</option>
              {availableChapters.filter((ch) => ch !== currentChapter).map((ch) => (
                <option key={ch} value={ch}>{ch}</option>
              ))}
            </select>
          )}
        </div>
      )}
    </div>
  );
});

const McqBankTableRow = React.memo(function McqBankTableRow({
  q,
  displaySerial,
  isChecked,
  canManage,
  onToggle,
  onDelete,
  auditIssues,
  availableChapters,
  onMoveToChapter,
}: {
  q: BankQuestion;
  displaySerial?: number;
  isChecked: boolean;
  canManage: boolean;
  onToggle: (id: string) => void;
  onDelete: (id: string) => void;
  auditIssues?: QuestionAuditIssue[];
  availableChapters?: string[];
  onMoveToChapter?: (id: string, chapter: string) => void;
}) {
  const formattedMcq = React.useMemo(
    () => renderMcqFormatted(q.content, q.options, q.imageUrl, { isPreviewTable: true }),
    [q.content, q.options, q.imageUrl]
  );

  return (
    <tr
      onClick={() => onToggle(q.id)}
      style={{ contentVisibility: 'auto', containIntrinsicSize: 'auto 120px' }}
      className={cn(
        "border-b border-black hover:bg-indigo-50/40 cursor-pointer select-none",
        isChecked && "bg-indigo-50/70",
        auditIssues && auditIssues.length > 0 && "bg-rose-50/90 hover:bg-rose-100/70"
      )}
    >
      <td className={cn("text-center font-bold text-xs sm:text-base py-3 px-1 sm:px-2 border-r-2 border-black align-top", auditIssues && auditIssues.length > 0 && "text-red-700 bg-rose-100/70")}>
        {toBengaliNumber(displaySerial ?? q.serialNo)}।
      </td>
      <td className="py-3 px-2 sm:px-4 border-r-2 border-black align-top text-xs sm:text-sm leading-relaxed min-w-0 bank-table-cell">
        <AuditRowIssuesBar questionId={q.id} currentChapter={q.chapter} auditIssues={auditIssues} canManage={canManage} availableChapters={availableChapters} onMoveToChapter={onMoveToChapter} />
        <div className={cn("font-medium math-rendered min-w-0", auditIssues && auditIssues.length > 0 ? "text-red-900" : "text-slate-900")}>
          {formattedMcq}
        </div>
        <QuestionRowMeta q={q} canManage={canManage} onDelete={onDelete} />
      </td>
      <td className="text-center py-3 px-1 sm:px-2 align-middle">
        <div className="flex justify-center items-center">
          <input
            type="checkbox"
            checked={isChecked}
            onChange={() => onToggle(q.id)}
            onClick={(e) => e.stopPropagation()}
            className="w-5 h-5 sm:w-6 sm:h-6 accent-indigo-600 rounded cursor-pointer"
          />
        </div>
      </td>
    </tr>
  );
});

const CreativeBankTableRow = React.memo(function CreativeBankTableRow({
  q,
  displaySerial,
  subject,
  isChecked,
  canManage,
  onToggle,
  onDelete,
  auditIssues,
  availableChapters,
  onMoveToChapter,
}: {
  q: BankQuestion;
  displaySerial?: number;
  subject: string;
  isChecked: boolean;
  canManage: boolean;
  onToggle: (id: string) => void;
  onDelete: (id: string) => void;
  auditIssues?: QuestionAuditIssue[];
  availableChapters?: string[];
  onMoveToChapter?: (id: string, chapter: string) => void;
}) {
  const formattedCq = React.useMemo(
    () => renderCreativeWithDiagram(q.content, subject, q.imageUrl),
    [q.content, subject, q.imageUrl]
  );

  return (
    <tr
      onClick={() => onToggle(q.id)}
      style={{ contentVisibility: 'auto', containIntrinsicSize: 'auto 140px' }}
      className={cn(
        "border-b border-black hover:bg-indigo-50/40 cursor-pointer select-none",
        isChecked && "bg-indigo-50/70",
        auditIssues && auditIssues.length > 0 && "bg-rose-50/90 hover:bg-rose-100/70"
      )}
    >
      <td className={cn("text-center font-bold text-xs sm:text-base py-3 px-1 sm:px-2 border-r-2 border-black align-top", auditIssues && auditIssues.length > 0 && "text-red-700 bg-rose-100/70")}>
        {toBengaliNumber(displaySerial ?? q.serialNo)}।
      </td>
      <td className="py-2.5 px-2 sm:px-4 border-r-2 border-black align-top text-xs sm:text-sm leading-relaxed min-w-0 bank-table-cell">
        <AuditRowIssuesBar questionId={q.id} currentChapter={q.chapter} auditIssues={auditIssues} canManage={canManage} availableChapters={availableChapters} onMoveToChapter={onMoveToChapter} />
        <div className={cn("font-medium min-w-0", auditIssues && auditIssues.length > 0 ? "text-red-900" : "text-slate-900")}>
          {formattedCq}
        </div>
        <QuestionRowMeta q={q} canManage={canManage} onDelete={onDelete} />
      </td>
      <td className="text-center py-3 px-1 sm:px-2 align-middle">
        <div className="flex justify-center items-center">
          <input
            type="checkbox"
            checked={isChecked}
            onChange={() => onToggle(q.id)}
            onClick={(e) => e.stopPropagation()}
            className="w-5 h-5 sm:w-6 sm:h-6 accent-indigo-600 rounded cursor-pointer"
          />
        </div>
      </td>
    </tr>
  );
});

const ShortBankTableRow = React.memo(function ShortBankTableRow({
  q,
  displaySerial,
  isChecked,
  canManage,
  onToggle,
  onDelete,
  auditIssues,
  availableChapters,
  onMoveToChapter,
}: {
  q: BankQuestion;
  displaySerial?: number;
  isChecked: boolean;
  canManage: boolean;
  onToggle: (id: string) => void;
  onDelete: (id: string) => void;
  auditIssues?: QuestionAuditIssue[];
  availableChapters?: string[];
  onMoveToChapter?: (id: string, chapter: string) => void;
}) {
  const formattedShortHtml = React.useMemo(
    () => formatContentWithBoardMarks(q.content, { isShortQuestion: true }),
    [q.content]
  );

  return (
    <tr
      onClick={() => onToggle(q.id)}
      style={{ contentVisibility: 'auto', containIntrinsicSize: 'auto 100px' }}
      className={cn(
        "border-b border-black hover:bg-indigo-50/40 cursor-pointer select-none",
        isChecked && "bg-indigo-50/70",
        auditIssues && auditIssues.length > 0 && "bg-rose-50/90 hover:bg-rose-100/70"
      )}
    >
      <td className={cn("text-center font-bold text-xs sm:text-base py-3 px-1 sm:px-2 border-r-2 border-black align-top", auditIssues && auditIssues.length > 0 && "text-red-700 bg-rose-100/70")}>
        {toBengaliNumber(displaySerial ?? q.serialNo)}।
      </td>
      <td className="py-2.5 px-2 sm:px-4 border-r-2 border-black align-top text-xs sm:text-sm leading-relaxed min-w-0 bank-table-cell">
        <AuditRowIssuesBar questionId={q.id} currentChapter={q.chapter} auditIssues={auditIssues} canManage={canManage} availableChapters={availableChapters} onMoveToChapter={onMoveToChapter} />
        <div
          className={cn("font-medium math-rendered space-y-0.5 min-w-0", auditIssues && auditIssues.length > 0 ? "text-red-900" : "text-slate-900")}
          dangerouslySetInnerHTML={{ __html: formattedShortHtml }}
        />
        {q.imageUrl && (
          <div className="my-1.5 flex justify-center">
            <img src={q.imageUrl} alt="প্রশ্নের চিত্র" className="max-w-full sm:max-w-[92%] max-h-36 object-contain" />
          </div>
        )}
        <QuestionRowMeta q={q} canManage={canManage} onDelete={onDelete} />
      </td>
      <td className="text-center py-3 px-1 sm:px-2 align-middle">
        <div className="flex justify-center items-center">
          <input
            type="checkbox"
            checked={isChecked}
            onChange={() => onToggle(q.id)}
            onClick={(e) => e.stopPropagation()}
            className="w-5 h-5 sm:w-6 sm:h-6 accent-indigo-600 rounded cursor-pointer"
          />
        </div>
      </td>
    </tr>
  );
});

/** Auto NCTB subject code lookup for multiple subjects */
function getAutoSubjectCodes(classId: string, subjects: string[]): string {
  return Array.from(
    new Set(subjects.map(s => getAutoSubjectCode(classId, s)).filter(Boolean))
  ).join(', ');
}

/** Auto NCTB subject code lookup (editable in Print Setup) */
function getAutoSubjectCode(classId: string, subject: string): string {
  const s = (subject || '').trim().toLowerCase();
  const c = String(classId || '').trim();
  const isHigher = c === '11' || c === '12';
  const rules: Array<[RegExp, string]> = [
    [/বাংলা.*১ম|বাংলা প্রথম|bangla\s*1/i, isHigher ? '১০১' : '১০১'],
    [/বাংলা.*২য়|বাংলা দ্বিতীয়|bangla\s*2/i, isHigher ? '১০২' : '১০২'],
    [/^বাংলা$|বাংলা সাহিত্য|bangla/i, '১০১'],
    [/ইংরেজি.*১ম|ইংরেজি প্রথম|english\s*1/i, '১০৭'],
    [/ইংরেজি.*২য়|ইংরেজি দ্বিতীয়|english\s*2/i, '১০৮'],
    [/^ইংরেজি$|^english$/i, '১০৭'],
    [/উচ্চতর\s*গণিত|higher\s*math/i, isHigher ? '২৬৫' : '১২৬'],
    [/^গণিত$|সাধারণ\s*গণিত|math/i, c === '6' || c === '7' || c === '8' ? '১০৯' : '১০৯'],
    [/পদার্থ|physics/i, isHigher ? '১৭৪' : '১৩৬'],
    [/রসায়ন|রসায়ন|chemistry/i, isHigher ? '১৭৬' : '১৩৭'],
    [/জীববিজ্ঞান|biology/i, isHigher ? '১৭৮' : '১৩৮'],
    [/বিজ্ঞান|science/i, '১২৭'],
    [/তথ্য\s*ও\s*যোগাযোগ|ict/i, isHigher ? '২৭৫' : '১৫৪'],
    [/হিন্দু/i, '১১২'],
    [/খ্রিষ্ট|খ্রিস্ট/i, '১১৩'],
    [/বৌদ্ধ/i, '১১৪'],
    [/ইসলাম|ধর্ম|নৈতিক/i, '১১১'],
    [/ভূগোল|geography/i, '১১০'],
    [/ইতিহাস|history/i, '১৫৩'],
    [/পৌরনীতি|civics/i, '১৪০'],
    [/অর্থনীতি|economics/i, '১৪১'],
    [/বাংলাদেশ\s*ও\s*বিশ্ব|বাওবি|bgs/i, '১৫০'],
    [/হিসাব|accounting/i, isHigher ? '২৫৩' : '১৪৬'],
    [/ব্যবসায়|ব্যবসায়|business/i, '১৪৩'],
    [/ফিন্যান্স|ব্যাংকিং|finance/i, '১৫২'],
    [/কৃষি|agriculture/i, '১৩৪'],
    [/গার্হস্থ্য|home\s*science/i, '১৫১'],
  ];
  for (const [rx, code] of rules) {
    if (rx.test(s)) return code;
  }
  return c === '6' || c === '7' || c === '8' ? '১০৫' : '১০০';
}

/** Deterministic shuffled MCQ generator for 4 authentic board sets (ক, খ, গ, ঘ) */
function shuffleMcqsForSet(mcqs: BankQuestion[], setIndex: number): BankQuestion[] {
  if (setIndex === 0 || mcqs.length === 0) return mcqs;
  const seededRand = (seedInput: string) => {
    let h = 2166136261 + setIndex * 9973;
    for (let i = 0; i < seedInput.length; i++) {
      h ^= seedInput.charCodeAt(i);
      h = Math.imul(h, 16777619);
    }
    return () => {
      h += 0x6D2B79F5;
      let t = Math.imul(h ^ (h >>> 15), 1 | h);
      t ^= t + Math.imul(t ^ (t >>> 7), 61 | t);
      return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
    };
  };

  // Build pairwise-disjoint positions across all 4 sets (ক, খ, গ, ঘ) so NO question shares the same serial in any set
  const n = mcqs.length;
  const seedBase = mcqs.map(m => m.id).join(',');
  const baseOrder = mcqs.map((_, i) => i);
  const baseRand = seededRand(`base-${seedBase}`);
  for (let i = n - 1; i > 0; i--) {
    const j = Math.floor(baseRand() * (i + 1));
    [baseOrder[i], baseOrder[j]] = [baseOrder[j], baseOrder[i]];
  }

  const computeDisjointOrders = (): number[][] => {
    if (n <= 1) return [baseOrder, baseOrder, baseOrder, baseOrder];
    const usedPosByItem = Array.from({ length: n }, () => new Set<number>());
    const orders: number[][] = [];
    // Distinct cyclic fallback offsets for guaranteed 0 collisions when n >= 4
    const fallbackOffsets =
      n >= 4
        ? [0, Math.max(1, Math.floor(n / 4)), Math.max(2, Math.floor(n / 2)), Math.max(3, Math.floor((3 * n) / 4))]
        : n === 3
          ? [0, 1, 2, 1]
          : [0, 1, 0, 1];

    // Ensure fallbackOffsets are pairwise distinct mod n when n >= 4
    if (n >= 4) {
      const seenOff = new Set<number>([0]);
      for (let sIdx = 1; sIdx < 4; sIdx++) {
        let off = fallbackOffsets[sIdx] % n;
        while (seenOff.has(off)) off = (off + 1) % n;
        seenOff.add(off);
        fallbackOffsets[sIdx] = off;
      }
    }

    for (let sIdx = 0; sIdx < 4; sIdx++) {
      const perm = [...baseOrder];
      if (sIdx > 0) {
        const sRand = seededRand(`set-${sIdx}-${seedBase}`);
        for (let i = n - 1; i > 0; i--) {
          const j = Math.floor(sRand() * (i + 1));
          [perm[i], perm[j]] = [perm[j], perm[i]];
        }
        // Repair any serial position collision with earlier sets
        let repairFailed = false;
        for (let pos = 0; pos < n; pos++) {
          const item = perm[pos];
          if (usedPosByItem[item].has(pos)) {
            let swapped = false;
            for (let alt = 0; alt < n; alt++) {
              if (alt === pos) continue;
              const altItem = perm[alt];
              if (!usedPosByItem[item].has(alt) && !usedPosByItem[altItem].has(pos)) {
                perm[pos] = altItem;
                perm[alt] = item;
                swapped = true;
                break;
              }
            }
            if (!swapped) {
              repairFailed = true;
              break;
            }
          }
        }
        if (repairFailed) {
          const off = fallbackOffsets[sIdx];
          for (let pos = 0; pos < n; pos++) {
            perm[pos] = baseOrder[(pos + off) % n];
          }
        }
      }
      for (let pos = 0; pos < n; pos++) {
        usedPosByItem[perm[pos]].add(pos);
      }
      orders.push(perm);
    }
    return orders;
  };

  const allOrders = computeDisjointOrders();
  const targetOrder = allOrders[Math.abs(setIndex) % 4] || baseOrder;
  const cloned = targetOrder.map(idx => mcqs[idx]);

  const cleanOpt = (s: string) => s.replace(/^\(?[ক-ঘa-d]\)?[.)।]?\s*/i, '').trim();
  const letters = ['(ক)', '(খ)', '(গ)', '(ঘ)'];

  return cloned.map((q, idx) => {
    let cleaned = q.content.replace(/^[০-৯0-9]+[।.)]\s*/, '').trim();
    let stem = cleaned;
    let opts: string[] = [];

    if (q.options && q.options.length > 0) {
      for (const raw of q.options) {
        const inline = splitInlineMcqOptionsFromText(String(raw || ''));
        if (inline.length >= 2) opts.push(...inline.map(cleanOpt).filter(Boolean));
        else {
          const c = cleanOpt(String(raw || ''));
          if (c) opts.push(c);
        }
      }
    }
    if (opts.length < 4) {
      const marker = /(?:^|\n|\s)(?:\(([কaA])\)|([কaA])[.)।])\s*/;
      const m = cleaned.match(marker);
      if (m && m.index !== undefined) {
        stem = cleaned.slice(0, m.index).trim();
        const parts = splitInlineMcqOptionsFromText(cleaned.slice(m.index).trim()).map(cleanOpt).filter(Boolean);
        if (parts.length >= 2) opts = parts.slice(0, 4);
      }
    }

    if (opts.length === 4) {
      const hasFixedLast = /উপরের\s*সব|সবগুলো|কোনটিই\s*নয়|কোনোটিই\s*নয়|i,\s*ii\s*ও\s*iii/i.test(opts[3]);
      const optRand = seededRand(`${q.id}-set-${setIndex}-${idx}`);
      const limit = hasFixedLast ? 3 : 4;
      const shuffled = [...opts];
      for (let i = limit - 1; i > 0; i--) {
        const j = Math.floor(optRand() * (i + 1));
        [shuffled[i], shuffled[j]] = [shuffled[j], shuffled[i]];
      }
      return {
        ...q,
        content: stem,
        options: shuffled.map((txt, i) => `${letters[i]} ${txt}`),
      };
    }
    return q;
  });
}

export default function QuestionBankPage() {
  const router = useRouter();
  const { toast } = useToast();
  const db = useFirestore();
  const { user, loading: userLoading } = useUser();
  const { hasPermission } = useAuth();
  const canManageQuestionBank = hasPermission('manage:questions');
  const canAddQuestionBank = canManageQuestionBank || hasPermission('add:question-bank') || hasPermission('create:questions');
  const canUploadQuestionPdf = canManageQuestionBank || hasPermission('upload:question-bank-pdf');
  const canDeleteQuestionBank = canManageQuestionBank || hasPermission('delete:questions');
  const canUseAnswerSheetAi = canManageQuestionBank || hasPermission('manage:answer-sheet-ai');
  const canCreateLectureSheet = hasPermission('create:lecture-sheets') || hasPermission('manage:lecture-sheets');
  const canViewQuestionBank = canManageQuestionBank || canAddQuestionBank || canUploadQuestionPdf || hasPermission('view:question-bank') || hasPermission('view:questions-module');

  const softwareDocRef = useMemo(() => db ? doc(db, 'config', 'software') : null, [db]);
  const { data: softwareConfig } = useDoc(softwareDocRef);
  const appName = softwareConfig?.appName || 'টপ গ্রেড টিউটোরিয়ালস';

  // Bank Data & Filters
  const [questions, setQuestions] = useState<BankQuestion[]>([]);
  const [selectedClass, setSelectedClass] = useState<string>('9');
  const [selectedSubject, setSelectedSubject] = useState<string>('গণিত');
  const [selectedChapter, setSelectedChapter] = useState<string>('all');
  const [selectedBoardNameFilter, setSelectedBoardNameFilter] = useState<string>('all');
  const [selectedYearFilter, setSelectedYearFilter] = useState<string>('all');
  const [selectedDifficultyFilter, setSelectedDifficultyFilter] = useState<'all' | 'easy' | 'medium' | 'hard'>('all');
  const [searchQuery, setSearchQuery] = useState<string>('');

  // Interactive Tab: 'all' | 'creative' | 'mcq' | 'short'
  const [activeTab, setActiveTab] = useState<'all' | 'creative' | 'mcq' | 'short'>('all');

  // Selected question IDs for paper compilation
  const [selectedIds, setSelectedIds] = useState<Set<string>>(new Set());

  // Setup Popup Modal state (before direct print)
  const [setupModalOpen, setSetupModalOpen] = useState(false);
  const [preparedModalOpen, setPreparedModalOpen] = useState(false);
  const [isPrintView, setIsPrintView] = useState(false);
  const [savePdfModalOpen, setSavePdfModalOpen] = useState(false);
  const [savePdfTitle, setSavePdfTitle] = useState('');
  const [savePdfSubject, setSavePdfSubject] = useState('');
  const [savePdfClassId, setSavePdfClassId] = useState('10');
  const [isSavingPdfToLibrary, setIsSavingPdfToLibrary] = useState(false);

  // Single-question inline edit inside Prepared Popup (session-only, never saved to server)
  const [preparedOverrides, setPreparedOverrides] = useState<Record<string, Partial<BankQuestion>>>({});
  const [editingPreparedId, setEditingPreparedId] = useState<string | null>(null);
  const [editContent, setEditContent] = useState('');
  const [editOptions, setEditOptions] = useState<string[]>(['', '', '', '']);
  const [editBoard, setEditBoard] = useState('');
  const [editYear, setEditYear] = useState('');
  const editTextareaRef = React.useRef<HTMLTextAreaElement | null>(null);

  // Inline Add New Question inside Prepared Popup
  const [inlineAddOpen, setInlineAddOpen] = useState(false);
  const [inlineAddType, setInlineAddType] = useState<'creative' | 'mcq' | 'short'>('creative');
  const [inlineAddContent, setInlineAddContent] = useState('');
  const [inlineAddOptA, setInlineAddOptA] = useState('');
  const [inlineAddOptB, setInlineAddOptB] = useState('');
  const [inlineAddOptC, setInlineAddOptC] = useState('');
  const [inlineAddOptD, setInlineAddOptD] = useState('');
  const inlineAddTextareaRef = React.useRef<HTMLTextAreaElement | null>(null);
  const [columnLayout, setColumnLayout] = useState<'1' | '2'>('2');

  // Board Setup Config values
  const [institutionName, setInstitutionName] = useState('টপ গ্রেড টিউটোরিয়ালস');
  const [printClassId, setPrintClassId] = useState('10');
  const [printSubject, setPrintSubject] = useState('');
  const [printSubjects, setPrintSubjects] = useState<string[]>([]);
  const [subjectInstructions, setSubjectInstructions] = useState<Record<string, { creative?: string; mcq?: string; short?: string }>>({});
  const [printChapter, setPrintChapter] = useState('none');
  const [examName, setExamName] = useState('মূল্যায়ন পরীক্ষা');
  const [examTime, setExamTime] = useState('২ ঘণ্টা ৩০ মিনিট');
  const [examTotalMarks, setExamTotalMarks] = useState('১০০');
  const [subjectCode, setSubjectCode] = useState(() => getAutoSubjectCode('9', 'গণিত'));
  const [questionSetOption, setQuestionSetOption] = useState<'auto' | 'ক' | 'খ' | 'গ' | 'ঘ' | 'all4' | 'none'>('auto');
  const [activeSetPreview, setActiveSetPreview] = useState<'all' | 'ক' | 'খ' | 'গ' | 'ঘ'>('ক');
  const [watermarkEnabled, setWatermarkEnabled] = useState(false);
  const [watermarkText, setWatermarkText] = useState('টপ গ্রেড টিউটোরিয়ালস');
  const [watermarkOpacity, setWatermarkOpacity] = useState<'0.06' | '0.10' | '0.15'>('0.10');

  // Section headline, inclusion & instruction configs
  const [includeCreative, setIncludeCreative] = useState(true);
  const [creativeTitle, setCreativeTitle] = useState('ক-বিভাগ: সৃজনশীল প্রশ্ন');
  const [creativeInstruction, setCreativeInstruction] = useState('যেকোনো ৩টি প্রশ্নের উত্তর দাও: ৩ × ১০ = ৩০');
  const [creativeStartSerial, setCreativeStartSerial] = useState('১');

  // Creative Questions multiple sections (ক-বিভাগ, খ-বিভাগ, গ-বিভাগ, ঘ-বিভাগ ইত্যাদি)
  const [creativeSections, setCreativeSections] = useState<Array<{
    id: string;
    title: string;
    instruction: string;
    startSerial: string;
    fromQ: number;
    toQ: number;
  }>>([
    {
      id: 'cq-sec-1',
      title: 'ক-বিভাগ: সৃজনশীল প্রশ্ন',
      instruction: 'যেকোনো ৩টি প্রশ্নের উত্তর দাও: ৩ × ১০ = ৩০',
      startSerial: '১',
      fromQ: 1,
      toQ: 11
    }
  ]);

  // Print typography controls - default is 13px (board standard), options start from 8px!
  const [printFontSize, setPrintFontSize] = useState<string>('13');
  const [printFontFamily, setPrintFontFamily] = useState<'kalpurush' | 'solaiman' | 'nikosh' | 'sans'>('kalpurush');
  const [printLineSpacing, setPrintLineSpacing] = useState<'compact' | 'normal' | 'relaxed'>('normal');
  const [questionMarksMap, setQuestionMarksMap] = useState<Record<string, string>>({});

  const [includeMcq, setIncludeMcq] = useState(true);
  const [mcqTitle, setMcqTitle] = useState('খ-বিভাগ: বহুনির্বাচনী প্রশ্ন');
  const [mcqInstruction, setMcqInstruction] = useState('সঠিক উত্তরের বিপরীতের বৃত্তটি বল পয়েন্ট কলম দ্বারা ভরাট কর। সকল প্রশ্নের উত্তর দিতে হবে।');
  const [mcqStartSerial, setMcqStartSerial] = useState('১');

  const [includeShort, setIncludeShort] = useState(true);
  const [shortTitle, setShortTitle] = useState('গ-বিভাগ: সংক্ষিপ্ত প্রশ্ন');
  const [shortInstruction, setShortInstruction] = useState('সকল প্রশ্নের উত্তর দাও');
  const [shortStartSerial, setShortStartSerial] = useState('১');

  // Add Question Modal state
  const [addModalOpen, setAddModalOpen] = useState(false);
  const [newType, setNewType] = useState<'creative' | 'mcq' | 'short'>('creative');
  const [newClass, setNewClass] = useState('9');
  const [newSubject, setNewSubject] = useState('গণিত');
  const [newChapter, setNewChapter] = useState('১ম অধ্যায়: বাস্তব সংখ্যা');
  const [newContent, setNewContent] = useState('');
  const [isSyncingCloud, setIsSyncingCloud] = useState(false);
  const [syncProgressText, setSyncProgressText] = useState('');
  const [cloudSyncLive, setCloudSyncLive] = useState<boolean | null>(null);
  const [boardPdfModalOpen, setBoardPdfModalOpen] = useState(false);
  const [answerSheetModalOpen, setAnswerSheetModalOpen] = useState(false);
  const [auditModalOpen, setAuditModalOpen] = useState(false);
  const [auditHighlightActive, setAuditHighlightActive] = useState(false);
  const [auditIssueFilter, setAuditIssueFilter] = useState<'all_questions' | 'all_issues' | 'duplicate' | 'missing-stimulus' | 'missing-diagram' | 'missing-options' | 'multiple-short' | 'text-error' | 'wrong-chapter'>('all_questions');
  const [includeBoardTagInPrint, setIncludeBoardTagInPrint] = useState(false);
  const [lectureSheetModalOpen, setLectureSheetModalOpen] = useState(false);
  const [lectureSheetIncludeRules, setLectureSheetIncludeRules] = useState(false);
  const [lectureSheetTopic, setLectureSheetTopic] = useState('');

  // Load questions from storage & truthfully sync with Central Cloud Firestore
  const reloadQuestions = useCallback(async (isManual = false) => {
    const list = getBankQuestions();
    setQuestions(list);

    if (db) {
      setIsSyncingCloud(true);
      setSyncProgressText('');
      try {
        const res = await syncBankWithServerDetailed(db, (done, total) => {
          setSyncProgressText(`${toBengaliNumber(done)}/${toBengaliNumber(total)}`);
        });
        setQuestions(res.questions);
        setCloudSyncLive(res.cloudSynced);
        if (isManual) {
          if (res.cloudSynced) {
            toast({
              title: 'মেইন সার্ভার সিঙ্ক সফল! ☁️',
              description: `মোট ${toBengaliNumber(res.questions.length)}টি প্রশ্ন কেন্দ্রীয় ক্লাউড সার্ভারে সিঙ্ক হয়েছে${res.uploadedCount > 0 ? ` (${toBengaliNumber(res.uploadedCount)}টি নতুন প্রশ্ন আপলোড করা হয়েছে)` : ''} — মোবাইল ও কম্পিউটার সব জায়গায় একই থাকবে।`
            });
          } else {
            toast({
              variant: 'destructive',
              title: 'ক্লাউড সার্ভার সিঙ্ক সম্পূর্ণ হয়নি ⚠️',
              description: res.error || 'মূল সার্ভারে সংযোগ পাওয়া যায়নি; শুধু লোকাল ক্যাশ দেখানো হচ্ছে।'
            });
          }
        }
      } catch (err: any) {
        setCloudSyncLive(false);
        console.warn('Central server sync error:', err);
        if (isManual) {
          toast({
            variant: 'destructive',
            title: 'সার্ভার সংযোগ সমস্যা',
            description: err?.message || 'কেন্দ্রীয় সার্ভারে প্রশ্ন সিঙ্ক করা যায়নি।'
          });
        }
      } finally {
        setIsSyncingCloud(false);
        setSyncProgressText('');
      }
    }
  }, [db, toast]);

  useEffect(() => {
    let active = true;
    const quickLocal = getBankQuestions();
    if (quickLocal.length > 0) {
      setQuestions(quickLocal);
    }

    // 1. Hydrate full cached dataset from IndexedDB in <50ms (already filtered by tombstones + pending deletes)
    loadBankFromIndexedDbCacheAsync().then((idbList) => {
      if (!active) return;
      if (idbList.length > 0 || quickLocal.length > 0) {
        setQuestions(idbList);
      }
      // 2. Only seed from local /api/question-bank when NOT logged in to Firebase
      //    (when logged in, Firestore real-time onSnapshot is the single authoritative source).
      if (!userLoading && !user?.uid && idbList.length < 300) {
        loadLocalApiBankSeedAsync().then((apiList) => {
          if (active && apiList.length > idbList.length) {
            setQuestions(apiList);
          }
        }).catch(() => {});
      }
    }).catch(() => {
      if (!userLoading && !user?.uid) {
        loadLocalApiBankSeedAsync().then((apiList) => {
          if (active && apiList.length > 0) setQuestions(apiList);
        }).catch(() => {});
      }
    });

    // When not logged in to Firebase, still ensure local/server state loads cleanly
    if (!userLoading && !user?.uid) {
      reloadQuestions();
    }
    return () => { active = false; };
  }, [userLoading, user?.uid, reloadQuestions]);

  // Instant live update whenever any question is saved, edited, or deleted in this tab or any sibling tab
  useEffect(() => {
    const handleQbUpdated = () => {
      setQuestions(getBankQuestions());
    };
    window.addEventListener('topgrade-qb-updated', handleQbUpdated);
    return () => window.removeEventListener('topgrade-qb-updated', handleQbUpdated);
  }, []);

  // Automatically flush any pending offline uploads/deletes on reconnect or tab focus
  useEffect(() => {
    if (!db || userLoading || !user?.uid) return;
    const flushPending = () => {
      if (typeof navigator !== 'undefined' && !navigator.onLine) return;
      syncPendingBankQuestionsInBackground(db).catch(() => {});
    };
    flushPending();
    window.addEventListener('online', flushPending);
    const handleVisibility = () => {
      if (document.visibilityState === 'visible') flushPending();
    };
    document.addEventListener('visibilitychange', handleVisibility);
    return () => {
      window.removeEventListener('online', flushPending);
      document.removeEventListener('visibilitychange', handleVisibility);
    };
  }, [db, userLoading, user?.uid]);

  // Single real-time cloud listener (with 6s getDocs fallback if initial server snapshot lags)
  useEffect(() => {
    if (!db || userLoading || !user?.uid) return;
    const unsubscribe = subscribeToBankQuestions(
      db,
      (syncedList, isSynced) => {
        setQuestions(syncedList);
        setCloudSyncLive(isSynced);
      },
      { isUserAuthed: Boolean(user?.uid) }
    );
    return () => unsubscribe();
  }, [db, userLoading, user?.uid]);

  useEffect(() => {
    if (appName) {
      setInstitutionName(appName);
      setWatermarkText(prev => (!prev || prev === 'টপ গ্রেড টিউটোরিয়ালস' ? appName : prev));
    }
  }, [appName]);

  useEffect(() => {
    setSubjectCode(getAutoSubjectCode(selectedClass, selectedSubject));
  }, [selectedClass, selectedSubject]);

  // Available subjects for selected class
  const availableSubjects = useMemo(() => {
    const classData = CHAPTERS_DATA[selectedClass] || {};
    const subjects = Object.keys(classData);
    if (!subjects.includes('গণিত')) subjects.unshift('গণিত');
    return subjects;
  }, [selectedClass]);

  // Available chapters for selected class & subject with smart deduplication
  const availableChapters = useMemo(() => {
    const classData = CHAPTERS_DATA[selectedClass] || {};
    const rawChapters = classData[selectedSubject] || [];
    
    // Also include any custom chapters stored in bank questions for this class/subject
    const storedChapters = questions
      .filter(q => isSameCurriculumClass(q.classId, selectedClass) && normalizeText(q.subject) === normalizeText(selectedSubject))
      .map(q => q.chapter)
      .filter(Boolean);

    // Merge canonical textbook chapters first, then any custom stored chapters
    const list: string[] = [];
    [...rawChapters, ...storedChapters].forEach(ch => {
      if (!list.some(existing => isSameChapter(existing, ch))) {
        list.push(ch);
      }
    });

    // Sort chapters sequentially (১ম/প্রথম -> 1, ২য়/দ্বিতীয় -> 2, ..., সপ্তদশ -> 17, etc.)
    const getChapterOrder = (ch: string): number => {
      const ordMap: Array<[RegExp, number]> = [
        [/(?:^|\s)(?:প্রথম|১ম|1st)(?=\s|$|:)/i, 1],
        [/(?:^|\s)(?:দ্বিতীয়|২য়|2nd)(?=\s|$|:)/i, 2],
        [/(?:^|\s)(?:তৃতীয়|৩য়|3rd)(?=\s|$|:)/i, 3],
        [/(?:^|\s)(?:চতুর্থ|৪র্থ|4th)(?=\s|$|:)/i, 4],
        [/(?:^|\s)(?:পঞ্চম|৫ম|5th)(?=\s|$|:)/i, 5],
        [/(?:^|\s)(?:ষষ্ঠ|৬ষ্ঠ|6th)(?=\s|$|:)/i, 6],
        [/(?:^|\s)(?:সপ্তম|৭ম|7th)(?=\s|$|:)/i, 7],
        [/(?:^|\s)(?:অষ্টম|৮ম|8th)(?=\s|$|:)/i, 8],
        [/(?:^|\s)(?:নবম|৯ম|9th)(?=\s|$|:)/i, 9],
        [/(?:^|\s)(?:দশম|১০ম|10th)(?=\s|$|:)/i, 10],
        [/(?:^|\s)(?:একাদশ|১১শ|11th)(?=\s|$|:)/i, 11],
        [/(?:^|\s)(?:দ্বাদশ|১২শ|12th)(?=\s|$|:)/i, 12],
        [/(?:^|\s)(?:ত্রয়োদশ|১৩শ|13th)(?=\s|$|:)/i, 13],
        [/(?:^|\s)(?:চতুর্দশ|১৪শ|14th)(?=\s|$|:)/i, 14],
        [/(?:^|\s)(?:পঞ্চদশ|১৫শ|15th)(?=\s|$|:)/i, 15],
        [/(?:^|\s)(?:ষোড়শ|১৬শ|16th)(?=\s|$|:)/i, 16],
        [/(?:^|\s)(?:সপ্তদশ|১৭শ|17th)(?=\s|$|:)/i, 17],
        [/(?:^|\s)(?:অষ্টাদশ|১৮শ|18th)(?=\s|$|:)/i, 18],
        [/(?:^|\s)(?:ঊনবিংশ|১৯শ|19th)(?=\s|$|:)/i, 19],
        [/(?:^|\s)(?:বিংশ|২০শ|20th)(?=\s|$|:)/i, 20],
      ];
      for (const [re, num] of ordMap) {
        if (re.test(ch)) return num;
      }
      const bnDigits = ['০', '১', '২', '৩', '৪', '৫', '৬', '৭', '৮', '৯'];
      const m = ch.match(/([০-৯0-9]+)/);
      if (m) {
        const eng = m[1].replace(/[০-৯]/g, d => String(bnDigits.indexOf(d)));
        const n = parseInt(eng, 10);
        if (!isNaN(n)) return n;
      }
      return 9999;
    };

    list.sort((a, b) => {
      const oa = getChapterOrder(a);
      const ob = getChapterOrder(b);
      if (oa !== ob) return oa - ob;
      return a.localeCompare(b, 'bn');
    });

    return list;
  }, [selectedClass, selectedSubject, questions]);

  // Available Board Names & Years (two independent dropdowns) for selected class, subject (and optional chapter)
  const availableBoardFilterOptions = useMemo(() => {
    const scoped = questions.filter(q => {
      if (selectedClass && !isSameCurriculumClass(q.classId, selectedClass)) return false;
      if (selectedSubject && normalizeText(q.subject) !== normalizeText(selectedSubject)) return false;
      if (selectedChapter !== 'all' && !isSameChapter(q.chapter, selectedChapter)) return false;
      return true;
    });

    const boardMap = new Map<string, { board: string; count: number }>();
    const yearMap = new Map<string, { year: string; count: number }>();

    scoped.forEach(q => {
      const b = (q.board || '').trim();
      const y = (q.year || '').trim();
      if (b && (selectedYearFilter === 'all' || normalizeText(y) === normalizeText(selectedYearFilter))) {
        const existingB = boardMap.get(b);
        if (existingB) existingB.count += 1;
        else boardMap.set(b, { board: b, count: 1 });
      }
      if (y && (selectedBoardNameFilter === 'all' || normalizeText(b) === normalizeText(selectedBoardNameFilter))) {
        const existingY = yearMap.get(y);
        if (existingY) existingY.count += 1;
        else yearMap.set(y, { year: y, count: 1 });
      }
    });

    const boards = Array.from(boardMap.values())
      .map(info => ({ value: info.board, ...info }))
      .sort((a, b) => a.board.localeCompare(b.board));

    const years = Array.from(yearMap.values())
      .map(info => ({ value: info.year, ...info }))
      .sort((a, b) => b.year.localeCompare(a.year));

    return { boards, years };
  }, [questions, selectedClass, selectedSubject, selectedChapter, selectedBoardNameFilter, selectedYearFilter]);

  // Set default subject if not available
  useEffect(() => {
    if (availableSubjects.length > 0 && !availableSubjects.includes(selectedSubject)) {
      setSelectedSubject(availableSubjects[0]);
    }
  }, [availableSubjects, selectedSubject]);

  const deferredSearchQuery = React.useDeferredValue(searchQuery);
  const [visibleMcqCount, setVisibleMcqCount] = useState(60);
  const [visibleCreativeCount, setVisibleCreativeCount] = useState(60);
  const [visibleShortCount, setVisibleShortCount] = useState(60);

  useEffect(() => {
    setVisibleMcqCount(60);
    setVisibleCreativeCount(60);
    setVisibleShortCount(60);
  }, [selectedClass, selectedSubject, selectedChapter, selectedBoardNameFilter, selectedYearFilter, selectedDifficultyFilter, deferredSearchQuery, activeTab]);

  // Filtered Questions with robust chapter, separate board & year matching
  const filteredQuestions = useMemo(() => {
    return questions.filter(q => {
      if (selectedClass && !isSameCurriculumClass(q.classId, selectedClass)) return false;
      if (selectedSubject && normalizeText(q.subject) !== normalizeText(selectedSubject)) return false;
      if (selectedChapter !== 'all' && !isSameChapter(q.chapter, selectedChapter)) return false;
      if (selectedBoardNameFilter !== 'all') {
        const qBoard = (q.board || '').trim();
        if (normalizeText(qBoard) !== normalizeText(selectedBoardNameFilter)) return false;
      }
      if (selectedYearFilter !== 'all') {
        const qYear = (q.year || '').trim();
        if (normalizeText(qYear) !== normalizeText(selectedYearFilter)) return false;
      }
      if (selectedDifficultyFilter !== 'all') {
        if (inferQuestionDifficulty(q) !== selectedDifficultyFilter) return false;
      }
      if (deferredSearchQuery.trim()) {
        const query = deferredSearchQuery.toLowerCase();
        const matchContent = q.content.toLowerCase().includes(query);
        const matchChapter = q.chapter.toLowerCase().includes(query);
        const matchBoard = (q.board || '').toLowerCase().includes(query);
        const matchYear = (q.year || '').toLowerCase().includes(query);
        if (!matchContent && !matchChapter && !matchBoard && !matchYear) return false;
      }
      return true;
    });
  }, [questions, selectedClass, selectedSubject, selectedChapter, selectedBoardNameFilter, selectedYearFilter, selectedDifficultyFilter, deferredSearchQuery]);

  // Partitioned by type
  const mcqQuestions = useMemo(() => {
    return filteredQuestions
      .filter(q => q.type === 'mcq')
      .sort((a, b) => a.serialNo - b.serialNo);
  }, [filteredQuestions]);

  const creativeQuestions = useMemo(() => {
    return filteredQuestions
      .filter(q => q.type === 'creative')
      .sort((a, b) => a.serialNo - b.serialNo);
  }, [filteredQuestions]);

  const shortQuestions = useMemo(() => {
    return filteredQuestions
      .filter(q => q.type === 'short')
      .sort((a, b) => a.serialNo - b.serialNo);
  }, [filteredQuestions]);

  const auditScopedQuestions = useMemo(() => {
    if (activeTab === 'mcq') return mcqQuestions;
    if (activeTab === 'creative') return creativeQuestions;
    if (activeTab === 'short') return shortQuestions;
    return [...mcqQuestions, ...creativeQuestions, ...shortQuestions];
  }, [activeTab, mcqQuestions, creativeQuestions, shortQuestions]);

  const canonicalChapters = useMemo(() => {
    const classData = CHAPTERS_DATA[selectedClass] || {};
    return classData[selectedSubject] || [];
  }, [selectedClass, selectedSubject]);

  const auditNeeded = auditModalOpen || auditHighlightActive;

  const subjectQuestionsPool = useMemo(() => {
    if (!auditNeeded) return [];
    return questions.filter(
      (q) =>
        (!selectedClass || isSameCurriculumClass(q.classId, selectedClass)) &&
        (!selectedSubject || normalizeText(q.subject) === normalizeText(selectedSubject))
    );
  }, [auditNeeded, questions, selectedClass, selectedSubject]);

  const auditResult = useMemo<QuestionAuditResult>(() => {
    if (!auditNeeded) {
      return {
        totalScanned: auditScopedQuestions.length,
        issuesByQuestionId: {},
        duplicateGroups: [],
        flaggedQuestions: [],
        summary: {
          duplicateQuestionsCount: 0,
          duplicateExtraCount: 0,
          missingStimulusCount: 0,
          missingSubquestionsCount: 0,
          missingStimulusOrPartsCount: 0,
          missingDiagramCount: 0,
          missingOptionsCount: 0,
          multipleShortCount: 0,
          textErrorCount: 0,
          wrongChapterCount: 0,
          totalFlagged: 0,
        },
      };
    }
    return auditBankQuestions(auditScopedQuestions, {
      availableChapters,
      canonicalChapters,
      selectedChapter,
      isSameChapterFn: isSameChapter,
      crossChapterPool: subjectQuestionsPool,
    });
  }, [auditNeeded, auditScopedQuestions, availableChapters, canonicalChapters, selectedChapter, subjectQuestionsPool]);

  const extraDuplicateIds = useMemo(() => {
    if (!auditNeeded || auditResult.duplicateGroups.length === 0) return [];
    const allowedIds = new Set(auditScopedQuestions.map((q) => q.id));
    return getExtraDuplicateIds(auditResult.duplicateGroups, auditResult.issuesByQuestionId, allowedIds);
  }, [auditNeeded, auditResult.duplicateGroups, auditResult.issuesByQuestionId, auditScopedQuestions]);

  const matchesAuditFilter = useCallback((qId: string) => {
    if (!auditHighlightActive || auditIssueFilter === 'all_questions') return true;
    const issues = auditResult.issuesByQuestionId[qId] || [];
    if (issues.length === 0) return false;
    if (auditIssueFilter === 'all_issues') return true;
    if (auditIssueFilter === 'missing-stimulus') {
      return issues.some((i) => i.kind === 'missing-stimulus' || i.kind === 'missing-subquestions');
    }
    return issues.some((i) => i.kind === auditIssueFilter);
  }, [auditHighlightActive, auditIssueFilter, auditResult.issuesByQuestionId]);

  const visibleMcqQuestions = useMemo(() => mcqQuestions.filter((q) => matchesAuditFilter(q.id)), [mcqQuestions, matchesAuditFilter]);
  const visibleCreativeQuestions = useMemo(() => creativeQuestions.filter((q) => matchesAuditFilter(q.id)), [creativeQuestions, matchesAuditFilter]);
  const visibleShortQuestions = useMemo(() => shortQuestions.filter((q) => matchesAuditFilter(q.id)), [shortQuestions, matchesAuditFilter]);
  const activeAuditFilteredIds = useMemo(() => {
    if (!auditHighlightActive || auditIssueFilter === 'all_questions') return [];
    return [...visibleMcqQuestions, ...visibleCreativeQuestions, ...visibleShortQuestions].map((q) => q.id);
  }, [auditHighlightActive, auditIssueFilter, visibleMcqQuestions, visibleCreativeQuestions, visibleShortQuestions]);

  // Selected questions grouped by subject (first-selected subject first), preserving exact selection order
  const selectedSubjectGroups = useMemo(() => {
    const qMap = new Map(questions.map(q => [q.id, q]));
    const ordered = Array.from(selectedIds)
      .map(id => qMap.get(id))
      .filter((q): q is BankQuestion => Boolean(q))
      .map(q => (preparedOverrides[q.id] ? { ...q, ...preparedOverrides[q.id] } : q));

    const groups: Array<{
      subject: string;
      creatives: BankQuestion[];
      mcqs: BankQuestion[];
      shorts: BankQuestion[];
    }> = [];
    const groupMap = new Map<string, (typeof groups)[number]>();

    ordered.forEach(q => {
      const subj = (q.subject || selectedSubject || 'সাধারণ').trim();
      let grp = groupMap.get(subj);
      if (!grp) {
        grp = { subject: subj, creatives: [], mcqs: [], shorts: [] };
        groupMap.set(subj, grp);
        groups.push(grp);
      }
      if (q.type === 'creative') grp.creatives.push(q);
      else if (q.type === 'mcq') grp.mcqs.push(q);
      else grp.shorts.push(q);
    });

    return groups;
  }, [questions, selectedIds, preparedOverrides, selectedSubject]);

  // Flat lists preserving subject grouping -> type separation -> exact selection order
  const selectedCreatives = useMemo(() => selectedSubjectGroups.flatMap(g => g.creatives), [selectedSubjectGroups]);
  const selectedMcqs = useMemo(() => selectedSubjectGroups.flatMap(g => g.mcqs), [selectedSubjectGroups]);
  const selectedShorts = useMemo(() => selectedSubjectGroups.flatMap(g => g.shorts), [selectedSubjectGroups]);
  const selectedQuestions = useMemo(
    () => selectedSubjectGroups.flatMap(g => [...g.creatives, ...g.mcqs, ...g.shorts]),
    [selectedSubjectGroups]
  );

  // Reorder a question within its group (e.g. changing serial number 3 -> 1)
  const handleReorderInGroup = useCallback((groupItems: BankQuestion[], fromIdx: number, toIdx: number) => {
    if (fromIdx === toIdx || toIdx < 0 || toIdx >= groupItems.length) return;
    const reorderedGroup = [...groupItems];
    const [moved] = reorderedGroup.splice(fromIdx, 1);
    reorderedGroup.splice(toIdx, 0, moved);

    const groupIdSet = new Set(groupItems.map(q => q.id));
    setSelectedIds(prev => {
      const prevArr = Array.from(prev);
      let gPtr = 0;
      const nextArr = prevArr.map(id => (groupIdSet.has(id) ? reorderedGroup[gPtr++].id : id));
      return new Set(nextArr);
    });
  }, []);

  // Remove a question from the prepared paper (session-only, does not delete from question bank)
  const handleRemoveFromPrepared = useCallback((id: string) => {
    setSelectedIds(prev => {
      const next = new Set(prev);
      next.delete(id);
      return next;
    });
    if (editingPreparedId === id) {
      setEditingPreparedId(null);
    }
    toast({ title: 'প্রশ্নটি প্রশ্নপত্র থেকে সরানো হয়েছে' });
  }, [editingPreparedId, toast]);

  // Selection handlers (memoized so toggling 1 checkbox never re-renders unrelated rows)
  const toggleSelect = useCallback((id: string) => {
    setSelectedIds(prev => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });
  }, []);

  const handleSelectAllType = (typeList: BankQuestion[]) => {
    setSelectedIds(prev => {
      const next = new Set(prev);
      const allSelected = typeList.every(q => next.has(q.id));
      if (allSelected) {
        typeList.forEach(q => next.delete(q.id));
      } else {
        typeList.forEach(q => next.add(q.id));
      }
      return next;
    });
  };

  const handleSelectAllVisible = () => {
    setSelectedIds(prev => {
      const next = new Set(prev);
      const allSelected = filteredQuestions.every(q => next.has(q.id));
      if (allSelected) {
        filteredQuestions.forEach(q => next.delete(q.id));
      } else {
        filteredQuestions.forEach(q => next.add(q.id));
      }
      return next;
    });
  };

  const handleClearSelection = () => {
    setSelectedIds(new Set());
  };

  // Delete handler
  const handleBulkDeleteSelected = useCallback(async () => {
    if (selectedIds.size === 0) return;
    if (!confirm(`আপনি কি নির্বাচিত ${toBengaliNumber(selectedIds.size)}টি প্রশ্ন একসাথে প্রশ্নব্যাংক থেকে মুছে ফেলতে চান?`)) return;
    const ids = Array.from(selectedIds);
    const count = ids.length;
    setSelectedIds(new Set());
    setQuestions((prev) => prev.filter((q) => !ids.includes(q.id)));
    const res = await batchDeleteQuestionsFromBankDetailed(ids, db);
    setQuestions(getBankQuestions());
    if (res.cloudSynced) {
      toast({ title: `নির্বাচিত ${toBengaliNumber(count)}টি প্রশ্ন সার্ভার ও সব ডিভাইস থেকে স্থায়ীভাবে মুছে ফেলা হয়েছে ✓` });
    } else {
      toast({
        variant: 'destructive',
        title: `লোকাল থেকে মুছে ফেলা হয়েছে, তবে সার্ভারে বাকি (${toBengaliNumber(res.failedCount)}টি)`,
        description: res.error || 'ইন্টারনেট সংযোগ ঠিক হলে স্বয়ংক্রিয়ভাবে সার্ভার থেকে মুছে যাবে।',
      });
    }
  }, [selectedIds, db, toast]);

  const handleDeleteQuestionsBatch = useCallback(async (idsToDelete: string[], label: string) => {
    if (idsToDelete.length === 0) return;
    if (!confirm(`আপনি কি ${label} মোট ${toBengaliNumber(idsToDelete.length)}টি প্রশ্ন একসাথে প্রশ্নব্যাংক থেকে মুছে ফেলতে চান?`)) return;
    const idSet = new Set(idsToDelete);
    setSelectedIds((prev) => {
      const next = new Set(prev);
      idsToDelete.forEach((id) => next.delete(id));
      return next;
    });
    setQuestions((prev) => prev.filter((q) => !idSet.has(q.id)));
    const res = await batchDeleteQuestionsFromBankDetailed(idsToDelete, db);
    setQuestions(getBankQuestions());
    if (res.cloudSynced) {
      toast({ title: `${toBengaliNumber(idsToDelete.length)}টি প্রশ্ন সার্ভার ও সব ডিভাইস থেকে স্থায়ীভাবে মুছে ফেলা হয়েছে ✓` });
    } else {
      toast({
        variant: 'destructive',
        title: `লোকাল থেকে মুছে ফেলা হয়েছে, তবে সার্ভারে বাকি (${toBengaliNumber(res.failedCount)}টি)`,
        description: res.error || 'ইন্টারনেট সংযোগ ঠিক হলে স্বয়ংক্রিয়ভাবে সার্ভার থেকে মুছে যাবে।',
      });
    }
  }, [db, toast]);

  const handleDeleteExtraDuplicates = useCallback(async (idsToDelete: string[]) => {
    if (idsToDelete.length === 0) return;
    if (!confirm(`আপনি কি অতিরিক্ত ${toBengaliNumber(idsToDelete.length)}টি ডুপ্লিকেট প্রশ্ন (প্রতি গ্রুপে ১টি রেখে) মুছে ফেলতে চান?`)) return;
    const idSet = new Set(idsToDelete);
    setSelectedIds((prev) => {
      const next = new Set(prev);
      idsToDelete.forEach((id) => next.delete(id));
      return next;
    });
    setQuestions((prev) => prev.filter((q) => !idSet.has(q.id)));
    const res = await batchDeleteQuestionsFromBankDetailed(idsToDelete, db);
    setQuestions(getBankQuestions());
    if (res.cloudSynced) {
      toast({ title: `${toBengaliNumber(idsToDelete.length)}টি ডুপ্লিকেট প্রশ্ন সার্ভার ও সব ডিভাইস থেকে স্থায়ীভাবে মুছে ফেলা হয়েছে ✓` });
    } else {
      toast({
        variant: 'destructive',
        title: `লোকাল থেকে ডুপ্লিকেট মুছেছে, তবে সার্ভারে বাকি (${toBengaliNumber(res.failedCount)}টি)`,
        description: res.error || 'ইন্টারনেট সংযোগ ঠিক হলে স্বয়ংক্রিয়ভাবে সার্ভার থেকে মুছে যাবে।',
      });
    }
  }, [db, toast]);

  const suggestedChapterUpdates = useMemo(() => {
    const list: Array<{ id: string; chapter: string }> = [];
    auditResult.flaggedQuestions.forEach((item) => {
      const wc = item.issues.find((i) => i.kind === 'wrong-chapter' && i.suggestedChapter);
      if (wc?.suggestedChapter) {
        list.push({ id: item.question.id, chapter: wc.suggestedChapter });
      }
    });
    return list;
  }, [auditResult.flaggedQuestions]);

  const handleMoveSingleQuestionChapter = useCallback(async (id: string, chapter: string) => {
    const res = await updateQuestionInBankAsync(id, { chapter }, db);
    if (res.item) {
      setQuestions(getBankQuestions());
      if (res.cloudSynced) {
        toast({ title: `প্রশ্নটি "${chapter}" অধ্যায়ে সার্ভারসহ আপডেট হয়েছে ✓` });
      } else {
        toast({
          variant: 'destructive',
          title: 'লোকালে আপডেট হয়েছে, তবে সার্ভারে সিঙ্ক হয়নি',
          description: res.error || 'নেটওয়ার্ক ঠিক হলে স্বয়ংক্রিয়ভাবে আপডেট হবে।',
        });
      }
    }
  }, [db, toast]);

  const handleFixAllSuggestedChapters = useCallback(async (updates: Array<{ id: string; chapter: string }>) => {
    if (updates.length === 0) return;
    if (!confirm(`আপনি কি ${toBengaliNumber(updates.length)}টি প্রশ্নকে স্বয়ংক্রিয়ভাবে শনাক্ত করা সঠিক অধ্যায়ে পাঠাতে চান?`)) return;
    const updateMap = new Map(updates.map((u) => [u.id, u.chapter]));
    setQuestions((prev) => prev.map((q) => (updateMap.has(q.id) ? { ...q, chapter: updateMap.get(q.id)! } : q)));
    const moved = await batchUpdateQuestionsChapterInBank(updates, db);
    setQuestions(getBankQuestions());
    toast({ title: `${toBengaliNumber(moved)}টি প্রশ্ন সঠিক অধ্যায়ে পাঠানো হয়েছে ✓` });
  }, [db, toast]);

  const handleUpdateQuestionFromAudit = useCallback(async (id: string, patch: Partial<Pick<BankQuestion, 'content' | 'options' | 'chapter'>>) => {
    const res = await updateQuestionInBankAsync(id, patch, db);
    if (res.item) {
      setQuestions(getBankQuestions());
      if (res.cloudSynced) {
        toast({ title: 'প্রশ্নটি সার্ভার ও সব ডিভাইসে সফলভাবে আপডেট হয়েছে ✓' });
      } else {
        toast({
          variant: 'destructive',
          title: 'লোকালে আপডেট হয়েছে, তবে সার্ভারে সিঙ্ক হয়নি',
          description: res.error || 'নেটওয়ার্ক ঠিক হলে স্বয়ংক্রিয়ভাবে আপডেট হবে।',
        });
      }
    }
  }, [db, toast]);

  const handleDeleteQuestion = useCallback(async (id: string) => {
    if (!confirm('আপনি কি এই প্রশ্নটি প্রশ্নব্যাংক থেকে মুছে ফেলতে চান?')) return;
    setSelectedIds(prev => {
      const next = new Set(prev);
      next.delete(id);
      return next;
    });
    setQuestions((prev) => prev.filter((q) => q.id !== id));
    const res = await deleteQuestionFromBankAsync(id, db);
    setQuestions(getBankQuestions());
    if (res.cloudSynced) {
      toast({ title: 'প্রশ্নটি সার্ভার ও সব ডিভাইস থেকে স্থায়ীভাবে মুছে ফেলা হয়েছে ✓' });
    } else {
      toast({
        variant: 'destructive',
        title: 'লোকাল থেকে মুছে ফেলা হয়েছে, তবে সার্ভারে বাকি',
        description: res.error || 'ইন্টারনেট সংযোগ ঠিক হলে স্বয়ংক্রিয়ভাবে সার্ভার থেকে মুছে যাবে।',
      });
    }
  }, [db, toast]);

  const formatBoardTag = (q: BankQuestion) => {
    if (!q.board && !q.year) return '';
    return `${q.board || 'বোর্ড পরীক্ষা'}${q.year ? ` - ${q.year}` : ''}`;
  };

  const renderQuestionMetaFooter = (q: BankQuestion) => {
    const boardTag = formatBoardTag(q);
    return (
      <div className="text-[10px] text-slate-500 font-bold mt-1.5 flex flex-wrap items-center justify-between gap-2">
        <div className="flex flex-wrap items-center gap-1.5">
          <span>অধ্যায়: {q.chapter}</span>
          {boardTag && (
            <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md bg-amber-50 text-amber-900 border border-amber-300 font-black text-[10px]">
              📌 {boardTag}
            </span>
          )}
        </div>
        {canManageQuestionBank && (
        <button
          type="button"
          onClick={(e) => {
            e.stopPropagation();
            handleDeleteQuestion(q.id);
          }}
          className="text-red-500 hover:text-red-700 hover:underline text-[10px]"
        >
          মুছুন
        </button>
        )}
      </div>
    );
  };

  // Open the Board Setup Popup Modal
  const handleOpenSetupModal = () => {
    if (selectedIds.size === 0) {
      toast({
        variant: 'destructive',
        title: 'প্রশ্ন নির্বাচন করুন',
        description: 'প্রিন্ট করার জন্য অন্তত একটি প্রশ্নের টিক বক্সে ক্লিক করে নির্বাচন করুন।'
      });
      return;
    }

    // Auto-calculate full marks & default time
    const totalM = (selectedCreatives.length * 10) + (selectedMcqs.length * 1) + (selectedShorts.length * 2);
    setExamTotalMarks(toBengaliNumber(totalM));
    if (totalM <= 25) setExamTime('৪০ মিনিট');
    else if (totalM <= 50) setExamTime('১ ঘণ্টা ১৫ মিনিট');
    else setExamTime('২ ঘণ্টা ৩০ মিনিট');

    // Auto-set section inclusion
    const hasCq = selectedCreatives.length > 0;
    const hasMcq = selectedMcqs.length > 0;
    const hasShort = selectedShorts.length > 0;

    setIncludeCreative(hasCq);
    setIncludeMcq(hasMcq);
    setIncludeShort(hasShort);

    // If an exam consists of only ONE section, omit the "ক/খ/গ-বিভাগ" prefix so it's a clean standalone test!
    const isSingleSectionOnly = (hasMcq && !hasCq && !hasShort) || (hasCq && !hasMcq && !hasShort) || (hasShort && !hasCq && !hasMcq);

    if (hasMcq && !hasCq && !hasShort) {
      setMcqTitle(''); // No "খ-বিভাগ" needed for standalone MCQ test
      setCreativeTitle('ক-বিভাগ: সৃজনশীল প্রশ্ন');
      setShortTitle('গ-বিভাগ: সংক্ষিপ্ত প্রশ্ন');
    } else if (hasCq && !hasMcq && !hasShort) {
      setCreativeTitle(''); // No "ক-বিভাগ" needed for standalone CQ test
      setMcqTitle('খ-বিভাগ: বহুনির্বাচনী প্রশ্ন');
      setShortTitle('গ-বিভাগ: সংক্ষিপ্ত প্রশ্ন');
    } else if (hasShort && !hasCq && !hasMcq) {
      setShortTitle('');
      setCreativeTitle('ক-বিভাগ: সৃজনশীল প্রশ্ন');
      setMcqTitle('খ-বিভাগ: বহুনির্বাচনী প্রশ্ন');
    } else {
      setCreativeTitle('ক-বিভাগ: সৃজনশীল প্রশ্ন');
      setMcqTitle('খ-বিভাগ: বহুনির্বাচনী প্রশ্ন');
      setShortTitle('গ-বিভাগ: সংক্ষিপ্ত প্রশ্ন');
    }

    // Auto-calculate continuous serial numbers across sections
    setCreativeStartSerial('1');
    const cqEnd = selectedCreatives.length > 0 ? selectedCreatives.length : 0;
    
    const mcqStart = (cqEnd > 0 && hasCq) ? cqEnd + 1 : 1;
    setMcqStartSerial(String(mcqStart));

    // Short question serial number ALWAYS starts from 1 as per board standard and user request!
    setShortStartSerial('1');

    // Auto-configure instructions based on selected count
    const cqAns = Math.max(1, selectedCreatives.length > 7 ? 7 : (selectedCreatives.length || 1));
    const defaultCqTitle = isSingleSectionOnly ? '' : 'ক-বিভাগ: সৃজনশীল প্রশ্ন';
    const defaultCqInstruction = `যেকোনো ${toBengaliNumber(cqAns)}টি প্রশ্নের উত্তর দাও: ${toBengaliNumber(cqAns)} × ১০ = ${toBengaliNumber(cqAns * 10)}`;
    setCreativeInstruction(defaultCqInstruction);

    // Initialize creative sections (supports multiple sections: ক, খ, গ, ঘ বিভাগ)
    setCreativeSections([
      {
        id: 'cq-sec-1',
        title: defaultCqTitle,
        instruction: defaultCqInstruction,
        startSerial: '১',
        fromQ: 1,
        toQ: Math.max(1, selectedCreatives.length)
      }
    ]);
    
    const mcqCount = selectedMcqs.length || 20;
    setMcqInstruction(`সঠিক উত্তরের বিপরীতের বৃত্তটি বল পয়েন্ট কলম দ্বারা ভরাট কর। সকল প্রশ্নের উত্তর দিতে হবে: ${toBengaliNumber(mcqCount)} × ১ = ${toBengaliNumber(mcqCount)}`);
    
    const shortCount = selectedShorts.length || 10;
    setShortInstruction(`সকল প্রশ্নের উত্তর দাও: ${toBengaliNumber(shortCount)} × ২ = ${toBengaliNumber(shortCount * 2)}`);

    setPrintClassId(selectedClass || '10');
    const uniqueSelectedSubjects = Array.from(
      new Set(selectedQuestions.map(q => (q.subject || '').trim()).filter(Boolean))
    );
    const initialSubjects = uniqueSelectedSubjects.length > 0
      ? uniqueSelectedSubjects
      : (selectedSubject ? [selectedSubject] : []);
    setPrintSubjects(initialSubjects);
    setPrintSubject(initialSubjects.join(', ') || selectedSubject || '');
    setPrintChapter(selectedChapter && selectedChapter !== 'all' ? selectedChapter : 'none');
    // Auto-configure per-subject answer instructions
    const initSubjInst: Record<string, { creative?: string; mcq?: string; short?: string }> = {};
    selectedSubjectGroups.forEach(g => {
      const cqN = g.creatives.length;
      const mcqN = g.mcqs.length;
      const shortN = g.shorts.length;
      initSubjInst[g.subject] = {
        creative: cqN > 0 ? `যেকোনো ${toBengaliNumber(cqN)}টি প্রশ্নের উত্তর দাও: ${toBengaliNumber(cqN)} × ১০ = ${toBengaliNumber(cqN * 10)}` : '',
        mcq: mcqN > 0 ? `সকল প্রশ্নের উত্তর দাও: ${toBengaliNumber(mcqN)} × ১ = ${toBengaliNumber(mcqN)}` : '',
        short: shortN > 0 ? `সকল প্রশ্নের উত্তর দাও: ${toBengaliNumber(shortN)} × ২ = ${toBengaliNumber(shortN * 2)}` : '',
      };
    });
    setSubjectInstructions(initSubjInst);

    // Auto-configure Subject Code for all selected subjects & Set option
    setSubjectCode(getAutoSubjectCodes(selectedClass, initialSubjects));
    setActiveSetPreview('ক');
    if (hasMcq && !hasCq && !hasShort) {
      setQuestionSetOption(prev => (prev === 'none' || prev === 'খ' || prev === 'গ' || prev === 'ঘ' ? prev : 'all4'));
    }

    setSetupModalOpen(true);
  };

  // Helper to add a new creative sub-section
  const handleAddCreativeSection = () => {
    setCreativeSections(prev => {
      const nextIndex = prev.length + 1;
      const letters = ['ক', 'খ', 'গ', 'ঘ', 'ঙ', 'চ'];
      const letter = letters[prev.length] || `বিভাগ ${toBengaliNumber(nextIndex)}`;
      const lastSec = prev[prev.length - 1];
      const cqTotal = selectedCreatives.length || 1;
      const fromQ = (lastSec && lastSec.toQ > 0) ? Math.min(cqTotal, lastSec.toQ + 1) : 1;
      const toQ = Math.min(cqTotal, fromQ + 2);
      const startSerial = toBengaliNumber(fromQ);

      return [
        ...prev,
        {
          id: `cq-sec-${Date.now()}`,
          title: `${letter}-বিভাগ`,
          instruction: 'যেকোনো ২টি প্রশ্নের উত্তর দাও: ২ × ১০ = ২০',
          startSerial: startSerial,
          fromQ: fromQ,
          toQ: Math.max(fromQ, toQ)
        }
      ];
    });
  };

  // Helper to remove a creative sub-section
  const handleRemoveCreativeSection = (id: string) => {
    setCreativeSections(prev => {
      if (prev.length <= 1) return prev;
      return prev.filter(s => s.id !== id);
    });
  };

  const parseBnEnNum = (s: string): number => {
    const en = String(s || '').replace(/[০-৯]/g, d => '0123456789'['০১২৩৪৫৬৭৮৯'.indexOf(d)]);
    return parseFloat(en);
  };

  const autoUpdateInstructionMarks = (text: string): string => {
    return String(text || '').replace(
      /([০-৯0-9]+(?:\.[০-৯0-9]+)?)\s*([×*x])\s*([০-৯0-9]+(?:\.[০-৯0-9]+)?)\s*=\s*([০-৯0-9]+(?:\.[০-৯0-9]+)?)/g,
      (full, aStr, op, bStr, cStr) => {
        const a = parseBnEnNum(aStr);
        const b = parseBnEnNum(bStr);
        if (isNaN(a) || isNaN(b)) return full;
        const total = Math.round(a * b * 100) / 100;
        const useBn = /[০-৯]/.test(aStr) || /[০-৯]/.test(bStr) || /[০-৯]/.test(cStr);
        const totalStr = useBn ? toBengaliNumber(total) : String(total);
        return `${aStr} ${op} ${bStr} = ${totalStr}`;
      }
    );
  };

  const extractInstructionTotalMarks = (text: string): number | null => {
    const m = String(text || '').match(/=\s*([০-৯0-9]+(?:\.[০-৯0-9]+)?)/);
    if (!m) return null;
    const val = parseBnEnNum(m[1]);
    return isNaN(val) ? null : val;
  };

  useEffect(() => {
    if (!setupModalOpen) return;
    let sum = 0;
    let hasAny = false;
    if (includeCreative) {
      creativeSections.forEach(s => {
        if (s.fromQ === 0 && s.toQ === 0) return;
        const m = extractInstructionTotalMarks(s.instruction);
        if (m !== null) { sum += m; hasAny = true; }
      });
    }
    if (includeMcq) {
      const m = extractInstructionTotalMarks(mcqInstruction);
      if (m !== null) { sum += m; hasAny = true; }
    }
    if (includeShort) {
      const m = extractInstructionTotalMarks(shortInstruction);
      if (m !== null) { sum += m; hasAny = true; }
    }
    if (hasAny && sum > 0) {
      setExamTotalMarks(toBengaliNumber(Math.round(sum * 100) / 100));
    }
  }, [setupModalOpen, includeCreative, creativeSections, includeMcq, mcqInstruction, includeShort, shortInstruction]);

  // Helper to update a section
  const handleUpdateCreativeSection = (id: string, field: string, value: any) => {
    const nextVal = field === 'instruction' ? autoUpdateInstructionMarks(String(value)) : value;
    setCreativeSections(prev => prev.map(s => {
      if (s.id !== id) return s;
      return { ...s, [field]: nextVal };
    }));
  };

  // Preset 4-Section Template (Board Standard for Math)
  const handleApplyBoard4SectionPreset = () => {
    const totalQ = selectedCreatives.length || 11;
    setCreativeSections([
      {
        id: 'cq-sec-1',
        title: 'ক-বিভাগ: বীজগণিত',
        instruction: 'যেকোনো ২টি প্রশ্নের উত্তর দাও: ২ × ১০ = ২০',
        startSerial: '১',
        fromQ: 1,
        toQ: Math.min(totalQ, 3)
      },
      {
        id: 'cq-sec-2',
        title: 'খ-বিভাগ: জ্যামিতি',
        instruction: 'যেকোনো ২টি প্রশ্নের উত্তর দাও: ২ × ১০ = ২০',
        startSerial: '৪',
        fromQ: Math.min(totalQ, 4),
        toQ: Math.min(totalQ, 6)
      },
      {
        id: 'cq-sec-3',
        title: 'গ-বিভাগ: ত্রিকোণমিতি ও পরিমিতি',
        instruction: 'যেকোনো ২টি প্রশ্নের উত্তর দাও: ২ × ১০ = ২০',
        startSerial: '৭',
        fromQ: Math.min(totalQ, 7),
        toQ: Math.min(totalQ, 9)
      },
      {
        id: 'cq-sec-4',
        title: 'ঘ-বিভাগ: পরিসংখ্যান',
        instruction: 'যেকোনো ১টি প্রশ্নের উত্তর দাও: ১ × ১০ = ১০',
        startSerial: '১০',
        fromQ: Math.min(totalQ, 10),
        toQ: totalQ
      }
    ]);
  };

  // Reset to single creative section
  const handleResetToSingleSection = () => {
    const totalQ = selectedCreatives.length || 1;
    const ansQ = Math.max(1, totalQ > 7 ? 7 : totalQ);
    setCreativeSections([
      {
        id: 'cq-sec-1',
        title: 'ক-বিভাগ: সৃজনশীল প্রশ্ন',
        instruction: `যেকোনো ${toBengaliNumber(ansQ)}টি প্রশ্নের উত্তর দাও: ${toBengaliNumber(ansQ)} × ১০ = ${toBengaliNumber(ansQ * 10)}`,
        startSerial: '১',
        fromQ: 1,
        toQ: totalQ
      }
    ]);
  };

  // Confirm setup and open Prepared Questions Popup first (separated from Print View)
  const handleOpenPreparedModal = () => {
    setSetupModalOpen(false);
    setEditingPreparedId(null);
    setInlineAddOpen(false);
    setPreparedModalOpen(true);
  };

  const handleOpenSavePdfModal = () => {
    setSavePdfTitle(`${examName || 'প্রশ্নপত্র'}`);
    setSavePdfSubject(printSubject || selectedSubject || '');
    setSavePdfClassId(printClassId || selectedClass || '10');
    setSavePdfModalOpen(true);
  };

  const handleSavePdfToLibrary = async () => {
    if (!savePdfTitle.trim()) {
      toast({ variant: 'destructive', title: 'শিরোনাম লিখুন' });
      return;
    }
    if (!db) {
      toast({ variant: 'destructive', title: 'সার্ভার সংযোগ পাওয়া যায়নি' });
      return;
    }
    setIsSavingPdfToLibrary(true);
    try {
      const containers = Array.from(document.querySelectorAll('.print-page-container')) as HTMLElement[];
      if (containers.length === 0) {
        throw new Error('প্রিন্ট পৃষ্ঠা পাওয়া যায়নি');
      }
      const selectedPrintFont = FONT_FAMILY_CONFIG[printFontFamily]?.font || FONT_FAMILY_CONFIG.kalpurush.font;
      const pdfDataUri = await generatePdfDataUriFromElements(containers, 850_000, selectedPrintFont);
      const cleanTitle = savePdfTitle.trim();
      const cleanSubject = savePdfSubject.trim() || selectedSubject || 'সাধারণ';
      const cleanClass = savePdfClassId || selectedClass || '10';

      await Promise.race([
        addDoc(collection(db, 'pdf-sheets'), {
          category: 'question',
          classId: cleanClass,
          subject: cleanSubject,
          chapterName: cleanTitle,
          fileName: `${cleanTitle}.pdf`,
          pdfUrl: pdfDataUri,
          uploadedAt: serverTimestamp(),
          userId: user?.uid || '',
        }),
        new Promise<void>((resolve) => setTimeout(resolve, 6000)),
      ]);

      setSavePdfModalOpen(false);
      toast({
        title: 'লাইব্রেরিতে PDF হিসেবে সেভ হয়েছে ✓',
        description: `"${cleanTitle}.pdf" আমার লাইব্রেরিতে যুক্ত হয়েছে — সরাসরি দেখা ও প্রিন্ট করা যাবে।`,
      });
    } catch (err: any) {
      console.error('Save PDF to library failed:', err);
      toast({
        variant: 'destructive',
        title: 'PDF সেভ করা যায়নি',
        description: err?.message || 'আবার চেষ্টা করুন।',
      });
    } finally {
      setIsSavingPdfToLibrary(false);
    }
  };

  // Confirm setup and go to final 2-column print paper
  const handleConfirmAndProceedToPrint = () => {
    const hasVisibleCq = includeCreative && selectedCreatives.length > 0;
    const hasVisibleMcq = includeMcq && selectedMcqs.length > 0;
    const hasVisibleShort = includeShort && selectedShorts.length > 0;
    if (!hasVisibleCq && !hasVisibleMcq && !hasVisibleShort && selectedQuestions.length > 0) {
      setIncludeCreative(selectedCreatives.length > 0);
      setIncludeMcq(selectedMcqs.length > 0);
      setIncludeShort(selectedShorts.length > 0);
      const totalM = (selectedCreatives.length * 10) + (selectedMcqs.length * 1) + (selectedShorts.length * 2);
      setExamTotalMarks(toBengaliNumber(totalM));
      const uniqueSubs = Array.from(new Set(selectedQuestions.map(q => (q.subject || '').trim()).filter(Boolean)));
      if (uniqueSubs.length > 0) {
        setPrintSubjects(uniqueSubs);
        setPrintSubject(uniqueSubs.join(', '));
        setSubjectCode(getAutoSubjectCodes(printClassId || selectedClass, uniqueSubs));
      }
    }
    setSetupModalOpen(false);
    setPreparedModalOpen(false);
    setIsPrintView(true);
    window.scrollTo({ top: 0, behavior: 'smooth' });
  };

  const insertSymbolAtCursor = (
    ref: React.RefObject<HTMLTextAreaElement | null>,
    currentVal: string,
    setVal: (v: string) => void,
    symbol: string
  ) => {
    const el = ref.current;
    if (!el) {
      setVal(currentVal + symbol);
      return;
    }
    const start = el.selectionStart ?? currentVal.length;
    const end = el.selectionEnd ?? currentVal.length;
    const next = currentVal.slice(0, start) + symbol + currentVal.slice(end);
    setVal(next);
    requestAnimationFrame(() => {
      try {
        el.focus();
        const pos = start + symbol.length;
        el.setSelectionRange(pos, pos);
      } catch {}
    });
  };

  const startEditingPrepared = (q: BankQuestion) => {
    setEditingPreparedId(q.id);
    setEditContent(q.content || '');
    const opts = Array.isArray(q.options) ? q.options : [];
    setEditOptions([opts[0] || '', opts[1] || '', opts[2] || '', opts[3] || '']);
    setEditBoard(q.board || '');
    setEditYear(q.year || '');
  };

  const handleSavePreparedEdit = (q: BankQuestion) => {
    if (!editContent.trim()) {
      toast({ variant: 'destructive', title: 'প্রশ্নের লেখা খালি রাখা যাবে না' });
      return;
    }
    const cleanedOpts = q.type === 'mcq' ? editOptions.map(o => o.trim()).filter(Boolean) : undefined;
    setPreparedOverrides(prev => ({
      ...prev,
      [q.id]: {
        content: editContent.trim(),
        ...(q.type === 'mcq' ? { options: cleanedOpts } : {}),
        board: editBoard.trim() || undefined,
        year: editYear.trim() || undefined,
      },
    }));
    toast({ title: 'শুধুমাত্র এই প্রশ্নপত্রের জন্য সংশোধিত হয়েছে (সার্ভারে সেভ হয়নি) ✓' });
    setEditingPreparedId(null);
  };

  const handleInlineAddPreparedQuestion = async () => {
    if (!inlineAddContent.trim()) {
      toast({ variant: 'destructive', title: 'নতুন প্রশ্নের বিবরণ লিখুন' });
      return;
    }
    const opts =
      inlineAddType === 'mcq'
        ? [inlineAddOptA, inlineAddOptB, inlineAddOptC, inlineAddOptD].map(o => o.trim()).filter(Boolean)
        : undefined;
    const res = await addQuestionsToBankAsync(
      [
        {
          classId: selectedClass || '10',
          subject: selectedSubject || 'সাধারণ',
          chapter: selectedChapter !== 'all' ? selectedChapter : availableChapters[0] || 'সাধারণ অধ্যায়',
          type: inlineAddType,
          content: inlineAddContent.trim(),
          options: opts,
          source: 'manual',
        },
      ],
      db
    );
    if (res.savedItems.length > 0) {
      const added = res.savedItems[0];
      setQuestions(getBankQuestions());
      setSelectedIds(prev => {
        const next = new Set(prev);
        next.add(added.id);
        return next;
      });
      setInlineAddContent('');
      setInlineAddOptA('');
      setInlineAddOptB('');
      setInlineAddOptC('');
      setInlineAddOptD('');
      setInlineAddOpen(false);
      toast({ title: 'নতুন প্রশ্ন প্রস্তুতকৃত প্রশ্নপত্রে যুক্ত হয়েছে ✓' });
    }
  };

  // Add Question handler (immediately awaits cloud save so Mobile & PC sync instantaneously)
  const handleAddNewQuestion = async () => {
    if (!newContent.trim()) {
      toast({ variant: 'destructive', title: 'প্রশ্নের বিবরণ লিখুন' });
      return;
    }

    setIsSyncingCloud(true);
    try {
      const res = await addQuestionsToBankAsync([{
        classId: newClass,
        subject: newSubject,
        chapter: newChapter,
        type: newType,
        content: newContent.trim(),
        source: 'manual'
      }], db);

      setQuestions(getBankQuestions());
      setNewContent('');
      setAddModalOpen(false);
      toast({ 
        title: res.synced ? 'মূল সার্ভারেও সংরক্ষিত! ☁️🎉' : 'লোকাল ক্যাশে সেভ হয়েছে', 
        description: res.synced
          ? `প্রশ্নটি ক্রমিক নং ${toBengaliNumber(res.savedItems[0]?.serialNo || 1)} হিসেবে মেইন সার্ভারে সেভ হয়েছে—মোবাইল ও কম্পিউটার সব জায়গায় দেখা যাবে।`
          : `মেইন সার্ভারে তাৎক্ষণিক সংযোগ মেলেনি (${res.error || 'অফলাইন'}); নেটওয়ার্ক পেলে স্বয়ংক্রিয়ভাবে সিঙ্ক হবে।`
      });
    } finally {
      setIsSyncingCloud(false);
    }
  };

  // Format selected questions (+ optional board tags) and launch Lecture Sheet Editor
  const handleOpenLectureSheetDialog = () => {
    const isBangla2nd = getSubjectCategory(selectedSubject) === 'bangla_2nd';
    const fallbackChapter = selectedChapter !== 'all'
      ? selectedChapter
      : (selectedQuestions[0]?.chapter || availableChapters[0] || '');

    if (selectedIds.size === 0 && !fallbackChapter) {
      toast({
        variant: 'destructive',
        title: 'প্রশ্ন বা অধ্যায় নির্বাচন করুন',
        description: 'লেকচার শিট তৈরি করতে অন্তত একটি প্রশ্ন বা অধ্যায় নির্বাচন করুন।'
      });
      return;
    }

    setLectureSheetTopic(fallbackChapter);
    setLectureSheetIncludeRules(isBangla2nd || selectedIds.size === 0);
    setLectureSheetModalOpen(true);
  };

  const handleConfirmCreateLectureSheet = () => {
    const resolvedTopic = lectureSheetTopic.trim() || (selectedChapter !== 'all' ? selectedChapter : (selectedQuestions[0]?.chapter || ''));
    const formatQuestionEntry = (q: BankQuestion, index: number) => {
      const boardLabel = formatBoardTag(q);
      const boardBadgeHtml = boardLabel
        ? ` <span style="display:inline-block; background:#fef3c7; color:#92400e; border:1px solid #f59e0b; border-radius:4px; padding:1px 6px; font-size:0.82em; font-weight:700; margin-left:6px;">[${boardLabel}]</span>`
        : '';
      const rawHtml = formatContentWithBoardMarks(q.content, { subject: selectedSubject });
      const imgHtml = q.imageUrl
        ? `<div style="margin:6px 0; text-align:center;"><img src="${q.imageUrl}" alt="চিত্র" class="print-diagram-img" style="max-width:90%; max-height:160px; object-fit:contain; mix-blend-mode:multiply; filter:brightness(1.14) contrast(1.25);" /></div>`
        : '';
      return `<div style="margin-bottom:10px;"><p style="margin:0 0 4px 0;"><strong>${toBengaliNumber(index + 1)}।</strong>${boardBadgeHtml}</p>${rawHtml}${imgHtml}</div>`;
    };

    const sections: string[] = [];
    if (selectedQuestions.length > 0) {
      sections.push(`<h3><strong>${selectedSubject}${resolvedTopic ? ` — ${resolvedTopic}` : ''} (প্রশ্নব্যাংক থেকে নির্বাচিত প্রশ্নসমূহ)</strong></h3>`);
      if (selectedCreatives.length > 0) {
        const isBangla2nd = getSubjectCategory(selectedSubject) === 'bangla_2nd';
        sections.push(`<h4><strong>${isBangla2nd ? 'নির্মিতি ও রচনামূলক প্রশ্ন' : 'সৃজনশীল প্রশ্ন'}</strong></h4>`);
        selectedCreatives.forEach((q, idx) => sections.push(formatQuestionEntry(q, idx)));
      }
      if (selectedMcqs.length > 0) {
        sections.push(`<h4><strong>বহুনির্বাচনী প্রশ্ন (MCQ)</strong></h4>`);
        selectedMcqs.forEach((q, idx) => sections.push(formatQuestionEntry(q, idx)));
      }
      if (selectedShorts.length > 0) {
        sections.push(`<h4><strong>সংক্ষিপ্ত প্রশ্ন</strong></h4>`);
        selectedShorts.forEach((q, idx) => sections.push(formatQuestionEntry(q, idx)));
      }
    }

    const draftPayload = {
      classId: selectedClass,
      subject: selectedSubject,
      topic: resolvedTopic,
      institution: institutionName || appName,
      content: sections.join('\n'),
      autoGenerateRules: lectureSheetIncludeRules,
    };

    if (typeof window !== 'undefined') {
      sessionStorage.setItem('question_bank_lecture_sheet_draft', JSON.stringify(draftPayload));
    }

    setLectureSheetModalOpen(false);
    const params = new URLSearchParams({
      fromBank: 'true',
      classId: selectedClass,
      subject: selectedSubject,
      ...(resolvedTopic ? { topic: resolvedTopic } : {}),
    });
    router.push(`/create-lecture-sheet?${params.toString()}`);
  };

  // ──────────────────────────────────────────────────────────
  // VIEW 1: PRINT VIEW (বোর্ডমানের রেডিমেড প্রশ্নপত্র)
  // ──────────────────────────────────────────────────────────
  if (isPrintView) {
    const isOnlyMcq = includeMcq && !includeCreative && !includeShort;
    const isOnlyCreative = includeCreative && !includeMcq && !includeShort;
    const isOnlyShort = includeShort && !includeCreative && !includeMcq;
    const isSingleTypeExam = isOnlyMcq || isOnlyCreative || isOnlyShort;
    const singleTypeInstruction = isOnlyMcq ? mcqInstruction : isOnlyCreative ? creativeInstruction : shortInstruction;

    const activeFont = FONT_FAMILY_CONFIG[printFontFamily]?.font || FONT_FAMILY_CONFIG.kalpurush.font;
    const activeSize = FONT_SIZE_CONFIG[printFontSize] || FONT_SIZE_CONFIG['13'];
    const activeLeading = LINE_SPACING_CONFIG[printLineSpacing]?.line || activeSize.line;

    const all4SetsActive =
      includeMcq &&
      selectedMcqs.length > 0 &&
      (questionSetOption === 'all4' || (questionSetOption === 'auto' && isOnlyMcq));

    const resolvedSingleSet = (questionSetOption === 'auto' || questionSetOption === 'all4') ? 'ক' : questionSetOption;
    const allSetsList: Array<'ক' | 'খ' | 'গ' | 'ঘ'> = ['ক', 'খ', 'গ', 'ঘ'];
    const setsToRender: Array<{ label: string; setIndex: number }> = all4SetsActive
      ? allSetsList.map((lbl, idx) => ({ label: lbl, setIndex: idx }))
      : [{ label: resolvedSingleSet === 'none' ? '' : resolvedSingleSet, setIndex: Math.max(0, allSetsList.indexOf(resolvedSingleSet as any)) }];

    return (
      <div 
        style={{ fontFamily: activeFont }}
        className="print-wrapper min-h-screen bg-slate-200 py-6 px-2 sm:px-6 font-kalpurush print:bg-white print:p-0 print:m-0 print:min-h-0 print:w-full"
      >
        {/* Floating Top Control Bar (Strictly hidden during print) */}
        <div className="no-print max-w-[8.27in] mx-auto mb-6 bg-white p-3 sm:p-4 rounded-2xl shadow-lg border-2 border-indigo-200 flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-2 flex-wrap">
            <Button 
              variant="outline" 
              size="sm"
              onClick={() => setIsPrintView(false)} 
              className="font-bold text-xs gap-1.5 h-8"
            >
              <ArrowLeft className="w-3.5 h-3.5" /> তালিকায় ফিরে যান
            </Button>
            <Button
              variant="outline"
              size="sm"
              onClick={() => {
                setIsPrintView(false);
                setSetupModalOpen(true);
              }}
              className="font-bold text-xs gap-1.5 h-8 border-indigo-300 text-indigo-800"
            >
              <Settings2 className="w-3.5 h-3.5" /> সেটিংস পরিবর্তন
            </Button>
            
            {/* Quick 1-column vs 2-column switcher */}
            <div className="flex items-center bg-slate-100 p-0.5 rounded-lg border border-slate-300">
              <button
                type="button"
                onClick={() => setColumnLayout('1')}
                className={cn("px-2 py-1 text-xs font-bold rounded transition-colors", columnLayout === '1' ? "bg-white shadow text-indigo-700 font-black" : "text-slate-600")}
              >
                ১ কলাম
              </button>
              <button
                type="button"
                onClick={() => setColumnLayout('2')}
                className={cn("px-2 py-1 text-xs font-bold rounded transition-colors", columnLayout === '2' ? "bg-white shadow text-indigo-700 font-black" : "text-slate-600")}
              >
                ২ কলাম
              </button>
            </div>

            {/* Quick Font Size Stepper (৮ px থেকে ১৬ px) */}
            <div className="flex items-center bg-slate-100 p-0.5 rounded-lg border border-slate-300 gap-1">
              <span className="text-[10px] font-bold text-slate-500 pl-1.5 flex items-center gap-0.5">
                <Type className="w-3 h-3" /> ফন্ট:
              </span>
              <button
                type="button"
                onClick={() => {
                  const cur = parseInt(printFontSize, 10) || 13;
                  setPrintFontSize(String(Math.max(8, cur - 1)));
                }}
                disabled={parseInt(printFontSize, 10) <= 8}
                className="w-5 h-5 flex items-center justify-center rounded hover:bg-white text-slate-700 font-black text-xs disabled:opacity-30"
                title="ফন্ট সাইজ ছোট করুন (৮ পর্যন্ত)"
              >
                −
              </button>
              <span className="px-1 text-[11px] font-black text-indigo-700 min-w-[36px] text-center">
                {toBengaliNumber(printFontSize)} px
              </span>
              <button
                type="button"
                onClick={() => {
                  const cur = parseInt(printFontSize, 10) || 13;
                  setPrintFontSize(String(Math.min(16, cur + 1)));
                }}
                disabled={parseInt(printFontSize, 10) >= 16}
                className="w-5 h-5 flex items-center justify-center rounded hover:bg-white text-slate-700 font-black text-xs disabled:opacity-30"
                title="ফন্ট সাইজ বড় করুন (১৬ পর্যন্ত)"
              >
                +
              </button>
              <div className="h-3 w-px bg-slate-300 mx-0.5" />
              {['8', '10', '12', '13', '15'].map(sz => (
                <button
                  key={sz}
                  type="button"
                  onClick={() => setPrintFontSize(sz)}
                  className={cn(
                    "px-1.5 py-0.5 text-[10px] font-bold rounded transition-colors",
                    printFontSize === sz ? "bg-white shadow text-indigo-700 font-black" : "text-slate-600 hover:text-slate-900"
                  )}
                  title={`${sz} px ফন্ট সাইজ`}
                >
                  {toBengaliNumber(sz)}
                </button>
              ))}
            </div>

            {all4SetsActive && (
              <div className="flex items-center bg-amber-50 p-0.5 rounded-lg border border-amber-300 gap-0.5">
                <span className="text-[10px] font-black text-amber-900 px-1.5">সেট:</span>
                {(['all', 'ক', 'খ', 'গ', 'ঘ'] as const).map(sOpt => (
                  <button
                    key={sOpt}
                    type="button"
                    onClick={() => setActiveSetPreview(sOpt)}
                    className={cn(
                      "px-1.5 py-0.5 text-[10px] font-black rounded transition-colors",
                      activeSetPreview === sOpt ? "bg-amber-600 text-white shadow-xs" : "text-amber-900 hover:bg-amber-100"
                    )}
                  >
                    {sOpt === 'all' ? 'সব ৪ সেট' : sOpt}
                  </button>
                ))}
              </div>
            )}

            <span className="text-xs font-black text-indigo-900 bg-indigo-50 px-2.5 py-1 rounded-lg border border-indigo-200 hidden sm:inline">
              মোট প্রশ্ন: {toBengaliNumber(selectedIds.size)}টি | পূর্ণমান: {examTotalMarks}
            </span>
          </div>

          <div className="grid grid-cols-3 sm:flex sm:flex-wrap items-center gap-1.5 sm:gap-2 w-full sm:w-auto">
            <Button
              onClick={() => {
                if (typeof document !== 'undefined') {
                  document.title = `${institutionName} - ${examName} - ${selectedSubject}`;
                }
                window.print();
              }}
              className="bg-indigo-600 hover:bg-indigo-700 text-white font-black text-[11px] sm:text-xs gap-1 sm:gap-1.5 h-8 px-2 sm:px-4 shadow-sm w-full sm:w-auto justify-center"
            >
              <Printer className="w-3.5 h-3.5 shrink-0" /> <span className="truncate">এখনই প্রিন্ট</span>
            </Button>
            <Button
              onClick={() => {
                if (typeof document !== 'undefined') {
                  document.title = `${institutionName} - ${examName} - ${selectedSubject}`;
                }
                window.print();
              }}
              className="bg-emerald-600 hover:bg-emerald-700 text-white font-black text-[11px] sm:text-xs gap-1 sm:gap-1.5 h-8 px-2 sm:px-4 shadow-sm w-full sm:w-auto justify-center"
            >
              <Download className="w-3.5 h-3.5 shrink-0" /> <span className="truncate">PDF ডাউনলোড</span>
            </Button>
            <Button
              type="button"
              onClick={handleOpenSavePdfModal}
              className="bg-amber-600 hover:bg-amber-700 text-white font-black text-[11px] sm:text-xs gap-1 sm:gap-1.5 h-8 px-2 sm:px-4 shadow-sm w-full sm:w-auto justify-center"
              title="সম্পূর্ণ প্রশ্নপত্রটি PDF ফাইল হিসেবে লাইব্রেরিতে সেভ করুন"
            >
              <Save className="w-3.5 h-3.5 shrink-0" /> <span className="truncate">সেভ করুন</span>
            </Button>
          </div>
        </div>

        {/* Printable Watermark Overlay (fixed across every printed page when enabled) */}
        {watermarkEnabled && watermarkText.trim() && (
          <div className="print-watermark-layer fixed inset-0 pointer-events-none select-none flex items-center justify-center overflow-hidden z-[1]">
            <div
              style={{
                opacity: Number(watermarkOpacity),
                transform: 'rotate(-32deg)',
                fontFamily: activeFont,
              }}
              className="text-5xl sm:text-7xl font-black tracking-wider text-black whitespace-nowrap text-center px-6"
            >
              {watermarkText}
            </div>
          </div>
        )}

        {/* The Printable Board A4 Paper Container (supports single or 4-set printing) */}
        {setsToRender.map((activeSet, renderIdx) => {
          const setMcqs = all4SetsActive ? shuffleMcqsForSet(selectedMcqs, activeSet.setIndex) : selectedMcqs;
          const isLastSet = renderIdx === setsToRender.length - 1;
          const isHiddenOnScreen = all4SetsActive && activeSetPreview !== 'all' && activeSet.label !== activeSetPreview;
          return (
        <div 
          key={`print-set-${activeSet.label || 'single'}`}
          style={{ fontFamily: activeFont, fontSize: activeSize.font }}
          className={cn(
            "print-page-container relative z-[2] max-w-[8.27in] mx-auto bg-white shadow-lg p-6 sm:p-10 border-0 min-h-[11in] text-black leading-normal box-border print:p-0 print:border-none print:shadow-none print:max-w-none print:bg-transparent",
            !isLastSet && "mb-8 print:mb-0 print:break-after-page [page-break-after:always]",
            isHiddenOnScreen && "hidden print:block"
          )}
        >
          {/* Institutional Header (Spans across full width of both columns) */}
          <div className="relative text-center border-b-[1.5px] border-black pb-2 mb-2 select-none [column-span:all]">
            {activeSet.label && (
              <div className="sm:absolute sm:right-0 sm:top-0 inline-block mb-1 sm:mb-0 border-2 border-black px-2.5 py-0.5 text-xs font-black text-black bg-white">
                সেট: {activeSet.label}
              </div>
            )}
            <h1 className="font-black text-2xl text-black leading-tight uppercase tracking-wide">
              {institutionName}
            </h1>
            <h2 className="text-base font-bold text-black mt-0.5 underline">
              {examName}
            </h2>
            <div className="flex justify-center items-center gap-4 sm:gap-8 text-xs font-bold mt-1 px-2 flex-wrap text-black">
              <span>শ্রেণি: {CLASSES.find(c => c.id === printClassId)?.label || printClassId} শ্রেণি</span>
              <span>বিষয়: {printSubjects.length > 0 ? printSubjects.join(', ') : (printSubject || selectedSubject)}</span>
              {subjectCode.trim() && <span>বিষয় কোড: {toBengaliNumber(subjectCode.trim())}</span>}
              {printChapter && printChapter !== 'none' && <span>অধ্যায়: {printChapter}</span>}
            </div>
            <div className="flex justify-between items-center text-xs font-bold mt-1 px-2 italic text-black">
              <span>সময়: {examTime}</span>
              <span>পূর্ণমান: {examTotalMarks}</span>
            </div>

            {/* When single section (e.g. only MCQ test or only CQ test), display instruction centered across full page width */}
            {isSingleTypeExam && singleTypeInstruction && !creativeSections.some(s => s.fromQ === 0 && s.toQ === 0 && s.instruction) && (
              <div className="text-xs font-bold text-black mt-1">
                [{singleTypeInstruction}]
              </div>
            )}
          </div>

          {/* Master Section Banners (যেসব বিভাগের পরিসীমা ০-০ দেওয়া হয়েছে, সেগুলো সব প্রশ্নের উপরে হেডারের নিচে মূল শিরোনাম হিসেবে বসবে) */}
          {includeCreative && creativeSections.filter(sec => sec.fromQ === 0 && sec.toQ === 0).map((sec, secIdx) => (
            <div key={`master-banner-${sec.id || secIdx}`} className="master-banner text-center my-2 pb-1.5 border-b border-black select-none [column-span:all] w-full">
              {sec.title && (
                <div className="inline-block font-black text-sm sm:text-base text-black border-b border-black pb-0.5 uppercase tracking-wide">
                  {sec.title}
                </div>
              )}
              {sec.instruction && (
                <div className="text-xs sm:text-[13px] font-bold italic text-slate-900 mt-0.5">
                  [{sec.instruction}]
                </div>
              )}
            </div>
          ))}

          {/* Question Flow (1 or 2 columns based on columnLayout) */}
          <div className={cn(
            "print-question-flow gap-5",
            columnLayout === '2' 
              ? "columns-1 md:columns-2 print:columns-2 [column-rule:0.5pt_solid_black]" 
              : "columns-1 print:columns-1"
          )}>
            {selectedSubjectGroups.length > 1 ? (
              selectedSubjectGroups
                .filter(sGroup =>
                  (includeCreative && sGroup.creatives.length > 0) ||
                  (includeMcq && sGroup.mcqs.length > 0) ||
                  (includeShort && sGroup.shorts.length > 0)
                )
                .map((sGroup, sgIdx) => (
                <div key={`print-subj-${sGroup.subject}-${sgIdx}`} className="subject-group-block mb-3">
                  <div className="text-center font-black text-xs sm:text-sm text-black border-b-[1.5px] border-black pb-0.5 my-1.5 break-after-avoid">
                    বিষয়: {sGroup.subject}
                  </div>
                  {includeShort && sGroup.shorts.length > 0 && (() => {
                    const sInst = subjectInstructions[sGroup.subject]?.short ?? shortInstruction;
                    return (
                    <div className="section-block mb-2">
                      {(!isSingleTypeExam || sInst) && (
                        <div className="section-header text-center my-1 break-after-avoid break-inside-avoid">
                          {!isSingleTypeExam && (
                            <div className="inline-block font-black text-xs sm:text-sm text-black border-b border-black pb-0.5">
                              {shortTitle || 'সংক্ষিপ্ত প্রশ্ন'}
                            </div>
                          )}
                          {sInst && (
                            <div className="text-[11px] font-bold italic text-slate-800 mt-0.5">
                              [{sInst}]
                            </div>
                          )}
                        </div>
                      )}
                      <div className="space-y-1">
                        {sGroup.shorts.map((q, idx) => (
                          <div key={q.id} className="question-item break-inside-avoid text-xs sm:text-[13px] leading-relaxed mb-1">
                            <div className="flex items-start gap-1.5">
                              <span className="font-black shrink-0 text-xs">{toBengaliNumber(idx + 1)}।</span>
                              <div className="flex-1 math-rendered">
                                <div dangerouslySetInnerHTML={{ __html: formatContentWithBoardMarks(q.content, { isShortQuestion: true, trailingMark: questionMarksMap[q.id] }) }} />
                                {q.imageUrl && (
                                  <div className="my-1.5 flex justify-center break-inside-avoid">
                                    <img src={q.imageUrl} alt="প্রশ্নের চিত্র" className="print-diagram-img max-w-[92%] max-h-36 print:max-h-28 object-contain" />
                                  </div>
                                )}
                                {includeBoardTagInPrint && formatBoardTag(q) && (
                                  <span className="inline-block text-[10px] font-bold text-black mt-0.5">
                                    [{formatBoardTag(q)}]
                                  </span>
                                )}
                              </div>
                            </div>
                          </div>
                        ))}
                      </div>
                    </div>
                    );
                  })()}
                  {includeCreative && sGroup.creatives.length > 0 && (() => {
                    const cqInst = subjectInstructions[sGroup.subject]?.creative ?? creativeSections[0]?.instruction ?? creativeInstruction;
                    return (
                    <div className="section-block mb-2">
                      {(!isSingleTypeExam || cqInst) && (
                        <div className="section-header text-center my-1 break-after-avoid break-inside-avoid">
                          {!isSingleTypeExam && (
                            <div className="inline-block font-black text-xs sm:text-sm text-black border-b border-black pb-0.5">
                              {creativeTitle || 'সৃজনশীল প্রশ্ন'}
                            </div>
                          )}
                          {cqInst && (
                            <div className="text-[11px] font-bold italic text-slate-800 mt-0.5">
                              [{cqInst}]
                            </div>
                          )}
                        </div>
                      )}
                      <div className="space-y-1">
                        {sGroup.creatives.map((q, idx) => (
                          <div key={q.id} className="question-item break-inside-avoid text-xs sm:text-[13px] leading-relaxed mb-1">
                            <div className="flex items-start gap-1.5">
                              <span className="font-black text-sm shrink-0">{toBengaliNumber(idx + 1)}।</span>
                              <div className="flex-1 math-rendered">
                                {questionMarksMap[q.id]?.trim() && (<span className="float-right font-black text-xs text-black ml-2">{questionMarksMap[q.id].trim()}</span>)}{renderCreativeWithDiagram(q.content, sGroup.subject, q.imageUrl)}
                                {includeBoardTagInPrint && formatBoardTag(q) && (
                                  <span className="inline-block text-[10px] font-bold text-slate-700 mt-0.5">
                                    [{formatBoardTag(q)}]
                                  </span>
                                )}
                              </div>
                            </div>
                          </div>
                        ))}
                      </div>
                    </div>
                    );
                  })()}
                  {includeMcq && sGroup.mcqs.length > 0 && (() => {
                    const mInst = subjectInstructions[sGroup.subject]?.mcq ?? mcqInstruction;
                    return (
                    <div className="section-block mb-2">
                      {(!isSingleTypeExam || mInst) && (
                        <div className="section-header text-center my-1 break-after-avoid break-inside-avoid">
                          {!isSingleTypeExam && (
                            <div className="inline-block font-black text-xs sm:text-sm text-black border-b border-black pb-0.5">
                              {mcqTitle || 'বহুনির্বাচনী প্রশ্ন'}
                            </div>
                          )}
                          {mInst && (
                            <div className="text-[11px] font-bold italic text-slate-800 mt-0.5">
                              [{mInst}]
                            </div>
                          )}
                        </div>
                      )}
                      <div className="space-y-1">
                        {(all4SetsActive ? shuffleMcqsForSet(sGroup.mcqs, activeSet.setIndex) : sGroup.mcqs).map((q, idx) => (
                          <div key={`${activeSet.label || 's'}-${q.id}`} className="question-item break-inside-avoid text-xs leading-normal mb-1">
                            <div className="flex items-start gap-1.5">
                              <span className="font-black shrink-0 text-xs">{toBengaliNumber(idx + 1)}।</span>
                              <div className="flex-1 math-rendered">
                                {renderMcqFormatted(q.content, q.options, q.imageUrl)}
                                {includeBoardTagInPrint && formatBoardTag(q) && (
                                  <span className="inline-block text-[10px] font-bold text-black mt-0.5">
                                    [{formatBoardTag(q)}]
                                  </span>
                                )}
                              </div>
                            </div>
                          </div>
                        ))}
                      </div>
                    </div>
                    );
                  })()}
                </div>
              ))
            ) : (
            <>
            {/* Section 3: Short Questions - ALWAYS starts from 1 by default (১, ২, ৩...) */}
            {includeShort && selectedShorts.length > 0 && (
              <div className="section-block mb-2">
                {/* Centered Section Header Banner (Omitted if single-type exam) */}
                {!isSingleTypeExam && (shortTitle || shortInstruction) && (
                  <div className="section-header text-center my-1.5 break-after-avoid break-inside-avoid">
                    {shortTitle && (
                      <div className="inline-block font-black text-xs sm:text-sm text-black border-b border-black pb-0.5 uppercase tracking-wide">
                        {shortTitle}
                      </div>
                    )}
                    {shortInstruction && (
                      <div className="text-[11px] font-bold italic text-slate-800 mt-0.5">
                        [{shortInstruction}]
                      </div>
                    )}
                  </div>
                )}
                <div className="space-y-1">
                  {selectedShorts.map((q, idx) => {
                    // Strictly starts from 1 for short questions
                    const qNum = toBengaliNumber(idx + 1);
                    return (
                      <div key={q.id} className="question-item break-inside-avoid text-xs sm:text-[13px] leading-relaxed mb-1">
                        <div className="flex items-start gap-1.5">
                          <span className="font-black shrink-0 text-xs">{qNum}।</span>
                          <div className="flex-1 math-rendered">
                            <div
                              dangerouslySetInnerHTML={{ __html: formatContentWithBoardMarks(q.content, { isShortQuestion: true, trailingMark: questionMarksMap[q.id] }) }}
                            />
                            {q.imageUrl && (
                              <div className="my-1.5 flex justify-center break-inside-avoid">
                                <img src={q.imageUrl} alt="প্রশ্নের চিত্র" className="print-diagram-img max-w-[92%] max-h-36 print:max-h-28 object-contain" />
                              </div>
                            )}
                            {includeBoardTagInPrint && formatBoardTag(q) && (
                              <span className="inline-block text-[10px] font-bold text-black mt-0.5">
                                [{formatBoardTag(q)}]
                              </span>
                            )}
                          </div>
                        </div>
                      </div>
                    );
                  })}
                </div>
              </div>
            )}
            {/* Section 1: Creative Questions (CQ) - Supports multiple sections (ক, খ, গ, ঘ বিভাগ) */}
            {includeCreative && selectedCreatives.length > 0 && creativeSections.filter(sec => !(sec.fromQ === 0 && sec.toQ === 0)).map((sec, secIdx) => {
              const startIdx = Math.max(0, (sec.fromQ || 1) - 1);
              const endIdx = Math.min(selectedCreatives.length, sec.toQ || selectedCreatives.length);
              const secQuestions = selectedCreatives.slice(startIdx, endIdx);

              if (secQuestions.length === 0) return null;

              const activeSections = creativeSections.filter(s => !(s.fromQ === 0 && s.toQ === 0));
              const showHeader = !isSingleTypeExam || activeSections.length > 1 || Boolean(sec.instruction) || creativeSections.some(s => s.fromQ === 0 && s.toQ === 0);

              return (
                <div key={sec.id || secIdx} className="section-block mb-2">
                  {/* Centered Section Header Banner (NO big column-wide line, ONLY section title underline) */}
                  {showHeader && (sec.title || sec.instruction) && (
                    <div className="section-header text-center my-1.5 break-after-avoid break-inside-avoid">
                      {sec.title && (
                        <div className="inline-block font-black text-xs sm:text-sm text-black border-b border-black pb-0.5 uppercase tracking-wide">
                          {sec.title}
                        </div>
                      )}
                      {sec.instruction && (
                        <div className="text-[11px] font-bold italic text-slate-800 mt-0.5">
                          [{sec.instruction}]
                        </div>
                      )}
                    </div>
                  )}
                  <div className="space-y-1">
                    {secQuestions.map((q, idx) => {
                      // Continuous serial numbering across all creative sections: ১, ২, ৩, ৪...
                      const qNum = toBengaliNumber(startIdx + idx + 1);
                      return (
                        <div key={q.id} className="question-item break-inside-avoid text-xs sm:text-[13px] leading-relaxed mb-1">
                          <div className="flex items-start gap-1.5">
                            <span className="font-black text-sm shrink-0">{qNum}।</span>
                            <div className="flex-1 math-rendered">
                              {questionMarksMap[q.id]?.trim() && (<span className="float-right font-black text-xs text-black ml-2">{questionMarksMap[q.id].trim()}</span>)}{renderCreativeWithDiagram(q.content, selectedSubject, q.imageUrl)}
                              {includeBoardTagInPrint && formatBoardTag(q) && (
                                <span className="inline-block text-[10px] font-bold text-slate-700 mt-0.5">
                                  [{formatBoardTag(q)}]
                                </span>
                              )}
                            </div>
                          </div>
                        </div>
                      );
                    })}
                  </div>
                </div>
              );
            })}

            {/* Section 2: Multiple Choice Questions (MCQ) */}
            {includeMcq && setMcqs.length > 0 && (
              <div className="section-block mb-2">
                {/* Centered Section Header Banner (Omitted if single-type exam) */}
                {!isSingleTypeExam && (mcqTitle || mcqInstruction) && (
                  <div className="section-header text-center my-1.5 break-after-avoid break-inside-avoid">
                    {mcqTitle && (
                      <div className="inline-block font-black text-xs sm:text-sm text-black border-b border-black pb-0.5 uppercase tracking-wide">
                        {mcqTitle}
                      </div>
                    )}
                    {mcqInstruction && (
                      <div className="text-[11px] font-bold italic text-black mt-0.5">
                        [{mcqInstruction}]
                      </div>
                    )}
                  </div>
                )}
                <div className="space-y-1">
                  {setMcqs.map((q, idx) => {
                    const startNum = parseInt(mcqStartSerial, 10) || 1;
                    const qNum = toBengaliNumber(startNum + idx);
                    return (
                      <div key={`${activeSet.label || 's'}-${q.id}`} className="question-item break-inside-avoid text-xs leading-normal mb-1">
                        <div className="flex items-start gap-1.5">
                          <span className="font-black shrink-0 text-xs">{qNum}।</span>
                          <div className="flex-1 math-rendered">
                            {renderMcqFormatted(q.content, q.options, q.imageUrl)}
                            {includeBoardTagInPrint && formatBoardTag(q) && (
                              <span className="inline-block text-[10px] font-bold text-black mt-0.5">
                                [{formatBoardTag(q)}]
                              </span>
                            )}
                          </div>
                        </div>
                      </div>
                    );
                  })}
                </div>
              </div>
            )}

            </>
            )}
          </div>
        </div>
          );
        })}

        {/* Save Final PDF to Library Dialog (never opens in editor) */}
        <Dialog open={savePdfModalOpen} onOpenChange={setSavePdfModalOpen}>
          <DialogContent className="max-w-md font-kalpurush bg-white border-2 border-amber-200 z-[110]">
            <DialogHeader>
              <DialogTitle className="text-base font-black flex items-center gap-2 text-amber-950">
                <Save className="w-5 h-5 text-amber-600" /> লাইব্রেরিতে PDF ফাইল হিসেবে সেভ করুন
              </DialogTitle>
            </DialogHeader>
            <div className="space-y-3 py-2 text-xs">
              <div className="p-2.5 rounded-lg bg-amber-50 border border-amber-200 text-amber-900 font-bold">
                এই প্রশ্নপত্রটি সম্পূর্ণ PDF ফাইল আকারে সরাসরি লাইব্রেরিতে সেভ হবে (কোনো এডিটর বা কাঁচা ফাইল নয়), যা পরবর্তীতে সরাসরি দেখা ও প্রিন্ট করা যাবে।
              </div>
              <div className="space-y-1">
                <label className="font-bold text-slate-700">শিরোনাম (Title)</label>
                <Input
                  value={savePdfTitle}
                  onChange={e => setSavePdfTitle(e.target.value)}
                  placeholder="যেমন: অর্ধ-বার্ষিক পরীক্ষা ২০২৬"
                  className="h-9 font-bold"
                />
              </div>
              <div className="grid grid-cols-2 gap-2">
                <div className="space-y-1">
                  <label className="font-bold text-slate-700">বিষয়</label>
                  <Input
                    value={savePdfSubject}
                    onChange={e => setSavePdfSubject(e.target.value)}
                    placeholder="যেমন: গণিত"
                    className="h-9 font-bold"
                  />
                </div>
                <div className="space-y-1">
                  <label className="font-bold text-slate-700">শ্রেণি</label>
                  <Select value={savePdfClassId} onValueChange={setSavePdfClassId}>
                    <SelectTrigger className="h-9 font-bold">
                      <SelectValue />
                    </SelectTrigger>
                    <SelectContent className="font-kalpurush z-[120]">
                      {CLASSES.map(c => (
                        <SelectItem key={c.id} value={c.id} className="font-bold text-xs">
                          {c.label} শ্রেণি
                        </SelectItem>
                      ))}
                    </SelectContent>
                  </Select>
                </div>
              </div>
            </div>
            <DialogFooter className="gap-2">
              <Button type="button" variant="outline" size="sm" onClick={() => setSavePdfModalOpen(false)} disabled={isSavingPdfToLibrary}>
                বাতিল
              </Button>
              <Button
                type="button"
                size="sm"
                onClick={handleSavePdfToLibrary}
                disabled={isSavingPdfToLibrary}
                className="bg-amber-600 hover:bg-amber-700 text-white font-black gap-1.5"
              >
                <Save className="w-3.5 h-3.5" />
                {isSavingPdfToLibrary ? 'PDF তৈরি ও সেভ হচ্ছে...' : 'সার্ভারে PDF সেভ করুন'}
              </Button>
            </DialogFooter>
          </DialogContent>
        </Dialog>

        {/* Global Print Stylesheet: Crisp pure #000000 high-ink print, sharp diagrams & custom font */}
        <QuestionAuditDialog
        open={auditModalOpen}
        onOpenChange={setAuditModalOpen}
        auditResult={auditResult}
        scopeLabel={`${selectedClass}ম শ্রেণি • ${selectedSubject} • ${selectedChapter === 'all' ? 'সকল অধ্যায়' : selectedChapter}`}
        availableChapters={availableChapters}
        canManage={canDeleteQuestionBank}
        onDeleteQuestion={handleDeleteQuestion}
        onDeleteExtraDuplicates={handleDeleteExtraDuplicates}
        onDeleteQuestionsBatch={handleDeleteQuestionsBatch}
        onFixAllSuggestedChapters={handleFixAllSuggestedChapters}
        onUpdateQuestion={handleUpdateQuestionFromAudit}
      />

      <style dangerouslySetInnerHTML={{ __html: `
          .print-page-container svg, .print-diagram-img {
            filter: contrast(1.45) brightness(0.95);
          }
          @media print {
            *, *::before, *::after {
              -webkit-print-color-adjust: exact !important;
              print-color-adjust: exact !important;
              color: #000000 !important;
              border-color: #000000 !important;
              -webkit-font-smoothing: antialiased !important;
            }
            html, body, .print-wrapper, .min-h-screen {
              background: #ffffff !important;
              background-color: #ffffff !important;
              color: #000000 !important;
              margin: 0 !important;
              padding: 0 !important;
              width: 100% !important;
              height: auto !important;
              min-height: 0 !important;
              font-family: ${activeFont} !important;
            }
            .print-watermark-layer {
              position: fixed !important;
              inset: 0 !important;
              display: flex !important;
              align-items: center !important;
              justify-content: center !important;
              z-index: 0 !important;
              pointer-events: none !important;
            }
            .print-page-container {
              position: relative !important;
              z-index: 2 !important;
            }
            .print-page-container img, .print-diagram-img {
              filter: grayscale(100%) contrast(1.75) brightness(0.92) !important;
              -webkit-print-color-adjust: exact !important;
              print-color-adjust: exact !important;
            }
            .print-page-container svg path,
            .print-page-container svg line,
            .print-page-container svg circle,
            .print-page-container svg rect,
            .print-page-container svg polygon {
              stroke: #000000 !important;
              stroke-width: 1.6 !important;
            }
            .print-page-container svg text {
              fill: #000000 !important;
              font-weight: 700 !important;
            }
            .math-rendered .katex, .math-rendered .katex * {
              color: #000000 !important;
              border-color: #000000 !important;
            }
            .no-print, header, nav, footer, button, .app-header, .site-header {
              display: none !important;
            }
            @page {
              size: A4 portrait;
              margin: 8mm 10mm 8mm 10mm;
            }
            .print-page-container {
              width: 100% !important;
              max-width: 100% !important;
              padding: 0 !important;
              margin: 0 !important;
              border: none !important;
              outline: none !important;
              box-shadow: none !important;
              min-height: auto !important;
              height: auto !important;
              background: #ffffff !important;
              background-color: #ffffff !important;
              font-family: ${activeFont} !important;
            }
            .print-question-flow {
              column-count: ${columnLayout} !important;
              column-gap: ${columnLayout === '2' ? '20px' : '0'} !important;
              column-rule: ${columnLayout === '2' ? '0.5pt solid black' : 'none'} !important;
              width: 100% !important;
            }
            .section-block {
              break-inside: auto !important;
              page-break-inside: auto !important;
            }
            .section-header {
              break-inside: avoid !important;
              break-after: avoid !important;
              page-break-after: avoid !important;
              border: none !important;
              border-bottom: none !important;
              margin-top: 4px !important;
              margin-bottom: 4px !important;
              padding: 0 !important;
            }
            .master-banner {
              break-inside: avoid !important;
              break-after: avoid !important;
              page-break-after: avoid !important;
              margin-top: 4px !important;
              margin-bottom: 6px !important;
            }
            .question-item {
              break-inside: avoid !important;
              page-break-inside: avoid !important;
              border: none !important;
              border-bottom: none !important;
              margin-bottom: 4px !important;
            }
            .question-item, .question-item .math-rendered, .question-item div, .question-item span:not(.font-black) {
              font-size: ${activeSize.font} !important;
              line-height: ${activeLeading} !important;
            }
            .question-item span.shrink-0 {
              font-size: ${activeSize.serial} !important;
            }
          }
        ` }} />
      </div>
    );
  }

  // ──────────────────────────────────────────────────────────
  // VIEW 2: QUESTION BANK SELECTION TABLES (ছবির মতো টেবিল ফরমেট)
  // ──────────────────────────────────────────────────────────
  if (!canViewQuestionBank) {
    return <PermissionNotice title="প্রশ্নব্যাংক দেখার অনুমতি নেই" />;
  }

  return (
    <div className="min-h-screen bg-slate-50 font-kalpurush pb-32">
      {/* Top Header */}
      <header className="bg-white border-b border-slate-200 shadow-xs">
        <div className="max-w-[1400px] mx-auto px-3 sm:px-6 py-3 flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-3">
            <Link href="/create-question">
              <Button variant="ghost" size="sm" className="gap-1 font-bold text-xs h-8">
                <ArrowLeft className="w-3.5 h-3.5" /> প্রশ্ন তৈরি
              </Button>
            </Link>
            <div className="h-4 w-px bg-slate-300" />
            <div className="flex items-center gap-2">
              <div className="w-8 h-8 rounded-lg bg-indigo-600 text-white flex items-center justify-center font-black">
                <BrainCircuit className="w-4 h-4" />
              </div>
              <div>
                <h1 className="text-base sm:text-lg font-black text-indigo-950 leading-tight">
                  টপ গ্রেড প্রশ্ন ব্যাংক (Question Bank)
                </h1>
                <p className="text-[10px] sm:text-xs text-slate-500 font-bold">
                  হাজার হাজার সংরক্ষিত প্রশ্ন থেকে বাচাই করে এক ক্লিকে বোর্ডমানে সরাসরি প্রিন্ট করুন
                </p>
              </div>
            </div>
          </div>

          <div className="grid grid-cols-2 sm:flex sm:flex-wrap items-center gap-1.5 sm:gap-2 w-full sm:w-auto">
            {canUploadQuestionPdf && (
            <Button
              variant="outline"
              size="sm"
              onClick={() => setBoardPdfModalOpen(true)}
              className="font-black text-[10.5px] sm:text-xs text-purple-800 bg-purple-50 border-purple-300 hover:bg-purple-100 h-8 px-2 sm:px-3 gap-1 sm:gap-1.5 shadow-2xs w-full sm:w-auto justify-center overflow-hidden"
              title="বোর্ড প্রশ্ন PDF / ছবি আপলোড"
            >
              <FileUp className="w-3.5 h-3.5 text-purple-600 shrink-0" />
              <span className="truncate sm:hidden">বোর্ড PDF / ছবি</span>
              <span className="hidden sm:inline">বোর্ড প্রশ্ন PDF / ছবি আপলোড</span>
            </Button>
            )}
            {canAddQuestionBank && (
            <Button
              variant="outline"
              size="sm"
              onClick={() => setAddModalOpen(true)}
              className="font-black text-[10.5px] sm:text-xs bg-white text-indigo-700 border-indigo-300 hover:bg-indigo-50 h-8 px-2 sm:px-3 gap-1 sm:gap-1.5 w-full sm:w-auto justify-center overflow-hidden"
            >
              <Plus className="w-3.5 h-3.5 shrink-0" />
              <span className="truncate">নতুন প্রশ্ন যুক্ত করুন</span>
            </Button>
            )}
            {canCreateLectureSheet && (
            <Button
              onClick={handleOpenLectureSheetDialog}
              disabled={selectedIds.size === 0 && selectedChapter === 'all'}
              className="bg-emerald-600 hover:bg-emerald-700 text-white font-black text-[10.5px] sm:text-xs h-8 px-2 sm:px-3 gap-1 sm:gap-1.5 shadow-sm w-full sm:w-auto justify-center overflow-hidden"
            >
              <BookOpen className="w-3.5 h-3.5 shrink-0" />
              <span className="truncate">লেকচার শিট তৈরি {selectedIds.size > 0 ? `(${toBengaliNumber(selectedIds.size)})` : ''}</span>
            </Button>
            )}
            <Button
              type="button"
              variant="outline"
              size="sm"
              onClick={() => {
                setAuditHighlightActive(true);
                setAuditModalOpen(true);
              }}
              className={cn(
                "font-black text-[10.5px] sm:text-xs h-8 px-2 sm:px-3 gap-1 sm:gap-1.5 shadow-2xs w-full sm:w-auto justify-center overflow-hidden",
                auditResult.summary.totalFlagged > 0
                  ? "bg-rose-50 text-red-700 border-red-400 hover:bg-rose-100"
                  : "bg-white text-slate-700 border-slate-300 hover:bg-slate-50"
              )}
              title="ডুপ্লিকেট প্রশ্ন, উদ্দীপক/চিত্র/অপশন বা লেখার ভুল এবং অন্য অধ্যায়ের প্রশ্ন যাচাই করুন"
            >
              <ShieldAlert className="w-3.5 h-3.5 text-red-600 shrink-0" />
              <span className="truncate">ডুপ্লিকেট ও ভুল চেক</span>
              {auditResult.summary.totalFlagged > 0 && (
                <span className="px-1.5 py-0 rounded bg-red-600 text-white text-[10px] font-black shrink-0">
                  {toBengaliNumber(auditResult.summary.totalFlagged)}
                </span>
              )}
            </Button>
            {canUseAnswerSheetAi && (
            <Button
              onClick={() => setAnswerSheetModalOpen(true)}
              className="bg-amber-600 hover:bg-amber-700 text-white font-black text-[10.5px] sm:text-xs h-8 px-2 sm:px-3 gap-1 sm:gap-1.5 shadow-sm w-full sm:w-auto justify-center overflow-hidden"
              title="সিলেক্ট করা প্রশ্ন, অধ্যায়, প্রজেক্টের ফাইল বা স্ক্যান করা PDF/ছবির উত্তরপত্র তৈরি করুন"
            >
              <Sparkles className="w-3.5 h-3.5 shrink-0" />
              <span className="truncate">উত্তরপত্র AI {selectedIds.size > 0 ? `(${toBengaliNumber(selectedIds.size)})` : ''}</span>
            </Button>
            )}
            <Button
              onClick={handleOpenSetupModal}
              disabled={selectedIds.size === 0}
              className="w-full sm:w-auto justify-center bg-indigo-600 hover:bg-indigo-700 text-white font-black text-[10.5px] sm:text-xs h-8 px-2 sm:px-4 gap-1 sm:gap-1.5 shadow-sm overflow-hidden"
              title="প্রশ্নপত্র তৈরি ও সরাসরি প্রিন্ট করুন"
            >
              <Printer className="w-3.5 h-3.5 shrink-0" />
              <span className="truncate sm:hidden">প্রশ্নপত্র ও প্রিন্ট ({toBengaliNumber(selectedIds.size)})</span>
              <span className="hidden sm:inline">প্রশ্নপত্র তৈরি ও সরাসরি প্রিন্ট করুন ({toBengaliNumber(selectedIds.size)})</span>
            </Button>
          </div>
        </div>
      </header>

      {/* Main Container */}
      <main className="max-w-[1400px] mx-auto px-3 sm:px-6 pt-5 space-y-6">
        {/* Filter Controls Card */}
        <Card className="border border-slate-200 shadow-xs bg-white">
          <CardContent className="p-3 sm:p-5">
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-6 gap-3 items-end">
              {/* 1. Class Select */}
              <div className="space-y-1">
                <label className="text-xs font-bold text-slate-700 flex items-center gap-1">
                  <BookOpen className="w-3.5 h-3.5 text-indigo-600" /> শ্রেণি নির্বাচন
                </label>
                <Select value={selectedClass} onValueChange={(v) => { setSelectedClass(v); setSelectedChapter('all'); setSelectedBoardNameFilter('all'); setSelectedYearFilter('all'); }}>
                  <SelectTrigger className="h-9 text-xs font-bold"><SelectValue /></SelectTrigger>
                  <SelectContent>
                    {CLASSES.map(c => (
                      <SelectItem key={c.id} value={c.id} className="text-xs font-bold">
                        {c.label} শ্রেণি
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </div>

              {/* 2. Subject Select */}
              <div className="space-y-1">
                <label className="text-xs font-bold text-slate-700 flex items-center gap-1">
                  <Layers className="w-3.5 h-3.5 text-indigo-600" /> বিষয় নির্বাচন
                </label>
                <Select value={selectedSubject} onValueChange={(v) => { setSelectedSubject(v); setSelectedChapter('all'); setSelectedBoardNameFilter('all'); setSelectedYearFilter('all'); }}>
                  <SelectTrigger className="h-9 text-xs font-bold"><SelectValue /></SelectTrigger>
                  <SelectContent>
                    {availableSubjects.map(s => (
                      <SelectItem key={s} value={s} className="text-xs font-bold">
                        {s}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </div>

              {/* 3. Chapter Select */}
              <div className="space-y-1">
                <label className="text-xs font-bold text-slate-700 flex items-center gap-1">
                  <Filter className="w-3.5 h-3.5 text-indigo-600" /> অধ্যায় নির্বাচন
                </label>
                <Select value={selectedChapter} onValueChange={(v) => { setSelectedChapter(v); setSelectedBoardNameFilter('all'); setSelectedYearFilter('all'); }}>
                  <SelectTrigger className="h-9 text-xs font-bold"><SelectValue /></SelectTrigger>
                  <SelectContent>
                    <SelectItem value="all" className="text-xs font-bold text-indigo-700">
                      ★ সকল অধ্যায় (সব একসাথে)
                    </SelectItem>
                    {availableChapters.map(ch => (
                      <SelectItem key={ch} value={ch} className="text-xs font-bold">
                        {ch}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </div>

              {/* 4. Separate Board / Institution Name Select */}
              <div className="space-y-1">
                <label className="text-xs font-bold text-slate-700 flex items-center gap-1">
                  <Sparkles className="w-3.5 h-3.5 text-amber-600" /> বোর্ডের নাম নির্বাচন করুন
                </label>
                <Select value={selectedBoardNameFilter} onValueChange={setSelectedBoardNameFilter}>
                  <SelectTrigger className="h-9 text-xs font-bold"><SelectValue /></SelectTrigger>
                  <SelectContent>
                    <SelectItem value="all" className="text-xs font-bold text-indigo-700">
                      ★ সকল বোর্ড / প্রতিষ্ঠান
                    </SelectItem>
                    {availableBoardFilterOptions.boards.map(b => (
                      <SelectItem key={b.value} value={b.value} className="text-xs font-bold text-slate-700">
                        🏛️ {b.board} ({toBengaliNumber(b.count)}টি)
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </div>

              {/* 5. Separate Year Select */}
              <div className="space-y-1">
                <label className="text-xs font-bold text-slate-700 flex items-center gap-1">
                  <Sparkles className="w-3.5 h-3.5 text-emerald-600" /> সাল নির্বাচন করুন
                </label>
                <Select value={selectedYearFilter} onValueChange={setSelectedYearFilter}>
                  <SelectTrigger className="h-9 text-xs font-bold"><SelectValue /></SelectTrigger>
                  <SelectContent>
                    <SelectItem value="all" className="text-xs font-bold text-indigo-700">
                      ★ সকল সাল
                    </SelectItem>
                    {availableBoardFilterOptions.years.map(y => (
                      <SelectItem key={y.value} value={y.value} className="text-xs font-bold text-slate-700">
                        📅 {y.year} সাল ({toBengaliNumber(y.count)}টি)
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </div>

              {/* 6. Difficulty Filter */}
              <div className="space-y-1">
                <label className="text-xs font-bold text-slate-700 flex items-center gap-1">
                  <Sparkles className="w-3.5 h-3.5 text-rose-600" /> কাঠিন্য মান
                </label>
                <Select value={selectedDifficultyFilter} onValueChange={(v: any) => setSelectedDifficultyFilter(v)}>
                  <SelectTrigger className="h-9 text-xs font-bold"><SelectValue /></SelectTrigger>
                  <SelectContent>
                    <SelectItem value="all" className="text-xs font-bold text-indigo-700">
                      ★ সব মান (সহজ/মধ্যম/কঠিন)
                    </SelectItem>
                    <SelectItem value="easy" className="text-xs font-bold text-emerald-700">
                      🟢 সহজ (Easy)
                    </SelectItem>
                    <SelectItem value="medium" className="text-xs font-bold text-amber-700">
                      🟡 মধ্যম (Medium)
                    </SelectItem>
                    <SelectItem value="hard" className="text-xs font-bold text-rose-700">
                      🔴 কঠিন (Hard)
                    </SelectItem>
                  </SelectContent>
                </Select>
              </div>

              {/* 7. Search Filter */}
              <div className="space-y-1 sm:col-span-2 lg:col-span-1">
                <label className="text-xs font-bold text-slate-700 flex items-center gap-1">
                  <Search className="w-3.5 h-3.5 text-indigo-600" /> প্রশ্ন বা কি-ওয়ার্ড খুঁজুন
                </label>
                <Input
                  value={searchQuery}
                  onChange={e => setSearchQuery(e.target.value)}
                  placeholder="যেমন: বাস্তব সংখ্যা, ত্রিভুজ..."
                  className="h-9 text-xs font-bold"
                />
              </div>
            </div>
          </CardContent>
        </Card>

        {/* Floating Category Filter Tabs Banner */}
        <div className="sticky top-14 md:top-[78px] z-20 bg-indigo-950 text-white rounded-xl p-3 sm:p-4 shadow-lg flex flex-wrap items-center justify-between gap-3">
          <div className="grid grid-cols-2 sm:flex sm:flex-wrap items-center gap-1.5 sm:gap-2 text-xs font-bold w-full sm:w-auto">
            {/* Tab 1: All */}
            <button
              type="button"
              onClick={() => setActiveTab('all')}
              className={cn(
                "px-3 py-1.5 rounded-lg font-black transition-all flex items-center gap-1.5 cursor-pointer",
                activeTab === 'all'
                  ? "bg-amber-400 text-indigo-950 shadow-sm"
                  : "bg-indigo-900/80 hover:bg-indigo-800 text-white"
              )}
            >
              <span>সকল প্রশ্ন</span>
              <span className={cn("px-1.5 py-0.5 rounded text-[10px] font-black", activeTab === 'all' ? "bg-indigo-950 text-amber-300" : "bg-black/30 text-white")}>
                {toBengaliNumber(filteredQuestions.length)}
              </span>
            </button>

            {/* Tab 2: Creative (CQ) */}
            <button
              type="button"
              onClick={() => setActiveTab('creative')}
              className={cn(
                "px-3 py-1.5 rounded-lg font-black transition-all flex items-center gap-1.5 cursor-pointer",
                activeTab === 'creative'
                  ? "bg-amber-400 text-indigo-950 shadow-sm"
                  : "bg-indigo-800/80 hover:bg-indigo-700 text-white"
              )}
            >
              <span>সৃজনশীল</span>
              <span className={cn("px-1.5 py-0.5 rounded text-[10px] font-black", activeTab === 'creative' ? "bg-indigo-950 text-amber-300" : "bg-black/30 text-white")}>
                {toBengaliNumber(creativeQuestions.length)}
                {selectedCreatives.length > 0 && ` (নির্বাচিত: ${toBengaliNumber(selectedCreatives.length)})`}
              </span>
            </button>

            {/* Tab 3: MCQ */}
            <button
              type="button"
              onClick={() => setActiveTab('mcq')}
              className={cn(
                "px-3 py-1.5 rounded-lg font-black transition-all flex items-center gap-1.5 cursor-pointer",
                activeTab === 'mcq'
                  ? "bg-amber-400 text-indigo-950 shadow-sm"
                  : "bg-indigo-800/80 hover:bg-indigo-700 text-white"
              )}
            >
              <span>বহুনির্বাচনী</span>
              <span className={cn("px-1.5 py-0.5 rounded text-[10px] font-black", activeTab === 'mcq' ? "bg-indigo-950 text-amber-300" : "bg-black/30 text-white")}>
                {toBengaliNumber(mcqQuestions.length)}
                {selectedMcqs.length > 0 && ` (নির্বাচিত: ${toBengaliNumber(selectedMcqs.length)})`}
              </span>
            </button>

            {/* Tab 4: Short */}
            <button
              type="button"
              onClick={() => setActiveTab('short')}
              className={cn(
                "px-3 py-1.5 rounded-lg font-black transition-all flex items-center gap-1.5 cursor-pointer",
                activeTab === 'short'
                  ? "bg-amber-400 text-indigo-950 shadow-sm"
                  : "bg-indigo-800/80 hover:bg-indigo-700 text-white"
              )}
            >
              <span>সংক্ষিপ্ত</span>
              <span className={cn("px-1.5 py-0.5 rounded text-[10px] font-black", activeTab === 'short' ? "bg-indigo-950 text-amber-300" : "bg-black/30 text-white")}>
                {toBengaliNumber(shortQuestions.length)}
                {selectedShorts.length > 0 && ` (নির্বাচিত: ${toBengaliNumber(selectedShorts.length)})`}
              </span>
            </button>
          </div>

          <div className="grid grid-cols-2 sm:flex sm:flex-wrap items-center gap-2 w-full sm:w-auto">
            <Button
              size="sm"
              variant="outline"
              onClick={() => {
                if (activeTab === 'creative') handleSelectAllType(creativeQuestions);
                else if (activeTab === 'mcq') handleSelectAllType(mcqQuestions);
                else if (activeTab === 'short') handleSelectAllType(shortQuestions);
                else handleSelectAllVisible();
              }}
              className="text-[11px] sm:text-xs font-bold h-8 text-black bg-white hover:bg-slate-100 border-none w-full sm:w-auto justify-center"
            >
              {activeTab === 'creative' ? 'সব সৃজনশীল নির্বাচন' : activeTab === 'mcq' ? 'সব বহুনির্বাচনী নির্বাচন' : activeTab === 'short' ? 'সব সংক্ষিপ্ত নির্বাচন' : 'সব নির্বাচন করুন'}
            </Button>
            <Button
              size="sm"
              variant="ghost"
              onClick={handleClearSelection}
              className="text-[11px] sm:text-xs font-bold h-8 text-indigo-100 bg-white/10 border border-white/20 hover:text-white hover:bg-indigo-800 w-full sm:w-auto justify-center"
            >
              নির্বাচন মুছুন
            </Button>
            {canDeleteQuestionBank && selectedIds.size > 0 && (
              <Button
                size="sm"
                variant="destructive"
                onClick={handleBulkDeleteSelected}
                className="text-[11px] sm:text-xs font-black h-8 px-2.5 gap-1 w-full sm:w-auto justify-center shadow"
              >
                <Trash2 className="w-3.5 h-3.5" /> একসাথে মুছুন ({toBengaliNumber(selectedIds.size)})
              </Button>
            )}
            <Button
              size="sm"
              onClick={handleOpenLectureSheetDialog}
              disabled={selectedIds.size === 0 && selectedChapter === 'all'}
              className="bg-teal-600 hover:bg-teal-700 text-white font-black text-[11px] sm:text-xs h-8 px-2.5 sm:px-3 gap-1.5 shadow w-full sm:w-auto justify-center"
            >
              <BookOpen className="w-3.5 h-3.5" /> লেকচার শিট তৈরি করুন
            </Button>
            <Button
              size="sm"
              onClick={() => setAnswerSheetModalOpen(true)}
              className="bg-amber-600 hover:bg-amber-700 text-white font-black text-[11px] sm:text-xs h-8 px-2.5 sm:px-3 gap-1.5 shadow w-full sm:w-auto justify-center"
            >
              <Sparkles className="w-3.5 h-3.5" /> উত্তরপত্র AI
            </Button>
            <Button
              size="sm"
              onClick={handleOpenSetupModal}
              disabled={selectedIds.size === 0}
              className="col-span-2 sm:col-span-1 bg-emerald-600 hover:bg-emerald-700 text-white font-black text-xs h-8 px-4 gap-1.5 shadow w-full sm:w-auto justify-center"
            >
              <Printer className="w-3.5 h-3.5" /> সরাসরি প্রিন্ট করুন ({toBengaliNumber(selectedIds.size)})
            </Button>
          </div>
        </div>

        {auditHighlightActive && (
          <div className="p-3 sm:p-4 rounded-xl border-2 border-red-500 bg-rose-50 space-y-2.5">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="flex items-center gap-2 text-xs sm:text-sm font-black text-red-700">
                <AlertTriangle className="w-4 h-4 text-red-600 shrink-0" />
                <span>যাচাই ফলাফল — প্রতিটি ক্যাটাগরিতে ক্লিক করে আলাদাভাবে দেখুন ও মুছুন:</span>
              </div>
              <div className="flex flex-wrap items-center gap-1.5">
                {canDeleteQuestionBank && suggestedChapterUpdates.length > 0 && (
                  <Button
                    type="button"
                    size="sm"
                    onClick={() => handleFixAllSuggestedChapters(suggestedChapterUpdates)}
                    className="h-7 px-2.5 text-xs font-black bg-amber-500 hover:bg-amber-600 text-amber-950 gap-1"
                  >
                    <ArrowRightLeft className="w-3 h-3" />
                    সঠিক অধ্যায়ে পাঠান ({toBengaliNumber(suggestedChapterUpdates.length)}টি)
                  </Button>
                )}
                {canDeleteQuestionBank && extraDuplicateIds.length > 0 && (
                  <Button
                    type="button"
                    size="sm"
                    onClick={() => handleDeleteExtraDuplicates(extraDuplicateIds)}
                    className="h-7 px-2.5 text-xs font-black bg-rose-700 hover:bg-rose-800 text-white gap-1"
                  >
                    <Trash2 className="w-3 h-3" />
                    ডুপ্লিকেট মুছুন ({toBengaliNumber(extraDuplicateIds.length)}টি)
                  </Button>
                )}
                {canDeleteQuestionBank && activeAuditFilteredIds.length > 0 && (
                  <Button
                    type="button"
                    size="sm"
                    onClick={() => handleDeleteQuestionsBatch(activeAuditFilteredIds, 'এই ক্যাটাগরির')}
                    className="h-7 px-2.5 text-xs font-black bg-red-800 hover:bg-red-900 text-white gap-1"
                  >
                    <Trash2 className="w-3 h-3" />
                    এই ক্যাটাগরির সব মুছুন ({toBengaliNumber(activeAuditFilteredIds.length)}টি)
                  </Button>
                )}
                <Button
                  type="button"
                  size="sm"
                  onClick={() => setAuditModalOpen(true)}
                  className="h-7 px-2.5 text-xs font-black bg-red-600 hover:bg-red-700 text-white"
                >
                  বিস্তারিত পপআপ
                </Button>
                <Button
                  type="button"
                  size="sm"
                  variant="outline"
                  onClick={() => { setAuditHighlightActive(false); setAuditIssueFilter('all_questions'); }}
                  className="h-7 px-2 text-xs font-bold border-red-300 text-red-700 bg-white"
                >
                  বন্ধ করুন
                </Button>
              </div>
            </div>
            <div className="flex flex-wrap gap-1.5">
              {[
                { id: 'all_questions', label: 'সব প্রশ্ন', count: auditResult.totalScanned },
                { id: 'all_issues', label: 'সব সমস্যা', count: auditResult.summary.totalFlagged },
                { id: 'duplicate', label: 'ডুপ্লিকেট', count: auditResult.summary.duplicateQuestionsCount },
                { id: 'missing-stimulus', label: 'উদ্দীপক/অংশ নেই', count: auditResult.summary.missingStimulusOrPartsCount },
                { id: 'missing-diagram', label: 'চিত্র নেই', count: auditResult.summary.missingDiagramCount },
                { id: 'missing-options', label: 'অপশন নেই', count: auditResult.summary.missingOptionsCount },
                { id: 'multiple-short', label: 'একাধিক সংক্ষিপ্ত', count: auditResult.summary.multipleShortCount },
                { id: 'text-error', label: 'লেখার ভুল', count: auditResult.summary.textErrorCount },
                { id: 'wrong-chapter', label: 'অন্য অধ্যায়', count: auditResult.summary.wrongChapterCount },
              ].map((cat) => (
                <button
                  key={cat.id}
                  type="button"
                  onClick={() => setAuditIssueFilter(cat.id as any)}
                  className={cn(
                    "px-2.5 py-1 rounded-lg border text-xs font-black transition cursor-pointer",
                    auditIssueFilter === cat.id
                      ? "bg-red-600 text-white border-red-700 shadow-xs"
                      : "bg-white text-red-700 border-red-300 hover:bg-red-100/60"
                  )}
                >
                  {cat.label} ({toBengaliNumber(cat.count)}টি)
                </button>
              ))}
            </div>
          </div>
        )}

        {/* No questions empty state */}
        {filteredQuestions.length === 0 && (
          <div className="text-center py-16 bg-white rounded-2xl border-2 border-dashed border-slate-300 space-y-3">
            <BrainCircuit className="w-12 h-12 text-slate-300 mx-auto" />
            <p className="text-base font-bold text-slate-700">এই শ্রেণি বা বিষয়ে এখনো কোনো প্রশ্ন ব্যাংকে যুক্ত করা হয়নি।</p>
            <p className="text-xs text-slate-500">
              প্রশ্ন তৈরি (`/create-question`) বা লেকচার শিট পেজ থেকে 'প্রশ্ন ব্যাংকে সংরক্ষণ' বাটনে ক্লিক করে প্রশ্ন যোগ করতে পারেন।
            </p>
            <div className="pt-2 flex flex-wrap justify-center gap-3">
              <Button onClick={() => setBoardPdfModalOpen(true)} className="font-black text-xs gap-1.5 bg-purple-600 hover:bg-purple-700 text-white">
                <FileUp className="w-3.5 h-3.5" /> বোর্ড প্রশ্ন PDF / ছবি আপলোড করুন
              </Button>
              <Button onClick={() => setAddModalOpen(true)} className="font-bold text-xs gap-1.5 bg-indigo-600 hover:bg-indigo-700 text-white">
                <Plus className="w-3.5 h-3.5" /> নতুন প্রশ্ন লিখুন
              </Button>
            </div>
          </div>
        )}

        {/* ────────────────────────────────────────────────────────── */}
        {/* TABLE 1: বহুনির্বাচনী প্রশ্ন (MCQ TABLE)                     */}
        {/* ────────────────────────────────────────────────────────── */}
        {(activeTab === 'all' || activeTab === 'mcq') && visibleMcqQuestions.length > 0 && (
          <div className="bg-white rounded-lg shadow-sm border-2 border-black overflow-hidden w-full">
            <table className="w-full table-fixed border-collapse text-black">
              <thead>
                <tr className="border-b-2 border-black bg-slate-100">
                  <th className="w-11 sm:w-20 md:w-24 text-center font-black text-[11px] sm:text-sm py-2.5 px-1 sm:px-2 border-r-2 border-black">
                    ক্রমিক নং
                  </th>
                  <th className="text-center font-black text-xs sm:text-sm py-2.5 px-2 sm:px-4 border-r-2 border-black">
                    বহুনির্বাচনী প্রশ্ন ({toBengaliNumber(visibleMcqQuestions.length)}টি)
                  </th>
                  <th className="w-[68px] sm:w-28 md:w-36 text-center font-black text-[11px] sm:text-sm py-2.5 px-1 sm:px-2 leading-tight">
                    <button
                      type="button"
                      onClick={() => handleSelectAllType(visibleMcqQuestions)}
                      className="hover:underline flex items-center justify-center gap-1 mx-auto"
                      title="সবগুলো নির্বাচন করুন"
                    >
                      টিক চিহ্ন দিয়ে নির্বাচন করুন
                    </button>
                  </th>
                </tr>
              </thead>
              <tbody>
                {visibleMcqQuestions.slice(0, visibleMcqCount).map((q, idx) => (
                  <McqBankTableRow
                    key={q.id}
                    q={q}
                    displaySerial={idx + 1}
                    isChecked={selectedIds.has(q.id)}
                    canManage={canDeleteQuestionBank}
                    onToggle={toggleSelect}
                    onDelete={handleDeleteQuestion}
                    auditIssues={auditHighlightActive ? auditResult.issuesByQuestionId[q.id] : undefined}
                    availableChapters={availableChapters}
                    onMoveToChapter={handleMoveSingleQuestionChapter}
                  />
                ))}
                {visibleMcqQuestions.length > visibleMcqCount && (
                  <ProgressiveTableSentinel onLoadMore={() => setVisibleMcqCount(c => c + 100)} />
                )}
              </tbody>
            </table>
          </div>
        )}

        {/* ────────────────────────────────────────────────────────── */}
        {/* TABLE 2: সৃজনশীল প্রশ্ন (CREATIVE TABLE)                    */}
        {/* ────────────────────────────────────────────────────────── */}
        {(activeTab === 'all' || activeTab === 'creative') && visibleCreativeQuestions.length > 0 && (
          <div className="bg-white rounded-lg shadow-sm border-2 border-black overflow-hidden w-full">
            <table className="w-full table-fixed border-collapse text-black">
              <thead>
                <tr className="border-b-2 border-black bg-slate-100">
                  <th className="w-11 sm:w-20 md:w-24 text-center font-black text-[11px] sm:text-sm py-2.5 px-1 sm:px-2 border-r-2 border-black">
                    ক্রমিক নং
                  </th>
                  <th className="text-center font-black text-xs sm:text-sm py-2.5 px-2 sm:px-4 border-r-2 border-black">
                    সৃজনশীল প্রশ্ন ({toBengaliNumber(visibleCreativeQuestions.length)}টি)
                  </th>
                  <th className="w-[68px] sm:w-28 md:w-36 text-center font-black text-[11px] sm:text-sm py-2.5 px-1 sm:px-2 leading-tight">
                    <button
                      type="button"
                      onClick={() => handleSelectAllType(visibleCreativeQuestions)}
                      className="hover:underline flex items-center justify-center gap-1 mx-auto"
                      title="সবগুলো নির্বাচন করুন"
                    >
                      টিক চিহ্ন দিয়ে নির্বাচন করুন
                    </button>
                  </th>
                </tr>
              </thead>
              <tbody>
                {visibleCreativeQuestions.slice(0, visibleCreativeCount).map((q, idx) => (
                  <CreativeBankTableRow
                    key={q.id}
                    q={q}
                    displaySerial={activeTab === 'all' ? mcqQuestions.length + idx + 1 : idx + 1}
                    subject={selectedSubject}
                    isChecked={selectedIds.has(q.id)}
                    canManage={canDeleteQuestionBank}
                    onToggle={toggleSelect}
                    onDelete={handleDeleteQuestion}
                    auditIssues={auditHighlightActive ? auditResult.issuesByQuestionId[q.id] : undefined}
                    availableChapters={availableChapters}
                    onMoveToChapter={handleMoveSingleQuestionChapter}
                  />
                ))}
                {visibleCreativeQuestions.length > visibleCreativeCount && (
                  <ProgressiveTableSentinel onLoadMore={() => setVisibleCreativeCount(c => c + 100)} />
                )}
              </tbody>
            </table>
          </div>
        )}

        {/* ────────────────────────────────────────────────────────── */}
        {/* TABLE 3: সংক্ষিপ্ত প্রশ্ন (SHORT QUESTIONS TABLE)             */}
        {/* ────────────────────────────────────────────────────────── */}
        {(activeTab === 'all' || activeTab === 'short') && visibleShortQuestions.length > 0 && (
          <div className="bg-white rounded-lg shadow-sm border-2 border-black overflow-hidden w-full">
            <table className="w-full table-fixed border-collapse text-black">
              <thead>
                <tr className="border-b-2 border-black bg-slate-100">
                  <th className="w-11 sm:w-20 md:w-24 text-center font-black text-[11px] sm:text-sm py-2.5 px-1 sm:px-2 border-r-2 border-black">
                    ক্রমিক নং
                  </th>
                  <th className="text-center font-black text-xs sm:text-sm py-2.5 px-2 sm:px-4 border-r-2 border-black">
                    সংক্ষিপ্ত প্রশ্ন ({toBengaliNumber(visibleShortQuestions.length)}টি)
                  </th>
                  <th className="w-[68px] sm:w-28 md:w-36 text-center font-black text-[11px] sm:text-sm py-2.5 px-1 sm:px-2 leading-tight">
                    <button
                      type="button"
                      onClick={() => handleSelectAllType(visibleShortQuestions)}
                      className="hover:underline flex items-center justify-center gap-1 mx-auto"
                      title="সবগুলো নির্বাচন করুন"
                    >
                      টিক চিহ্ন দিয়ে নির্বাচন করুন
                    </button>
                  </th>
                </tr>
              </thead>
              <tbody>
                {visibleShortQuestions.slice(0, visibleShortCount).map((q, idx) => (
                  <ShortBankTableRow
                    key={q.id}
                    q={q}
                    displaySerial={activeTab === 'all' ? mcqQuestions.length + creativeQuestions.length + idx + 1 : idx + 1}
                    isChecked={selectedIds.has(q.id)}
                    canManage={canDeleteQuestionBank}
                    onToggle={toggleSelect}
                    onDelete={handleDeleteQuestion}
                    auditIssues={auditHighlightActive ? auditResult.issuesByQuestionId[q.id] : undefined}
                    availableChapters={availableChapters}
                    onMoveToChapter={handleMoveSingleQuestionChapter}
                  />
                ))}
                {visibleShortQuestions.length > visibleShortCount && (
                  <ProgressiveTableSentinel onLoadMore={() => setVisibleShortCount(c => c + 100)} />
                )}
              </tbody>
            </table>
          </div>
        )}
      </main>

      {/* ── POPUP MODAL: BOARD EXAM CONFIGURATION (বোর্ড সেটআপ ও বিভাগ নির্ধারণ) ── */}
      <Dialog open={setupModalOpen} onOpenChange={setSetupModalOpen}>
        <DialogContent className="max-w-xl font-kalpurush bg-white border-2 border-indigo-200 max-h-[calc(100vh-150px)] top-[calc(50%+12px)] z-[110] overflow-y-auto">
          <DialogHeader>
            <DialogTitle className="text-base font-black flex items-center gap-2 text-indigo-950 border-b pb-2">
              <Settings2 className="w-5 h-5 text-indigo-600" /> বোর্ড প্রশ্নপত্র প্রস্তুত ও বিভাগীয় সেটআপ
            </DialogTitle>
          </DialogHeader>

          <div className="space-y-4 py-2 text-xs">
            {/* Top Exam Header Settings */}
            <div className="p-3 bg-slate-50 rounded-xl border border-slate-200 space-y-2.5">
              <span className="font-black text-slate-800 text-xs">১. পরীক্ষার মূল তথ্য (স্বয়ংক্রিয় প্রস্তুত)</span>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                <div className="space-y-1">
                  <label className="font-bold text-slate-700">প্রতিষ্ঠানের নাম</label>
                  <Input value={institutionName} onChange={e => setInstitutionName(e.target.value)} className="h-8 font-bold" />
                </div>
                <div className="space-y-1">
                  <label className="font-bold text-slate-700">পরীক্ষার নাম</label>
                  <Input value={examName} onChange={e => setExamName(e.target.value)} className="h-8 font-bold" />
                </div>
              </div>
              <div className="grid grid-cols-1 sm:grid-cols-3 gap-2">
                <div className="space-y-1">
                  <label className="font-bold text-slate-700">শ্রেণি</label>
                  <Select
                    value={printClassId}
                    onValueChange={(val) => {
                      setPrintClassId(val);
                      const subs = printSubjects.length > 0 ? printSubjects : [selectedSubject].filter(Boolean);
                      setSubjectCode(getAutoSubjectCodes(val, subs));
                    }}
                  >
                    <SelectTrigger className="h-8 font-bold text-xs bg-white"><SelectValue /></SelectTrigger>
                    <SelectContent className="font-kalpurush z-[120]">
                      {CLASSES.map(c => (
                        <SelectItem key={c.id} value={c.id} className="text-xs font-bold">
                          {c.label} শ্রেণি
                        </SelectItem>
                      ))}
                    </SelectContent>
                  </Select>
                </div>
                <div className="space-y-1">
                  <label className="font-bold text-slate-700">মূল বিষয়</label>
                  <Select
                    value={printSubjects[0] || printSubject || selectedSubject}
                    onValueChange={(val) => {
                      const next = Array.from(new Set([val, ...printSubjects.filter(s => s !== val)]));
                      setPrintSubjects(next);
                      setPrintSubject(next.join(', '));
                      setSubjectCode(getAutoSubjectCodes(printClassId, next));
                    }}
                  >
                    <SelectTrigger className="h-8 font-bold text-xs bg-white"><SelectValue /></SelectTrigger>
                    <SelectContent className="font-kalpurush z-[120]">
                      {Array.from(new Set([...availableSubjects, selectedSubject, ...printSubjects].filter(Boolean))).map(sub => (
                        <SelectItem key={sub} value={sub} className="text-xs font-bold">
                          {sub}
                        </SelectItem>
                      ))}
                    </SelectContent>
                  </Select>
                </div>
                <div className="space-y-1">
                  <label className="font-bold text-slate-700">অধ্যায় (ঐচ্ছিক)</label>
                  <Select value={printChapter} onValueChange={setPrintChapter}>
                    <SelectTrigger className="h-8 font-bold text-xs bg-white"><SelectValue /></SelectTrigger>
                    <SelectContent className="font-kalpurush z-[120]">
                      <SelectItem value="none" className="text-xs font-bold text-slate-500">
                        প্রিন্টে দেখাবে না (সেট নেই)
                      </SelectItem>
                      {availableChapters.map(ch => (
                        <SelectItem key={ch} value={ch} className="text-xs font-bold">
                          {ch}
                        </SelectItem>
                      ))}
                    </SelectContent>
                  </Select>
                </div>
              </div>
              {/* Multiple Subjects Selection */}
              <div className="p-2.5 rounded-lg bg-white border border-indigo-200 space-y-1.5">
                <div className="flex items-center justify-between gap-2">
                  <label className="font-black text-indigo-900 text-[11px]">
                    একসাথে একাধিক বিষয় সিলেক্ট করুন (ঐচ্ছিক):
                  </label>
                  {printSubjects.length > 0 && (
                    <span className="text-[10px] font-bold text-indigo-700 bg-indigo-50 px-2 py-0.5 rounded-full border border-indigo-200">
                      নির্বাচিত: {printSubjects.join(', ')}
                    </span>
                  )}
                </div>
                <div className="flex flex-wrap gap-1.5 max-h-24 overflow-y-auto">
                  {Array.from(new Set([...availableSubjects, selectedSubject, ...printSubjects].filter(Boolean))).map(sub => {
                    const isChecked = printSubjects.includes(sub);
                    return (
                      <button
                        key={sub}
                        type="button"
                        onClick={() => {
                          setPrintSubjects(prev => {
                            const exists = prev.includes(sub);
                            const next = exists ? prev.filter(s => s !== sub) : [...prev, sub];
                            setPrintSubject(next.join(', ') || selectedSubject || '');
                            const targetSubs = next.length > 0 ? next : [selectedSubject].filter(Boolean);
                            setSubjectCode(getAutoSubjectCodes(printClassId, targetSubs));
                            return next;
                          });
                        }}
                        className={cn(
                          'px-2 py-1 rounded-md text-[11px] font-bold border transition-all flex items-center gap-1',
                          isChecked
                            ? 'bg-indigo-600 text-white border-indigo-600 shadow-2xs'
                            : 'bg-slate-50 text-slate-700 border-slate-200 hover:bg-indigo-50'
                        )}
                      >
                        <span>{isChecked ? '✓' : '+'}</span>
                        <span>{sub}</span>
                      </button>
                    );
                  })}
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-3 gap-2">
                <div className="space-y-1">
                  <label className="font-bold text-slate-700">পরীক্ষার সময়</label>
                  <Input value={examTime} onChange={e => setExamTime(e.target.value)} className="h-8 font-bold" />
                </div>
                <div className="space-y-1">
                  <label className="font-bold text-slate-700">পূর্ণমান</label>
                  <Input value={examTotalMarks} onChange={e => setExamTotalMarks(e.target.value)} className="h-8 font-bold" />
                </div>
                <div className="space-y-1">
                  <label className="font-bold text-slate-700 flex items-center gap-1">
                    <Hash className="w-3.5 h-3.5 text-indigo-600" /> বিষয়কোড (অটো)
                  </label>
                  <Input value={subjectCode} onChange={e => setSubjectCode(e.target.value)} placeholder="যেমন: ১০৯" className="h-8 font-bold text-center bg-white" />
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2 pt-1">
                <div className="space-y-1">
                  <label className="font-bold text-slate-700 flex items-center gap-1">
                    <Columns className="w-3.5 h-3.5 text-indigo-600" /> কলাম সংখ্যা (লেআউট)
                  </label>
                  <Select value={columnLayout} onValueChange={(v: '1' | '2') => setColumnLayout(v)}>
                    <SelectTrigger className="h-8 font-bold text-xs bg-white"><SelectValue /></SelectTrigger>
                    <SelectContent>
                      <SelectItem value="2" className="text-xs font-bold">২ কলাম (বোর্ড স্ট্যান্ডার্ড - ডিফল্ট)</SelectItem>
                      <SelectItem value="1" className="text-xs font-bold">১ কলাম (ফুল পেজ লেআউট)</SelectItem>
                    </SelectContent>
                  </Select>
                </div>

                <div className="space-y-1">
                  <label className="font-bold text-slate-700 flex items-center gap-1">
                    <Layers className="w-3.5 h-3.5 text-amber-600" /> প্রশ্নের সেট (ক, খ, গ, ঘ)
                  </label>
                  <Select value={questionSetOption} onValueChange={(v: any) => setQuestionSetOption(v)}>
                    <SelectTrigger className="h-8 font-bold text-xs bg-white"><SelectValue /></SelectTrigger>
                    <SelectContent>
                      <SelectItem value="auto" className="text-xs font-bold text-indigo-700">অটো (MCQ-তে ৪ সেট / অন্যথায় সেট-ক)</SelectItem>
                      {selectedMcqs.length > 0 && (
                        <SelectItem value="all4" className="text-xs font-bold text-amber-800">★ ৪ সেট একসাথে (ক, খ, গ, ঘ - আলাদা MCQ সেট)</SelectItem>
                      )}
                      <SelectItem value="ক" className="text-xs font-bold">শুধু সেট: ক</SelectItem>
                      <SelectItem value="খ" className="text-xs font-bold">শুধু সেট: খ</SelectItem>
                      <SelectItem value="গ" className="text-xs font-bold">শুধু সেট: গ</SelectItem>
                      <SelectItem value="ঘ" className="text-xs font-bold">শুধু সেট: ঘ</SelectItem>
                      <SelectItem value="none" className="text-xs font-bold text-slate-500">সেট নাম প্রিন্ট হবে না</SelectItem>
                    </SelectContent>
                  </Select>
                </div>
              </div>

              {/* Watermark Option inside Exam Setup */}
              <div className="p-2.5 bg-white rounded-lg border border-slate-200 space-y-2">
                <div className="flex items-center justify-between">
                  <label className="flex items-center gap-2 font-black text-slate-800 text-xs cursor-pointer select-none">
                    <input
                      type="checkbox"
                      checked={watermarkEnabled}
                      onChange={e => setWatermarkEnabled(e.target.checked)}
                      className="w-4 h-4 accent-indigo-600 rounded"
                    />
                    <span className="flex items-center gap-1"><Droplets className="w-3.5 h-3.5 text-indigo-600" /> প্রশ্নপত্রে জলছাপ (Watermark) যুক্ত করুন</span>
                  </label>
                </div>
                {watermarkEnabled && (
                  <div className="grid grid-cols-3 gap-2 pt-1">
                    <div className="col-span-2">
                      <Input
                        value={watermarkText}
                        onChange={e => setWatermarkText(e.target.value)}
                        placeholder="জলছাপের লেখা (যেমন: প্রতিষ্ঠানের নাম)"
                        className="h-7 text-xs font-bold"
                      />
                    </div>
                    <Select value={watermarkOpacity} onValueChange={(v: any) => setWatermarkOpacity(v)}>
                      <SelectTrigger className="h-7 text-xs font-bold"><SelectValue /></SelectTrigger>
                      <SelectContent>
                        <SelectItem value="0.06" className="text-xs font-bold">হালকা (৬%)</SelectItem>
                        <SelectItem value="0.10" className="text-xs font-bold">মাঝারি (১০%)</SelectItem>
                        <SelectItem value="0.15" className="text-xs font-bold">গাঢ় (১৫%)</SelectItem>
                      </SelectContent>
                    </Select>
                  </div>
                )}
              </div>
            </div>

            {/* Typography & Font Settings (২. প্রিন্ট লেখার ফন্ট ও সাইজ নির্ধারণ) */}
            <div className="p-3 bg-indigo-50/60 rounded-xl border border-indigo-200 space-y-2.5">
              <div className="flex items-center justify-between">
                <span className="font-black text-indigo-950 text-xs flex items-center gap-1.5">
                  <Type className="w-4 h-4 text-indigo-600" /> ২. প্রিন্ট লেখার ফন্ট ও সাইজ নির্ধারণ
                </span>
                <span className="text-[10px] text-indigo-700 bg-white px-2 py-0.5 rounded border border-indigo-200 font-bold">
                  কাস্টম ফন্ট ও সাইজ
                </span>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-3 gap-2">
                {/* Font Size (starts from 8px) */}
                <div className="space-y-1">
                  <label className="font-bold text-slate-700">ফন্ট সাইজ (লেখার আকার)</label>
                  <Select value={printFontSize} onValueChange={(v: any) => setPrintFontSize(v)}>
                    <SelectTrigger className="h-8 font-bold text-xs bg-white"><SelectValue /></SelectTrigger>
                    <SelectContent>
                      {Object.entries(FONT_SIZE_CONFIG).map(([val, cfg]) => (
                        <SelectItem key={val} value={val} className="text-xs font-bold">
                          {cfg.label}
                        </SelectItem>
                      ))}
                    </SelectContent>
                  </Select>
                </div>

                {/* Font Family */}
                <div className="space-y-1">
                  <label className="font-bold text-slate-700">ফন্ট পরিবার (লিপি)</label>
                  <Select value={printFontFamily} onValueChange={(v: any) => setPrintFontFamily(v)}>
                    <SelectTrigger className="h-8 font-bold text-xs bg-white"><SelectValue /></SelectTrigger>
                    <SelectContent>
                      <SelectItem value="kalpurush" className="text-xs font-bold">কালপুরুষ (Kalpurush - ডিফল্ট)</SelectItem>
                      <SelectItem value="solaiman" className="text-xs font-bold">সোলাইমান লিপি (SolaimanLipi)</SelectItem>
                      <SelectItem value="nikosh" className="text-xs font-bold">নিকোশ (Nikosh)</SelectItem>
                      <SelectItem value="sans" className="text-xs font-bold">সিস্টেম বাংলা (Bangla Sans)</SelectItem>
                    </SelectContent>
                  </Select>
                </div>

                {/* Line Height */}
                <div className="space-y-1">
                  <label className="font-bold text-slate-700">লাইনের ফাঁকা (স্পেসিং)</label>
                  <Select value={printLineSpacing} onValueChange={(v: any) => setPrintLineSpacing(v)}>
                    <SelectTrigger className="h-8 font-bold text-xs bg-white"><SelectValue /></SelectTrigger>
                    <SelectContent>
                      <SelectItem value="compact" className="text-xs font-bold">আঁটসাঁট / কম্প্যাক্ট</SelectItem>
                      <SelectItem value="normal" className="text-xs font-bold">স্বাভাবিক (বোর্ড মান)</SelectItem>
                      <SelectItem value="relaxed" className="text-xs font-bold">আরামদায়ক (বেশি ফাঁকা)</SelectItem>
                    </SelectContent>
                  </Select>
                </div>
              </div>
            </div>

            {/* Per-Subject Answer Count & Instructions (when multiple subjects are selected) */}
            {selectedSubjectGroups.length > 1 && (
              <div className="p-3 rounded-xl border border-indigo-300 bg-indigo-50/40 space-y-2.5">
                <div className="font-black text-xs text-indigo-950">
                  বিষয়ভিত্তিক উত্তর দেওয়ার নির্দেশনা (কোন বিষয়ে কয়টি প্রশ্নের উত্তর দিবে)
                </div>
                <div className="space-y-2">
                  {selectedSubjectGroups.map(g => {
                    const inst = subjectInstructions[g.subject] || {};
                    return (
                      <div key={`inst-${g.subject}`} className="p-2.5 rounded-lg bg-white border border-indigo-200 space-y-2">
                        <div className="font-black text-xs text-indigo-900 flex items-center justify-between">
                          <span>বিষয়: {g.subject}</span>
                          <span className="text-[10px] font-bold text-slate-500">
                            মোট: {toBengaliNumber(g.creatives.length + g.mcqs.length + g.shorts.length)}টি
                          </span>
                        </div>
                        {g.creatives.length > 0 && (
                          <div className="space-y-1">
                            <div className="flex items-center justify-between gap-2">
                              <span className="text-[11px] font-bold text-slate-700">সৃজনশীল ({toBengaliNumber(g.creatives.length)}টি):</span>
                              <select
                                value=""
                                onChange={e => {
                                  const n = Number(e.target.value);
                                  if (!n) return;
                                  const txt = `যেকোনো ${toBengaliNumber(n)}টি প্রশ্নের উত্তর দাও: ${toBengaliNumber(n)} × ১০ = ${toBengaliNumber(n * 10)}`;
                                  setSubjectInstructions(prev => ({ ...prev, [g.subject]: { ...prev[g.subject], creative: txt } }));
                                }}
                                className="h-6 text-[10px] font-bold border border-slate-300 rounded px-1.5 bg-slate-50"
                              >
                                <option value="">দ্রুত সেট (কয়টি উত্তর দিবে)</option>
                                {Array.from({ length: g.creatives.length }, (_, i) => i + 1).map(n => (
                                  <option key={n} value={n}>যেকোনো {toBengaliNumber(n)}টি ({toBengaliNumber(n * 10)} নম্বর)</option>
                                ))}
                              </select>
                            </div>
                            <Input
                              value={inst.creative ?? ''}
                              onChange={e => setSubjectInstructions(prev => ({ ...prev, [g.subject]: { ...prev[g.subject], creative: e.target.value } }))}
                              placeholder="যেমন: যেকোনো ২টি প্রশ্নের উত্তর দাও: ২ × ১০ = ২০"
                              className="h-7 text-xs font-bold"
                            />
                          </div>
                        )}
                        {g.mcqs.length > 0 && (
                          <div className="space-y-1">
                            <div className="flex items-center justify-between gap-2">
                              <span className="text-[11px] font-bold text-slate-700">বহুনির্বাচনি ({toBengaliNumber(g.mcqs.length)}টি):</span>
                              <select
                                value=""
                                onChange={e => {
                                  const n = Number(e.target.value);
                                  if (!n) return;
                                  const txt = n === g.mcqs.length
                                    ? `সকল প্রশ্নের উত্তর দাও: ${toBengaliNumber(n)} × ১ = ${toBengaliNumber(n)}`
                                    : `যেকোনো ${toBengaliNumber(n)}টি প্রশ্নের উত্তর দাও: ${toBengaliNumber(n)} × ১ = ${toBengaliNumber(n)}`;
                                  setSubjectInstructions(prev => ({ ...prev, [g.subject]: { ...prev[g.subject], mcq: txt } }));
                                }}
                                className="h-6 text-[10px] font-bold border border-slate-300 rounded px-1.5 bg-slate-50"
                              >
                                <option value="">দ্রুত সেট (কয়টি উত্তর দিবে)</option>
                                {Array.from({ length: g.mcqs.length }, (_, i) => i + 1).map(n => (
                                  <option key={n} value={n}>{toBengaliNumber(n)}টি ({toBengaliNumber(n)} নম্বর)</option>
                                ))}
                              </select>
                            </div>
                            <Input
                              value={inst.mcq ?? ''}
                              onChange={e => setSubjectInstructions(prev => ({ ...prev, [g.subject]: { ...prev[g.subject], mcq: e.target.value } }))}
                              placeholder="যেমন: সকল প্রশ্নের উত্তর দাও"
                              className="h-7 text-xs font-bold"
                            />
                          </div>
                        )}
                        {g.shorts.length > 0 && (
                          <div className="space-y-1">
                            <div className="flex items-center justify-between gap-2">
                              <span className="text-[11px] font-bold text-slate-700">সংক্ষিপ্ত ({toBengaliNumber(g.shorts.length)}টি):</span>
                              <select
                                value=""
                                onChange={e => {
                                  const n = Number(e.target.value);
                                  if (!n) return;
                                  const txt = `যেকোনো ${toBengaliNumber(n)}টি প্রশ্নের উত্তর দাও: ${toBengaliNumber(n)} × ২ = ${toBengaliNumber(n * 2)}`;
                                  setSubjectInstructions(prev => ({ ...prev, [g.subject]: { ...prev[g.subject], short: txt } }));
                                }}
                                className="h-6 text-[10px] font-bold border border-slate-300 rounded px-1.5 bg-slate-50"
                              >
                                <option value="">দ্রুত সেট (কয়টি উত্তর দিবে)</option>
                                {Array.from({ length: g.shorts.length }, (_, i) => i + 1).map(n => (
                                  <option key={n} value={n}>যেকোনো {toBengaliNumber(n)}টি ({toBengaliNumber(n * 2)} নম্বর)</option>
                                ))}
                              </select>
                            </div>
                            <Input
                              value={inst.short ?? ''}
                              onChange={e => setSubjectInstructions(prev => ({ ...prev, [g.subject]: { ...prev[g.subject], short: e.target.value } }))}
                              placeholder="যেমন: যেকোনো ৫টি প্রশ্নের উত্তর দাও: ৫ × ২ = ১০"
                              className="h-7 text-xs font-bold"
                            />
                          </div>
                        )}
                      </div>
                    );
                  })}
                </div>
              </div>
            )}

            {/* Section 1 Setup: Creative (ক-বিভাগ, খ-বিভাগ ইত্যাদি - একাধিক বিভাগ সাপোর্ট) */}
            <div className={cn("p-3 rounded-xl border space-y-3 transition-all", includeCreative ? "bg-indigo-50/50 border-indigo-200" : "bg-slate-50 border-slate-200 opacity-70")}>
              <div className="flex flex-wrap items-center justify-between gap-2">
                <label className="flex items-center gap-2 font-black text-indigo-950 text-xs cursor-pointer select-none">
                  <input
                    type="checkbox"
                    checked={includeCreative}
                    onChange={e => setIncludeCreative(e.target.checked)}
                    className="w-4 h-4 accent-indigo-600 rounded"
                  />
                  <span>৩. সৃজনশীল বিভাগ (একাধিক বিভাগ যোগ করার সুবিধা)</span>
                </label>
                <span className={cn("text-[10px] font-bold px-2 py-0.5 rounded", selectedCreatives.length > 0 ? "bg-indigo-100 text-indigo-800" : "bg-slate-200 text-slate-600")}>
                  {selectedCreatives.length > 0 ? `নির্বাচিত: ${toBengaliNumber(selectedCreatives.length)}টি প্রশ্ন` : 'বর্তমানে নির্বাচিত নেই'}
                </span>
              </div>

              {includeCreative && (
                <div className="space-y-3 pt-1">
                  {/* Preset & Add Section Action Buttons */}
                  <div className="flex flex-wrap items-center gap-1.5 p-1.5 bg-white rounded-lg border border-indigo-100">
                    <Button
                      type="button"
                      size="sm"
                      variant="outline"
                      onClick={handleAddCreativeSection}
                      className="text-[11px] font-bold h-7 gap-1 text-indigo-700 border-indigo-300 hover:bg-indigo-50"
                    >
                      <Plus className="w-3.5 h-3.5" /> + আরেকটি বিভাগ যোগ করুন
                    </Button>
                    <Button
                      type="button"
                      size="sm"
                      variant="outline"
                      onClick={handleApplyBoard4SectionPreset}
                      className="text-[11px] font-bold h-7 gap-1 text-purple-700 border-purple-300 hover:bg-purple-50"
                    >
                      <Split className="w-3.5 h-3.5" /> বোর্ড ৪-বিভাগ (বীজগণিত, জ্যামিতি...)
                    </Button>
                    <Button
                      type="button"
                      size="sm"
                      variant="ghost"
                      onClick={handleResetToSingleSection}
                      className="text-[11px] font-bold h-7 text-slate-600 hover:text-slate-900"
                    >
                      একক বিভাগ (রিসেট)
                    </Button>
                  </div>

                  {/* Render Creative Sections list */}
                  {creativeSections.map((sec, secIdx) => (
                    <div key={sec.id} className="p-2.5 bg-white rounded-lg border border-indigo-200 space-y-2 shadow-2xs">
                      <div className="flex items-center justify-between border-b pb-1">
                        <span className="font-black text-xs text-indigo-950 flex items-center gap-1.5">
                          <span className="w-5 h-5 rounded bg-indigo-600 text-white flex items-center justify-center text-[10px]">
                            {toBengaliNumber(secIdx + 1)}
                          </span>
                          বিভাগ {toBengaliNumber(secIdx + 1)}: {sec.title || 'শিরোনামহীন'}
                        </span>
                        {creativeSections.length > 1 && (
                          <button
                            type="button"
                            onClick={() => handleRemoveCreativeSection(sec.id)}
                            className="text-red-500 hover:text-red-700 text-[11px] font-bold flex items-center gap-0.5 hover:underline"
                          >
                            <Trash2 className="w-3 h-3" /> বিভাগ মুছুন
                          </button>
                        )}
                      </div>

                      <div className="grid grid-cols-1 sm:grid-cols-4 gap-2">
                        <div className="sm:col-span-2 space-y-1">
                          <label className="font-bold text-slate-700 text-[11px]">বিভাগের শিরোনাম</label>
                          <Input 
                            value={sec.title} 
                            onChange={e => handleUpdateCreativeSection(sec.id, 'title', e.target.value)} 
                            placeholder="যেমন: ক-বিভাগ: বীজগণিত"
                            className="h-7 text-xs font-bold" 
                          />
                        </div>
                        <div className="space-y-1">
                          <label className="font-bold text-slate-700 text-[11px]">প্রশ্ন পরিসীমা</label>
                          <div className="flex items-center gap-1">
                            <Input 
                              type="number" 
                              min={0}
                              value={sec.fromQ ?? 0} 
                              onChange={e => {
                                const val = e.target.value === '' ? 0 : parseInt(e.target.value, 10);
                                handleUpdateCreativeSection(sec.id, 'fromQ', isNaN(val) ? 0 : Math.max(0, val));
                              }} 
                              className="h-7 text-xs font-bold text-center px-1" 
                            />
                            <span className="text-slate-400 font-bold">-</span>
                            <Input 
                              type="number" 
                              min={0}
                              value={sec.toQ ?? 0} 
                              onChange={e => {
                                const val = e.target.value === '' ? 0 : parseInt(e.target.value, 10);
                                handleUpdateCreativeSection(sec.id, 'toQ', isNaN(val) ? 0 : Math.max(0, val));
                              }} 
                              className="h-7 text-xs font-bold text-center px-1" 
                            />
                          </div>
                        </div>
                        <div className="space-y-1">
                          <label className="font-bold text-slate-700 text-[11px]">শুরুর ক্রমিক</label>
                          <div className="h-7 px-2 bg-slate-100 rounded border border-slate-300 flex items-center justify-center font-bold text-xs text-indigo-700">
                            {sec.fromQ === 0 && sec.toQ === 0
                              ? 'প্রযোজ্য নয় (মূল শিরোনাম)'
                              : `${toBengaliNumber(sec.fromQ || (secIdx + 1))} (ক্রমান্বয়ে)`
                            }
                          </div>
                        </div>
                      </div>

                      {sec.fromQ === 0 && sec.toQ === 0 && (
                        <p className="text-[10.5px] text-amber-800 font-bold bg-amber-50 px-2 py-1 rounded border border-amber-200">
                          ★ পরিসীমা 0-0: এটি কোনো নির্দিষ্ট প্রশ্নের আওতাভুক্ত নয়; সরাসরি সব প্রশ্নের উপরে প্রশ্নপত্রের মূল শিরোনাম ও সাধারণ নির্দেশনা হিসেবে বসবে।
                        </p>
                      )}

                      <div className="space-y-1">
                        <label className="font-bold text-slate-700 text-[11px]">উত্তর দেওয়ার নির্দেশনা</label>
                        <Input 
                          value={sec.instruction} 
                          onChange={e => handleUpdateCreativeSection(sec.id, 'instruction', e.target.value)} 
                          placeholder="যেমন: যেকোনো ২টি প্রশ্নের উত্তর দাও: ২ × ১০ = ২০"
                          className="h-7 text-xs font-bold" 
                        />
                      </div>
                    </div>
                  ))}
                </div>
              )}
            </div>

            {/* Section 2 Setup: MCQ (খ-বিভাগ) */}
            <div className={cn("p-3 rounded-xl border space-y-2 transition-all", includeMcq ? "bg-amber-50/50 border-amber-200" : "bg-slate-50 border-slate-200 opacity-70")}>
              <div className="flex items-center justify-between">
                <label className="flex items-center gap-2 font-black text-amber-950 text-xs cursor-pointer select-none">
                  <input
                    type="checkbox"
                    checked={includeMcq}
                    onChange={e => setIncludeMcq(e.target.checked)}
                    className="w-4 h-4 accent-amber-600 rounded"
                  />
                  <span>৪. বহুনির্বাচনী বিভাগ (MCQ)</span>
                </label>
                <span className={cn("text-[10px] font-bold px-2 py-0.5 rounded", selectedMcqs.length > 0 ? "bg-amber-100 text-amber-800" : "bg-slate-200 text-slate-600")}>
                  {selectedMcqs.length > 0 ? `নির্বাচিত: ${toBengaliNumber(selectedMcqs.length)}টি প্রশ্ন` : 'বর্তমানে নির্বাচিত নেই'}
                </span>
              </div>
              {includeMcq && (
                <>
                  <div className="grid grid-cols-3 gap-2 pt-1">
                    <div className="col-span-2 space-y-1">
                      <label className="font-bold text-slate-700">বিভাগের শিরোনাম</label>
                      <Input value={mcqTitle} onChange={e => setMcqTitle(e.target.value)} className="h-8 font-bold" />
                    </div>
                    <div className="space-y-1">
                      <label className="font-bold text-slate-700">শুরুর ক্রমিক</label>
                      <Input value={mcqStartSerial} onChange={e => setMcqStartSerial(e.target.value)} className="h-8 font-bold text-center" />
                    </div>
                  </div>
                  <div className="space-y-1">
                    <label className="font-bold text-slate-700">উত্তর দেওয়ার নির্দেশনা</label>
                    <Input value={mcqInstruction} onChange={e => setMcqInstruction(autoUpdateInstructionMarks(e.target.value))} className="h-8 font-bold" />
                  </div>
                </>
              )}
            </div>

            {/* Section 3 Setup: Short (গ-বিভাগ) - Serial always starts from 1 */}
            <div className={cn("p-3 rounded-xl border space-y-2 transition-all", includeShort ? "bg-emerald-50/50 border-emerald-200" : "bg-slate-50 border-slate-200 opacity-70")}>
              <div className="flex items-center justify-between">
                <label className="flex items-center gap-2 font-black text-emerald-950 text-xs cursor-pointer select-none">
                  <input
                    type="checkbox"
                    checked={includeShort}
                    onChange={e => setIncludeShort(e.target.checked)}
                    className="w-4 h-4 accent-emerald-600 rounded"
                  />
                  <span>৫. সংক্ষিপ্ত প্রশ্ন বিভাগ</span>
                </label>
                <span className={cn("text-[10px] font-bold px-2 py-0.5 rounded", selectedShorts.length > 0 ? "bg-emerald-100 text-emerald-800" : "bg-slate-200 text-slate-600")}>
                  {selectedShorts.length > 0 ? `নির্বাচিত: ${toBengaliNumber(selectedShorts.length)}টি প্রশ্ন` : 'বর্তমানে নির্বাচিত নেই'}
                </span>
              </div>
              {includeShort && (
                <>
                  <div className="grid grid-cols-3 gap-2 pt-1">
                    <div className="col-span-2 space-y-1">
                      <label className="font-bold text-slate-700">বিভাগের শিরোনাম</label>
                      <Input value={shortTitle} onChange={e => setShortTitle(e.target.value)} className="h-8 font-bold" />
                    </div>
                    <div className="space-y-1">
                      <label className="font-bold text-slate-700 flex items-center justify-between">
                        <span>শুরুর ক্রমিক</span>
                        <span className="text-[10px] text-emerald-700 font-bold">(ডিফল্ট ১)</span>
                      </label>
                      <Input 
                        value={shortStartSerial} 
                        onChange={e => setShortStartSerial(e.target.value)} 
                        className="h-8 font-bold text-center bg-white border-emerald-300" 
                      />
                    </div>
                  </div>
                  <div className="space-y-1">
                    <label className="font-bold text-slate-700">উত্তর দেওয়ার নির্দেশনা</label>
                    <Input value={shortInstruction} onChange={e => setShortInstruction(autoUpdateInstructionMarks(e.target.value))} className="h-8 font-bold" />
                  </div>
                  <div className="text-[10px] font-bold text-emerald-800 bg-emerald-100/70 p-1.5 rounded">
                    ★ সংক্ষিপ্ত প্রশ্নের ক্রমিক বোর্ড মান অনুযায়ী সব সময় ১ থেকে শুরু হবে।
                  </div>
                </>
              )}
            </div>

            <label className="flex items-center gap-2 p-2.5 bg-amber-50/70 border border-amber-200 rounded-lg cursor-pointer select-none">
              <input
                type="checkbox"
                checked={includeBoardTagInPrint}
                onChange={e => setIncludeBoardTagInPrint(e.target.checked)}
                className="w-4 h-4 accent-indigo-600 rounded cursor-pointer"
              />
              <span className="text-[11px] font-bold text-amber-950">
                প্রিন্টে প্রশ্নের শেষে বোর্ড ও সাল ট্যাগ [যেমন: ঢাকা বোর্ড - ২০২৪] দেখান
              </span>
            </label>

            <div className="p-2.5 bg-blue-50 text-blue-900 rounded-lg text-[11px] font-bold">
              ✓ প্রশ্নপত্রটি স্বয়ংক্রিয়ভাবে ২-কলাম বোর্ড লেআউটে এবং উপ-প্রশ্নের মানগুলো (২, ৪, ৪) নিখুঁতভাবে এক লাইনে সারিবদ্ধ হয়ে প্রিন্ট হবে।
            </div>
          </div>

          <DialogFooter className="gap-2 border-t pt-3 flex-wrap">
            <Button variant="outline" size="sm" onClick={() => setSetupModalOpen(false)}>বাতিল</Button>
            <Button size="sm" onClick={handleOpenPreparedModal} className="bg-emerald-600 hover:bg-emerald-700 text-white font-black px-4 gap-1.5 shadow-sm">
              <Eye className="w-4 h-4" /> প্রশ্নপত্র প্রস্তুত করুন
            </Button>
            <Button size="sm" onClick={handleConfirmAndProceedToPrint} className="bg-indigo-600 hover:bg-indigo-700 text-white font-black px-4 gap-1.5 shadow-sm">
              <Printer className="w-4 h-4" /> প্রিন্ট ভিউ দেখুন ↗
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>


      {/* Floating Selection Counter Popup (~1 inch compact pill, always visible above BottomNav) */}
      {selectedIds.size > 0 && !isPrintView && (
        <div className="fixed bottom-20 left-1/2 -translate-x-1/2 z-50 bg-indigo-950 text-white px-2.5 py-1.5 rounded-full shadow-2xl border-2 border-emerald-400 flex items-center gap-1.5 text-[11px] font-black whitespace-nowrap">
          <button
            type="button"
            onClick={handleOpenSetupModal}
            className="inline-flex items-center gap-1 bg-emerald-500 hover:bg-emerald-400 text-white px-2 py-0.5 rounded-full transition"
            title="প্রশ্নপত্র প্রস্তুত ও প্রিন্ট করতে ক্লিক করুন"
          >
            <CheckCircle2 className="w-3 h-3 shrink-0" />
            <span>
              সৃজ-{toBengaliNumber(String(selectedCreatives.length).padStart(2, '0'))}টি, বহু-{toBengaliNumber(String(selectedMcqs.length).padStart(2, '0'))}টি, সং-{toBengaliNumber(String(selectedShorts.length).padStart(2, '0'))}টি
            </span>
          </button>
          <button
            type="button"
            onClick={handleConfirmAndProceedToPrint}
            className="inline-flex items-center gap-1 bg-white hover:bg-indigo-100 text-indigo-950 px-2 py-0.5 rounded-full font-black transition"
            title="সরাসরি প্রিন্ট ভিউ দেখুন"
          >
            <Printer className="w-3 h-3 shrink-0" />
            <span>প্রিন্ট করুন</span>
          </button>
          <button
            type="button"
            onClick={() => setSelectedIds(new Set())}
            title="নির্বাচন বাতিল করুন"
            className="text-indigo-200 hover:text-white p-0.5 rounded-full"
          >
            <X className="w-3.5 h-3.5" />
          </button>
        </div>
      )}

      {/* ── POPUP MODAL: PREPARED QUESTIONS PREVIEW, SINGLE-QUESTION EDIT & ADD NEW ── */}
      <Dialog open={preparedModalOpen} onOpenChange={(v) => { setPreparedModalOpen(v); if (!v) setEditingPreparedId(null); }}>
        <DialogContent className="max-w-5xl font-kalpurush bg-white border-2 border-emerald-200 max-h-[calc(100vh-150px)] top-[calc(50%+12px)] z-[110] flex flex-col p-0 overflow-hidden">
          <DialogHeader className="px-5 py-3.5 bg-gradient-to-r from-emerald-50 to-indigo-50 border-b border-emerald-200 shrink-0">
            <div className="flex flex-wrap items-center justify-between gap-2 pr-6">
              <div>
                <DialogTitle className="text-base font-black flex items-center gap-2 text-emerald-950">
                  <Eye className="w-5 h-5 text-emerald-600" /> প্রস্তুতকৃত প্রশ্নপত্র প্রিভিউ ও সম্পাদনা
                </DialogTitle>
                <p className="text-[11px] font-bold text-slate-600 mt-0.5">
                  {examName} • {printSubjects.length > 0 ? printSubjects.join(', ') : (printSubject || selectedSubject)} (শ্রেণি: {CLASSES.find(c => c.id === printClassId)?.label || toBengaliNumber(printClassId)}) • মোট নির্বাচিত: {toBengaliNumber(selectedQuestions.length)}টি
                </p>
              </div>
              {canAddQuestionBank && (
              <Button
                type="button"
                size="sm"
                onClick={() => setInlineAddOpen(prev => !prev)}
                className="bg-emerald-600 hover:bg-emerald-700 text-white font-black text-xs h-8 gap-1.5"
              >
                <Plus className="w-3.5 h-3.5" /> {inlineAddOpen ? 'যোগ করা বন্ধ করুন' : 'নতুন প্রশ্ন যোগ করুন'}
              </Button>
              )}
            </div>
          </DialogHeader>

          <div className="flex-1 overflow-y-auto p-4 sm:p-5 space-y-4 text-xs bg-slate-50/50">
            {/* Inline Add New Question inside Prepared Popup */}
            {inlineAddOpen && (
              <div className="p-3.5 rounded-xl border-2 border-emerald-300 bg-white shadow-xs space-y-2.5">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <span className="font-black text-emerald-900 text-xs">প্রস্তুতকৃত প্রশ্নপত্রে নতুন প্রশ্ন যোগ করুন</span>
                  <div className="flex items-center gap-1.5">
                    {(['creative', 'mcq', 'short'] as const).map(t => (
                      <button
                        key={t}
                        type="button"
                        onClick={() => setInlineAddType(t)}
                        className={cn(
                          'px-2.5 py-1 rounded-md font-black text-[11px] border',
                          inlineAddType === t ? 'bg-emerald-600 text-white border-emerald-600' : 'bg-slate-50 text-slate-700 border-slate-200'
                        )}
                      >
                        {t === 'creative' ? 'সৃজনশীল' : t === 'mcq' ? 'বহুনির্বাচনী' : 'সংক্ষিপ্ত'}
                      </button>
                    ))}
                  </div>
                </div>

                {/* Math & Science Symbol Toolbar */}
                <div className="p-2 rounded-lg bg-slate-100 border border-slate-200">
                  <div className="text-[10px] font-black text-slate-600 mb-1">গণিত ও বিজ্ঞানের চিহ্ন / সংকেত / সূত্র (ক্লিক করে বসান):</div>
                  <div className="flex flex-wrap gap-1">
                    {MATH_SCIENCE_SYMBOLS.map((sym, i) => (
                      <button
                        key={i}
                        type="button"
                        title={sym.title}
                        onClick={() => insertSymbolAtCursor(inlineAddTextareaRef, inlineAddContent, setInlineAddContent, sym.insert)}
                        className="px-1.5 py-0.5 bg-white hover:bg-indigo-50 border border-slate-300 rounded text-[11px] font-bold text-slate-800"
                      >
                        {sym.label}
                      </button>
                    ))}
                  </div>
                </div>

                <Textarea
                  ref={inlineAddTextareaRef}
                  rows={4}
                  value={inlineAddContent}
                  onChange={e => setInlineAddContent(e.target.value)}
                  placeholder="প্রশ্ন, গাণিতিক সূত্র ($...$) বা রাসায়নিক সংকেত লিখুন..."
                  className="text-xs font-medium bg-white"
                />

                {inlineAddType === 'mcq' && (
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                    <Input value={inlineAddOptA} onChange={e => setInlineAddOptA(e.target.value)} placeholder="অপশন (ক)" className="h-8 text-xs" />
                    <Input value={inlineAddOptB} onChange={e => setInlineAddOptB(e.target.value)} placeholder="অপশন (খ)" className="h-8 text-xs" />
                    <Input value={inlineAddOptC} onChange={e => setInlineAddOptC(e.target.value)} placeholder="অপশন (গ)" className="h-8 text-xs" />
                    <Input value={inlineAddOptD} onChange={e => setInlineAddOptD(e.target.value)} placeholder="অপশন (ঘ)" className="h-8 text-xs" />
                  </div>
                )}

                {inlineAddContent.trim() && (
                  <div className="p-2.5 rounded-lg bg-indigo-50/50 border border-indigo-200">
                    <div className="text-[10px] font-black text-indigo-700 mb-1">লাইভ প্রিভিউ:</div>
                    <div className="text-xs leading-relaxed math-rendered" dangerouslySetInnerHTML={{ __html: formatMathToHtml(inlineAddContent) }} />
                  </div>
                )}

                <div className="flex justify-end gap-2">
                  <Button type="button" variant="outline" size="sm" onClick={() => setInlineAddOpen(false)}>বাতিল</Button>
                  <Button type="button" size="sm" onClick={handleInlineAddPreparedQuestion} className="bg-emerald-600 hover:bg-emerald-700 text-white font-black gap-1">
                    <Save className="w-3.5 h-3.5" /> প্রশ্ন যোগ করুন
                  </Button>
                </div>
              </div>
            )}

            {/* Prepared Questions List grouped by Subject -> Type (Creative, MCQ, Short separate, same subject together) */}
            {selectedSubjectGroups.map((sGroup) => (
              <div key={sGroup.subject} className="space-y-3">
                {selectedSubjectGroups.length > 1 && (
                  <div className="px-3 py-1.5 rounded-lg bg-indigo-100/80 border border-indigo-300 font-black text-xs text-indigo-950 flex items-center justify-between">
                    <span>বিষয়: {sGroup.subject}</span>
                    <span className="text-[11px] text-indigo-700">
                      মোট {toBengaliNumber(sGroup.creatives.length + sGroup.mcqs.length + sGroup.shorts.length)}টি প্রশ্ন
                    </span>
                  </div>
                )}
                {[
                  { title: 'সৃজনশীল প্রশ্ন', items: sGroup.creatives },
                  { title: 'বহুনির্বাচনী প্রশ্ন', items: sGroup.mcqs },
                  { title: 'সংক্ষিপ্ত প্রশ্ন', items: sGroup.shorts },
                ]
                  .filter(group => group.items.length > 0)
                  .map((group) => (
                    <div key={`${sGroup.subject}-${group.title}`} className="space-y-2.5">
                      <div className="font-black text-sm text-indigo-950 border-b border-indigo-200 pb-1 flex items-center justify-between">
                        <span>{group.title} ({toBengaliNumber(group.items.length)}টি)</span>
                      </div>
                      {group.items.map((q, qIdx) => {
                        const isEditingThis = editingPreparedId === q.id;
                        return (
                          <div
                            key={q.id}
                            className={cn(
                              'p-3.5 rounded-xl border bg-white shadow-2xs transition',
                              isEditingThis ? 'border-indigo-500 ring-2 ring-indigo-200' : 'border-slate-200'
                            )}
                          >
                            <div className="flex flex-wrap items-center justify-between gap-2 mb-1.5">
                              <span className="font-black text-indigo-700 text-xs flex flex-wrap items-center gap-1.5">
                                <span>
                                  প্রশ্ন {toBengaliNumber(qIdx + 1)}।
                                  {q.board ? ' [' + q.board + (q.year ? ' - ' + q.year : '') + ']' : ''}
                                </span>
                                {preparedOverrides[q.id] && (
                                  <span className="bg-amber-100 text-amber-900 border border-amber-300 px-1.5 py-0.5 rounded text-[10px] font-black">
                                    সংশোধিত (শুধু এই প্রশ্নপত্রের জন্য)
                                  </span>
                                )}
                              </span>
                              <div className="flex items-center gap-1.5 flex-wrap">
                                {(() => {
                                  const qSubCat = getSubjectCategory(q.subject || selectedSubject || '');
                                  const isEngQ = qSubCat === 'english_1st' || qSubCat === 'english_2nd';
                                  if (!isEngQ) return null;
                                  return (
                                    <div className="flex items-center gap-1 bg-emerald-50 border border-emerald-200 rounded-md px-1.5 py-0.5">
                                      <span className="text-[10px] font-black text-emerald-800">মান:</span>
                                      <input
                                        type="text"
                                        value={questionMarksMap[q.id] ?? ''}
                                        onChange={e => setQuestionMarksMap(prev => ({ ...prev, [q.id]: e.target.value }))}
                                        placeholder="যেমন: 0.5×10=5"
                                        list="english-marks-presets"
                                        className="w-24 bg-white border border-emerald-300 rounded px-1.5 py-0.5 text-[11px] font-bold text-slate-900 outline-none focus:border-emerald-500"
                                        title="এই ইংরেজি প্রশ্নের মান সেট করুন (প্রিন্টে দেখাবে)"
                                      />
                                      <datalist id="english-marks-presets">
                                        <option value="0.5 × 10 = 5" />
                                        <option value="1 × 5 = 5" />
                                        <option value="1 × 10 = 10" />
                                        <option value="5" />
                                        <option value="8" />
                                        <option value="10" />
                                        <option value="12" />
                                      </datalist>
                                    </div>
                                  );
                                })()}
                                {/* Serial Number / Order Change */}
                                {group.items.length > 1 && (
                                  <div className="flex items-center gap-1 bg-slate-100 border border-slate-200 rounded-md px-1.5 py-0.5">
                                    <span className="text-[10px] font-bold text-slate-600">ক্রমিক:</span>
                                    <select
                                      value={qIdx}
                                      onChange={e => handleReorderInGroup(group.items, qIdx, Number(e.target.value))}
                                      className="bg-white border border-slate-300 rounded px-1 py-0.5 text-[11px] font-black text-indigo-800 outline-none cursor-pointer"
                                      title="প্রশ্নের ক্রমিক নং পরিবর্তন করুন"
                                    >
                                      {group.items.map((_, posIdx) => (
                                        <option key={posIdx} value={posIdx}>
                                          {toBengaliNumber(posIdx + 1)}
                                        </option>
                                      ))}
                                    </select>
                                    <button
                                      type="button"
                                      disabled={qIdx === 0}
                                      onClick={() => handleReorderInGroup(group.items, qIdx, qIdx - 1)}
                                      className="px-1 text-[10px] font-black text-slate-700 hover:text-indigo-700 disabled:opacity-30"
                                      title="উপরে নিন"
                                    >▲</button>
                                    <button
                                      type="button"
                                      disabled={qIdx === group.items.length - 1}
                                      onClick={() => handleReorderInGroup(group.items, qIdx, qIdx + 1)}
                                      className="px-1 text-[10px] font-black text-slate-700 hover:text-indigo-700 disabled:opacity-30"
                                      title="নিচে নিন"
                                    >▼</button>
                                  </div>
                                )}
                                {!isEditingThis && canAddQuestionBank && (
                                  <Button
                                    type="button"
                                    variant="outline"
                                    size="sm"
                                    onClick={() => startEditingPrepared(q)}
                                    className="h-7 px-2.5 text-[11px] font-black text-indigo-700 border-indigo-200 hover:bg-indigo-50 gap-1 shrink-0"
                                  >
                                    <Pencil className="w-3 h-3" /> এডিট করুন
                                  </Button>
                                )}
                                <Button
                                  type="button"
                                  variant="outline"
                                  size="sm"
                                  onClick={() => handleRemoveFromPrepared(q.id)}
                                  className="h-7 px-2 text-[11px] font-black text-rose-600 border-rose-200 hover:bg-rose-50 gap-1 shrink-0"
                                  title="প্রশ্নপত্র থেকে মুছুন"
                                >
                                  <Trash2 className="w-3 h-3" /> মুছুন
                                </Button>
                              </div>
                            </div>

                        {isEditingThis ? (
                          <div className="space-y-2.5 pt-1">
                            {/* Math & Science Symbol Toolbar for THIS question only */}
                            <div className="p-2 rounded-lg bg-slate-100 border border-slate-200">
                              <div className="text-[10px] font-black text-slate-600 mb-1">গণিত ও বিজ্ঞানের চিহ্ন / সংকেত / সূত্র (ক্লিক করে বসান):</div>
                              <div className="flex flex-wrap gap-1">
                                {MATH_SCIENCE_SYMBOLS.map((sym, i) => (
                                  <button
                                    key={i}
                                    type="button"
                                    title={sym.title}
                                    onClick={() => insertSymbolAtCursor(editTextareaRef, editContent, setEditContent, sym.insert)}
                                    className="px-1.5 py-0.5 bg-white hover:bg-indigo-50 border border-slate-300 rounded text-[11px] font-bold text-slate-800"
                                  >
                                    {sym.label}
                                  </button>
                                ))}
                              </div>
                            </div>

                            <Textarea
                              ref={editTextareaRef}
                              rows={5}
                              value={editContent}
                              onChange={e => setEditContent(e.target.value)}
                              className="text-xs font-medium bg-white"
                            />

                            {q.type === 'mcq' && (
                              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                                {['ক', 'খ', 'গ', 'ঘ'].map((lbl, oi) => (
                                  <Input
                                    key={lbl}
                                    value={editOptions[oi] || ''}
                                    onChange={e => {
                                      const next = [...editOptions];
                                      next[oi] = e.target.value;
                                      setEditOptions(next);
                                    }}
                                    placeholder={`অপশন (${lbl})`}
                                    className="h-8 text-xs"
                                  />
                                ))}
                              </div>
                            )}

                            <div className="grid grid-cols-2 gap-2">
                              <Input value={editBoard} onChange={e => setEditBoard(e.target.value)} placeholder="বোর্ড/প্রতিষ্ঠান (ঐচ্ছিক)" className="h-8 text-xs" />
                              <Input value={editYear} onChange={e => setEditYear(e.target.value)} placeholder="সাল (ঐচ্ছিক)" className="h-8 text-xs" />
                            </div>

                            <div className="p-2.5 rounded-lg bg-indigo-50/50 border border-indigo-200">
                              <div className="text-[10px] font-black text-indigo-700 mb-1">লাইভ প্রিভিউ:</div>
                              <div className="text-xs leading-relaxed math-rendered" dangerouslySetInnerHTML={{ __html: formatMathToHtml(editContent) }} />
                            </div>

                            <div className="flex justify-end gap-2">
                              <Button type="button" variant="outline" size="sm" onClick={() => setEditingPreparedId(null)}>বাতিল</Button>
                              <Button type="button" size="sm" onClick={() => handleSavePreparedEdit(q)} className="bg-indigo-600 hover:bg-indigo-700 text-white font-black gap-1">
                                <Save className="w-3.5 h-3.5" /> সংশোধন সেভ করুন
                              </Button>
                            </div>
                          </div>
                        ) : (
                          <div className="text-slate-900 text-xs leading-relaxed">
                            {q.type === 'mcq'
                              ? renderMcqFormatted(q.content, q.options, q.imageUrl, { isPreviewTable: true })
                              : q.type === 'creative'
                                ? renderCreativeWithDiagram(q.content, selectedSubject, q.imageUrl)
                                : <div className="math-rendered" dangerouslySetInnerHTML={{ __html: formatContentWithBoardMarks(q.content, { isShortQuestion: true }) }} />}
                          </div>
                        )}
                      </div>
                    );
                  })}
                </div>
              ))}
              </div>
            ))}
          </div>

          <DialogFooter className="px-5 py-3 bg-slate-50 border-t border-slate-200 gap-2 shrink-0 flex-wrap">
            <Button type="button" variant="outline" size="sm" onClick={() => { setPreparedModalOpen(false); setSetupModalOpen(true); }}>
              ← সেটআপে ফিরে যান
            </Button>
            <Button type="button" size="sm" onClick={handleConfirmAndProceedToPrint} className="bg-indigo-600 hover:bg-indigo-700 text-white font-black px-5 gap-1.5 shadow-sm">
              <Printer className="w-4 h-4" /> প্রিন্ট ভিউ দেখুন ও প্রিন্ট করুন ↗
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      {/* Lecture Sheet Export Modal */}
      <Dialog open={lectureSheetModalOpen} onOpenChange={setLectureSheetModalOpen}>
        <DialogContent className="max-w-md font-kalpurush bg-white">
          <DialogHeader>
            <DialogTitle className="text-base font-black flex items-center gap-2 text-emerald-900">
              <BookOpen className="w-5 h-5 text-emerald-600" /> প্রশ্ন ব্যাংক থেকে লেকচার শিট তৈরি
            </DialogTitle>
          </DialogHeader>
          <div className="space-y-3 py-2 text-xs">
            <div className="p-2.5 rounded-lg bg-emerald-50 border border-emerald-200 text-emerald-950 font-bold space-y-1">
              <div>বিষয়: {selectedSubject} (শ্রেণি: {toBengaliNumber(selectedClass)})</div>
              <div>নির্বাচিত প্রশ্ন: {toBengaliNumber(selectedIds.size)}টি (বোর্ডের প্রশ্ন থাকলে শিটে বোর্ডের নাম যুক্ত থাকবে)</div>
            </div>

            <div className="space-y-1">
              <label className="font-bold text-slate-700">অধ্যায় / শিরোনাম (সিলেক্ট করা থাকবে)</label>
              <Select value={lectureSheetTopic} onValueChange={setLectureSheetTopic}>
                <SelectTrigger className="h-9 font-bold text-xs">
                  <SelectValue placeholder="অধ্যায় নির্বাচন করুন" />
                </SelectTrigger>
                <SelectContent>
                  {availableChapters.map(ch => (
                    <SelectItem key={ch} value={ch} className="text-xs font-bold">{ch}</SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>

            <label className="flex items-start gap-2.5 p-3 bg-indigo-50 border border-indigo-200 rounded-lg cursor-pointer select-none">
              <input
                type="checkbox"
                checked={lectureSheetIncludeRules}
                onChange={e => setLectureSheetIncludeRules(e.target.checked)}
                className="w-4 h-4 mt-0.5 accent-indigo-600 rounded cursor-pointer"
              />
              <span className="text-[11px] font-bold text-indigo-950 leading-relaxed">
                {getSubjectCategory(selectedSubject) === 'bangla_2nd'
                  ? 'বাংলা ২য় পাঠ্যবই ও প্রমিত ব্যাকরণের বিস্তারিত নিয়ম, ছক ও উদাহরণসহ পূর্ণাঙ্গ লেকচার শিট তৈরি করে নির্বাচিত প্রশ্ন যুক্ত করুন'
                  : 'এই অধ্যায়ের পাঠ্যবইভিত্তিক মূল নিয়ম, সূত্র ও আলোচনা AI দিয়ে তৈরি করে নির্বাচিত প্রশ্নগুলোর সাথে যুক্ত করুন'}
              </span>
            </label>
          </div>
          <DialogFooter className="gap-2 border-t pt-3">
            <Button variant="outline" size="sm" onClick={() => setLectureSheetModalOpen(false)}>বাতিল</Button>
            <Button size="sm" onClick={handleConfirmCreateLectureSheet} className="bg-emerald-600 hover:bg-emerald-700 text-white font-black px-5 gap-1.5 shadow-sm">
              <BookOpen className="w-4 h-4" /> লেকচার শিট এডিটরে খুলুন ↗
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      {/* Board Question PDF Upload & Auto-Classifier Modal */}
      <BoardPdfUploadDialog
        open={boardPdfModalOpen}
        onOpenChange={setBoardPdfModalOpen}
        initialClassId={selectedClass}
        initialSubject={selectedSubject}
        db={db}
        onSaved={({ classId, subject }) => {
          setSelectedClass(classId);
          setSelectedSubject(subject);
          setSelectedChapter('all');
          reloadQuestions();
        }}
      />

      {/* Dedicated Answer Sheet & Solution AI Modal */}
      <AnswerSheetAiDialog
        open={answerSheetModalOpen}
        onOpenChange={setAnswerSheetModalOpen}
        selectedClass={selectedClass}
        selectedSubject={selectedSubject}
        selectedChapter={selectedChapter}
        selectedQuestions={selectedQuestions}
        chapterFilteredQuestions={filteredQuestions}
        institutionName={institutionName || appName}
        db={db}
        userId={user?.uid}
      />

      {/* Add New Question Modal */}
      <Dialog open={addModalOpen} onOpenChange={setAddModalOpen}>
        <DialogContent className="max-w-lg font-kalpurush bg-white">
          <DialogHeader>
            <DialogTitle className="text-base font-black flex items-center gap-2 text-indigo-900">
              <Plus className="w-5 h-5 text-indigo-600" /> প্রশ্ন ব্যাংকে নতুন প্রশ্ন যুক্ত করুন
            </DialogTitle>
          </DialogHeader>

          <div className="space-y-3 py-2 text-xs">
            <div className="grid grid-cols-2 gap-2">
              <div className="space-y-1">
                <label className="font-bold text-slate-700">প্রশ্নের ধরণ</label>
                <Select value={newType} onValueChange={(v: any) => setNewType(v)}>
                  <SelectTrigger className="h-8 font-bold"><SelectValue /></SelectTrigger>
                  <SelectContent>
                    <SelectItem value="creative">সৃজনশীল প্রশ্ন</SelectItem>
                    <SelectItem value="mcq">বহুনির্বাচনী প্রশ্ন (MCQ)</SelectItem>
                    <SelectItem value="short">সংক্ষিপ্ত প্রশ্ন</SelectItem>
                  </SelectContent>
                </Select>
              </div>

              <div className="space-y-1">
                <label className="font-bold text-slate-700">শ্রেণি</label>
                <Select value={newClass} onValueChange={setNewClass}>
                  <SelectTrigger className="h-8 font-bold"><SelectValue /></SelectTrigger>
                  <SelectContent>
                    {CLASSES.map(c => <SelectItem key={c.id} value={c.id}>{c.label} শ্রেণি</SelectItem>)}
                  </SelectContent>
                </Select>
              </div>
            </div>

            <div className="grid grid-cols-2 gap-2">
              <div className="space-y-1">
                <label className="font-bold text-slate-700">বিষয়</label>
                <Input value={newSubject} onChange={e => setNewSubject(e.target.value)} placeholder="বিষয়..." className="h-8 font-bold" />
              </div>
              <div className="space-y-1">
                <label className="font-bold text-slate-700">অধ্যায়</label>
                <Input value={newChapter} onChange={e => setNewChapter(e.target.value)} placeholder="অধ্যায়..." className="h-8 font-bold" />
              </div>
            </div>

            <div className="space-y-1">
              <label className="font-bold text-slate-700">প্রশ্নের বিবরণ ও ক, খ, গ, ঘ বা অপশন</label>
              <Textarea
                value={newContent}
                onChange={e => setNewContent(e.target.value)}
                placeholder="উদ্দীপক এবং ক, খ, গ, ঘ লিখুন বা বহুনির্বাচনী প্রশ্ন ও ৪টি অপশন লিখুন..."
                className="min-h-[140px] font-bold leading-relaxed text-xs"
              />
            </div>
            <p className="text-[11px] text-slate-500 italic">
              * সংরক্ষিত হওয়ার সময় এই শ্রেণি, বিষয় ও অধ্যায়ের ক্রমিক নং স্বয়ংক্রিয়ভাবে পরবর্তী ক্রমিকে সেভ হবে।
            </p>
          </div>

          <DialogFooter className="gap-2">
            <Button variant="outline" size="sm" onClick={() => setAddModalOpen(false)}>বাতিল</Button>
            <Button size="sm" onClick={handleAddNewQuestion} className="bg-indigo-600 hover:bg-indigo-700 text-white font-black px-4">
              সংরক্ষণ করুন
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      <style dangerouslySetInnerHTML={{ __html: `
        .bank-table-cell .math-rendered { max-width: 100%; overflow-x: auto; overflow-y: hidden; overflow-wrap: anywhere; word-break: break-word; }
        .math-rendered .katex { font-size: 1.05em; line-height: 1.2; text-indent: 0; }
        .math-rendered .katex-display { margin: 0.5em 0; overflow-x: auto; overflow-y: hidden; }
        .math-rendered .math-frac { display: inline-flex; flex-direction: column; vertical-align: middle; text-align: center; font-size: 0.88em; margin: 0 2px; }
        .math-rendered .math-num { border-bottom: 1px solid currentColor; padding: 0 2px; }
        .math-rendered .math-den { padding: 0 2px; }
        .math-rendered sub { font-size: 0.75em; vertical-align: sub; line-height: 0; }
        .math-rendered sup { font-size: 0.75em; vertical-align: super; line-height: 0; }
      ` }} />
    </div>
  );
}
