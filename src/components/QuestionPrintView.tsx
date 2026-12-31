"use client";

import React, { useState, useEffect, useMemo, useRef, useCallback } from 'react';
import Link from 'next/link';
import { formatQuestionToBoardStandardHtml, stripAnswers, stripQuestionAnswersComplete, parseGeneratedQuestions, QuestionIntegrityOffsets, convertMarkdownTablesToHtml } from '@/lib/question-formatter';
import { pullUpContentFromNextPage, trimEmptyTrailingNodes, trimEmptyLeadingNodes, isNodeVisuallyEmpty } from '@/lib/editor-reflow';
import { repairCorruptedLatex } from '@/lib/math-formatter';
import { generatePdfDataUriFromElements } from '@/lib/dom-to-pdf';
import { useFirestore, useUser } from '@/firebase';
import { collection, addDoc, serverTimestamp } from 'firebase/firestore';
import { addQuestionsToBank } from '@/lib/question-bank-storage';
import { ChapterStatsOverview } from '@/components/ChapterStatsOverview';
import { emitChapterStatsUpdated } from '@/hooks/useChapterStats';
import { incrementChapterStat, invalidateQuestionBankStatsCache, logAiGeneration, splitChapterList } from '@/lib/chapter-stats';
import { getSubjectCategory } from '@/lib/subject-utils';
import { getBoardItemsForSubject } from '@/lib/board-question-items';
import { Checkbox } from '@/components/ui/checkbox';
import 'katex/dist/katex.min.css';
import katex from 'katex';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Slider } from '@/components/ui/slider';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import { 
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
  DialogFooter,
} from "@/components/ui/dialog";
import { 
  Printer, 
  FileText,
  Save, 
  ArrowLeft, 
  Loader2, 
  Eye, 
  Trash2, 
  PlusCircle, 
  Sparkles,
  PanelLeftClose,
  PanelLeftOpen,
  ZoomIn,
  ZoomOut,
  Ruler,
  Columns2,
  Columns3,
  RectangleVertical,
  RectangleHorizontal,
  Square,
  Type,
  Palette,
  Edit3,
  BrainCircuit,
  Plus,
  Minus,
  LayoutTemplate,
  Library,
  X,
  SlidersHorizontal,
  Image as ImageIcon,
  Camera
} from 'lucide-react';
import { useToast } from '@/hooks/use-toast';
import { cn } from '@/lib/utils';
import { WordToolbar } from '@/components/WordToolbar';
import { FloatingSelectionToolbar } from '@/components/FloatingSelectionToolbar';
import { CLASSES, getSubjectsForClass, getChaptersForSubject } from '@/lib/constants';
import { generatePracticeQuestions } from '@/ai/flows/generate-practice-questions';

function toBengaliNumber(n: number | string | undefined | null): string {
  if (n === undefined || n === null || n === '') return '';
  const bengaliDigits = ['০', '১', '২', '৩', '৪', '৫', '৬', '৭', '৮', '৯'];
  return n.toString().replace(/\d/g, (digit) => bengaliDigits[parseInt(digit)]);
}

function getClassLabel(cid?: string | number): string {
  if (!cid) return '';
  const s = String(cid).trim();
  const found = CLASSES.find(c => c.id === s || c.label === s || c.value === s || s.includes(c.label));
  return found ? found.label : s;
}

function stripDirtyHtml(html: string): string {
  if (typeof window === 'undefined') return html;
  if (!html) return '';

  // 1. Repair any corrupted artifacts, leaked tags, or broken p style tags
  let cleaned = html
    .replace(/<\/p\s*>\s*<\s*p\s*style\s*=[^>]*0px0px4px[^>]*>/gi, '<br/>')
    .replace(/<\/p\s*>\s*<\s*p\s*style\s*=[^>]*margin[^>]*>/gi, '<br/>')
    .replace(/<\s*p\s*style\s*=[^>]*0px0px4px[^>]*>/gi, '')
    .replace(/<=""\s*span="">/gi, '')
    .replace(/<\/span">/gi, '')
    .replace(/<span\s+a<=""\s*span="">/gi, '')
    .replace(/data-index-in-node="[^"]*"/gi, '')
    .replace(/&lt;(\/?(?:p|span|div|b|strong|em|h[1-6]))&gt;/gi, '<$1>')
    .replace(/ba\\right\)\^n/g, '(ab)^n');

  if (!/<[a-z][\s\S]*>/i.test(cleaned)) return cleaned;

  // 2. Parse cleanly into DOM without destructive tag regex
  const tmp = document.createElement('div');
  tmp.innerHTML = cleaned;

  // 3. Use standard DOM API to clean up elements
  tmp.querySelectorAll('*').forEach((el) => {
    // Keep KaTeX, tables, and math structures intact
    if (
      el.classList.contains('katex') ||
      el.closest('.katex') ||
      el.classList.contains('math-frac') ||
      el.closest('.math-frac') ||
      el.tagName === 'TABLE' ||
      el.tagName === 'TR' ||
      el.tagName === 'TD' ||
      el.tagName === 'TH'
    ) {
      return;
    }

    // Clean any locked contenteditable="false" (except delete buttons) so every number/mark is editable like MS Word
    if (
      el.hasAttribute('contenteditable') &&
      !el.classList.contains('table-delete-btn') &&
      !el.classList.contains('callout-delete-btn')
    ) {
      el.removeAttribute('contenteditable');
    }

    // Remove default wrapper margins between questions so questions flow without forced gaps
    if (el.classList.contains('mcq-item') || el.classList.contains('cq-item') || el.classList.contains('short-item')) {
      (el as HTMLElement).style.marginTop = '0';
      (el as HTMLElement).style.marginBottom = '0';
      if ((el as HTMLElement).style.marginLeft) {
        (el as HTMLElement).style.marginLeft = '';
      }
    }

    // Safely remove any Gemini data attributes or event handlers
    Array.from(el.attributes).forEach((attr) => {
      if (attr.name.startsWith('data-') || attr.name.startsWith('on')) {
        el.removeAttribute(attr.name);
      }
    });

    // Clean Gemini junk styles (margin-top: 0px !important, line-height: 1.15 !important)
    if (el.hasAttribute('style')) {
      const s = el.getAttribute('style') || '';
      if (s.includes('line-height: 1.15') || s.includes('margin-top: 0px') || s.includes('margin-left: 0px')) {
        const cleanedStyle = s
          .replace(/margin-(top|left|right|bottom):\s*0px\s*!important;?/gi, '')
          .replace(/line-height:\s*1\.15\s*!important;?/gi, '')
          .trim();
        if (cleanedStyle) {
          el.setAttribute('style', cleanedStyle);
        } else {
          el.removeAttribute('style');
        }
      }
    }
  });

  tmp.querySelectorAll('meta, script, .cq-mark, .short-mark').forEach((el) => el.remove());

  // 4. Convert inline <br> within paragraphs into independent <p> blocks (Word-like paragraph separation)
  tmp.querySelectorAll('p, div').forEach((block) => {
    if (block.closest('table') || block.closest('.katex') || block.closest('.math-frac')) return;
    if (block.querySelector('br')) {
      const parts = block.innerHTML.split(/<br\s*\/?>/i);
      if (parts.length > 1) {
        const frag = document.createDocumentFragment();
        parts.forEach((part) => {
          const trimmed = part.trim();
          if (trimmed !== '') {
            const newP = document.createElement('p');
            newP.style.margin = '0';
            newP.innerHTML = part;
            frag.appendChild(newP);
          }
        });
        if (frag.childNodes.length > 0) {
          block.parentNode?.replaceChild(frag, block);
        }
      }
    }
  });

  // 5. Convert <li> inside lists to clean <p> without artificial margins
  tmp.querySelectorAll('ul, ol').forEach((list) => {
    if (list.closest('table')) return;
    const frag = document.createDocumentFragment();
    list.querySelectorAll('li').forEach((li) => {
      const p = document.createElement('p');
      p.style.margin = '0';
      p.innerHTML = li.innerHTML;
      frag.appendChild(p);
    });
    if (frag.childNodes.length > 0) {
      list.parentNode?.replaceChild(frag, list);
    }
  });

  // 6. Convert blockquotes to clean <p> without artificial margins
  tmp.querySelectorAll('blockquote').forEach((bq) => {
    const frag = document.createDocumentFragment();
    Array.from(bq.childNodes).forEach((child) => {
      if (child.nodeType === Node.ELEMENT_NODE) {
        frag.appendChild(child);
      } else if (child.textContent?.trim()) {
        const p = document.createElement('p');
        p.style.margin = '0';
        p.textContent = child.textContent;
        frag.appendChild(p);
      }
    });
    if (frag.childNodes.length > 0) {
      bq.parentNode?.replaceChild(frag, bq);
    }
  });

  // 7. Strip unwanted artificial leading tabs/whitespace from AI - do NOT inject margin-left!
  tmp.querySelectorAll('p, div').forEach((block) => {
    if (block.closest('table') || block.closest('.katex') || block.closest('.math-frac')) return;
    // Clean any leading tabs or excessive whitespace without creating artificial indents
    block.innerHTML = block.innerHTML.replace(/^([\t]|&emsp;|&ensp;|\u2003)+/i, '');
    // If the block was given an artificial margin-left (e.g. 0.35in, 0.25in), clear it
    if ((block as HTMLElement).style && (block as HTMLElement).style.marginLeft) {
      (block as HTMLElement).style.marginLeft = '';
    }
  });

  return tmp.innerHTML;
}

// যে-কোনো প্যারাগ্রাফ বা ব্লককে সব ধরণের স্পেস, মার্জিন ও প্যাডিং মুছে ০ মার্জিনে রিসেট করার পাওয়ারফুল হেল্পার
function resetBlockToZero(block: HTMLElement, contentArea?: HTMLElement | null): HTMLElement {
  let target = block;

  // ১. যদি ব্লকটি <li> হয়, সেটিকে মুক্ত ও স্বাধীন <p> ট্যাগে রূপান্তর করুন
  if (target.tagName === 'LI') {
    const parentList = target.closest('ul, ol');
    const p = document.createElement('p');
    p.style.margin = '0';
    p.innerHTML = target.innerHTML;
    if (parentList) {
      if (contentArea && parentList.parentElement === contentArea && parentList.children.length === 1) {
        contentArea.replaceChild(p, parentList);
      } else {
        parentList.parentNode?.insertBefore(p, parentList);
        target.remove();
      }
    } else {
      target.parentNode?.replaceChild(p, target);
    }
    target = p;
  }

  // ২. ইনলাইন সব মার্জিন ও প্যাডিং ০ করুন
  target.style.marginLeft = '';
  target.style.paddingLeft = '';
  target.style.textIndent = '';
  target.style.marginInlineStart = '';
  target.style.paddingInlineStart = '';

  // ৩. প্যারেন্ট কোনো র‍্যাপার থাকলে (যেমন blockquote বা div) তারও মার্জিন ০ করুন
  let pNode = target.parentElement;
  while (pNode && pNode !== contentArea && pNode.tagName !== 'BODY') {
    pNode.style.marginLeft = '';
    pNode.style.paddingLeft = '';
    pNode.style.textIndent = '';
    pNode.style.marginInlineStart = '';
    pNode.style.paddingInlineStart = '';
    pNode = pNode.parentElement;
  }

  // ৩.৫. blockquote বা nested div থেকে unwrap করুন
  if (target.tagName === 'BLOCKQUOTE' || (target.tagName === 'DIV' && target.className.includes('indent'))) {
    const p = document.createElement('p');
    p.style.margin = '0';
    p.innerHTML = target.innerHTML;
    target.parentNode?.replaceChild(p, target);
    target = p;
  }

  // ৪. সব ধরণের ইউনিকোড স্পেস, &nbsp;, &emsp;, ট্যাব, ফাঁকা স্প্যান মুছে ফেলুন
  const spaceRegex = /^([\s\t\r\n]|&nbsp;|&emsp;|&ensp;|&#160;|&#8195;|&#8194;|\u00A0|\u2000|\u2001|\u2002|\u2003|\u2004|\u2005|\u2006|\u2007|\u2008|\u2009|\u200A|\u3000)+/gi;
  target.innerHTML = target.innerHTML
    .replace(spaceRegex, '')
    .replace(/^<span[^>]*>([\s\t]|&nbsp;|&emsp;|\u00A0)*<\/span>/gi, '')
    .replace(spaceRegex, '');

  // ৪.৫. style attribute-এ margin-left থাকলে সরাসরি সরান (inline style string)
  const styleAttr = target.getAttribute('style') || '';
  if (styleAttr) {
    const cleaned = styleAttr
      .replace(/margin-left\s*:[^;]+;?/gi, '')
      .replace(/padding-left\s*:[^;]+;?/gi, '')
      .replace(/text-indent\s*:[^;]+;?/gi, '')
      .replace(/margin-inline-start\s*:[^;]+;?/gi, '')
      .replace(/padding-inline-start\s*:[^;]+;?/gi, '')
      .trim();
    if (cleaned) {
      target.setAttribute('style', cleaned);
    } else {
      target.removeAttribute('style');
    }
  }

  // ৫. চাইল্ড নোডগুলোতেও মার্জিন সাফ করুন
  target.querySelectorAll('*').forEach((child) => {
    const cel = child as HTMLElement;
    if (cel.style) {
      if (cel.style.marginLeft) cel.style.marginLeft = '';
      if (cel.style.paddingLeft) cel.style.paddingLeft = '';
      if (cel.style.textIndent) cel.style.textIndent = '';
      if (cel.style.marginInlineStart) cel.style.marginInlineStart = '';
      if (cel.style.paddingInlineStart) cel.style.paddingInlineStart = '';
    }
    // Also clean style attribute string for any child
    const cs = cel.getAttribute('style') || '';
    if (cs && (cs.includes('margin-left') || cs.includes('padding-left') || cs.includes('text-indent'))) {
      const cc = cs.replace(/margin-left\s*:[^;]+;?/gi, '').replace(/padding-left\s*:[^;]+;?/gi, '').replace(/text-indent\s*:[^;]+;?/gi, '').trim();
      if (cc) cel.setAttribute('style', cc); else cel.removeAttribute('style');
    }
  });

  return target;
}

function repairLatex(math: string): string {
  if (!math) return '';
  return math.replace(/\\left\(([\s\S]*?)(?:\\right)?\)/g, (match, inner) => {
    if (inner.includes('\\right')) return match;
    return `\\left(${inner}\\right)`;
  });
}

function formatMath(text: string): string {
  if (!text) return '';
  text = convertMarkdownTablesToHtml(repairCorruptedLatex(stripDirtyHtml(text)));

  // Clean markdown headers like # or ## or ### into bold title (even if inside <p>)
  text = text.replace(/(?:^|<p[^>]*>)\s*#{1,6}\s*(.*?)(?:<\/p>|$)/gim, '<p style="font-weight: bold; font-size: 1.1em; margin: 6px 0 3px 0;">$1</p>');
  text = text.replace(/^#{1,6}\s*(.+)$/gm, '<p style="font-weight: bold; font-size: 1.1em; margin: 6px 0 3px 0;">$1</p>');

  // Convert markdown bold **text** to <strong>text</strong>
  text = text.replace(/\*\*([^*]+?)\*\*/g, '<strong>$1</strong>');
  text = text.replace(/(^|[^\*])\*([^\*]+?)\*([^\*]|$)/g, '$1<strong>$2</strong>$3');

  // Convert bullet points starting with * or - into clean •
  text = text.replace(/(?:^|<p[^>]*>)\s*[\*\-]\s+/gim, '<p style="margin: 0 0 4px 0;">• ');

  // Convert markdown blockquotes > text
  text = text.replace(/^>\s*(.+)$/gm, '<p style="margin: 0 0 4px 0; padding-left: 0.25in; border-left: 2px solid #cbd5e1;">$1</p>');

  // Repair unbalanced LaTeX (e.g. \left( without matching \right)
  text = repairLatex(text);

  // Decode common HTML entities that might interfere with LaTeX math (<, >, &)
  text = text.replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&amp;/g, '&');

  // 1. Convert $$ ... $$ (display math) with output: 'html' (prevents unstyled MathML stacking)
  text = text.replace(/\$\$([\s\S]+?)\$\$/g, (_, math) => {
    try {
      return katex.renderToString(math.trim(), { throwOnError: false, displayMode: true, output: 'html', errorColor: '#1e293b' });
    } catch {
      return `$$${math}$$`;
    }
  });

  // 2. Convert $ ... $ (inline math) with output: 'html'
  text = text.replace(/\$([^$\n]+?)\$/g, (_, math) => {
    try {
      return katex.renderToString(math.trim(), { throwOnError: false, displayMode: false, output: 'html', errorColor: '#1e293b' });
    } catch {
      return `$${math}$`;
    }
  });

  // 3. Convert \[ ... \] and \( ... \)
  text = text.replace(/\\\[([\s\S]+?)\\\]/g, (_, math) => {
    try {
      return katex.renderToString(math.trim(), { throwOnError: false, displayMode: true, output: 'html', errorColor: '#1e293b' });
    } catch {
      return math;
    }
  });
  text = text.replace(/\\\(([\s\S]+?)\\\)/g, (_, math) => {
    try {
      return katex.renderToString(math.trim(), { throwOnError: false, displayMode: false, output: 'html', errorColor: '#1e293b' });
    } catch {
      return math;
    }
  });

  // 4. Convert \left( ... \right) with exponents and operators without $
  const leftRightRegex = /\\left\([\s\S]*?\\right\)(?:\^\{[^}]+\}|\^[\w\d-]+)?(?:\s*(?:\\times|\\cdot|\+|-|\/|\*|=)\s*(?:\\left\([\s\S]*?\\right\)(?:\^\{[^}]+\}|\^[\w\d-]+)?|[0-9a-zA-Z\\]+))*(?:\s*=\s*[0-9a-zA-Z]+)?/g;
  text = text.replace(leftRightRegex, (math) => {
    try {
      return katex.renderToString(math.trim(), { throwOnError: false, displayMode: false, output: 'html', errorColor: '#1e293b' });
    } catch {
      return math;
    }
  });

  // 5. Letter with complex exponent, e.g. A^{\frac{1}{pq}} \times B^{\frac{1}{qr}} \times C^{\frac{1}{rp}} = 1
  const letterFracExpRegex = /[A-Za-z]\^\{[^{}]*(?:\\frac\{[^{}]+\}\{[^{}]+\}[^{}]*)*\}(?:\s*(?:\\times|\\cdot|\+|-|\*|=)\s*[A-Za-z]\^\{[^{}]*(?:\\frac\{[^{}]+\}\{[^{}]+\}[^{}]*)*\})*(?:\s*=\s*[0-9a-zA-Z]+)?/g;
  text = text.replace(letterFracExpRegex, (math) => {
    try {
      return katex.renderToString(math.trim(), { throwOnError: false, displayMode: false, output: 'html', errorColor: '#1e293b' });
    } catch {
      return math;
    }
  });

  // 6. Standalone or chained \sqrt expressions, e.g. \sqrt[3]{7^2} \cdot \sqrt[3]{7}
  const sqrtChainedRegex = /\\sqrt(?:\[[^\]]+\])?\{[^}]+\}(?:\s*(?:\\cdot|\\times|\+|-|\/|\*|=)\s*\\sqrt(?:\[[^\]]+\])?\{[^}]+\})*/g;
  text = text.replace(sqrtChainedRegex, (math) => {
    try {
      return katex.renderToString(math.trim(), { throwOnError: false, displayMode: false, output: 'html', errorColor: '#1e293b' });
    } catch {
      return math;
    }
  });

  // 7. Convert standalone \frac{...}{...}
  text = text.replace(/\\frac\{((?:[^{}]|\{[^{}]*\})*)\}\s*\{((?:[^{}]|\{[^{}]*\})*)\}/g, (match, num, den) => {
    try {
      return katex.renderToString(`\\frac{${num}}{${den}}`, { throwOnError: false, displayMode: false, output: 'html', errorColor: '#1e293b' });
    } catch {
      return `<span class="math-frac"><span class="math-num">${num}</span><span class="math-den">${den}</span></span>`;
    }
  });

  // 8. Standalone \log expressions: \log_a M, \log_a(M \times N), etc.
  const logRegex = /\\log(?:_[a-zA-Z0-9]+|_\{[^}]+\})?(?:\s*(?:\([^)]+\)|[a-zA-Z0-9]+))?(?:\s*(?:=|\+|-|\*|\/|\\times|\\cdot)\s*\\log(?:_[a-zA-Z0-9]+|_\{[^}]+\})?(?:\s*(?:\([^)]+\)|[a-zA-Z0-9]+))?)*/g;
  text = text.replace(logRegex, (match) => {
    if (!match.includes('\\log')) return match;
    try {
      return katex.renderToString(match.trim(), { throwOnError: false, displayMode: false, output: 'html', errorColor: '#1e293b' });
    } catch {
      return match;
    }
  });

  // 9. Format Science Symbols (Physics, Chemistry, Geometry, Mathematics, Logic)
  text = text
    .replace(/\\vec\{([a-zA-Z])\}/g, '$1⃗')
    .replace(/\\angle/g, '∠')
    .replace(/\\triangle/g, '△')
    .replace(/\\perp/g, '⊥')
    .replace(/\\parallel/g, '∥')
    .replace(/\\cong/g, '≅')
    .replace(/\\sim(?![a-zA-Z])/g, '~')
    .replace(/\\circ/g, '°')
    .replace(/\\rightarrow|\\to|\\longrightarrow/g, ' → ')
    .replace(/\\rightleftharpoons/g, ' ⇌ ')
    .replace(/\\uparrow/g, ' ↑ ')
    .replace(/\\downarrow/g, ' ↓ ')
    .replace(/\\Delta/g, 'Δ')
    .replace(/\\Omega/g, 'Ω')
    .replace(/\\mu/g, 'µ')
    .replace(/\\lambda/g, 'λ')
    .replace(/\\theta/g, 'θ')
    .replace(/\\pi/g, 'π')
    .replace(/\\rho/g, 'ρ')
    .replace(/\\omega/g, 'ω')
    .replace(/\\tau/g, 'τ')
    .replace(/\\alpha/g, 'α')
    .replace(/\\beta/g, 'β')
    .replace(/\\gamma/g, 'γ')
    .replace(/\\times/g, ' × ')
    .replace(/\\cdot/g, ' · ')
    .replace(/\\div/g, ' ÷ ')
    .replace(/\\pm/g, ' ± ')
    .replace(/\\mp/g, ' ∓ ')
    .replace(/\\neq/g, ' ≠ ')
    .replace(/\\ne(?![a-zA-Z])/g, ' ≠ ')
    .replace(/\\ge(?![a-zA-Z])/g, ' ≥ ')
    .replace(/\\le(?![a-zA-Z])/g, ' ≤ ')
    .replace(/\\approx/g, ' ≈ ')
    .replace(/\\equiv/g, ' ≡ ')
    .replace(/\\propto/g, ' ∝ ')
    .replace(/\\infty/g, ' ∞ ')
    .replace(/\\therefore/g, ' ∴ ')
    .replace(/\\because/g, ' ∵ ')
    .replace(/\\in(?![a-zA-Z])/g, ' ∈ ')
    .replace(/\\notin/g, ' ∉ ')
    .replace(/\\subset/g, ' ⊂ ')
    .replace(/\\subseteq/g, ' ⊆ ')
    .replace(/\\cup/g, ' ∪ ')
    .replace(/\\cap/g, ' ∩ ')
    .replace(/\\emptyset/g, ' ∅ ')
    .replace(/\\mathbb\{N\}/g, 'ℕ')
    .replace(/\\mathbb\{R\}/g, 'ℝ')
    .replace(/\\mathbb\{Z\}/g, 'ℤ')
    .replace(/\\mathbb\{Q\}/g, 'ℚ')
    .replace(/\\mathbb\{C\}/g, 'ℂ');

  // Strip any remaining unwanted stray * and # characters (ensuring no * or # remains in text)
  text = text.replace(/[*#]/g, '');

  return text;
}

async function processWatermarkImage(file: File): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = (e) => {
      const img = new Image();
      img.onload = () => {
        const canvas = document.createElement('canvas');
        const maxSide = 800;
        let width = img.width;
        let height = img.height;
        if (width > height) { if (width > maxSide) { height *= maxSide / width; width = maxSide; } }
        else { if (height > maxSide) { width *= maxSide / height; height = maxSide; } }
        canvas.width = width;
        canvas.height = height;
        const ctx = canvas.getContext('2d');
        ctx?.drawImage(img, 0, 0, width, height);
        resolve(canvas.toDataURL('image/jpeg', 0.6));
      };
      img.onerror = reject;
      img.src = e.target?.result as string;
    };
    reader.onerror = reject;
    reader.readAsDataURL(file);
  });
}

const fileToBase64 = (file: File): Promise<string> => {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.readAsDataURL(file);
    reader.onload = () => resolve(reader.result as string);
    reader.onerror = error => reject(error);
  });
};

function isCursorAtStart(el: HTMLElement): boolean {
  const sel = window.getSelection();
  if (!sel || sel.rangeCount === 0) return false;
  const range = sel.getRangeAt(0);
  if (!range.collapsed) return false;
  try {
    const preRange = document.createRange();
    preRange.selectNodeContents(el);
    preRange.setEnd(range.startContainer, range.startOffset);
    const frag = preRange.cloneContents();
    if (frag.querySelector('img, svg, table, hr')) return false;
    return (frag.textContent || '').replace(/[\s\u00A0\u200B\uFEFF]/g, '').length === 0;
  } catch {
    return false;
  }
}

function isCursorAtEnd(el: HTMLElement): boolean {
  const sel = window.getSelection();
  if (!sel || sel.rangeCount === 0) return false;
  const range = sel.getRangeAt(0);
  if (!range.collapsed) return false;
  try {
    const postRange = document.createRange();
    postRange.selectNodeContents(el);
    postRange.setStart(range.endContainer, range.endOffset);
    const frag = postRange.cloneContents();
    if (frag.querySelector('img, svg, table, hr')) return false;
    return (frag.textContent || '').replace(/[\s\u00A0\u200B\uFEFF]/g, '').length === 0;
  } catch {
    return false;
  }
}

function setCursor(el: HTMLElement, position: 'start' | 'end') {
  el.focus();
  const sel = window.getSelection();
  if (!sel) return;
  const range = document.createRange();
  range.selectNodeContents(el);
  range.collapse(position === 'start');
  sel.removeAllRanges();
  sel.addRange(range);
}

function getEffectiveZoomScale(el: HTMLElement): number {
  let zoom = 1;
  let cur: HTMLElement | null = el;
  while (cur) {
    const zStr = cur.style?.zoom || (typeof window !== 'undefined' ? (window.getComputedStyle(cur) as any).zoom : '');
    if (zStr && zStr !== 'normal') {
      const parsed = String(zStr).endsWith('%') ? parseFloat(String(zStr)) / 100 : parseFloat(String(zStr));
      if (parsed > 0 && !isNaN(parsed)) zoom *= parsed;
    }
    cur = cur.parentElement;
  }
  return zoom > 0 ? zoom : 1;
}

// Accurately measure the bottom of content inside a container (zoom-normalized)
function getContentBottom(el: HTMLElement): number {
  if (el.childNodes.length === 0) return 0;
  const zoom = getEffectiveZoomScale(el);
  const elRect = el.getBoundingClientRect();
  let maxBottom = 0;
  for (let i = 0; i < el.children.length; i++) {
    const child = el.children[i] as HTMLElement;
    const childRect = child.getBoundingClientRect();
    const bottom = (childRect.bottom - elRect.top) / zoom;
    if (bottom > maxBottom) maxBottom = bottom;
  }
  if (el.children.length === 0) {
    try {
      const range = document.createRange();
      range.selectNodeContents(el);
      const rect = range.getBoundingClientRect();
      const rangeBottom = (rect.bottom - elRect.top) / zoom;
      if (rangeBottom > maxBottom) maxBottom = rangeBottom;
    } catch {}
  }
  return maxBottom;
}

function getContentRight(el: HTMLElement): number {
  if (el.childNodes.length === 0) return 0;
  const zoom = getEffectiveZoomScale(el);
  const elRect = el.getBoundingClientRect();
  let maxRight = 0;
  for (let i = 0; i < el.children.length; i++) {
    const child = el.children[i] as HTMLElement;
    const childRect = child.getBoundingClientRect();
    const right = (childRect.right - elRect.left) / zoom;
    if (right > maxRight) maxRight = right;
  }
  return maxRight;
}

function isEmptyEditableNode(node: Node | null): boolean {
  return isNodeVisuallyEmpty(node);
}

function trimTrailingEmptyNodes(container: HTMLElement) {
  trimEmptyTrailingNodes(container);
}

function trimLeadingEmptyNodes(container: HTMLElement) {
  trimEmptyLeadingNodes(container);
}

function isCursorAtPageTop(el: HTMLElement, range: Range): boolean {
  if (isCursorAtStart(el)) return true;
  try {
    const preRange = document.createRange();
    preRange.selectNodeContents(el);
    preRange.setEnd(range.startContainer, range.startOffset);
    const frag = preRange.cloneContents();
    if (frag.querySelector('img, table, svg')) return false;
    const rawText = (frag.textContent || '').replace(/[\s\u00A0]/g, '');
    if (rawText.length === 0) return true;
    const firstQNum = el.querySelector('strong.q-num, strong[contenteditable="false"]');
    if (firstQNum) {
      const qNumText = (firstQNum.textContent || '').replace(/[\s\u00A0]/g, '');
      if (qNumText && rawText === qNumText) return true;
    }
  } catch {}
  return false;
}



interface WordRulerProps {
  paperWidthInches: number;
  marginLeft: number;
  marginRight: number;
  zoomLevel: number;
  onMarginChange: (left: number, right: number) => void;
  tabStops?: number[];
  onTabStopsChange?: (stops: number[]) => void;
  activeLineIndent?: number; // কারসর থাকা লাইনের ইন্ডেন্ট (ইঞ্চি)
  activeRulerPos?: number; // ডকুমেন্টে কারসর লাইনের এক্সাক্ট রুলার অবস্থান (ইঞ্চি)
  onLineIndentChange?: (newIndentInches: number) => void;
}

function WordRuler({
  paperWidthInches,
  marginLeft,
  marginRight,
  zoomLevel,
  onMarginChange,
  tabStops = [],
  onTabStopsChange = () => {},
  activeLineIndent = 0,
  activeRulerPos,
  onLineIndentChange = () => {},
}: WordRulerProps) {
  const rulerRef = useRef<HTMLDivElement>(null);
  const [dragging, setDragging] = useState<'left' | 'right' | 'lineIndent' | number | null>(null);
  const [guideX, setGuideX] = useState<number | null>(null);
  const [activeTooltip, setActiveTooltip] = useState<string | null>(null);

  const totalInches = Math.floor(paperWidthInches);
  const effectiveRulerPos = (typeof activeRulerPos === 'number' && activeRulerPos > 0)
    ? activeRulerPos
    : (marginLeft + activeLineIndent);

  // Click on ruler to add a new Tab Stop 'L' point & move current line to that point
  const handleRulerClick = (e: React.MouseEvent<HTMLDivElement>) => {
    if (!rulerRef.current) return;
    const rect = rulerRef.current.getBoundingClientRect();
    const zoom = (zoomLevel || 100) / 100;
    const clickPx = (e.clientX - rect.left) / zoom;
    const clickInches = Math.round((clickPx / 96) * 16) / 16;

    if (clickInches >= marginLeft && clickInches <= paperWidthInches - marginRight - 0.1) {
      const exists = tabStops.some(p => Math.abs(p - clickInches) < 0.1);
      if (!exists) {
        const next = [...tabStops, clickInches].sort((a, b) => a - b);
        onTabStopsChange(next);
      }
      // কারসর থাকা লাইনের ইন্ডেন্ট এই পয়েন্টে সেট করুন
      const lineRelIndent = Math.max(0, clickInches - marginLeft);
      onLineIndentChange(lineRelIndent);
    }
  };

  const handleMouseDownMargin = (type: 'left' | 'right', e: React.MouseEvent) => {
    e.stopPropagation();
    e.preventDefault();
    setDragging(type);

    const startX = e.clientX;
    const startLeft = marginLeft;
    const startRight = marginRight;

    const onMove = (moveEvt: MouseEvent) => {
      const zoom = (zoomLevel || 100) / 100;
      const deltaX = (moveEvt.clientX - startX) / zoom;
      const deltaInches = deltaX / 96;

      if (type === 'left') {
        const rawNewLeft = Math.round((startLeft + deltaInches) * 16) / 16;
        const newLeft = Math.max(0.125, Math.min(paperWidthInches - marginRight - 1.0, rawNewLeft));
        onMarginChange(newLeft, marginRight);
        setActiveTooltip(`বাম মার্জিন: ${newLeft.toFixed(2)}"`);
      } else {
        const rawNewRight = Math.round((startRight - deltaInches) * 16) / 16;
        const newRight = Math.max(0.125, Math.min(paperWidthInches - marginLeft - 1.0, rawNewRight));
        onMarginChange(marginLeft, newRight);
        setActiveTooltip(`ডান মার্জিন: ${newRight.toFixed(2)}"`);
      }
      setGuideX(moveEvt.clientX);
    };

    const onUp = () => {
      setDragging(null);
      setGuideX(null);
      setActiveTooltip(null);
      window.removeEventListener('mousemove', onMove);
      window.removeEventListener('mouseup', onUp);
    };

    window.addEventListener('mousemove', onMove);
    window.addEventListener('mouseup', onUp);
  };

  // Dragging the Active Line's 'L' Marker (কারসর থাকা লাইন সামনে/পিছনে সরানো)
  const handleMouseDownLineIndent = (e: React.MouseEvent) => {
    e.stopPropagation();
    e.preventDefault();
    setDragging('lineIndent');

    const startX = e.clientX;
    const startRulerPos = effectiveRulerPos;
    const startIndent = activeLineIndent;

    const onMove = (moveEvt: MouseEvent) => {
      const zoom = (zoomLevel || 100) / 100;
      const deltaX = (moveEvt.clientX - startX) / zoom;
      const deltaInches = deltaX / 96;

      const rawNewIndent = Math.round((startIndent + deltaInches) * 16) / 16;
      const maxAllowed = paperWidthInches - marginLeft - marginRight - 0.5;
      const newIndent = Math.max(0, Math.min(maxAllowed, rawNewIndent));

      onLineIndentChange(newIndent);
      const displayPos = Math.max(marginLeft, Math.round((startRulerPos + (newIndent - startIndent)) * 16) / 16);
      setActiveTooltip(`কারসর লাইনের 'L' অবস্থান: ${displayPos.toFixed(2)}"`);
      setGuideX(moveEvt.clientX);
    };

    const onUp = () => {
      setDragging(null);
      setGuideX(null);
      setActiveTooltip(null);
      window.removeEventListener('mousemove', onMove);
      window.removeEventListener('mouseup', onUp);
    };

    window.addEventListener('mousemove', onMove);
    window.addEventListener('mouseup', onUp);
  };

  const handleMouseDownTab = (index: number, e: React.MouseEvent) => {
    e.stopPropagation();
    e.preventDefault();
    setDragging(index);

    const startX = e.clientX;
    const startPos = tabStops[index];

    const onMove = (moveEvt: MouseEvent) => {
      const zoom = (zoomLevel || 100) / 100;
      const deltaX = (moveEvt.clientX - startX) / zoom;
      const deltaInches = deltaX / 96;

      const newPos = Math.max(
        marginLeft,
        Math.min(paperWidthInches - marginRight, Math.round((startPos + deltaInches) * 16) / 16)
      );

      const next = [...tabStops];
      next[index] = newPos;
      onTabStopsChange(next);

      // কারসর যে লাইনে আছে সেই লাইনের মার্জিনও এই L পয়েন্টের সাথে সাথে সামনে-পিছনে সরবে!
      const lineIndent = Math.max(0, newPos - marginLeft);
      onLineIndentChange(lineIndent);

      setActiveTooltip(`এল (L) পয়েন্ট / লাইন পজিশন: ${newPos.toFixed(2)}"`);
      setGuideX(moveEvt.clientX);
    };

    const onUp = (upEvt: MouseEvent) => {
      setDragging(null);
      setGuideX(null);
      setActiveTooltip(null);
      window.removeEventListener('mousemove', onMove);
      window.removeEventListener('mouseup', onUp);

      // If dragged vertically outside the ruler by more than 30px, remove it!
      if (rulerRef.current) {
        const rect = rulerRef.current.getBoundingClientRect();
        if (upEvt.clientY > rect.bottom + 30 || upEvt.clientY < rect.top - 20) {
          onTabStopsChange(tabStops.filter((_, i) => i !== index));
        }
      }
    };

    window.addEventListener('mousemove', onMove);
    window.addEventListener('mouseup', onUp);
  };

  return (
    <>
      {/* Vertical Alignment Guide Line while dragging */}
      {guideX !== null && (
        <div
          className="pointer-events-none fixed top-0 bottom-0 z-50 border-r-2 border-dashed border-indigo-500 shadow-sm"
          style={{ left: guideX }}
        />
      )}

      <div
        ref={rulerRef}
        onClick={handleRulerClick}
        className="relative h-[26px] bg-[#2b3038] border-t border-b border-[#1c2025] select-none text-slate-200 font-sans text-[10px] overflow-visible rounded shadow-md cursor-crosshair"
        style={{ width: `${paperWidthInches}in` }}
        title="রুলারে ক্লিক করে নতুন পয়েন্ট (Tab Stop) যোগ করুন"
      >
        {/* 1. Left Margin Shaded Area (Darker Slate) */}
        <div
          className="absolute top-0 bottom-0 left-0 bg-[#1e2329] border-r border-[#3a414b]"
          style={{ width: `${marginLeft}in` }}
        />

        {/* 2. Printable Center Area (Slightly lighter slate like Image 1) */}
        <div
          className="absolute top-0 bottom-0 bg-[#3a414b]"
          style={{ left: `${marginLeft}in`, right: `${marginRight}in` }}
        />

        {/* 3. Right Margin Shaded Area (Darker Slate) */}
        <div
          className="absolute top-0 bottom-0 right-0 bg-[#1e2329] border-l border-[#3a414b]"
          style={{ width: `${marginRight}in` }}
        />

        {/* 4. Inch Marks & Subdivisions (Dots & Bars matching Image 1) */}
        <div className="absolute inset-0 pointer-events-none">
          {Array.from({ length: totalInches + 1 }).map((_, inch) => (
            <React.Fragment key={inch}>
              {/* Full inch major mark */}
              <div
                className="absolute top-0 w-[1.5px] bg-slate-300 h-2"
                style={{ left: `${inch}in` }}
              />
              {inch < totalInches && (
                <span
                  className="absolute bottom-1 font-semibold text-[9px] -translate-x-1/2 text-slate-200 tracking-tight"
                  style={{ left: `${inch + 1}in` }}
                >
                  {inch + 1}
                </span>
              )}
              {/* 1/2 inch dot */}
              {inch + 0.5 < paperWidthInches && (
                <div
                  className="absolute top-1.5 w-1 h-1 rounded-full bg-slate-300 -translate-x-1/2"
                  style={{ left: `${inch + 0.5}in` }}
                />
              )}
              {/* 1/4 and 3/4 inch small dots */}
              {inch + 0.25 < paperWidthInches && (
                <div
                  className="absolute top-1.5 w-0.5 h-0.5 rounded-full bg-slate-400 -translate-x-1/2"
                  style={{ left: `${inch + 0.25}in` }}
                />
              )}
              {inch + 0.75 < paperWidthInches && (
                <div
                  className="absolute top-1.5 w-0.5 h-0.5 rounded-full bg-slate-400 -translate-x-1/2"
                  style={{ left: `${inch + 0.75}in` }}
                />
              )}
              {/* 1/8 and 3/8 inch tiny tick */}
              {inch + 0.125 < paperWidthInches && (
                <div
                  className="absolute top-0 w-px h-1 bg-slate-500"
                  style={{ left: `${inch + 0.125}in` }}
                />
              )}
              {inch + 0.375 < paperWidthInches && (
                <div
                  className="absolute top-0 w-px h-1 bg-slate-500"
                  style={{ left: `${inch + 0.375}in` }}
                />
              )}
              {inch + 0.625 < paperWidthInches && (
                <div
                  className="absolute top-0 w-px h-1 bg-slate-500"
                  style={{ left: `${inch + 0.625}in` }}
                />
              )}
              {inch + 0.875 < paperWidthInches && (
                <div
                  className="absolute top-0 w-px h-1 bg-slate-500"
                  style={{ left: `${inch + 0.875}in` }}
                />
              )}
            </React.Fragment>
          ))}
        </div>

        {/* 5. User-placed 'L' Tab Stop Points (শুধুমাত্র ব্যবহারকারী রুলারে ক্লিক করে তৈরি করলে দেখা যাবে) */}
        {tabStops.map((pos, idx) => (
          <div
            key={idx}
            onMouseDown={(e) => handleMouseDownTab(idx, e)}
            onDoubleClick={(e) => {
              e.stopPropagation();
              onTabStopsChange(tabStops.filter((_, i) => i !== idx));
            }}
            className="absolute bottom-0 z-30 cursor-ew-resize group -ml-1 w-3.5 h-4 flex items-end justify-center"
            style={{ left: `${pos}in` }}
            title={`ট্যাব পয়েন্ট 'L': ${pos.toFixed(2)}" (টেনে কারসর লাইন সরান, ডাবল-ক্লিকে মুছুন)`}
          >
            {/* Iconic 'L' mark as seen in Word */}
            <div className="w-2.5 h-3 border-l-2 border-b-2 border-slate-100 drop-shadow hover:border-amber-400 transition-colors pointer-events-none" />
          </div>
        ))}

        {/* 6. Active Cursor Line 'L' Indent Marker (কারসর যে লাইনে আছে তার অবস্থান নির্দেশক 'L' মার্কার) */}
        <div
          onMouseDown={handleMouseDownLineIndent}
          className="absolute bottom-0 z-40 cursor-ew-resize group -ml-2 w-5 h-6 flex flex-col items-center justify-end select-none"
          style={{ left: `${effectiveRulerPos}in` }}
          title={`কারসর লাইনের 'L' অবস্থান: ${effectiveRulerPos.toFixed(2)}" (টেনে কারসর থাকা লাইনটি সামনে/পিছনে সরান)`}
        >
          {/* Top Downward pointer */}
          <div className="w-0 h-0 border-l-[4px] border-l-transparent border-r-[4px] border-r-transparent border-t-[5px] border-t-amber-300 drop-shadow group-hover:border-t-amber-400 mb-0.5" />
          {/* Iconic Yellow 'L' symbol representing Word Tab / Indent */}
          <div className="w-3.5 h-4 border-l-[3px] border-b-[3px] border-amber-300 drop-shadow-md group-hover:scale-125 group-hover:border-amber-400 transition-transform pointer-events-none" />
        </div>

        {/* 6.1 Page Margin Boundary Marker (পাতার মার্জিন পরিবর্তনকারী রেখা) */}
        {activeLineIndent > 0.05 && (
          <div
            onMouseDown={(e) => handleMouseDownMargin('left', e)}
            className="absolute top-0 bottom-0 z-30 cursor-ew-resize -ml-0.5 w-1 bg-indigo-400/60 hover:bg-indigo-400"
            style={{ left: `${marginLeft}in` }}
            title={`বাম মার্জিন সীমানা: ${marginLeft.toFixed(2)}" (টেনে পাতার মার্জিন পরিবর্তন করুন)`}
          />
        )}

        {/* 7. Right Margin Slider Marker (Classic Word Upward Triangle) */}
        <div
          onMouseDown={(e) => handleMouseDownMargin('right', e)}
          className="absolute bottom-0 z-40 cursor-ew-resize group -mr-2 w-4 flex flex-col items-center justify-end"
          style={{ right: `${marginRight}in` }}
          title={`ডান মার্জিন: ${marginRight.toFixed(2)} ইঞ্চি (টেনে পরিবর্তন করুন)`}
        >
          <div className="w-0 h-0 border-l-[5px] border-l-transparent border-r-[5px] border-r-transparent border-b-[8px] border-b-slate-200 drop-shadow" />
        </div>

        {/* Active Tooltip showing exact measurement while dragging */}
        {activeTooltip && (
          <div
            className="absolute top-7 z-50 bg-slate-900/95 text-white text-[10px] font-bold px-2 py-0.5 rounded shadow-lg whitespace-nowrap pointer-events-none border border-slate-700"
            style={{
              left:
                dragging === 'left'
                  ? `${marginLeft}in`
                  : dragging === 'right'
                  ? `calc(${paperWidthInches - marginRight}in - 40px)`
                  : dragging === 'lineIndent'
                  ? `${marginLeft + activeLineIndent}in`
                  : typeof dragging === 'number'
                  ? `${tabStops[dragging]}in`
                  : '50%',
            }}
          >
            {activeTooltip}
          </div>
        )}
      </div>
    </>
  );
}

// লাইন/অনুচ্ছেদ সরানোর হ্যান্ডেল কম্পোনেন্ট
function ParagraphMoveHandles({
  contentRef,
  onMoveParagraph,
}: {
  contentRef: React.RefObject<HTMLDivElement | null>;
  onMoveParagraph: (idx: number, direction: 'up' | 'down') => void;
}) {
  const [handles, setHandles] = useState<{ top: number; height: number; idx: number; total: number }[]>([]);

  useEffect(() => {
    const update = () => {
      const el = contentRef.current;
      if (!el) return;
      const elRect = el.getBoundingClientRect();
      const children = Array.from(el.children);
      const total = children.length;
      const newHandles = children.map((child, idx) => {
        const rect = (child as HTMLElement).getBoundingClientRect();
        return {
          top: rect.top - elRect.top,
          height: Math.max(rect.height, 18),
          idx,
          total,
        };
      });
      setHandles(newHandles);
    };
    update();
    const el = contentRef.current;
    if (!el) return;
    const obs = new MutationObserver(update);
    obs.observe(el, { childList: true, subtree: false, characterData: false });
    window.addEventListener('resize', update);
    return () => { obs.disconnect(); window.removeEventListener('resize', update); };
  }, [contentRef]);

  if (handles.length <= 1) return null;

  return (
    <div
      className="absolute top-0 bottom-0 pointer-events-none"
      style={{ left: '-26px', width: '24px' }}
    >
      {handles.map(({ top, height, idx, total }) => (
        <div
          key={idx}
          className="absolute flex flex-col items-center justify-center gap-px pointer-events-auto"
          style={{ top: `${top}px`, height: `${height}px`, width: '22px' }}
        >
          {idx > 0 && (
            <button
              type="button"
              onMouseDown={e => { e.preventDefault(); e.stopPropagation(); onMoveParagraph(idx, 'up'); }}
              className="w-5 h-3.5 bg-blue-100 hover:bg-blue-500 hover:text-white text-blue-600 border border-blue-300 rounded text-[8px] flex items-center justify-center transition-colors shadow-sm opacity-50 hover:opacity-100"
              title="উপরে নিন"
            >▲</button>
          )}
          {idx < total - 1 && (
            <button
              type="button"
              onMouseDown={e => { e.preventDefault(); e.stopPropagation(); onMoveParagraph(idx, 'down'); }}
              className="w-5 h-3.5 bg-blue-100 hover:bg-blue-500 hover:text-white text-blue-600 border border-blue-300 rounded text-[8px] flex items-center justify-center transition-colors shadow-sm opacity-50 hover:opacity-100"
              title="নিচে নিন"
            >▼</button>
          )}
        </div>
      ))}
    </div>
  );
}

interface EditableContentAreaProps {
  initialHtml: string;
  style: any;
  cols: number;
  hasRule: boolean;
  isActive: boolean;
  isEnglish?: boolean;
  questionStartOffsets?: QuestionIntegrityOffsets;
  pageIndex: number;
  totalPages: number;
  onFocus: () => void;
  onClick: () => void;
  onBlur: (val: string) => void;
  onAddNextPage: (initialContent?: string) => void;
  onRemoveEmptyPage: (pageIndex: number) => void;
  onFocusPage: (pageIndex: number, position: 'start' | 'end') => void;
  onSyncPageContent: (pageIndex: number, content: string) => void;
  onRenumberPages?: () => void;
}

function EditableContentArea({
  initialHtml,
  style,
  cols,
  hasRule,
  isActive,
  isEnglish = false,
  questionStartOffsets,
  pageIndex,
  totalPages,
  onFocus,
  onClick,
  onBlur,
  onAddNextPage,
  onRemoveEmptyPage,
  onFocusPage,
  onSyncPageContent,
  onRenumberPages,
}: EditableContentAreaProps) {
  const ref = useRef<HTMLDivElement>(null);
  const isLoadedRef = useRef(false);
  const isReflowingRef = useRef(false);
  const lastEnterTimeRef = useRef(0);
  const inputTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const offsetsRef = useRef<QuestionIntegrityOffsets | undefined>(questionStartOffsets);
  offsetsRef.current = questionStartOffsets;

  // Dynamic Word-like auto-reflow (overflow to next page & pull-up on underflow)
  const checkAndReflow = useCallback((allowUnderflow = false, forceSplit = false) => {
    if (isReflowingRef.current) return;
    const el = ref.current;
    if (!el) return;
    const maxH = el.clientHeight;
    if (!maxH || maxH <= 0) return;

    isReflowingRef.current = true;

    try {
      // If content is wrapped in a single generic container element, unwrap it so individual paragraphs/questions can flow
      if (el.childNodes.length === 1 && el.firstChild && el.firstChild.nodeType === Node.ELEMENT_NODE) {
        const wrapper = el.firstChild as HTMLElement;
        const isQuestionOrTable =
          wrapper.classList.contains('cq-item') ||
          wrapper.classList.contains('mcq-item') ||
          wrapper.classList.contains('short-item') ||
          wrapper.classList.contains('custom-table-container');
        if (!isQuestionOrTable && (wrapper.tagName === 'DIV' || wrapper.tagName === 'P' || wrapper.tagName === 'SECTION' || wrapper.tagName === 'ARTICLE')) {
          if (wrapper.childNodes.length > 1) {
            while (wrapper.firstChild) {
              el.insertBefore(wrapper.firstChild, wrapper);
            }
            el.removeChild(wrapper);
          }
        }
      }

      const isColumnMode = cols > 1;
      const isElOverflowing = () => {
        if (isColumnMode) {
          if (el.scrollWidth > el.clientWidth + 10) return true;
          if (el.scrollHeight > maxH + 4) return true;
          const maxR = getContentRight(el);
          if (maxR > el.clientWidth + 10) return true;
          return false;
        }
        const curBottom = getContentBottom(el);
        return (el.scrollHeight > maxH + 3 || curBottom > maxH + 3);
      };

      // 1. OVERFLOW: content exceeds available page clientHeight or column capacity
      if (isElOverflowing()) {
        const overflowNodes: Node[] = [];

        // Remove last child nodes until content fits inside page
        while (isElOverflowing() && el.childNodes.length > 1) {
          const last = el.lastChild;
          if (!last) break;
          el.removeChild(last);
          overflowNodes.unshift(last);
        }

        // If single large child remains and still overflows, extract its child nodes
        if (isElOverflowing() && el.firstChild && el.firstChild.nodeType === Node.ELEMENT_NODE) {
          const onlyChild = el.firstChild as HTMLElement;
          if (onlyChild.childNodes.length > 1) {
            const innerOverflow: Node[] = [];
            while (isElOverflowing() && onlyChild.childNodes.length > 1) {
              const last = onlyChild.lastChild;
              if (!last) break;
              onlyChild.removeChild(last);
              innerOverflow.unshift(last);
            }
            if (innerOverflow.length > 0) {
              const clone = onlyChild.cloneNode(false) as HTMLElement;
              innerOverflow.forEach((n) => clone.appendChild(n));
              overflowNodes.unshift(clone);
            }
          }
        }

        if (overflowNodes.length > 0) {
          // Check if the user's cursor was inside one of the overflowing nodes
          const sel = window.getSelection();
          const wasFocusedHere = document.activeElement === el || (sel && sel.anchorNode && el.contains(sel.anchorNode));
          let cursorMovedToOverflow = false;
          if (wasFocusedHere && sel && sel.rangeCount > 0 && sel.anchorNode) {
            cursorMovedToOverflow = overflowNodes.some(
              (n) => n === sel.anchorNode || n.contains(sel.anchorNode)
            );
          }

          const tempDiv = document.createElement('div');
          overflowNodes.forEach((node) => tempDiv.appendChild(node));
          const overflowHtml = tempDiv.innerHTML;

          const nextEl = document.querySelector(`.paper-idx-${pageIndex + 1} .content-area`) as HTMLDivElement | null;
          if (nextEl) {
            const frag = document.createRange().createContextualFragment(overflowHtml);
            if (nextEl.firstChild) {
              nextEl.insertBefore(frag, nextEl.firstChild);
            } else {
              nextEl.appendChild(frag);
            }
            onSyncPageContent(pageIndex, el.innerHTML);
            onSyncPageContent(pageIndex + 1, nextEl.innerHTML);
            onRenumberPages?.();
            if (cursorMovedToOverflow) {
              onFocusPage(pageIndex + 1, 'start');
            }
            setTimeout(() => {
              window.dispatchEvent(new CustomEvent('reflow-page', { detail: { pageIndex: pageIndex + 1, allowUnderflow: false } }));
            }, 30);
          } else {
            onSyncPageContent(pageIndex, el.innerHTML);
            onAddNextPage(overflowHtml);
            if (cursorMovedToOverflow) {
              setTimeout(() => onFocusPage(pageIndex + 1, 'start'), 80);
            }
            setTimeout(() => onRenumberPages?.(), 50);
          }
        }
      }
      // 2. UNDERFLOW: empty space available in this page, pull up from next page (Word-like text pulling)
      else if (allowUnderflow) {
        const nextEl = document.querySelector(`.paper-idx-${pageIndex + 1} .content-area`) as HTMLDivElement | null;
        if (nextEl && nextEl.childNodes.length > 0) {
          const movedCount = pullUpContentFromNextPage({
            el,
            nextEl,
            isOverflowing: isElOverflowing,
            forceSplit,
          });

          if (movedCount > 0) {
            onSyncPageContent(pageIndex, el.innerHTML);
            onSyncPageContent(pageIndex + 1, nextEl.innerHTML);
            onRenumberPages?.();
            const nextText = nextEl.innerText?.replace(/[\s\u00A0\u200B\uFEFF]/g, '') || '';
            const nextHtmlClean = nextEl.innerHTML.replace(/<[^>]*>/g, '').replace(/[\s\u00A0\u200B\uFEFF]/g, '');
            if (nextText === '' && nextHtmlClean === '' && nextEl.querySelectorAll('img, table, svg').length === 0) {
              if (totalPages > 1) {
                onRemoveEmptyPage(pageIndex + 1);
              }
            } else {
              setTimeout(() => {
                window.dispatchEvent(new CustomEvent('reflow-page', { detail: { pageIndex: pageIndex + 1, allowUnderflow: true, forceSplit } }));
              }, 30);
            }
          }
        }
      }
    } finally {
      isReflowingRef.current = false;
    }
  }, [pageIndex, totalPages, cols, onAddNextPage, onRemoveEmptyPage, onSyncPageContent]);

  // Listen to custom reflow-page events dispatched from adjacent pages
  useEffect(() => {
    const handleReflowEvent = (e: any) => {
      if (e.detail?.pageIndex === pageIndex) {
        checkAndReflow(e.detail?.allowUnderflow || false, Boolean(e.detail?.forceSplit));
      }
    };
    window.addEventListener('reflow-page', handleReflowEvent);
    return () => window.removeEventListener('reflow-page', handleReflowEvent);
  }, [pageIndex, checkAndReflow]);



  // Load initial content once on mount (free MS Word-like editable state, no auto-numbering)
  useEffect(() => {
    if (ref.current && !isLoadedRef.current) {
      ref.current.innerHTML = formatMath(stripDirtyHtml(initialHtml));
      isLoadedRef.current = true;
      setTimeout(() => {
        checkAndReflow(false);
      }, 60);
    }
  }, []);

  // plain text থেকে LaTeX সহ HTML তৈরি করে (KaTeX render সহ, output: 'html')
  const renderMathInText = (text: string): string => {
    let clean = text
      .replace(/<=""\s*span="">/gi, '')
      .replace(/<\/span">/gi, '')
      .replace(/=""/g, '');

    const lines = clean.split('\n');
    const htmlLines = lines.map((line) => {
      if (line.trim() === '') return '<p style="margin:0;padding:0"><br/></p>';
      const contentLine = line.replace(/^[\t\s]+/, '');
      const formatted = formatMath(contentLine);
      return `<p style="margin:0;padding:0;">${formatted}</p>`;
    });
    return htmlLines.join('');
  };

  // Paste হলে clean LaTeX / formatted paragraphs পেস্ট করুন এবং সাথে সাথে reflow করুন
  const handlePaste = (e: React.ClipboardEvent<HTMLDivElement>) => {
    e.preventDefault();
    const clipboardData = e.clipboardData;
    const htmlData = clipboardData.getData('text/html');
    const plainText = clipboardData.getData('text/plain');

    const sel = window.getSelection();
    if (!sel || sel.rangeCount === 0) return;
    const range = sel.getRangeAt(0);
    range.deleteContents();

    const isGemini = htmlData && (htmlData.includes('data-index-in-node') || htmlData.includes('line-height: 1.15'));
    const hasMath = /\$|\\frac|\\sqrt|\\left|\\right|\\times|\\cdot|\\log|\\pm|\\ge|\\le|\\ne|\\in|\\mathbb|\^[0-9a-zA-Z{]/.test(plainText || '');

    // 1. If text has LaTeX ($...$ or \[...\] or \frac, \left, etc.) OR is from Gemini: ALWAYS use plainText + KaTeX
    if (plainText && (isGemini || hasMath)) {
      const renderedHtml = renderMathInText(plainText);
      const fragment = range.createContextualFragment(renderedHtml);
      range.insertNode(fragment);
      range.collapse(false);
      sel.removeAllRanges();
      sel.addRange(range);
      setTimeout(() => {
        checkAndReflow(true);
        if (onSyncPageContent && ref.current) {
          onSyncPageContent(pageIndex, ref.current.innerHTML);
        }
      }, 40);
      return;
    }

    // 2. If rich HTML is present (e.g. from Word or web with tables): preserve formatting!
    if (htmlData && /<(table|ul|ol|h[1-6]|b|strong|i|em)[^>]*>/i.test(htmlData)) {
      const cleanHtml = stripDirtyHtml(htmlData);
      const fragment = range.createContextualFragment(cleanHtml);
      range.insertNode(fragment);
      range.collapse(false);
      sel.removeAllRanges();
      sel.addRange(range);
      setTimeout(() => {
        checkAndReflow(true);
        if (onSyncPageContent && ref.current) {
          onSyncPageContent(pageIndex, ref.current.innerHTML);
        }
      }, 40);
      return;
    }

    // 3. Plain text fallback: wrap lines in <p>
    if (plainText) {
      const lines = plainText.split('\n');
      const frag = document.createDocumentFragment();
      lines.forEach((line) => {
        const p = document.createElement('p');
        p.style.margin = '0';
        p.textContent = line || '\u00A0';
        frag.appendChild(p);
      });
      range.insertNode(frag);
      range.collapse(false);
      sel.removeAllRanges();
      sel.addRange(range);
      setTimeout(() => {
        checkAndReflow(true);
        if (onSyncPageContent && ref.current) {
          onSyncPageContent(pageIndex, ref.current.innerHTML);
        }
      }, 40);
    }
  };

  const handleInput = () => {
    if (inputTimerRef.current) clearTimeout(inputTimerRef.current);
    const recentlyPressedEnter = Date.now() - lastEnterTimeRef.current < 300;
    inputTimerRef.current = setTimeout(() => {
      checkAndReflow(!recentlyPressedEnter);
      if (onSyncPageContent && ref.current) {
        onSyncPageContent(pageIndex, ref.current.innerHTML);
      }
    }, 60);
  };

  const handleKeyDown = (e: React.KeyboardEvent<HTMLDivElement>) => {
    const el = ref.current;
    if (!el) return;

    // 1. Support Tab / Shift+Tab to navigate table cells or add rows
    if (e.key === 'Tab') {
      const sel = window.getSelection();
      if (sel && sel.rangeCount > 0 && sel.anchorNode) {
        let node: Node | null = sel.anchorNode;
        let currentTd: HTMLTableCellElement | null = null;
        while (node && node !== e.currentTarget) {
          if (node.nodeName === 'TD' || node.nodeName === 'TH') {
            currentTd = node as HTMLTableCellElement;
            break;
          }
          node = node.parentNode;
        }
        if (currentTd) {
          e.preventDefault();
          const table = currentTd.closest('table');
          if (!table) return;
          const allCells = Array.from(table.querySelectorAll('td, th'));
          const currentIndex = allCells.indexOf(currentTd);
          if (e.shiftKey) {
            if (currentIndex > 0) {
              const prevCell = allCells[currentIndex - 1] as HTMLElement;
              prevCell.focus();
              const r = document.createRange();
              r.selectNodeContents(prevCell);
              r.collapse(false);
              sel.removeAllRanges();
              sel.addRange(r);
            }
          } else {
            if (currentIndex < allCells.length - 1) {
              const nextCell = allCells[currentIndex + 1] as HTMLElement;
              nextCell.focus();
              const r = document.createRange();
              r.selectNodeContents(nextCell);
              r.collapse(false);
              sel.removeAllRanges();
              sel.addRange(r);
            } else {
              const tr = currentTd.closest('tr');
              if (tr) {
                const colCount = tr.children.length;
                const newTr = document.createElement('tr');
                for (let i = 0; i < colCount; i++) {
                  const newTd = document.createElement('td');
                  newTd.style.border = '1px solid #333';
                  newTd.style.padding = '8px 10px';
                  newTd.style.minWidth = '40px';
                  newTd.style.verticalAlign = 'top';
                  newTd.innerHTML = '<br/>';
                  newTr.appendChild(newTd);
                }
                tr.parentNode?.appendChild(newTr);
                const firstNewCell = newTr.firstElementChild as HTMLElement;
                if (firstNewCell) {
                  firstNewCell.focus();
                  const r = document.createRange();
                  r.selectNodeContents(firstNewCell);
                  r.collapse(false);
                  sel.removeAllRanges();
                  sel.addRange(r);
                }
              }
            }
          }
          return;
        }

        // Table cell না হলে: Word-এর মতো কারসর পজিশনে ৪টি নন-ব্রেকিং স্পেস (ট্যাব স্পেস) দিন
        e.preventDefault();

        // Shift + Tab: কোনো মার্জিন বা পূর্ববর্তী ট্যাব স্পেস মুছুন (Outdent / Delete Tab)
        if (e.shiftKey) {
          let targetBlock: HTMLElement | null = null;
          let currNode: Node | null = sel.anchorNode;
          while (currNode && currNode !== el) {
            if (currNode.nodeType === Node.ELEMENT_NODE && (currNode as HTMLElement).parentElement === el) {
              targetBlock = currNode as HTMLElement;
              break;
            }
            currNode = currNode.parentNode;
          }
          if (targetBlock && (targetBlock.style.marginLeft || targetBlock.style.textIndent)) {
            targetBlock.style.marginLeft = '';
            targetBlock.style.paddingLeft = '';
            targetBlock.style.textIndent = '';
            onSyncPageContent(pageIndex, el.innerHTML);
            setTimeout(updateActiveLineIndent, 30);
            return;
          }

          if (sel.rangeCount > 0 && sel.isCollapsed) {
            const range = sel.getRangeAt(0);
            const node = range.startContainer;
            if (node.nodeType === Node.TEXT_NODE && range.startOffset > 0) {
              const text = node.textContent || '';
              const before = text.substring(0, range.startOffset);
              const spaceMatch = before.match(/([\s\u00A0]{1,4})$/);
              if (spaceMatch) {
                const deleteLen = spaceMatch[0].length;
                const newText = text.substring(0, range.startOffset - deleteLen) + text.substring(range.startOffset);
                node.textContent = newText;
                const newOffset = range.startOffset - deleteLen;
                range.setStart(node, newOffset);
                range.setEnd(node, newOffset);
                sel.removeAllRanges();
                sel.addRange(range);
                onSyncPageContent(pageIndex, el.innerHTML);
                setTimeout(updateActiveLineIndent, 30);
                return;
              }
            }
          }
          return;
        }

        // সাধারণ Tab: ট্রু ট্যাব-স্টপ মেকানিজম (Word-এর মতো কারসর পজিশনে সঠিক গ্যাপ)
        if (sel.rangeCount > 0) {
          const range = sel.getRangeAt(0);
          range.deleteContents();

          // কারসরের বর্তমান X পজিশন (ইঞ্চিতে) বের করি
          const cursorRect = range.getBoundingClientRect();
          const elRect = el.getBoundingClientRect();
          const zoomFactor = (style?.zoom || 100) / 100;
          const cursorInches = (cursorRect.left - elRect.left) / (96 * zoomFactor);

          // রুলার ট্যাব স্টপ থেকে পরবর্তী ট্যাব পজিশন বের করি
          const availableTabStops: number[] = (style as any)?._tabStops || [];
          let nextStop: number | null = null;

          if (availableTabStops.length > 0) {
            nextStop = availableTabStops.find((s: number) => s > cursorInches + 0.05) ?? null;
          }

          // কাস্টম ট্যাব স্টপ না থাকলে ০.৫ ইঞ্চি গ্রিড
          if (nextStop === null) {
            nextStop = Math.ceil((cursorInches + 0.05) / 0.5) * 0.5;
          }

          const gapInches = Math.max(0.1, nextStop - cursorInches);
          const gapPx = Math.round(gapInches * 96 * zoomFactor);

          const tabSpan = document.createElement('span');
          tabSpan.style.display = 'inline-block';
          tabSpan.style.width = gapPx + 'px';
          tabSpan.style.minWidth = gapPx + 'px';
          tabSpan.innerHTML = '\u200B';

          range.insertNode(tabSpan);
          const afterRange = document.createRange();
          afterRange.setStartAfter(tabSpan);
          afterRange.collapse(true);
          sel.removeAllRanges();
          sel.addRange(afterRange);

          onSyncPageContent(pageIndex, el.innerHTML);
          setTimeout(() => {
            checkAndReflow(true);
            updateActiveLineIndent();
          }, 30);
        }
        return;
      }
    }

    // 2. Ctrl+Enter -> MS Word Page Break (move everything after cursor to next page)
    if (e.key === 'Enter' && (e.ctrlKey || e.metaKey)) {
      e.preventDefault();
      lastEnterTimeRef.current = Date.now();
      const sel = window.getSelection();
      if (sel && sel.rangeCount > 0) {
        const range = sel.getRangeAt(0);
        const postRange = document.createRange();
        postRange.selectNodeContents(el);
        postRange.setStart(range.endContainer, range.endOffset);
        const frag = postRange.extractContents();
        const tempDiv = document.createElement('div');
        tempDiv.appendChild(frag);
        const movedHtml = tempDiv.innerHTML.trim() || '<p><br/></p>';
        const nextEl = document.querySelector(`.paper-idx-${pageIndex + 1} .content-area`) as HTMLDivElement | null;
        if (nextEl) {
          const insertFrag = document.createRange().createContextualFragment(movedHtml);
          if (nextEl.firstChild) nextEl.insertBefore(insertFrag, nextEl.firstChild);
          else nextEl.appendChild(insertFrag);
          onSyncPageContent(pageIndex, el.innerHTML);
          onSyncPageContent(pageIndex + 1, nextEl.innerHTML);
          onFocusPage(pageIndex + 1, 'start');
        } else {
          onSyncPageContent(pageIndex, el.innerHTML);
          onAddNextPage(movedHtml);
          setTimeout(() => onFocusPage(pageIndex + 1, 'start'), 80);
        }
      }
      return;
    }

    // 2b. Enter at bottom of page -> transition to next page; anywhere else -> push overflow without underflow pull-back
    if (e.key === 'Enter') {
      lastEnterTimeRef.current = Date.now();
      const isEnd = isCursorAtEnd(el);
      const contentBottom = getContentBottom(el);
      const isFull = contentBottom >= el.clientHeight - 28 || el.scrollHeight >= el.clientHeight - 10;
      if (isEnd && isFull) {
        e.preventDefault();
        if (pageIndex < totalPages - 1) {
          onFocusPage(pageIndex + 1, 'start');
        } else {
          onAddNextPage('<p><br/></p>');
          setTimeout(() => onFocusPage(pageIndex + 1, 'start'), 80);
        }
        return;
      }

      // Check if cursor is inside a flex container or flex child
      const sel = window.getSelection();
      if (sel && sel.rangeCount > 0) {
        let node: Node | null = sel.anchorNode;
        let isInsideFlex = false;
        while (node && node !== el) {
          if (node.nodeType === Node.ELEMENT_NODE) {
            const h = node as HTMLElement;
            const style = window.getComputedStyle(h);
            if (style.display === 'flex' || style.display === 'inline-flex') {
              isInsideFlex = true;
              break;
            }
          }
          node = node.parentNode;
        }

        if (isInsideFlex) {
          e.preventDefault();
          document.execCommand('insertParagraph', false);
          const range = sel.getRangeAt(0);
          let currentEl = range.startContainer.nodeType === Node.ELEMENT_NODE
            ? (range.startContainer as HTMLElement)
            : range.startContainer.parentElement;
          if (currentEl) {
            currentEl.style.display = 'block';
            currentEl.style.width = '100%';
          }
          setTimeout(() => checkAndReflow(false), 50);
          return;
        }
      }

      setTimeout(() => checkAndReflow(false), 50);
      return;
    }

    // 3. ArrowDown / ArrowRight at bottom of page -> move cursor to next page
    if (e.key === 'ArrowDown' || e.key === 'ArrowRight') {
      if (isCursorAtEnd(el) && pageIndex < totalPages - 1) {
        e.preventDefault();
        onFocusPage(pageIndex + 1, 'start');
        return;
      }
    }

    // 4. ArrowUp / ArrowLeft at top of page -> move cursor to previous page
    if (e.key === 'ArrowUp' || e.key === 'ArrowLeft') {
      if (isCursorAtStart(el) && pageIndex > 0) {
        e.preventDefault();
        onFocusPage(pageIndex - 1, 'end');
        return;
      }
    }

    // 5. Backspace -> মাইক্রোসফট ওয়ার্ডের মতো পারফেক্ট আচরণ:
    // ইনডেন্টেড লাইনের শুরুতে ব্যাকস্পেস দিলে লাইন কিছুতেই উপরে জোড়া লাগবে না, বরং সোজা বাম মার্জিনে (০ মার্জিনে) চলে আসবে!
    if (e.key === 'Backspace') {
      const sel = window.getSelection();
      if (sel && sel.rangeCount > 0 && sel.isCollapsed) {
        const range = sel.getRangeAt(0);

        // ✅ পাতার একদম শুরুতে ব্যাকস্পেস চাপলে উপরের পাতায় ফাঁকা জায়গা থাকলে লেখা উপরে উঠিয়ে নিন
        if (pageIndex > 0 && isCursorAtStart(el)) {
          e.preventDefault();
          const prevEl = document.querySelector(`.paper-idx-${pageIndex - 1} .content-area`) as HTMLElement | null;
          trimLeadingEmptyNodes(el);
          if (el.innerText.replace(/[\s\u00A0\u200B\uFEFF]/g, '') === '' && el.querySelectorAll('img, table, svg').length === 0) {
            onFocusPage(pageIndex - 1, 'end');
            onRemoveEmptyPage(pageIndex);
          } else {
            if (prevEl) {
              trimTrailingEmptyNodes(prevEl);
              onSyncPageContent(pageIndex - 1, prevEl.innerHTML);
            }
            onSyncPageContent(pageIndex, el.innerHTML);
            onFocusPage(pageIndex - 1, 'end');
            setTimeout(() => {
              window.dispatchEvent(new CustomEvent('reflow-page', { detail: { pageIndex: pageIndex - 1, allowUnderflow: true, forceSplit: true } }));
            }, 40);
          }
          return;
        }

        let blockNode: HTMLElement | null = null;
        let curr: Node | null = sel.anchorNode;
        while (curr && curr !== el) {
          if (curr.nodeType === Node.ELEMENT_NODE) {
            const tag = (curr as HTMLElement).tagName;
            if (/^(P|H[1-6]|LI|DIV|BLOCKQUOTE|TR)$/i.test(tag)) {
              blockNode = curr as HTMLElement;
              if (curr.parentElement === el) break;
            }
          }
          curr = curr.parentNode;
        }

        if (blockNode) {
          const range = sel.getRangeAt(0);

          // কারসরের পূর্বে এই ব্লকের কনটেন্ট চেক করি
          const preRange = document.createRange();
          preRange.selectNodeContents(blockNode);
          preRange.setEnd(range.startContainer, range.startOffset);
          const textBefore = preRange.toString();

          // চেক করি কারসরের ঠিক পূর্বে কোনো <br> আছে কি না (যদি একই ব্লকে একাধিক লাইন থাকে)
          let isJustAfterBr = false;
          const startNode = range.startContainer;
          const offset = range.startOffset;
          if (startNode.nodeType === Node.TEXT_NODE && offset === 0) {
            let prevSib: Node | null = startNode.previousSibling;
            while (prevSib && prevSib.nodeType === Node.TEXT_NODE && prevSib.textContent?.trim() === '') {
              prevSib = prevSib.previousSibling;
            }
            if (prevSib && prevSib.nodeName === 'BR') isJustAfterBr = true;
          } else if (startNode.nodeType === Node.ELEMENT_NODE && offset > 0) {
            const childBefore = startNode.childNodes[offset - 1];
            if (childBefore && childBefore.nodeName === 'BR') isJustAfterBr = true;
          }

          // যদি লাইনের শুরুতে থাকে (পূর্বে শুধুমাত্র স্পেস, nbsp বা কিছু নেই)
          const isAtStartOfText = /^([\s\t\r\n]|&nbsp;|&emsp;|\u00A0)*$/.test(textBefore);

          // চেক করি ব্লকে কি কোনো মার্জিন/ইনডেন্ট, লিডিং স্পেস, বা প্যারেন্ট ইনডেন্ট আছে?
          const hasInlineIndent = (parseFloat(blockNode.style.marginLeft || '0') > 0) ||
                                  (parseFloat(blockNode.style.paddingLeft || '0') > 0) ||
                                  (parseFloat(blockNode.style.textIndent || '0') > 0) ||
                                  blockNode.tagName === 'LI' ||
                                  blockNode.closest('blockquote, ul, ol') !== null;
          const hasLeadingSpaces = /^([\s\t]|&nbsp;|&emsp;|\u00A0)+/i.test(blockNode.innerHTML);

          if (isAtStartOfText && (hasInlineIndent || hasLeadingSpaces)) {
            // ওয়ার্ডের মতো লাইনটিকে সোজা বাম মার্জিনে (০ মার্জিনে) নিয়ে আসুন!
            e.preventDefault();
            const cleanedBlock = resetBlockToZero(blockNode, el);

            // কারসরকে লেখার শুরুতে সেট করি
            const newRange = document.createRange();
            newRange.selectNodeContents(cleanedBlock);
            newRange.collapse(true);
            sel.removeAllRanges();
            sel.addRange(newRange);

            onSyncPageContent(pageIndex, el.innerHTML);
            setTimeout(() => {
              checkAndReflow(true);
              updateActiveLineIndent();
            }, 30);
            return;
          }
        }
      }

      if (isCursorAtStart(el) && pageIndex > 0) {
        e.preventDefault();
        trimLeadingEmptyNodes(el);
        onFocusPage(pageIndex - 1, 'end');
        if (el.innerText.replace(/[\s\u00A0\u200B\uFEFF]/g, '') === '' && el.querySelectorAll('img, table, svg').length === 0) {
          onRemoveEmptyPage(pageIndex);
        } else {
          setTimeout(() => {
            window.dispatchEvent(new CustomEvent('reflow-page', { detail: { pageIndex: pageIndex - 1, allowUnderflow: true, forceSplit: true } }));
          }, 40);
        }
        return;
      }
      setTimeout(() => {
        checkAndReflow(true);
        updateActiveLineIndent();
      }, 60);
      return;
    }

    // 6. Delete key -> freely delete anywhere like MS Word; pull up text/lines at end of page to fill gaps
    if (e.key === 'Delete') {
      if (pageIndex < totalPages - 1 && isCursorAtEnd(el)) {
        e.preventDefault();
        trimTrailingEmptyNodes(el);
        const nextEl = document.querySelector(`.paper-idx-${pageIndex + 1} .content-area`) as HTMLElement | null;
        if (nextEl) trimLeadingEmptyNodes(nextEl);
        checkAndReflow(true, true);
        return;
      }
      setTimeout(() => checkAndReflow(true), 60);
    }
  };

  const updateActiveLineIndent = useCallback(() => {
    const sel = window.getSelection();
    if (!sel || sel.rangeCount === 0) return;
    const el = ref.current;
    if (!el) return;

    try {
      // Real-time font size detection at cursor (always runs even without blockNode):
      let detectedFontSize = style.fontSize || 10.5;
      if (sel.anchorNode) {
        let elNode: HTMLElement | null = null;
        if (sel.anchorNode.nodeType === Node.ELEMENT_NODE) {
          elNode = sel.anchorNode as HTMLElement;
        } else {
          elNode = sel.anchorNode.parentElement;
        }
        if (elNode) {
          const compStyle = window.getComputedStyle(elNode);
          const pxSize = parseFloat(compStyle.fontSize);
          if (pxSize > 0) {
            detectedFontSize = Math.round((pxSize * 0.75) * 10) / 10;
          }
        }
      }
      window.dispatchEvent(
        new CustomEvent('active-cursor-font-detected', {
          detail: { fontSize: detectedFontSize, pageIndex },
        })
      );

      // Find the innermost block element containing the cursor
      let blockNode: HTMLElement | null = null;
      let curr: Node | null = sel.anchorNode;
      while (curr && curr !== el) {
        if (curr.nodeType === Node.ELEMENT_NODE) {
          const tag = (curr as HTMLElement).tagName;
          if (/^(P|H[1-6]|LI|DIV|BLOCKQUOTE|TR)$/i.test(tag)) {
            blockNode = curr as HTMLElement;
            if (curr.parentElement === el) break;
          }
        }
        curr = curr.parentNode;
      }

      if (!blockNode) return;

      const paperEl = el.closest('.paper') as HTMLElement | null;
      if (!paperEl) return;

      const zoom = (style.zoom || 100) / 100;
      const paperRect = paperEl.getBoundingClientRect();

      // Find where this line's first character/content physically starts on screen:
      let startX = 0;
      try {
        // Find first text node or child to measure text start accurately
        let firstTextNode: Node | null = blockNode.firstChild;
        while (firstTextNode && firstTextNode.firstChild) {
          firstTextNode = firstTextNode.firstChild;
        }
        if (firstTextNode && firstTextNode.nodeType === Node.TEXT_NODE) {
          const tr = document.createRange();
          tr.setStart(firstTextNode, 0);
          tr.setEnd(firstTextNode, Math.min(1, firstTextNode.textContent?.length || 1));
          const r = tr.getBoundingClientRect();
          if (r.left > 0) startX = r.left;
        }
      } catch {}

      if (startX === 0) {
        try {
          const range = document.createRange();
          range.selectNodeContents(blockNode);
          range.collapse(true);
          const rRect = range.getBoundingClientRect();
          if (rRect.left > 0) startX = rRect.left;
        } catch {}
      }

      if (startX === 0) {
        const firstChild = blockNode.firstElementChild || blockNode;
        startX = firstChild.getBoundingClientRect().left;
      }

      // Exact horizontal position on ruler in inches:
      const rawInches = (startX - paperRect.left) / (96 * zoom);
      const rulerPos = Math.max(0.1, Math.round(rawInches * 16) / 16);

      // Relative indent from block or paper marginLeft:
      let indentInches = 0;
      if (blockNode.style.marginLeft) {
        const ml = blockNode.style.marginLeft.trim();
        if (ml.endsWith('in')) {
          indentInches = parseFloat(ml) || 0;
        } else if (ml.endsWith('px')) {
          indentInches = (parseFloat(ml) || 0) / 96;
        }
      }

      window.dispatchEvent(
        new CustomEvent('active-line-indent-detected', {
          detail: { indentInches, rulerPosInches: rulerPos, pageIndex },
        })
      );
    } catch (err) {
      console.warn('Error detecting line indent:', err);
    }
  }, [style.zoom, style.mL, pageIndex]);

  useEffect(() => {
    const handleSelChange = () => {
      const el = ref.current;
      if (el && (document.activeElement === el || el.contains(document.activeElement))) {
        updateActiveLineIndent();
      }
    };
    document.addEventListener('selectionchange', handleSelChange);
    return () => document.removeEventListener('selectionchange', handleSelChange);
  }, [updateActiveLineIndent]);

  useEffect(() => {
    const handleApplyIndent = (e: any) => {
      const el = ref.current;
      if (!el || !(document.activeElement === el || el.contains(document.activeElement))) return;
      const sel = window.getSelection();
      if (!sel || sel.rangeCount === 0) return;
      let node: Node | null = sel.anchorNode;
      let blockNode: HTMLElement | null = null;
      while (node && node !== el) {
        if (node.nodeType === Node.ELEMENT_NODE) {
          const h = node as HTMLElement;
          if (/^(P|H[1-6]|DIV|LI|BLOCKQUOTE)$/.test(h.tagName)) {
            blockNode = h;
            break;
          }
        }
        node = node.parentNode;
      }
      if (blockNode && e.detail && typeof e.detail.indentInches === 'number') {
        blockNode.style.marginLeft = `${e.detail.indentInches}in`;
        checkAndReflow(true);
        if (onSyncPageContent) onSyncPageContent(pageIndex, el.innerHTML);
      }
    };
    window.addEventListener('apply-line-indent', handleApplyIndent);
    return () => window.removeEventListener('apply-line-indent', handleApplyIndent);
  }, [checkAndReflow, onSyncPageContent, pageIndex]);

  // Table Drag & Drop across any page
  useEffect(() => {
    const el = ref.current;
    if (!el) return;

    const handleDragStart = (e: DragEvent) => {
      const target = e.target as HTMLElement | null;
      const container = target?.closest('.custom-table-container') as HTMLElement | null;
      if (container) {
        (window as any).__draggedTable = container;
        if (e.dataTransfer) {
          e.dataTransfer.setData('text/plain', 'custom-table');
          e.dataTransfer.effectAllowed = 'move';
        }
        container.style.opacity = '0.4';
      }
    };

    const handleDragEnd = (e: DragEvent) => {
      const container = (window as any).__draggedTable as HTMLElement | null;
      if (container) {
        container.style.opacity = '1';
        (window as any).__draggedTable = null;
      }
    };

    const handleDragOver = (e: DragEvent) => {
      if ((window as any).__draggedTable) {
        e.preventDefault();
        if (e.dataTransfer) e.dataTransfer.dropEffect = 'move';
      }
    };

    const handleDrop = (e: DragEvent) => {
      const dragged = (window as any).__draggedTable as HTMLElement | null;
      if (!dragged) return;
      e.preventDefault();
      dragged.style.opacity = '1';

      const targetArea = el;
      const sourceArea = dragged.closest('.content-area') as HTMLElement | null;

      // Find drop location within targetArea
      let dropNode: Node | null = null;
      if (document.caretRangeFromPoint) {
        const range = document.caretRangeFromPoint(e.clientX, e.clientY);
        if (range) dropNode = range.startContainer;
      } else if ((document as any).caretPositionFromPoint) {
        const pos = (document as any).caretPositionFromPoint(e.clientX, e.clientY);
        if (pos) dropNode = pos.offsetNode;
      }

      if (!dropNode && targetArea.contains(e.target as Node)) {
        dropNode = e.target as Node;
      }

      let blockNode: Node | null = dropNode;
      while (blockNode && blockNode.parentNode !== targetArea) {
        blockNode = blockNode.parentNode;
      }

      if (blockNode === dragged) return;

      if (blockNode && blockNode.parentNode === targetArea) {
        targetArea.insertBefore(dragged, blockNode);
      } else {
        targetArea.appendChild(dragged);
      }

      (window as any).__draggedTable = null;

      if (sourceArea) sourceArea.dispatchEvent(new Event('input', { bubbles: true }));
      if (targetArea !== sourceArea) targetArea.dispatchEvent(new Event('input', { bubbles: true }));
    };

    el.addEventListener('dragstart', handleDragStart);
    el.addEventListener('dragend', handleDragEnd);
    el.addEventListener('dragover', handleDragOver);
    el.addEventListener('drop', handleDrop);

    return () => {
      el.removeEventListener('dragstart', handleDragStart);
      el.removeEventListener('dragend', handleDragEnd);
      el.removeEventListener('dragover', handleDragOver);
      el.removeEventListener('drop', handleDrop);
    };
  }, []);

  const moveParagraph = useCallback((fromIdx: number, direction: 'up' | 'down') => {
    const el = ref.current;
    if (!el) return;
    const children = Array.from(el.children);
    if (direction === 'up' && fromIdx > 0) {
      el.insertBefore(children[fromIdx], children[fromIdx - 1]);
    } else if (direction === 'down' && fromIdx < children.length - 1) {
      el.insertBefore(children[fromIdx + 1], children[fromIdx]);
    }
    setTimeout(() => checkAndReflow(true), 50);
  }, [checkAndReflow]);

  return (
    <div className="relative flex-1 min-h-0 overflow-hidden group/ca">
      <div
        ref={ref}
        contentEditable={true}
        suppressContentEditableWarning={true}
        onFocus={() => {
          try {
            document.execCommand('defaultParagraphSeparator', false, 'p');
          } catch {}
          onFocus();
          updateActiveLineIndent();
        }}
        onClick={() => {
          onClick();
          updateActiveLineIndent();
        }}
        onMouseUp={updateActiveLineIndent}
        onKeyUp={updateActiveLineIndent}
        onKeyDown={handleKeyDown}
        onInput={handleInput}
        onCut={() => {
          setTimeout(() => {
            checkAndReflow(true);
            if (onSyncPageContent && ref.current) {
              onSyncPageContent(pageIndex, ref.current.innerHTML);
            }
          }, 60);
        }}
        onPaste={handlePaste}
        onBlur={(e) => {
          const val = e.currentTarget.innerHTML;
          onBlur(val);
        }}
        className={cn(
          "content-area w-full h-full font-kalpurush outline-none overflow-hidden",
          isActive && "bg-blue-50/15 ring-1 ring-blue-300 rounded"
        )}
        style={{
          fontFamily: style.fontFamily || "'Kalpurush', sans-serif",
          lineHeight: String(style.lineHeight),
          fontSize: `${style.fontSize}pt`,
          fontWeight: style.bold ? 'bold' : 'normal',
          fontStyle: style.italic ? 'italic' : 'normal',
          textDecoration: style.underline ? 'underline' : 'none',
          color: style.color,
          textAlign: style.align as any,
          minHeight: 0,
          maxHeight: '100%',
          columnCount: cols > 1 ? cols : undefined,
          columnGap: cols > 1 ? '0.35in' : undefined,
          columnRule: (cols > 1 && hasRule) ? '1.5px solid #000' : undefined,
          columnFill: cols > 1 ? 'auto' : undefined,
        }}
      />
      {/* লাইন/অনুচ্ছেদ সরানোর হ্যান্ডেল — শুধু সক্রিয় পাতায় দেখা যাবে */}
      {isActive && (
        <ParagraphMoveHandles contentRef={ref} onMoveParagraph={moveParagraph} />
      )}
    </div>
  );
}



export interface QuestionPrintViewProps {
  meta: any;
  questions: any[];
  questionsB?: any[];
  appName?: string;
  softwareConfig?: any;
  onMetaChange?: (updates: Partial<{ classId: string; subject: string; chapter: string; exam: string; institution: string }>) => void;
  onSave: (updatedContent: string, styles: any, extra?: any) => Promise<void>;
  onBack: () => void;
}

export function QuestionPrintView({
  meta,
  questions,
  questionsB = [],
  appName = 'টপ গ্রেড টিউটোরিয়ালস',
  softwareConfig,
  onMetaChange,
  onSave,
  onBack,
}: QuestionPrintViewProps) {
  const { toast } = useToast();
  const db = useFirestore();
  const { user } = useUser();
  const [saving, setSaving] = useState(false);
  const measurementRef = useRef<HTMLDivElement>(null);
  const hasInitiallyPaginatedRef = useRef(false);

  const [localMetaOverrides, setLocalMetaOverrides] = useState<{
    classId?: string;
    subject?: string;
    chapter?: string;
    exam?: string;
    institution?: string;
    time?: string;
    totalMarks?: string;
    showTimeMarksInPrint?: boolean;
  }>({});
  const effectiveMeta = useMemo(
    () => ({ ...meta, ...localMetaOverrides }),
    [meta, localMetaOverrides]
  );

  const updateClassSubjectChapter = useCallback((updates: { classId?: string; subject?: string; chapter?: string; exam?: string; institution?: string; time?: string; totalMarks?: string; showTimeMarksInPrint?: boolean }) => {
    setLocalMetaOverrides(prev => ({ ...prev, ...updates }));
    if (updates.classId !== undefined) setSaveClassId(updates.classId);
    if (updates.subject !== undefined) setSaveSubject(updates.subject);
    if (updates.chapter !== undefined) setSaveChapter(updates.chapter);
    onMetaChange?.(updates);
  }, [onMetaChange]);

  const isEnglish = effectiveMeta.subject?.toLowerCase().includes('english') || effectiveMeta.subject?.toLowerCase().includes('ইংরেজি');

  // Convert questions array to HTML string
  const initialContent = useMemo(() => {
    // 1. If document was previously saved or has custom content, PRIORITIZE meta.content to preserve formatting!
    if (meta.content && meta.content.trim()) {
      return meta.content;
    }
    // 2. Otherwise build initial board-standard HTML from questions
    if (questions && questions.length > 0) {
      const buildPartsInner = (qList: any[]) => {
        const typeCounters: Record<string, number> = {};
        return qList.map((q: any) => {
          const t = q.type || 'creative';
          if (typeCounters[t] === undefined) typeCounters[t] = 0;
          const idx = typeCounters[t];
          typeCounters[t]++;
          return formatQuestionToBoardStandardHtml(q.content || '', idx, Boolean(isEnglish), q.type);
        });
      };
      const parts: string[] = buildPartsInner(questions);
      if (questionsB && questionsB.length > 0) {
        parts.push(`<div class="set-b-header" style="page-break-before: always; margin-top: 24px; border-top: 2px dashed #000; padding-top: 12px; text-align: center; font-weight: bold; font-size: 13pt;">--- সেট: খ (B) ---</div>`);
        buildPartsInner(questionsB).forEach(h => parts.push(h));
      }
      return parts.join('\n\n');
    }
    // 3. Fallback: Keep empty paragraph (QuestionPrintView already renders the institutional header above)
    return '<p style="margin: 8px 0;"><br></p>';
  }, [questions, questionsB, isEnglish, meta.content, meta.institution, meta.exam, meta.classId, meta.subject, meta.chapter, meta.time, meta.totalMarks, appName]);

  const [documentContent, setDocumentContent] = useState(initialContent);

  // Save & PDF Export Modal State
  const [saveModalOpen, setSaveModalOpen] = useState(false);
  const [saveFileName, setSaveFileName] = useState('');
  const [saveTarget, setSaveTarget] = useState<'both' | 'pdf' | 'db' | 'library_pdf'>('both');
  const [saveExamCategory, setSaveExamCategory] = useState('');
  const [saveClassId, setSaveClassId] = useState<string>('');
  const [saveSubject, setSaveSubject] = useState<string>('');
  const [saveChapter, setSaveChapter] = useState<string>('');

  // Print layout settings & states
  const [paginatedPages, setPaginatedPages] = useState<string[]>([]);
  const [manualPages, setManualPages] = useState<Record<number, string>>({});
  const [pageStyles, setPageStyles] = useState<Record<number, any>>({
    0: {
      fontFamily: "'Kalpurush', sans-serif",
      fontSize: 10.5,
      lineHeight: 1.2,
      bold: false,
      italic: false,
      underline: false,
      color: '#000000',
      align: 'justify',
      mT: 0.5,
      mB: 0.5,
      mL: 0.5,
      mR: 0.5,
      columns: 1,
      columnRule: false,
      orientation: 'portrait',
      border: 'none',
    }
  });

  const [repaginateVersion, setRepaginateVersion] = useState(0);
  const [activeEditIdx, setActiveEditIdx] = useState<number | null>(0);
  const [sidebarOpen, setSidebarOpen] = useState(true);
  const [sidebarMetaOpen, setSidebarMetaOpen] = useState(true);
  const [sidebarTab, setSidebarTab] = useState<'home' | 'layout' | 'insert' | 'watermark'>('layout');
  const [previewZoom, setPreviewZoom] = useState(100);
  const effectiveZoom = Math.round(Math.max(50, Math.min(200, Number(previewZoom) || 100)));
  const [showRuler, setShowRuler] = useState(true);
  const [tabStops, setTabStops] = useState<number[]>([]);
  const [applyScope, setApplyScope] = useState<'single' | 'all'>('all');
  const [activeLineIndent, setActiveLineIndent] = useState<number>(0);
  const [activeRulerPos, setActiveRulerPos] = useState<number | undefined>(undefined);
  const watermarkInputRef = useRef<HTMLInputElement>(null);

  const [globalFontFamily, setGlobalFontFamily] = useState("'Kalpurush', sans-serif");
  const [globalFontSize, setGlobalFontSize] = useState(10.5);
  const [globalLineHeight, setGlobalLineHeight] = useState(1.2);
  const [fontSizeDraft, setFontSizeDraft] = useState("");
  const [cursorFontSize, setCursorFontSize] = useState<number | null>(null);
  const isEditingFontSizeRef = useRef(false);
  const savedSelectionRangeRef = useRef<Range | null>(null);

  useEffect(() => {
    const handleCursorFontDetected = (e: Event) => {
      const detail = (e as CustomEvent).detail;
      if (detail?.fontSize) {
        setCursorFontSize(detail.fontSize);
        if (!isEditingFontSizeRef.current) {
          setFontSizeDraft(String(detail.fontSize));
        }
      }
    };
    const handleSelectionSave = () => {
      const sel = window.getSelection();
      if (!sel || sel.rangeCount === 0) return;
      const range = sel.getRangeAt(0);
      let node: Node | null = range.commonAncestorContainer;
      let inContentArea = false;
      while (node) {
        if (node.nodeType === Node.ELEMENT_NODE && (node as HTMLElement).classList?.contains('content-area')) {
          inContentArea = true;
          break;
        }
        node = node.parentNode;
      }
      if (inContentArea) {
        if (sel.isCollapsed || !sel.toString().trim()) {
          const activeEl = document.activeElement as HTMLElement | null;
          if (activeEl && activeEl.closest?.('.content-area')) {
            savedSelectionRangeRef.current = null;
          }
        } else {
          savedSelectionRangeRef.current = range.cloneRange();
        }
      }
    };
    window.addEventListener('active-cursor-font-detected', handleCursorFontDetected);
    document.addEventListener('selectionchange', handleSelectionSave);
    return () => {
      window.removeEventListener('active-cursor-font-detected', handleCursorFontDetected);
      document.removeEventListener('selectionchange', handleSelectionSave);
    };
  }, []);

  const [printSettings, setPrintSettings] = useState<any>({
    marginTop: 0.5,
    marginBottom: 0.5,
    marginLeft: 0.5,
    marginRight: 0.5,
    watermarkEnabled: false,
    showWatermarkLogo: false,
    showWatermarkText: true,
    watermarkText: meta.institution || appName || '',
    watermarkImageUrl: softwareConfig?.appLogoUrl || '',
    watermarkOpacity: 15,
    watermarkRotation: -30,
    watermarkType: 'text',
    watermarkImageSize: 60,
  });

  useEffect(() => {
    if (softwareConfig?.appLogoUrl) {
      setPrintSettings((p: any) => p.watermarkImageUrl ? p : ({ ...p, watermarkImageUrl: softwareConfig.appLogoUrl }));
    }
  }, [softwareConfig?.appLogoUrl]);

  const handleWatermarkUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    try {
      const base64 = await processWatermarkImage(file);
      setPrintSettings((prev: any) => ({
        ...prev,
        watermarkImageUrl: base64,
        showWatermarkLogo: true,
        watermarkEnabled: true,
      }));
      toast({ title: 'লোগো যুক্ত হয়েছে', description: 'জলছাপে আপনার লোগোটি সেট করা হয়েছে।' });
    } catch {
      toast({ variant: 'destructive', title: 'ত্রুটি', description: 'লোগো ছবি প্রসেস করা যায়নি।' });
    }
  };

  // AI Modal in Print View
  const [aiModalOpen, setAiModalOpen] = useState(false);
  const [aiGenerating, setAiGenerating] = useState(false);
  const [aiType, setAiType] = useState<'creative' | 'short' | 'mcq' | 'mixed'>('creative');
  const [aiCount, setAiCount] = useState<number>(3);
  const [aiDifficulty, setAiDifficulty] = useState<'easy' | 'medium' | 'hard' | 'mixed'>('medium');
  const [aiIncludeDiagrams, setAiIncludeDiagrams] = useState<boolean>(false);
  const [aiIncludeAnswers, setAiIncludeAnswers] = useState<boolean>(false);
  const [aiDiagramTypes, setAiDiagramTypes] = useState<Array<'creative' | 'short' | 'mcq'>>(['creative']);
  const [aiDiagramCounts, setAiDiagramCounts] = useState<{ creative: number; mcq: number; short: number }>({
    creative: 3,
    mcq: 2,
    short: 2,
  });
  const [aiBoardSelection, setAiBoardSelection] = useState<Record<string, number>>({});
  const [aiTopic, setAiTopic] = useState(meta.chapter || '');

  const printBoardSpecs = useMemo(() => getBoardItemsForSubject(effectiveMeta.subject || ''), [effectiveMeta.subject]);
  const isPrintLanguageSubject = ['bangla_1st', 'bangla_2nd', 'english_1st', 'english_2nd'].includes(
    getSubjectCategory(meta.subject || '')
  );
  const totalPrintDiagramQuestionsCount = useMemo(() => {
    if (!aiIncludeDiagrams || isPrintLanguageSubject) return 0;
    let total = 0;
    if (aiDiagramTypes.includes('creative')) total += Math.max(1, Number(aiDiagramCounts.creative) || 1);
    if (aiDiagramTypes.includes('mcq')) total += Math.max(1, Number(aiDiagramCounts.mcq) || 1);
    if (aiDiagramTypes.includes('short')) total += Math.max(1, Number(aiDiagramCounts.short) || 1);
    return total;
  }, [aiIncludeDiagrams, isPrintLanguageSubject, aiDiagramTypes, aiDiagramCounts]);
  useEffect(() => {
    setAiBoardSelection({});
  }, [effectiveMeta.subject]);

  // Auto-adapt for mobile view on mount
  useEffect(() => {
    if (typeof window !== 'undefined' && window.innerWidth < 768) {
      setSidebarOpen(false);
      setShowRuler(false);
      const fitZoom = Math.max(45, Math.min(100, Math.floor(((window.innerWidth - 20) / 794) * 100)));
      setPreviewZoom(fitZoom);
    }
  }, []);

  const handleFitToScreen = useCallback(() => {
    if (typeof window === 'undefined') return;
    const isMobile = window.innerWidth < 768;
    const availableWidth = isMobile ? window.innerWidth - 20 : window.innerWidth - (sidebarOpen ? 340 : 40);
    const fitZoom = Math.max(45, Math.min(150, Math.floor((availableWidth / 794) * 100)));
    setPreviewZoom(fitZoom);
  }, [sidebarOpen]);

  // Auto-fit on mobile when opened
  useEffect(() => {
    if (typeof window !== 'undefined' && window.innerWidth < 768) {
      handleFitToScreen();
    }
  }, [handleFitToScreen]);

  // Safeguard against browser / extension runaway zoom (e.g. 9960% or 10000%)
  useEffect(() => {
    const handleWheelZoom = (e: WheelEvent) => {
      if (e.ctrlKey) {
        e.preventDefault();
        setPreviewZoom(prev => {
          const delta = e.deltaY < 0 ? 5 : -5;
          return Math.max(50, Math.min(200, Math.round((Number(prev) || 100) + delta)));
        });
      }
    };
    window.addEventListener('wheel', handleWheelZoom, { passive: false });
    return () => window.removeEventListener('wheel', handleWheelZoom);
  }, []);

  useEffect(() => {
    const handleIndentDetected = (e: any) => {
      if (e.detail) {
        if (typeof e.detail.indentInches === 'number') {
          setActiveLineIndent(e.detail.indentInches);
        }
        if (typeof e.detail.rulerPosInches === 'number') {
          setActiveRulerPos(e.detail.rulerPosInches);
        }
      }
    };
    window.addEventListener('active-line-indent-detected', handleIndentDetected);
    return () => window.removeEventListener('active-line-indent-detected', handleIndentDetected);
  }, []);

  const updatePageStyle = useCallback((idx: number, key: string, val: any) => { 
    setPageStyles(prev => {
      const current = prev[idx] || { fontFamily: globalFontFamily, fontSize: globalFontSize, lineHeight: globalLineHeight, bold: false, italic: false, underline: false, color: '#000000', align: 'justify', mT: 0.5, mB: 0.5, mL: 0.5, mR: 0.5, columns: 1, columnRule: false, orientation: 'portrait', border: 'none' };
      return { ...prev, [idx]: { ...current, [key]: val } };
    }); 
  }, [globalFontFamily, globalFontSize, globalLineHeight]);

  const repaginateDocument = useCallback((opts?: {
    newFontFamily?: string;
    newFontSize?: number;
    newLineHeight?: number;
    newCols?: number;
    newColumnRule?: boolean;
    newOrientation?: string;
    newMargin?: number;
    sourceContent?: string;
  }) => {
    if (!measurementRef.current) return;

    const currentFontSize = opts?.newFontSize ?? globalFontSize;
    const currentLineHeight = opts?.newLineHeight ?? globalLineHeight;
    const firstStyle = pageStyles[0] || pageStyles[activeEditIdx !== null ? activeEditIdx : 0] || {};
    const currentFontFamily = opts?.newFontFamily ?? firstStyle.fontFamily ?? globalFontFamily;
    const currentCols = opts?.newCols ?? firstStyle.columns ?? 1;
    const currentOrientation = opts?.newOrientation ?? firstStyle.orientation ?? 'portrait';
    const isLandscape = currentOrientation === 'landscape';

    const baseWidth = isLandscape ? 11.69 : 8.27;
    const baseHeight = isLandscape ? 8.27 : 11.69;

    const marginT = opts?.newMargin ?? (parseFloat(String(firstStyle.mT)) || 0.5);
    const marginB = opts?.newMargin ?? (parseFloat(String(firstStyle.mB)) || 0.5);
    const marginL = opts?.newMargin ?? (parseFloat(String(firstStyle.mL)) || 0.5);
    const marginR = opts?.newMargin ?? (parseFloat(String(firstStyle.mR)) || 0.5);

    const totalContentWidthInches = Math.max(2, baseWidth - marginL - marginR);
    const colGapInches = 0.35;
    const colWidthInches = currentCols > 1
      ? Math.max(1, (totalContentWidthInches - (currentCols - 1) * colGapInches) / currentCols)
      : totalContentWidthInches;

    const container = measurementRef.current;
    container.style.width = colWidthInches + 'in';
    container.style.fontFamily = currentFontFamily;
    container.style.fontSize = currentFontSize + 'pt';
    container.style.lineHeight = String(currentLineHeight);

    let sourceText = opts?.sourceContent;
    if (!sourceText) {
      // 1. First priority: Capture directly from live DOM of all .content-area elements
      const contentAreas = typeof document !== 'undefined' ? document.querySelectorAll('.content-area') : null;
      if (contentAreas && contentAreas.length > 0) {
        const liveTexts: string[] = [];
        contentAreas.forEach(ca => {
          const html = ca.innerHTML.trim();
          if (html) liveTexts.push(html);
        });
        if (liveTexts.length > 0) {
          sourceText = liveTexts.join('\n\n');
        }
      }

      // 2. Second priority: manualPages state if DOM was not present or empty
      if (!sourceText) {
        const manualKeys = Object.keys(manualPages).map(Number).filter(k => manualPages[k] && manualPages[k].trim());
        if (manualKeys.length > 0) {
          manualKeys.sort((a, b) => a - b);
          sourceText = manualKeys.map(k => manualPages[k] || '').filter(Boolean).join('\n\n');
        } else if (documentContent && documentContent.trim()) {
          sourceText = documentContent;
        } else {
          sourceText = initialContent;
        }
      }
    }

    if (!sourceText || !sourceText.trim()) return;

    const rawFormatted = formatMath(sourceText);

    // Extract blocks cleanly (preserve user numbering/content without auto-renumbering)
    const blocks: string[] = [];
    const parserDiv = document.createElement('div');
    parserDiv.innerHTML = rawFormatted;

    const extractBlocks = (parent: HTMLElement) => {
      Array.from(parent.childNodes).forEach(node => {
        if (node.nodeType === Node.ELEMENT_NODE) {
          const el = node as HTMLElement;
          const tag = el.tagName.toUpperCase();
          if (el.classList.contains('cq-item') || el.classList.contains('mcq-item') || el.classList.contains('short-item') || el.classList.contains('custom-table-container')) {
            blocks.push(el.outerHTML);
          } else if (/^(P|H[1-6]|TABLE|BLOCKQUOTE|UL|OL|LI|DIV|HR|SECTION|ARTICLE)$/.test(tag)) {
            if (el.querySelector('.cq-item, .mcq-item, .short-item, .custom-table-container')) {
              extractBlocks(el);
            } else {
              blocks.push(el.outerHTML);
            }
          } else if (tag === 'IMG' || tag === 'SVG') {
            blocks.push(el.outerHTML);
          } else if (tag !== 'BR') {
            blocks.push(`<p style="margin: 0;">${el.outerHTML}</p>`);
          }
        } else if (node.textContent && node.textContent.trim()) {
          blocks.push(`<p style="margin: 0;">${node.textContent.trim()}</p>`);
        }
      });
    };
    extractBlocks(parserDiv);

    const finalBlocks = blocks.length > 0
      ? blocks
      : rawFormatted.split(/\r?\n/).filter(l => l.trim() !== '').map(l => `<p style="margin: 0;">${l}</p>`);

    container.innerHTML = finalBlocks.map((b, i) => `<div class="measure-block" data-idx="${i}" style="margin: 0;">${b}</div>`).join('');

    const totalPageHeightPx = baseHeight * 96;

    const getBaseColH = (pIdx: number) => {
      // Header: Page 0 has full institutional header (~145px); subsequent pages have compact header (~28px)
      const pageHeaderH = (pIdx === 0) ? 145 : 28;
      const pageFooterH = 35;
      const availableH = totalPageHeightPx - (marginT * 96) - (marginB * 96) - pageHeaderH - pageFooterH;
      // Safety margin of 14px so questions at the bottom of a column never overflow into an invisible extra column
      return Math.max(150, availableH - 14);
    };

    const measureLines = container.querySelectorAll('.measure-block');
    const newPages: string[] = [];
    let currentPageBlocks: string[] = [];
    let pageIndex = 0;
    let currentColIdx = 0; // 0 to (currentCols - 1)
    let currentColH = 0;

    measureLines.forEach((line, idx) => {
      const h = (line as HTMLElement).offsetHeight || 24;
      const maxColH = getBaseColH(pageIndex);

      if (currentColH > 0 && currentColH + h > maxColH) {
        // Does not fit in current column!
        if (currentColIdx + 1 < currentCols) {
          // Advance to next column on the same page
          currentColIdx++;
          currentColH = h;
          currentPageBlocks.push(finalBlocks[idx]);
        } else {
          // All columns on this page are filled! Push current page and advance to next page
          newPages.push(currentPageBlocks.join(''));
          pageIndex++;
          currentPageBlocks = [finalBlocks[idx]];
          currentColIdx = 0;
          currentColH = h;
        }
      } else {
        // Fits in current column
        currentPageBlocks.push(finalBlocks[idx]);
        currentColH += h;
      }
    });

    if (currentPageBlocks.length > 0) {
      newPages.push(currentPageBlocks.join(''));
    }

    // Preserve user-edited numbering and content without forcing auto-renumbering
    const pagesToRender: string[] = newPages.length > 0 ? newPages : [""];
    setPaginatedPages(pagesToRender);

    const initialStyles: Record<number, any> = {};
    const initialManual: Record<number, string> = {};
    pagesToRender.forEach((p, i) => {
      initialStyles[i] = {
        ...(pageStyles[i] || pageStyles[0] || {}),
        fontFamily: currentFontFamily,
        fontSize: currentFontSize,
        lineHeight: currentLineHeight,
        columns: currentCols,
        columnRule: opts?.newColumnRule !== undefined ? opts.newColumnRule : Boolean(pageStyles[i]?.columnRule ?? pageStyles[0]?.columnRule ?? false),
        orientation: currentOrientation,
        mT: marginT,
        mB: marginB,
        mL: marginL,
        mR: marginR,
      };
      initialManual[i] = p;
    });

    setPageStyles(initialStyles);
    setManualPages(initialManual);
    setDocumentContent(sourceText);
    setRepaginateVersion(v => v + 1);
  }, [globalFontFamily, globalFontSize, globalLineHeight, pageStyles, activeEditIdx, documentContent, initialContent, manualPages]);

  // Initial pagination & sync with loaded meta
  useEffect(() => {
    // If meta.manualPages exists (i.e. document was previously saved in editor), load those exact pages directly!
    if (meta.manualPages && Object.keys(meta.manualPages).length > 0) {
      const sortedKeys = Object.keys(meta.manualPages).map(Number).sort((a, b) => a - b);
      const pages = sortedKeys.map(k => meta.manualPages[k]);
      setPaginatedPages(pages);
      setManualPages(meta.manualPages);
      if (meta.pageStyles) {
        setPageStyles(meta.pageStyles);
      }
      hasInitiallyPaginatedRef.current = true;
      return;
    }

    const currentCombined = paginatedPages.join('').replace(/<[^>]+>/g, '').trim();
    const incomingPlain = (initialContent || '').replace(/<[^>]+>/g, '').trim();
    const shouldRepaginateNewContent =
      hasInitiallyPaginatedRef.current &&
      !currentCombined &&
      incomingPlain.length > 0 &&
      Object.keys(manualPages).length <= 1;

    if (measurementRef.current && (!hasInitiallyPaginatedRef.current || paginatedPages.length === 0 || shouldRepaginateNewContent)) {
      hasInitiallyPaginatedRef.current = true;
      const contentToPaginate = (initialContent && initialContent.trim()) ? initialContent : `
        <div class="institutional-header" style="text-align: center; border-bottom: 2px solid #000; padding-bottom: 12px; margin-bottom: 16px;">
          <h1 style="font-size: 18pt; font-weight: bold; margin: 0;">${meta.institution || appName}</h1>
          <h2 style="font-size: 13pt; font-weight: bold; margin: 4px 0;">${meta.exam || 'পরীক্ষা'}</h2>
        </div>
        <p style="margin: 8px 0;"><br></p>
      `.trim();
      repaginateDocument({ sourceContent: contentToPaginate });
    }
  }, [repaginateDocument, initialContent, meta.manualPages, meta.pageStyles]);

  const renumberAllPages = useCallback(() => {
    // Auto-numbering is disabled so all question numbers remain freely editable like MS Word
  }, []);

  const pageQuestionOffsets = useMemo<QuestionIntegrityOffsets[]>(() => {
    return paginatedPages.map(() => ({ cq: 0, short: 0, mcq: 0 }));
  }, [paginatedPages]);

  const handleGlobalFontSizeChange = (sizeStr: string) => {
    const size = parseFloat(sizeStr);
    if (isNaN(size) || size < 6 || size > 72) return;
    if (typeof document !== 'undefined') {
      const contentAreas = document.querySelectorAll('.content-area');
      if (contentAreas && contentAreas.length > 0) {
        contentAreas.forEach((ca) => {
          (ca as HTMLElement).querySelectorAll<HTMLElement>('[style]').forEach((el) => {
            if (el.style.fontSize) el.style.fontSize = '';
          });
        });
        setManualPages(prev => {
          const updated = { ...prev };
          contentAreas.forEach((ca, idx) => {
            const html = (ca as HTMLElement).innerHTML?.trim();
            if (html) updated[idx] = html;
          });
          return updated;
        });
      }
    }
    setGlobalFontSize(size);
    setCursorFontSize(size);
    setFontSizeDraft(String(size));
    setPageStyles(prev => {
      const next = { ...prev };
      paginatedPages.forEach((_, i) => {
        if (applyScope === 'single' && activeEditIdx !== null && i !== activeEditIdx) return;
        next[i] = { ...(next[i] || next[0] || {}), fontSize: size };
      });
      return next;
    });
    if (applyScope !== 'single' || activeEditIdx === null) {
      repaginateDocument({ newFontSize: size });
    }
  };

  const handleGlobalLineHeightChange = (lhStr: string) => {
    const lh = parseFloat(lhStr);
    if (isNaN(lh) || lh < 0.8 || lh > 4) return;
    if (typeof document !== 'undefined') {
      const contentAreas = document.querySelectorAll('.content-area');
      if (contentAreas && contentAreas.length > 0) {
        setManualPages(prev => {
          const updated = { ...prev };
          contentAreas.forEach((ca, idx) => {
            const html = (ca as HTMLElement).innerHTML?.trim();
            if (html) updated[idx] = html;
          });
          return updated;
        });
      }
    }
    setGlobalLineHeight(lh);
    if (applyScope === 'all' || activeEditIdx === null) {
      paginatedPages.forEach((_, i) => updatePageStyle(i, 'lineHeight', lh));
      repaginateDocument({ newLineHeight: lh });
    } else {
      updatePageStyle(activeEditIdx, 'lineHeight', lh);
    }
  };

  // ✅ Word-style Smart Font Size: If text is selected, change ONLY the selected text/line/letter;
  // If no text selected, change global page font size!
  const handleSmartFontSizeChange = (sizeVal: number | string) => {
    const pt = parseFloat(String(sizeVal));
    if (isNaN(pt) || pt < 6 || pt > 72) return;

    // 1. Try applying to user-selected text (or saved selection if input stole focus)
    const sel = window.getSelection();
    let activeRange: Range | null = null;
    if (sel && sel.rangeCount > 0 && !sel.isCollapsed && sel.toString().trim()) {
      activeRange = sel.getRangeAt(0);
    } else if (
      savedSelectionRangeRef.current &&
      !savedSelectionRangeRef.current.collapsed &&
      savedSelectionRangeRef.current.commonAncestorContainer.isConnected
    ) {
      activeRange = savedSelectionRangeRef.current;
    }

    if (activeRange) {
      let container: Node | null = activeRange.commonAncestorContainer;
      let isInContentArea = false;
      while (container) {
        if (container.nodeType === Node.ELEMENT_NODE && (container as HTMLElement).classList?.contains('content-area')) {
          isInContentArea = true;
          break;
        }
        container = container.parentNode;
      }

      if (isInContentArea) {
        try {
          const rootContentArea = (container as HTMLElement);
          const textNodes: Text[] = [];
          const walker = document.createTreeWalker(
            activeRange.commonAncestorContainer.nodeType === Node.TEXT_NODE
              ? activeRange.commonAncestorContainer.parentNode || rootContentArea
              : activeRange.commonAncestorContainer,
            NodeFilter.SHOW_TEXT
          );
          let cur: Node | null = walker.nextNode();
          while (cur) {
            const t = cur as Text;
            if (t.nodeValue && t.nodeValue.length > 0 && activeRange.intersectsNode(t)) {
              textNodes.push(t);
            }
            cur = walker.nextNode();
          }

          if (textNodes.length > 0) {
            const wrappedSpans: HTMLElement[] = [];
            const startContainer = activeRange.startContainer;
            const startOffset = activeRange.startOffset;
            const endContainer = activeRange.endContainer;
            const endOffset = activeRange.endOffset;

            textNodes.forEach((t) => {
              let target: Text = t;
              if (target === endContainer && endOffset < target.length) {
                target.splitText(endOffset);
              }
              if (target === startContainer && startOffset > 0 && startOffset < target.length) {
                target = target.splitText(startOffset);
              }
              if (!target.nodeValue || target.nodeValue.trim() === '') return;

              const parent = target.parentElement;
              if (parent && parent.tagName === 'SPAN' && parent.childNodes.length === 1) {
                parent.style.fontSize = `${pt}pt`;
                wrappedSpans.push(parent);
              } else {
                const span = document.createElement('span');
                span.style.fontSize = `${pt}pt`;
                target.parentNode?.insertBefore(span, target);
                span.appendChild(target);
                wrappedSpans.push(span);
              }
            });

            if (wrappedSpans.length > 0) {
              const newRange = document.createRange();
              newRange.setStartBefore(wrappedSpans[0]);
              newRange.setEndAfter(wrappedSpans[wrappedSpans.length - 1]);
              if (sel) {
                sel.removeAllRanges();
                sel.addRange(newRange);
              }
              savedSelectionRangeRef.current = newRange.cloneRange();
              setCursorFontSize(pt);
              setFontSizeDraft(String(pt));
              rootContentArea.dispatchEvent(new Event('input', { bubbles: true }));
              const allAreas = document.querySelectorAll('.content-area');
              if (allAreas.length > 0) {
                setManualPages(prev => {
                  const updated = { ...prev };
                  allAreas.forEach((ca, idx) => {
                    const html = (ca as HTMLElement).innerHTML?.trim();
                    if (html) updated[idx] = html;
                  });
                  return updated;
                });
              }
              return;
            }
          }
        } catch (e) {
          console.warn('Smart font size error:', e);
        }
      }
    }

    // 2. Fallback: if no text selected, change global font size
    setCursorFontSize(pt);
    handleGlobalFontSizeChange(String(pt));
  };

  const handleAddNextPage = (initialContent = "") => {
    setPaginatedPages(prev => {
      const nextIdx = prev.length;
      setManualPages(mp => ({ ...mp, [nextIdx]: initialContent }));
      setPageStyles(ps => ({ ...ps, [nextIdx]: { ...(ps[0] || {}) } }));
      setActiveEditIdx(nextIdx);
      return [...prev, initialContent];
    });
  };

  const handleRemoveEmptyPage = (pageIndex: number) => {
    if (pageIndex === 0) return;
    setPaginatedPages(prev => prev.filter((_, i) => i !== pageIndex));
    setManualPages(prev => {
      const next = { ...prev };
      delete next[pageIndex];
      return next;
    });
    setActiveEditIdx(Math.max(0, pageIndex - 1));
  };

  const handleFocusPage = (pageIndex: number, position: 'start' | 'end') => {
    setActiveEditIdx(pageIndex);
    setTimeout(() => {
      const targetArea = document.querySelector(`.paper-idx-${pageIndex} .content-area`) as HTMLElement | null;
      if (!targetArea) return;
      targetArea.focus();
      const sel = window.getSelection();
      if (!sel) return;
      const range = document.createRange();
      range.selectNodeContents(targetArea);
      range.collapse(position === 'start');
      sel.removeAllRanges();
      sel.addRange(range);
    }, 40);
  };

  const handleSyncPageContent = (pageIndex: number, content: string) => {
    setManualPages(prev => {
      const updated = { ...prev, [pageIndex]: content };
      const sortedKeys = Object.keys(updated).map(Number).sort((a, b) => a - b);
      const full = sortedKeys.map(k => updated[k] || '').filter(Boolean).join('\n\n');
      setDocumentContent(full);
      return updated;
    });
  };

  const computeAutoFileName = useCallback((cId: string, subj: string, chap: string, ex: string) => {
    const classLabel = getClassLabel(cId);
    const parts = [
      classLabel ? `${classLabel} শ্রেণি` : (cId ? `${cId} শ্রেণি` : ''),
      subj || '',
      chap || '',
      ex || ''
    ].map(s => String(s).trim()).filter(Boolean);
    return parts.length > 0 ? parts.join(' - ') : (ex || 'প্রশ্নপত্র');
  }, []);

  const handleOpenSaveModal = () => {
    const cId = String(effectiveMeta.classId || '');
    const subj = effectiveMeta.subject || '';
    const chap = effectiveMeta.chapter || '';
    const ex = effectiveMeta.exam || 'সাপ্তাহিক পরীক্ষা';
    setSaveClassId(cId);
    setSaveSubject(subj);
    setSaveChapter(chap);
    setSaveExamCategory(ex);
    setSaveFileName(computeAutoFileName(cId, subj, chap, ex));
    setSaveModalOpen(true);
  };

  const handleConfirmSave = async () => {
    setSaving(true);
    try {
      const contentAreas = typeof document !== 'undefined' ? document.querySelectorAll('.content-area') : null;
      let fullText = '';
      const capturedManualPages: Record<number, string> = {};
      if (contentAreas && contentAreas.length > 0) {
        const liveTexts: string[] = [];
        contentAreas.forEach((ca, idx) => {
          const html = ca.innerHTML.trim();
          capturedManualPages[idx] = html;
          if (html) liveTexts.push(html);
        });
        if (liveTexts.length > 0) {
          fullText = liveTexts.join('\n\n');
        }
      }
      if (!fullText) {
        const sortedKeys = Object.keys(manualPages).map(Number).sort((a, b) => a - b);
        fullText = sortedKeys.map(k => manualPages[k] || '').filter(Boolean).join('\n\n');
      }

      const finalFileName = (saveFileName || computeAutoFileName(saveClassId, saveSubject, saveChapter, saveExamCategory)).trim();
      const finalPages = Object.keys(capturedManualPages).length > 0 ? capturedManualPages : manualPages;

      if (saveTarget === 'library_pdf') {
        if (!db) {
          throw new Error('সার্ভার সংযোগ পাওয়া যায়নি');
        }
        const papers = Array.from(document.querySelectorAll('.paper')) as HTMLElement[];
        if (papers.length === 0) {
          throw new Error('প্রিন্ট পৃষ্ঠা পাওয়া যায়নি');
        }
        const selectedFont = pageStyles[0]?.fontFamily || "'Kalpurush', sans-serif";
        const pdfDataUri = await generatePdfDataUriFromElements(papers, 850_000, selectedFont);
        const cleanFileName = finalFileName.toLowerCase().endsWith('.pdf') ? finalFileName : `${finalFileName}.pdf`;

        await Promise.race([
          addDoc(collection(db, 'pdf-sheets'), {
            category: 'question',
            classId: saveClassId || meta.classId || '10',
            subject: saveSubject || meta.subject || 'সাধারণ',
            chapterName: saveChapter || meta.chapter || finalFileName,
            fileName: cleanFileName,
            pdfUrl: pdfDataUri,
            uploadedAt: serverTimestamp(),
            userId: user?.uid || '',
          }),
          new Promise<void>((resolve) => setTimeout(resolve, 6000)),
        ]);

        if (db && user?.uid) {
          incrementChapterStat({ db, userId: user.uid, classId: saveClassId || meta.classId || '10', subject: saveSubject || meta.subject || 'সাধারণ', chapters: splitChapterList(saveChapter || meta.chapter || finalFileName), field: 'savedPdfCount' }).then(() => emitChapterStatsUpdated());
        }
        setSaveModalOpen(false);
        toast({
          title: 'লাইব্রেরিতে সরাসরি PDF হিসেবে সেভ হয়েছে ✓',
          description: `"${cleanFileName}" সরাসরি PDF আকারে যুক্ত হয়েছে — কখনো এডিটরে যাবে না, সরাসরি দেখা ও প্রিন্ট করা যাবে।`,
        });
        return;
      }

      // 1. If DB or Both
      if (saveTarget === 'db' || saveTarget === 'both') {
        await onSave(fullText, pageStyles, {
          fileName: finalFileName,
          manualPages: finalPages,
          exam: saveExamCategory || effectiveMeta.exam,
          isEditorSaved: true,
          metaUpdates: {
            classId: saveClassId || effectiveMeta.classId,
            subject: saveSubject || effectiveMeta.subject,
            chapter: saveChapter || effectiveMeta.chapter,
            exam: saveExamCategory || effectiveMeta.exam,
          }
        });
      }

      setSaveModalOpen(false);

      // 2. If PDF or Both
      if (saveTarget === 'pdf' || saveTarget === 'both') {
        if (typeof document !== 'undefined') {
          document.title = finalFileName.replace(/\.pdf$/i, '');
        }
        // Do NOT trigger toast here so it doesn't get captured by the print dialog
        setTimeout(() => {
          window.print();
        }, 300);
      } else {
        toast({
          title: 'সফলভাবে সংরক্ষিত! 💾',
          description: 'প্রশ্নপত্রটি আপনার প্রশ্নব্যাংকে অক্ষুণ্ণ ফরম্যাটে সংরক্ষিত হয়েছে।',
        });
      }
    } catch (err: any) {
      toast({ variant: 'destructive', title: 'ত্রুটি', description: err.message || 'সেভ করা সম্ভব হয়নি।' });
    } finally {
      setSaving(false);
    }
  };

  // Direct save from Word-like editor into Question Bank
  // Extracts live questions from Word DOM (or falls back to structured questions), stripping all answers so ONLY questions save!
  const handleSaveToQuestionBankFromWord = async () => {
    try {
      const targetClassId = String(saveClassId || effectiveMeta.classId || '').trim();
      const targetSubject = (saveSubject || effectiveMeta.subject || '').trim();
      if (!targetClassId || !targetSubject) {
        setSidebarOpen(true);
        setSidebarMetaOpen(true);
        toast({
          variant: 'destructive',
          title: 'শ্রেণি ও বিষয় নির্বাচন করুন',
          description: 'প্রশ্ন ব্যাংকে সংরক্ষণের আগে বাম পাশের ড্রপডাউন থেকে শ্রেণি ও বিষয় নির্বাচন করুন।'
        });
        return;
      }

      type ExtractedBankItem = {
        type: 'creative' | 'short' | 'mcq';
        content: string;
        options?: string[];
        imageUrl?: string;
      };

      const extractedFromDom: ExtractedBankItem[] = [];
      if (typeof document !== 'undefined') {
        const contentAreas = Array.from(document.querySelectorAll('.content-area')) as HTMLElement[];
        const extractFromItemElement = (el: HTMLElement): ExtractedBankItem | null => {
          const clone = el.cloneNode(true) as HTMLElement;
          const img = clone.querySelector('img');
          const imgUrl = img?.getAttribute('src') || undefined;
          clone.querySelectorAll('.question-answer-box, .answer-box, .question-diagram, .table-delete-btn, .callout-delete-btn').forEach(n => n.remove());

          if (el.classList.contains('mcq-item')) {
            const qPara = clone.querySelector('.mcq-question') as HTMLElement | null;
            qPara?.querySelector('.q-num')?.remove();
            const qText = stripQuestionAnswersComplete(qPara ? (qPara.innerText || qPara.textContent || '') : '');
            const optEls = Array.from(clone.querySelectorAll('.mcq-options-row > div, .mcq-options-row > span')) as HTMLElement[];
            const opts = optEls
              .map(o => (o.innerText || o.textContent || '').replace(/^\s*\(?[ক-ঘa-d][.)\]]\s*/i, '').trim())
              .filter(Boolean);
            const fullMcqContent = opts.length > 0
              ? `${qText}\n${opts.map((o, idx) => `(${['ক', 'খ', 'গ', 'ঘ'][idx] || String.fromCharCode(97 + idx)}) ${o}`).join('\n')}`
              : qText;
            if (!fullMcqContent.trim()) return null;
            return { type: 'mcq', content: fullMcqContent, options: opts, ...(imgUrl ? { imageUrl: imgUrl } : {}) };
          }

          const isCq = el.classList.contains('cq-item');
          const cleanText = stripQuestionAnswersComplete(clone.innerHTML || clone.innerText || '')
            .replace(/^[০-৯\d]+\s*[।.)]\s*/, '')
            .trim();
          if (!cleanText) return null;
          return {
            type: isCq ? 'creative' : 'short',
            content: cleanText,
            ...(imgUrl ? { imageUrl: imgUrl } : {}),
          };
        };

        for (const ca of contentAreas) {
          const structuredItems = Array.from(ca.querySelectorAll('.cq-item, .short-item, .mcq-item')) as HTMLElement[];
          if (structuredItems.length > 0) {
            for (const itemEl of structuredItems) {
              const extracted = extractFromItemElement(itemEl);
              if (extracted) extractedFromDom.push(extracted);
            }
          } else {
            // Loose Word paragraphs edited manually or pasted cleanly
            const clone = ca.cloneNode(true) as HTMLElement;
            clone.querySelectorAll('.question-answer-box, .answer-box').forEach(n => n.remove());
            const rawLines = (clone.innerText || '').trim();
            if (rawLines) {
              const parsed = parseGeneratedQuestions(rawLines);
              for (const pq of parsed) {
                const qClean = stripQuestionAnswersComplete(pq.content);
                if (qClean) {
                  extractedFromDom.push({
                    type: pq.type === 'mcq' ? 'mcq' : pq.type === 'creative' ? 'creative' : 'short',
                    content: qClean,
                  });
                }
              }
            }
          }
        }
      }

      const sourceList: ExtractedBankItem[] = extractedFromDom.length > 0
        ? extractedFromDom
        : (questions || [])
            .map(q => ({
              type: (q.type === 'mcq' ? 'mcq' : q.type === 'short' ? 'short' : 'creative') as 'creative' | 'short' | 'mcq',
              content: stripQuestionAnswersComplete(q.content || ''),
              options: q.options || [],
              imageUrl: (q as any).imageUrl,
            }))
            .filter(q => q.content.length > 0);

      if (sourceList.length === 0) {
        toast({
          variant: 'destructive',
          title: 'কোনো প্রশ্ন পাওয়া যায়নি',
          description: 'প্রশ্ন ব্যাংকে সংরক্ষণ করার জন্য উপযুক্ত প্রশ্ন টেক্সট প্রয়োজন।'
        });
        return;
      }

      const rawSelectedChap = (saveChapter || effectiveMeta.chapter || '').trim();
      const selectedChapList = rawSelectedChap ? rawSelectedChap.split(',').map((s: string) => s.trim()).filter(Boolean) : [];
      const allSubjChaps: string[] = getChaptersForSubject(targetClassId, targetSubject);
      const fallbackChap = selectedChapList[0] || allSubjChaps[0] || '১ম অধ্যায়';

      const pickBestChapter = (text: string, opts: string[], candidates: string[], fb: string): string => {
        if (!candidates || candidates.length === 0) return fb;
        const full = (text + ' ' + (opts || []).join(' ')).normalize('NFC').toLowerCase();
        let best = fb;
        let bestScore = 0;
        for (const ch of candidates) {
          const title = ch.replace(/^[^:ঃ]+[:ঃ]\s*/, '').trim().normalize('NFC').toLowerCase();
          const words = title.split(/[\s,।:ঃ;()\-–—]+/).filter((w: string) => w.length >= 2 && w !== 'এবং' && w !== 'ও');
          let score = 0;
          for (const w of words) {
            if (full.includes(w)) score += w.length;
          }
          if (score > bestScore) {
            bestScore = score;
            best = ch;
          }
        }
        return best;
      };

      const itemsToSave = sourceList.map(q => {
        const opts = q.options || [];
        let resolvedChap = fallbackChap;
        if (selectedChapList.length === 1) {
          resolvedChap = selectedChapList[0];
        } else if (selectedChapList.length > 1) {
          resolvedChap = pickBestChapter(q.content, opts, selectedChapList, selectedChapList[0]);
        } else if (allSubjChaps.length > 0) {
          resolvedChap = pickBestChapter(q.content, opts, allSubjChaps, fallbackChap);
        }
        return {
          classId: targetClassId,
          subject: targetSubject,
          chapter: resolvedChap,
          type: q.type,
          content: q.content,
          options: opts,
          ...(q.imageUrl ? { imageUrl: q.imageUrl } : {}),
          source: 'word-editor'
        };
      });

      const res = addQuestionsToBank(itemsToSave, db);
      invalidateQuestionBankStatsCache();
      emitChapterStatsUpdated();
      const syncRes = await res.syncPromise;
      toast({
        title: syncRes.synced ? 'মূল সার্ভারে সংরক্ষিত! ☁️📥' : 'লোকাল ক্যাশে সংরক্ষিত',
        description: syncRes.synced
          ? `মোট ${toBengaliNumber(res.addedCount)}টি প্রশ্ন (উত্তর বাদে শুধু প্রশ্ন) কেন্দ্রীয় ক্লাউড সার্ভার ও প্রশ্ন ব্যাংকে সেভ হয়েছে।`
          : `মোট ${toBengaliNumber(res.addedCount)}টি প্রশ্ন (উত্তর বাদে শুধু প্রশ্ন) লোকালে সেভ হয়েছে (সার্ভার সংযোগ: ${syncRes.error || 'অপেক্ষমাণ'})।`
      });
    } catch (err: any) {
      toast({
        variant: 'destructive',
        title: 'সংরক্ষণ ব্যর্থ হয়েছে',
        description: err?.message || 'প্রশ্ন ব্যাংকে সেভ করা যায়নি।'
      });
    }
  };

  const getDocumentFileName = useCallback(() => {
    const classLabel = getClassLabel(effectiveMeta.classId);
    const parts = [
      classLabel ? `${classLabel} শ্রেণি` : '',
      effectiveMeta.subject || '',
      effectiveMeta.chapter || '',
      effectiveMeta.exam || 'পরীক্ষা'
    ].map(s => String(s).trim()).filter(Boolean);
    return parts.length > 0 ? parts.join(' - ') : (effectiveMeta.exam || 'প্রশ্নপত্র');
  }, [effectiveMeta.classId, effectiveMeta.subject, effectiveMeta.chapter, effectiveMeta.exam]);

  useEffect(() => {
    const fileName = getDocumentFileName();
    if (fileName && typeof document !== 'undefined') {
      document.title = fileName;
    }
    return () => {
      if (typeof document !== 'undefined') {
        document.title = appName || 'টপ গ্রেড টিউটোরিয়ালস';
      }
    };
  }, [getDocumentFileName, appName]);

  const handlePrint = useCallback(() => {
    const fileName = getDocumentFileName();
    if (fileName && typeof document !== 'undefined') {
      document.title = fileName;
    }
    window.print();
  }, [getDocumentFileName]);

  const handleAiGenerateQuestions = async () => {
    if (!effectiveMeta.classId || !effectiveMeta.subject) {
      setSidebarOpen(true);
      setSidebarMetaOpen(true);
      toast({ variant: 'destructive', title: 'তথ্য দিন', description: 'বাম পাশ থেকে শ্রেণি ও বিষয় নির্বাচন করুন।' });
      return;
    }
    setAiGenerating(true);
    try {
      const chosenPrintItems = printBoardSpecs
        ? printBoardSpecs
            .filter(s => (aiBoardSelection[s.id] || 0) > 0)
            .map(s => ({
              id: s.id,
              serial: s.serial,
              label: s.label,
              promptDirective: s.promptDirective,
              itemType: s.itemType,
              count: aiBoardSelection[s.id] || s.defaultCount,
            }))
        : undefined;

      const printDiagramCountsPayload =
        totalPrintDiagramQuestionsCount > 0
          ? {
              creative: aiDiagramTypes.includes('creative') ? Math.max(1, Number(aiDiagramCounts.creative) || 1) : 0,
              mcq: aiDiagramTypes.includes('mcq') ? Math.max(1, Number(aiDiagramCounts.mcq) || 1) : 0,
              short: aiDiagramTypes.includes('short') ? Math.max(1, Number(aiDiagramCounts.short) || 1) : 0,
            }
          : undefined;

      const res = await generatePracticeQuestions({
        classId: effectiveMeta.classId,
        subject: effectiveMeta.subject,
        chapter: effectiveMeta.chapter || 'গুরুত্বপূর্ণ অধ্যায়সমূহ',
        type: aiType,
        count: chosenPrintItems && chosenPrintItems.length > 0
          ? chosenPrintItems.reduce((s, it) => s + it.count, 0)
          : aiCount,
        institutionName: effectiveMeta.institution || appName,
        difficulty: aiDifficulty,
        includeDiagrams: totalPrintDiagramQuestionsCount > 0,
        includeAnswers: aiIncludeAnswers,
        diagramQuestionTypes: totalPrintDiagramQuestionsCount > 0 ? aiDiagramTypes : undefined,
        diagramQuestionCounts: printDiagramCountsPayload,
        focusInstruction: aiTopic.trim(),
        selectedBoardItems: chosenPrintItems && chosenPrintItems.length > 0 ? chosenPrintItems : undefined,
      });

      if (!res.questions || res.questions.length === 0) {
        throw new Error('কোনো প্রশ্ন জেনারেট হয়নি।');
      }

      const newHtmlBlocks = res.questions.map((q, i) => {
        return formatQuestionToBoardStandardHtml(
          q.formattedText,
          questions.length + i,
          Boolean(isEnglish),
          q.type,
          q.imageUrl || q.diagramSvg,
          q.answer
        );
      }).join('\n\n');

      const updated = documentContent ? (documentContent + '\n\n' + newHtmlBlocks) : newHtmlBlocks;
      setDocumentContent(updated);
      repaginateDocument({ sourceContent: updated });
      if (db && user?.uid) {
        const breakdown = {
          mcq: res.questions.filter((q: any) => q.type === 'mcq').length,
          cq: res.questions.filter((q: any) => q.type === 'creative').length,
          short: res.questions.filter((q: any) => q.type !== 'mcq' && q.type !== 'creative').length,
        };
        logAiGeneration({ db, userId: user.uid, classId: effectiveMeta.classId || '10', subject: effectiveMeta.subject || '', chapters: splitChapterList(effectiveMeta.chapter), mode: 'question', breakdown, totalGenerated: res.questions.length, title: 'প্রিন্ট ভিউ AI প্রশ্ন' }).then(() => emitChapterStatsUpdated());
      }
      setAiModalOpen(false);
      toast({ title: 'প্রশ্ন তৈরি সম্পন্ন!', description: `মোট ${res.questions.length}টি প্রশ্ন ডকুমেন্টে যুক্ত হয়েছে।` });
    } catch (err: any) {
      toast({ variant: 'destructive', title: 'ত্রুটি', description: err.message || 'AI প্রশ্ন তৈরি ব্যর্থ হয়েছে।' });
    } finally {
      setAiGenerating(false);
    }
  };

  const currentPaperStyle = pageStyles[activeEditIdx !== null ? activeEditIdx : 0] || pageStyles[0] || {};
  const currentCols = currentPaperStyle.columns || 1;
  const currentColumnRule = Boolean(currentPaperStyle.columnRule);
  const currentOrientation = currentPaperStyle.orientation || 'portrait';
  const currentPageSize = currentPaperStyle.pageSize || 'a4';
  const currentPageBorder = currentPaperStyle.border || 'none';
  const currentMarginL = currentPaperStyle.mL !== undefined ? currentPaperStyle.mL : (parseFloat(String(printSettings.marginLeft)) || 0.5);
  const currentMarginR = currentPaperStyle.mR !== undefined ? currentPaperStyle.mR : (parseFloat(String(printSettings.marginRight)) || 0.5);
  const currentBaseWidth = currentPageSize === 'letter' ? 8.5 : currentPageSize === 'legal' ? 8.5 : 8.27;
  const currentBaseHeight = currentPageSize === 'letter' ? 11.0 : currentPageSize === 'legal' ? 14.0 : 11.69;
  const currentPaperWidth = currentOrientation === 'landscape' ? currentBaseHeight : currentBaseWidth;

  return (
    <div className="print-view-container flex flex-col h-screen fixed inset-0 top-0 left-0 bg-slate-100 z-[40] font-kalpurush overflow-hidden select-none">
      {/* Invisible measurement container */}
      <div ref={measurementRef} style={{ position: 'absolute', top: -99999, left: -99999, visibility: 'hidden', pointerEvents: 'none' }} />

      {/* ── Top Header Toolbar ── */}
      <header className="no-print bg-white border-b shrink-0 shadow-sm z-50 select-none">
        {/* Tier 1 / Main Row: Always fits perfectly on both mobile and desktop */}
        <div className="h-11 md:h-12 flex items-center justify-between px-2.5 sm:px-4 gap-1 sm:gap-2">
          {/* Left: Sidebar toggle + Back to Editor + Bank Actions */}
          <div className="flex items-center gap-1 sm:gap-1.5 shrink-0">
            <Button
              variant="ghost"
              size="icon"
              onClick={() => setSidebarOpen(prev => !prev)}
              className="h-8 w-8 text-slate-600 hover:text-slate-900 shrink-0"
              title={sidebarOpen ? "সাইড মেনুবার লুকান" : "সাইড মেনুবার দেখান"}
            >
              {sidebarOpen ? <PanelLeftClose className="w-4 h-4" /> : <PanelLeftOpen className="w-4 h-4" />}
            </Button>
            <Button 
              variant="outline" 
              size="sm" 
              onClick={onBack} 
              className="h-8 gap-1 font-bold border-indigo-200 text-indigo-800 bg-indigo-50/70 hover:bg-indigo-100 px-2 sm:px-2.5 shrink-0 text-xs" 
              title="মেইন এডিটরে ফিরে যান"
            >
              <ArrowLeft className="w-3.5 h-3.5" /> <span><span className="hidden sm:inline">মেইন </span>এডিটর</span>
            </Button>
            <Link href="/my-questions" className="hidden sm:inline-flex">
              <Button 
                variant="outline" 
                size="sm" 
                className="h-8 gap-1 font-bold border-slate-300 text-slate-700 bg-white hover:bg-slate-50 px-2 sm:px-2.5 shrink-0 text-xs" 
                title="আমার লাইব্রেরিতে যান"
              >
                <Library className="w-3.5 h-3.5 text-indigo-600" /> <span className="hidden md:inline">লাইব্রেরি</span>
              </Button>
            </Link>
            <Link href="/question-bank" className="hidden sm:inline-flex">
              <Button 
                variant="outline" 
                size="sm" 
                className="h-8 gap-1 font-bold border-indigo-200 text-indigo-700 bg-white hover:bg-indigo-50 px-2 sm:px-2.5 shrink-0 text-xs" 
                title="প্রশ্ন ব্যাংকে যান"
              >
                <BrainCircuit className="w-3.5 h-3.5 text-indigo-600" /> <span className="hidden md:inline">প্রশ্ন ব্যাংক</span>
              </Button>
            </Link>
            <Button 
              size="sm" 
              variant="outline"
              onClick={handleSaveToQuestionBankFromWord} 
              className="h-8 gap-1 font-bold border-indigo-300 text-indigo-800 bg-indigo-50/80 hover:bg-indigo-100 px-2 sm:px-2.5 shrink-0 text-xs shadow-2xs" 
              title="বর্তমান এডিটর থেকে সরাসরি সেন্ট্রাল প্রশ্ন ব্যাংকে সেভ করুন"
            >
              <BrainCircuit className="w-3.5 h-3.5 text-indigo-600" /> <span className="hidden md:inline">প্রশ্ন ব্যাংকে সেভ</span>
            </Button>
          </div>

          {/* Desktop Middle Tools (Font, Zoom, Ruler, Page Count) */}
          <div className="hidden md:flex items-center gap-1.5 sm:gap-2 shrink min-w-0">
            {/* Font Size +/- */}
            <div className="flex items-center bg-slate-100 rounded-lg p-0.5 border border-slate-200 gap-0.5 shrink-0" title="ফন্ট সাইজ পরিবর্তন করুন">
              <button
                type="button"
                onMouseDown={e => e.preventDefault()}
                onClick={() => {
                  const base = parseFloat(fontSizeDraft) || cursorFontSize || globalFontSize;
                  const newSize = Math.max(6, Math.round((base - 0.5) * 10) / 10);
                  setFontSizeDraft(String(newSize));
                  handleSmartFontSizeChange(newSize);
                }}
                className="p-1 hover:bg-white rounded text-slate-600 transition-colors font-bold text-xs"
                title="ফন্ট ছোট করুন"
              >−</button>
              <input
                type="number"
                min={6} max={72} step={0.5}
                value={fontSizeDraft || (cursorFontSize ?? globalFontSize)}
                onFocus={() => { isEditingFontSizeRef.current = true; }}
                onChange={e => {
                  const v = e.target.value;
                  setFontSizeDraft(v);
                  const num = parseFloat(v);
                  if (!isNaN(num) && num >= 6 && num <= 72 && !v.endsWith('.')) {
                    handleSmartFontSizeChange(num);
                  }
                }}
                onBlur={e => {
                  isEditingFontSizeRef.current = false;
                  if (e.target.value) handleSmartFontSizeChange(e.target.value);
                }}
                onKeyDown={e => {
                  if (e.key === 'Enter' && (e.target as HTMLInputElement).value) {
                    isEditingFontSizeRef.current = false;
                    handleSmartFontSizeChange((e.target as HTMLInputElement).value);
                  }
                }}
                className="w-10 text-center text-[11px] font-bold bg-transparent border-none outline-none text-slate-800 no-arrows"
                title="ফন্ট সাইজ লিখুন (pt)"
              />
              <span className="text-[9px] text-slate-500 font-bold pr-0.5">pt</span>
              <button
                type="button"
                onMouseDown={e => e.preventDefault()}
                onClick={() => {
                  const base = parseFloat(fontSizeDraft) || cursorFontSize || globalFontSize;
                  const newSize = Math.min(72, Math.round((base + 0.5) * 10) / 10);
                  setFontSizeDraft(String(newSize));
                  handleSmartFontSizeChange(newSize);
                }}
                className="p-1 hover:bg-white rounded text-slate-600 transition-colors font-bold text-xs"
                title="ফন্ট বড় করুন"
              >+</button>
            </div>

            {/* Zoom controls with Fit to screen */}
            <div className="flex items-center bg-slate-100 rounded-lg p-0.5 border border-slate-200 shrink-0">
              <button
                type="button"
                onClick={() => setPreviewZoom(Math.max(50, effectiveZoom - 10))}
                className="p-1 hover:bg-white rounded text-slate-600 transition-colors"
                title="জুম কমান"
              >
                <ZoomOut className="w-3.5 h-3.5" />
              </button>
              <button
                type="button"
                onClick={handleFitToScreen}
                className="text-[11px] font-bold px-1.5 py-0.5 rounded text-indigo-700 bg-indigo-50/80 hover:bg-indigo-100 transition-colors"
                title="স্ক্রিনে ফিট করুন"
              >
                ফিট
              </button>
              <button
                type="button"
                onClick={() => setPreviewZoom(100)}
                className="text-[11px] font-bold px-1.5 min-w-[45px] text-center text-slate-700 hover:text-indigo-600 cursor-pointer transition-colors"
                title="ক্লিক করে ১০০% রিসেট করুন"
              >
                {toBengaliNumber(effectiveZoom)}%
              </button>
              <button
                type="button"
                onClick={() => setPreviewZoom(Math.min(200, effectiveZoom + 10))}
                className="p-1 hover:bg-white rounded text-slate-600 transition-colors"
                title="জুম বাড়ান"
              >
                <ZoomIn className="w-3.5 h-3.5" />
              </button>
            </div>

            {/* Ruler Toggle */}
            <Button
              variant={showRuler ? "secondary" : "ghost"}
              size="sm"
              onClick={() => setShowRuler(prev => !prev)}
              className={cn("h-8 text-xs font-bold gap-1 px-2.5", showRuler && "bg-indigo-100 text-indigo-700")}
              title="রুলার দেখান / লুকান"
            >
              <Ruler className="w-3.5 h-3.5" />
              <span>রুলার</span>
            </Button>

            {/* Page Count */}
            <div className="text-[11px] font-bold text-slate-600 bg-slate-100 px-2 py-1 rounded-md border border-slate-200 shrink-0">
              পাতা: {toBengaliNumber(paginatedPages.length)}
            </div>
          </div>

          {/* Right: Save & Print (ALWAYS 100% visible on both mobile and desktop!) */}
          <div className="flex items-center gap-1 sm:gap-2 shrink-0 ml-auto">
            <Button
              size="sm"
              onClick={() => {
                setSaveTarget('library_pdf');
                handleOpenSaveModal();
              }}
              disabled={saving}
              className="h-8 gap-1 font-bold bg-rose-600 hover:bg-rose-700 text-white px-2 sm:px-3 shrink-0 text-xs shadow-xs"
              title="সরাসরি PDF হিসেবে লাইব্রেরিতে সেভ করুন (এডিটরে যাবে না)"
            >
              {saving ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <FileText className="w-3.5 h-3.5" />} <span className="hidden xs:inline">PDF সেভ</span><span className="xs:hidden">PDF</span>
            </Button>
            <Button 
              size="sm" 
              onClick={() => {
                setSaveTarget('both');
                handleOpenSaveModal();
              }} 
              disabled={saving} 
              className="h-8 gap-1 font-bold bg-green-600 hover:bg-green-700 text-white px-2 sm:px-3.5 shrink-0 text-xs shadow-xs" 
              title="সেভ ও PDF তৈরি করুন"
            >
              {saving ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Save className="w-3.5 h-3.5" />} <span className="hidden xs:inline">সেভ ও PDF</span><span className="xs:hidden">সেভ</span>
            </Button>
            <Button 
              size="sm" 
              onClick={handlePrint} 
              className="h-8 gap-1 font-bold bg-indigo-600 hover:bg-indigo-700 text-white px-2 sm:px-3.5 shrink-0 text-xs shadow-xs" 
              title="প্রিন্ট করুন"
            >
              <Printer className="w-3.5 h-3.5" /> <span>প্রিন্ট</span>
            </Button>
          </div>
        </div>

        {/* Tier 2 / Mobile-only Formatting & Zoom Bar: 100% visible, perfectly sized */}
        <div className="flex md:hidden items-center justify-between px-2.5 sm:px-4 py-1 bg-slate-50 border-t border-slate-200 text-xs gap-1">
          {/* Mobile Font Size +/- */}
          <div className="flex items-center bg-white rounded-md p-0.5 border border-slate-300 gap-0.5 shrink-0">
            <button
              type="button"
              onMouseDown={e => e.preventDefault()}
              onClick={() => {
                const base = parseFloat(fontSizeDraft) || cursorFontSize || globalFontSize;
                const newSize = Math.max(6, Math.round((base - 0.5) * 10) / 10);
                setFontSizeDraft(String(newSize));
                handleSmartFontSizeChange(newSize);
              }}
              className="p-1 hover:bg-slate-100 rounded text-slate-700 font-black text-xs"
              title="ফন্ট ছোট করুন"
            >−</button>
            <input
              type="number"
              min={6} max={72} step={0.5}
              value={fontSizeDraft || (cursorFontSize ?? globalFontSize)}
              onFocus={() => { isEditingFontSizeRef.current = true; }}
              onChange={e => setFontSizeDraft(e.target.value)}
              onBlur={e => {
                isEditingFontSizeRef.current = false;
                if (e.target.value) handleSmartFontSizeChange(e.target.value);
              }}
              className="w-8 text-center text-[11px] font-bold bg-transparent border-none outline-none text-slate-800 no-arrows"
              title="ফন্ট সাইজ (pt)"
            />
            <span className="text-[9px] text-slate-500 font-bold pr-0.5">pt</span>
            <button
              type="button"
              onMouseDown={e => e.preventDefault()}
              onClick={() => {
                const base = parseFloat(fontSizeDraft) || cursorFontSize || globalFontSize;
                const newSize = Math.min(72, Math.round((base + 0.5) * 10) / 10);
                setFontSizeDraft(String(newSize));
                handleSmartFontSizeChange(newSize);
              }}
              className="p-1 hover:bg-slate-100 rounded text-slate-700 font-black text-xs"
              title="ফন্ট বড় করুন"
            >+</button>
          </div>

          {/* Mobile Zoom & Fit */}
          <div className="flex items-center bg-white rounded-md p-0.5 border border-slate-300 gap-0.5 shrink-0">
            <button
              type="button"
              onClick={handleFitToScreen}
              className="text-[10px] font-bold px-1.5 py-0.5 rounded text-indigo-700 bg-indigo-50 hover:bg-indigo-100"
              title="স্ক্রিনে ফিট করুন"
            >
              ফিট
            </button>
            <button
              type="button"
              onClick={() => setPreviewZoom(Math.max(50, effectiveZoom - 10))}
              className="p-1 hover:bg-slate-100 rounded text-slate-600"
              title="জুম কমান"
            >
              <ZoomOut className="w-3 h-3" />
            </button>
            <span className="text-[10px] font-bold px-1 text-slate-700 min-w-[32px] text-center">
              {toBengaliNumber(effectiveZoom)}%
            </span>
            <button
              type="button"
              onClick={() => setPreviewZoom(Math.min(200, effectiveZoom + 10))}
              className="p-1 hover:bg-slate-100 rounded text-slate-600"
              title="জুম বাড়ান"
            >
              <ZoomIn className="w-3 h-3" />
            </button>
          </div>

          {/* Mobile Page Count & Ruler */}
          <div className="flex items-center gap-1 shrink-0">
            <button
              type="button"
              onClick={() => setShowRuler(prev => !prev)}
              className={cn("p-1.5 rounded-md border text-slate-600", showRuler ? "bg-indigo-100 border-indigo-300 text-indigo-700" : "bg-white border-slate-300")}
              title="রুলার"
            >
              <Ruler className="w-3.5 h-3.5" />
            </button>
            <div className="text-[10px] font-bold text-slate-700 bg-white px-1.5 py-1 rounded-md border border-slate-300">
              পাতা: {toBengaliNumber(paginatedPages.length)}
            </div>
          </div>
        </div>
      </header>

      {/* Main Print Body */}
      <div className="print-body-row flex-1 flex overflow-hidden relative">
        {/* Mobile backdrop for drawer sidebar */}
        {sidebarOpen && (
          <div
            className="no-print md:hidden fixed inset-0 bg-black/40 z-40 backdrop-blur-xs transition-opacity"
            onClick={() => setSidebarOpen(false)}
          />
        )}

        {/* ── Left Sidebar Menubar (Drawer on mobile, collapsible panel on desktop) ── */}
        <aside
          className={cn(
            "no-print bg-white flex flex-col shrink-0 min-h-0 overflow-hidden transition-all duration-300 font-kalpurush select-none",
            // Mobile: fixed slide-over drawer
            "fixed md:static inset-y-0 left-0 z-50 md:z-30 h-full border-r",
            "w-[85vw] max-w-[320px] md:w-80 lg:w-88 shadow-2xl md:shadow-none",
            sidebarOpen ? "translate-x-0 md:translate-x-0" : "-translate-x-full md:translate-x-0 md:w-0 md:overflow-hidden md:border-none"
          )}
        >
          {/* Mobile drawer header with close button */}
          <div className="md:hidden flex items-center justify-between px-3 py-2 border-b bg-indigo-900 text-white shrink-0">
            <span className="font-bold text-xs flex items-center gap-1.5">
              <LayoutTemplate className="w-4 h-4 text-amber-300" /> ফরম্যাটিং ও পেজ টুলস
            </span>
            <button
              type="button"
              onClick={() => setSidebarOpen(false)}
              className="p-1 rounded-md hover:bg-white/20 text-white"
            >
              <X className="w-4 h-4" />
            </button>
          </div>

          {/* শ্রেণি, বিষয় ও অধ্যায় ড্রপডাউন */}
          <div className="border-b border-slate-200 bg-slate-50/90 px-3 py-2 shrink-0">
            <button
              type="button"
              onClick={() => setSidebarMetaOpen(v => !v)}
              className="w-full flex items-center justify-between text-[11px] font-black text-indigo-900"
            >
              <span>শ্রেণি, বিষয় ও অধ্যায়</span>
              <span className="text-[10px] text-indigo-600">{sidebarMetaOpen ? 'লুকান ▲' : 'দেখান ▼'}</span>
            </button>
            {sidebarMetaOpen && (() => {
              const curClassId = String(effectiveMeta.classId || '');
              const curSubject = effectiveMeta.subject || '';
              const curChapter = effectiveMeta.chapter || '';
              const availSubjects = curClassId ? getSubjectsForClass(curClassId) : [];
              const availChapters = (curClassId && curSubject) ? getChaptersForSubject(curClassId, curSubject) : [];
              return (
                <div className="mt-2 space-y-1.5">
                  <div className="grid grid-cols-2 gap-1.5">
                    <div>
                      <label className="text-[10px] font-bold text-slate-500 block mb-0.5">শ্রেণি</label>
                      <Select
                        value={curClassId}
                        onValueChange={(v) => {
                          const subs = getSubjectsForClass(v);
                          const nextSub = subs.includes(curSubject) ? curSubject : (subs[0] || '');
                          const chaps = nextSub ? getChaptersForSubject(v, nextSub) : [];
                          const nextChap = chaps.includes(curChapter) ? curChapter : '';
                          updateClassSubjectChapter({ classId: v, subject: nextSub, chapter: nextChap });
                        }}
                      >
                        <SelectTrigger className="h-7 text-[11px] font-bold bg-white border-slate-300 px-2">
                          <SelectValue placeholder="শ্রেণি" />
                        </SelectTrigger>
                        <SelectContent className="z-[160]">
                          {CLASSES.map(c => (
                            <SelectItem key={c.id} value={c.id} className="text-xs font-bold">{c.label} শ্রেণি</SelectItem>
                          ))}
                        </SelectContent>
                      </Select>
                    </div>
                    <div>
                      <label className="text-[10px] font-bold text-slate-500 block mb-0.5">বিষয়</label>
                      <Select
                        value={curSubject}
                        disabled={!curClassId}
                        onValueChange={(v) => {
                          const chaps = curClassId ? getChaptersForSubject(curClassId, v) : [];
                          const nextChap = chaps.includes(curChapter) ? curChapter : '';
                          updateClassSubjectChapter({ subject: v, chapter: nextChap });
                        }}
                      >
                        <SelectTrigger className="h-7 text-[11px] font-bold bg-white border-slate-300 px-2">
                          <SelectValue placeholder="বিষয়" />
                        </SelectTrigger>
                        <SelectContent className="max-h-56 z-[160]">
                          {availSubjects.map(sub => (
                            <SelectItem key={sub} value={sub} className="text-xs font-bold">{sub}</SelectItem>
                          ))}
                        </SelectContent>
                      </Select>
                    </div>
                  </div>
                  <div className="grid grid-cols-2 gap-1.5">
                    <div>
                      <label className="text-[10px] font-bold text-slate-500 block mb-0.5">সময়</label>
                      <Input
                        value={effectiveMeta.time || ''}
                        onChange={(e) => updateClassSubjectChapter({ time: e.target.value })}
                        placeholder="২ ঘণ্টা ৩০ মিনিট"
                        className="h-7 text-[11px] font-bold bg-white border-slate-300 px-2"
                      />
                    </div>
                    <div>
                      <label className="text-[10px] font-bold text-slate-500 block mb-0.5">পূর্ণমান</label>
                      <Input
                        value={effectiveMeta.totalMarks || ''}
                        onChange={(e) => updateClassSubjectChapter({ totalMarks: e.target.value })}
                        placeholder="১০০"
                        className="h-7 text-[11px] font-bold bg-white border-slate-300 px-2"
                      />
                    </div>
                  </div>
                  <label className="flex items-center gap-1.5 text-[11px] font-bold text-indigo-800 cursor-pointer select-none">
                    <input
                      type="checkbox"
                      checked={effectiveMeta.showTimeMarksInPrint !== false}
                      onChange={(e) => updateClassSubjectChapter({ showTimeMarksInPrint: e.target.checked })}
                      className="rounded border-slate-400"
                    />
                    <span>প্রিন্টে সময় ও পূর্ণমান দেখান</span>
                  </label>
                  <div>
                    <label className="text-[10px] font-bold text-slate-500 block mb-0.5">অধ্যায় / টপিক</label>
                    {availChapters.length > 0 ? (
                      <Select
                        value={curChapter}
                        onValueChange={(v) => updateClassSubjectChapter({ chapter: v })}
                      >
                        <SelectTrigger className="h-7 text-[11px] font-bold bg-white border-slate-300 px-2">
                          <SelectValue placeholder="অধ্যায় নির্বাচন করুন" />
                        </SelectTrigger>
                        <SelectContent className="max-h-56 z-[160]">
                          {availChapters.map(ch => (
                            <SelectItem key={ch} value={ch} className="text-xs font-bold">{ch}</SelectItem>
                          ))}
                        </SelectContent>
                      </Select>
                    ) : (
                      <Input
                        value={curChapter}
                        onChange={(e) => updateClassSubjectChapter({ chapter: e.target.value })}
                        placeholder="অধ্যায়ের নাম লিখুন..."
                        className="h-7 text-[11px] font-bold bg-white border-slate-300 px-2"
                      />
                    )}
                  </div>
                  <ChapterStatsOverview
                    db={db}
                    userId={user?.uid}
                    classId={curClassId}
                    subject={curSubject}
                    chapters={splitChapterList(curChapter)}
                    compact
                  />
                </div>
              );
            })()}
          </div>

          {/* Tab buttons */}
          <div className="grid grid-cols-4 border-b bg-slate-50 text-xs font-black p-1 gap-1 shrink-0">
            <button
              type="button"
              onClick={() => setSidebarTab('home')}
              className={cn("py-1.5 px-1 rounded-lg text-center transition-all", sidebarTab === 'home' ? "bg-white text-indigo-600 shadow-xs border border-slate-200" : "text-slate-500 hover:text-slate-800")}
            >হোম</button>
            <button
              type="button"
              onClick={() => setSidebarTab('layout')}
              className={cn("py-1.5 px-1 rounded-lg text-center transition-all", sidebarTab === 'layout' ? "bg-white text-indigo-600 shadow-xs border border-slate-200" : "text-slate-500 hover:text-slate-800")}
            >লেআউট</button>
            <button
              type="button"
              onClick={() => setSidebarTab('insert')}
              className={cn("py-1.5 px-1 rounded-lg text-center transition-all", sidebarTab === 'insert' ? "bg-white text-indigo-600 shadow-xs border border-slate-200" : "text-slate-500 hover:text-slate-800")}
            >ইনসার্ট</button>
            <button
              type="button"
              onClick={() => setSidebarTab('watermark')}
              className={cn("py-1.5 px-1 rounded-lg text-center transition-all", sidebarTab === 'watermark' ? "bg-white text-indigo-600 shadow-xs border border-slate-200" : "text-slate-500 hover:text-slate-800")}
            >জলছাপ</button>
          </div>

          <div className="flex-1 min-h-0 overflow-hidden relative flex flex-col">
            {sidebarTab === 'watermark' ? (
              <div className="flex-1 min-h-0 overflow-y-auto p-4 pb-16 space-y-4 custom-scrollbar text-xs">
                <div className="p-3.5 rounded-xl border border-slate-200 bg-slate-50/60 space-y-4">
                  <h4 className="text-[11px] font-black text-slate-600 uppercase flex items-center gap-1.5">
                    <SlidersHorizontal className="w-3.5 h-3.5 text-indigo-600" /> জলছাপ সেটিংস
                  </h4>

                  {/* Master Enable Checkbox */}
                  <label className="flex items-center gap-2.5 p-2.5 rounded-lg border-2 border-indigo-200 bg-white cursor-pointer hover:border-indigo-400 transition-colors">
                    <input
                      type="checkbox"
                      checked={Boolean(printSettings.watermarkEnabled)}
                      onChange={(e) => setPrintSettings((p: any) => ({ ...p, watermarkEnabled: e.target.checked }))}
                      className="w-4 h-4 rounded accent-indigo-600 cursor-pointer"
                    />
                    <div className="flex flex-col">
                      <span className="text-xs font-black text-slate-900">জলছাপ সেট করুন</span>
                      <span className="text-[10px] font-bold text-slate-500">টিক দিলে সব পাতায় জলছাপ দেখাবে</span>
                    </div>
                  </label>

                  {/* Logo Watermark Option + Checkbox */}
                  <div className="p-2.5 rounded-lg border border-slate-200 bg-white space-y-2.5">
                    <label className="flex items-center gap-2 cursor-pointer">
                      <input
                        type="checkbox"
                        checked={Boolean(printSettings.showWatermarkLogo)}
                        onChange={(e) => setPrintSettings((p: any) => ({
                          ...p,
                          showWatermarkLogo: e.target.checked,
                          watermarkEnabled: e.target.checked ? true : p.watermarkEnabled,
                        }))}
                        className="w-4 h-4 rounded accent-indigo-600 cursor-pointer"
                      />
                      <ImageIcon className="w-3.5 h-3.5 text-indigo-600" />
                      <span className="text-xs font-black text-slate-800">লোগো জলছাপ দেখান</span>
                    </label>

                    <input
                      type="file"
                      ref={watermarkInputRef}
                      className="hidden"
                      accept="image/*"
                      onChange={handleWatermarkUpload}
                    />
                    <div className="flex gap-1.5">
                      <Button
                        type="button"
                        variant="outline"
                        size="sm"
                        className="flex-1 h-8 gap-1.5 border-indigo-300 text-indigo-700 font-bold text-[11px]"
                        onClick={() => watermarkInputRef.current?.click()}
                      >
                        <Camera className="w-3.5 h-3.5" /> লোগো আপলোড
                      </Button>
                      {softwareConfig?.appLogoUrl && (
                        <Button
                          type="button"
                          variant="outline"
                          size="sm"
                          className="h-8 px-2 text-[10px] font-bold text-slate-700"
                          onClick={() => setPrintSettings((p: any) => ({
                            ...p,
                            watermarkImageUrl: softwareConfig.appLogoUrl,
                            showWatermarkLogo: true,
                            watermarkEnabled: true,
                          }))}
                          title="প্রতিষ্ঠানের লোগো ব্যবহার করুন"
                        >
                          মূল লোগো
                        </Button>
                      )}
                    </div>
                    {printSettings.watermarkImageUrl && (
                      <div className="relative h-14 w-full bg-slate-50 rounded-lg border flex items-center justify-center p-1.5">
                        <img src={printSettings.watermarkImageUrl} alt="Watermark Logo" className="max-h-full max-w-full object-contain" />
                        <button
                          type="button"
                          onClick={() => setPrintSettings((p: any) => ({ ...p, watermarkImageUrl: '', showWatermarkLogo: false }))}
                          className="absolute top-1 right-1 bg-rose-100 text-rose-600 hover:bg-rose-200 rounded-full p-0.5"
                          title="লোগো সরান"
                        >
                          <X className="w-3 h-3" />
                        </button>
                      </div>
                    )}
                  </div>

                  {/* Text/Name Watermark Option + Checkbox */}
                  <div className="p-2.5 rounded-lg border border-slate-200 bg-white space-y-2">
                    <label className="flex items-center gap-2 cursor-pointer">
                      <input
                        type="checkbox"
                        checked={Boolean(printSettings.showWatermarkText)}
                        onChange={(e) => setPrintSettings((p: any) => ({
                          ...p,
                          showWatermarkText: e.target.checked,
                          watermarkEnabled: e.target.checked ? true : p.watermarkEnabled,
                        }))}
                        className="w-4 h-4 rounded accent-indigo-600 cursor-pointer"
                      />
                      <Type className="w-3.5 h-3.5 text-indigo-600" />
                      <span className="text-xs font-black text-slate-800">নাম / টেক্সট জলছাপ দেখান</span>
                    </label>
                    <Input
                      value={printSettings.watermarkText || ''}
                      onChange={e => setPrintSettings((p: any) => ({ ...p, watermarkText: e.target.value }))}
                      placeholder="প্রতিষ্ঠানের নাম বা কাস্টম লেখা"
                      className="h-8 text-xs font-bold"
                    />
                  </div>

                  {/* Angle, Size, Opacity */}
                  <div className="space-y-1">
                    <label className="text-[10px] font-bold text-slate-500">ঘূর্ণন কোণ (ডিগ্রি)</label>
                    <Input
                      type="number"
                      value={printSettings.watermarkRotation}
                      onChange={e => setPrintSettings((p: any) => ({ ...p, watermarkRotation: parseInt(e.target.value) || 0 }))}
                      className="h-8 text-xs font-bold bg-white"
                    />
                  </div>

                  <div className="space-y-2">
                    <label className="text-[10px] font-bold text-slate-500 flex justify-between">
                      জলছাপ সাইজ (%) <span>{toBengaliNumber(printSettings.watermarkImageSize)}%</span>
                    </label>
                    <Slider
                      value={[printSettings.watermarkImageSize || 60]}
                      min={15}
                      max={180}
                      step={1}
                      onValueChange={([v]) => setPrintSettings((p: any) => ({ ...p, watermarkImageSize: v }))}
                    />
                  </div>

                  <div className="space-y-2">
                    <label className="text-[10px] font-bold text-slate-500 flex justify-between">
                      জলছাপ স্বচ্ছতা / অপাসিটি <span>{toBengaliNumber(printSettings.watermarkOpacity)}%</span>
                    </label>
                    <Slider
                      value={[printSettings.watermarkOpacity || 15]}
                      min={5}
                      max={100}
                      step={1}
                      onValueChange={([v]) => setPrintSettings((p: any) => ({ ...p, watermarkOpacity: v }))}
                    />
                  </div>
                </div>
              </div>
            ) : (
            <WordToolbar
              mode="sidebar"
              externalTab={sidebarTab as 'home' | 'insert' | 'layout'}
              onExternalTabChange={(tab) => setSidebarTab(tab)}
              applyScope={applyScope}
              onApplyScopeChange={setApplyScope}
              activePageIndex={activeEditIdx}
              totalPages={paginatedPages.length}
              zoomLevel={previewZoom}
              onZoomChange={setPreviewZoom}
              currentColumns={currentCols}
              currentColumnRule={currentColumnRule}
              onColumnsChange={(cols, hasRule) => {
                const effectiveCols = (cols <= 1 && hasRule) ? 2 : cols;
                const finalRule = effectiveCols > 1 ? Boolean(hasRule) : false;
                if (applyScope === 'all') {
                  setPageStyles(prev => {
                    const next = { ...prev };
                    paginatedPages.forEach((_, i) => {
                      const base = next[i] || next[0] || {
                        fontSize: globalFontSize,
                        lineHeight: globalLineHeight,
                        bold: false,
                        italic: false,
                        underline: false,
                        color: '#000000',
                        align: 'justify',
                        mT: 0.5,
                        mB: 0.5,
                        mL: 0.5,
                        mR: 0.5,
                        orientation: 'portrait',
                        border: 'none',
                      };
                      next[i] = { ...base, columns: effectiveCols, columnRule: finalRule };
                    });
                    return next;
                  });
                } else {
                  const targetIdx = activeEditIdx !== null ? activeEditIdx : 0;
                  updatePageStyle(targetIdx, 'columns', effectiveCols);
                  updatePageStyle(targetIdx, 'columnRule', finalRule);
                }
                if (effectiveCols !== currentCols) {
                  repaginateDocument({ newCols: effectiveCols, newColumnRule: finalRule });
                }
              }}
              currentOrientation={currentOrientation}
              onOrientationChange={(orient) => {
                repaginateDocument({ newOrientation: orient });
              }}
              onMarginPresetChange={(preset) => {
                const mVal = preset === 'narrow' ? 0.25 : preset === 'wide' ? 1.0 : 0.5;
                setPrintSettings((p: any) => ({ ...p, marginTop: mVal, marginBottom: mVal, marginLeft: mVal, marginRight: mVal }));
                repaginateDocument({ newMargin: mVal });
              }}
              currentPageBorder={currentPageBorder}
              onPageBorderChange={(border) => {
                if (applyScope === 'all') {
                  paginatedPages.forEach((_, i) => { updatePageStyle(i, 'border', border); });
                } else if (activeEditIdx !== null) {
                  updatePageStyle(activeEditIdx, 'border', border);
                }
              }}
              showRuler={showRuler}
              onToggleRuler={() => setShowRuler(prev => !prev)}
              currentPageSize={currentPageSize}
              onPageSizeChange={(size) => {
                if (applyScope === 'all') {
                  paginatedPages.forEach((_, i) => { updatePageStyle(i, 'pageSize', size); });
                } else if (activeEditIdx !== null) {
                  updatePageStyle(activeEditIdx, 'pageSize', size);
                }
              }}
              currentFontFamily={pageStyles[activeEditIdx !== null ? activeEditIdx : 0]?.fontFamily || globalFontFamily}
              onFontFamilyChange={(fontFamily) => {
                setGlobalFontFamily(fontFamily);
                if (applyScope === 'single' && activeEditIdx !== null) {
                  updatePageStyle(activeEditIdx, 'fontFamily', fontFamily);
                  const activeCa = document.querySelector(`.paper-idx-${activeEditIdx} .content-area`) as HTMLElement | null;
                  if (activeCa) {
                    activeCa.querySelectorAll('[style]').forEach(el => { (el as HTMLElement).style.fontFamily = ''; });
                  }
                } else {
                  paginatedPages.forEach((_, i) => {
                    updatePageStyle(i, 'fontFamily', fontFamily);
                    const ca = document.querySelector(`.paper-idx-${i} .content-area`) as HTMLElement | null;
                    if (ca) {
                      ca.querySelectorAll('[style]').forEach(el => { (el as HTMLElement).style.fontFamily = ''; });
                    }
                  });
                }
                repaginateDocument({ newFontFamily: fontFamily });
              }}
              currentFontSize={cursorFontSize ?? globalFontSize}
              onFontSizeChange={(size) => handleSmartFontSizeChange(size)}
              currentLineHeight={pageStyles[activeEditIdx !== null ? activeEditIdx : 0]?.lineHeight || globalLineHeight}
              onLineHeightChange={(lh) => handleGlobalLineHeightChange(String(lh))}

            />
            )}
          </div>
        </aside>

        {/* ── Main Canvas Area with Dynamic Pages ── */}
        <div className="print-canvas-col flex-1 flex flex-col overflow-hidden relative w-full">
          <main className="print-main-area flex-1 overflow-x-auto overflow-y-auto bg-slate-200 py-3 sm:py-6 px-3 sm:px-6 md:px-8 flex flex-col items-center gap-4 sm:gap-8 relative overscroll-contain" style={{ zoom: effectiveZoom !== 100 ? `${effectiveZoom}%` : undefined }}>
            {showRuler && (
              <div className="no-print sticky top-0 z-40 bg-slate-200/95 backdrop-blur-xs pb-3 pt-1 flex justify-center w-full shadow-xs overflow-x-auto no-scrollbar">
                <WordRuler
                  paperWidthInches={currentPaperWidth}
                  marginLeft={currentMarginL}
                  marginRight={currentMarginR}
                  zoomLevel={effectiveZoom}
                  onMarginChange={(left, right) => {
                    if (applyScope === 'all') {
                      paginatedPages.forEach((_, i) => {
                        updatePageStyle(i, 'mL', left);
                        updatePageStyle(i, 'mR', right);
                      });
                    } else {
                      const targetIdx = activeEditIdx ?? 0;
                      updatePageStyle(targetIdx, 'mL', left);
                      updatePageStyle(targetIdx, 'mR', right);
                    }
                    setPrintSettings((prev: any) => ({ ...prev, marginLeft: left, marginRight: right }));
                    repaginateDocument({ newMargin: left });
                  }}
                  tabStops={tabStops}
                  onTabStopsChange={setTabStops}
                  activeLineIndent={activeLineIndent}
                  activeRulerPos={activeRulerPos}
                  onLineIndentChange={(newIndent) => {
                    setActiveLineIndent(newIndent);
                    window.dispatchEvent(
                      new CustomEvent('apply-line-indent', {
                        detail: { indentInches: newIndent }
                      })
                    );
                  }}
                />
              </div>
            )}
            {paginatedPages.map((pageHtml, idx) => {
              const style = pageStyles[idx] || pageStyles[0] || {};
              const marginT = style.mT !== undefined ? style.mT : (parseFloat(String(printSettings.marginTop)) || 0.5);
              const marginB = style.mB !== undefined ? style.mB : (parseFloat(String(printSettings.marginBottom)) || 0.5);
              const marginL = style.mL !== undefined ? style.mL : (parseFloat(String(printSettings.marginLeft)) || 0.5);
              const marginR = style.mR !== undefined ? style.mR : (parseFloat(String(printSettings.marginRight)) || 0.5);
              const isLandscape = style.orientation === 'landscape';
              const pSize = style.pageSize || 'a4';
              const baseWidth = pSize === 'letter' ? 8.5 : pSize === 'legal' ? 8.5 : 8.27;
              const baseHeight = pSize === 'letter' ? 11.0 : pSize === 'legal' ? 14.0 : 11.69;
              const pWidth = isLandscape ? `${baseHeight}in` : `${baseWidth}in`;
              const pHeight = isLandscape ? `${baseWidth}in` : `${baseHeight}in`;
              const borderCss = style.border === 'thin' ? '1.5px solid #000' :
                                style.border === 'double' ? '3.5px double #000' :
                                style.border === 'box' ? '2.5px solid #1e293b' : undefined;
              const cols = style.columns || 1;
              const hasRule = Boolean(style.columnRule);

              return (
                <div
                  key={`paper-${idx}-v${repaginateVersion}`}
                  className={cn(
                    `paper paper-idx-${idx} shadow-2xl bg-white relative overflow-hidden shrink-0 group transition-all`,
                    activeEditIdx === idx && "ring-4 ring-blue-500 shadow-blue-200"
                  )}
                  style={{
                    width: pWidth,
                    height: pHeight,
                    padding: `${marginT}in ${marginR}in ${marginB}in ${marginL}in`,
                    fontFamily: style.fontFamily || globalFontFamily,
                    lineHeight: String(style.lineHeight || globalLineHeight),
                    boxSizing: 'border-box',
                    border: borderCss,
                    backgroundColor: '#ffffff'
                  }}
                >
                  {/* Action buttons on hover / touch */}
                  <div className="no-print absolute top-2 right-2 opacity-90 sm:opacity-0 sm:group-hover:opacity-100 transition-opacity z-20 flex gap-1.5">
                    <Button size="sm" variant={activeEditIdx === idx ? 'default' : 'secondary'} className="h-7 px-2 sm:px-3 text-xs gap-1 font-bold shadow-md" onClick={() => setActiveEditIdx(idx)}>
                      <Edit3 className="w-3.5 h-3.5" /> <span className="hidden xs:inline">এডিট</span>
                    </Button>
                    <Button size="sm" variant="destructive" className="h-7 px-2 sm:px-3 text-xs gap-1 font-bold shadow-md" onClick={() => {
                      if (!confirm("মুছে ফেলবেন?")) return;
                      const newP = paginatedPages.filter((_, i) => i !== idx);
                      setPaginatedPages(newP);
                    }}>
                      <Trash2 className="w-3.5 h-3.5" /> <span className="hidden xs:inline">মুছুন</span>
                    </Button>
                  </div>

                  {/* Watermark */}
                  {printSettings.watermarkEnabled && (
                    (printSettings.showWatermarkLogo && printSettings.watermarkImageUrl) ||
                    (printSettings.showWatermarkText && printSettings.watermarkText?.trim())
                  ) && (
                    <div
                      className="absolute inset-0 flex flex-col items-center justify-center gap-3 pointer-events-none z-20 overflow-hidden mix-blend-multiply"
                      style={{
                        opacity: (printSettings.watermarkOpacity || 15) / 100,
                        transform: `rotate(${printSettings.watermarkRotation ?? -30}deg)`,
                        mixBlendMode: 'multiply',
                      }}
                    >
                      {printSettings.showWatermarkLogo && printSettings.watermarkImageUrl && (
                        <img
                          src={printSettings.watermarkImageUrl}
                          alt="Watermark"
                          style={{
                            width: `${Math.min(90, Math.max(15, (printSettings.watermarkImageSize || 60) * 0.65))}%`,
                            maxHeight: '55%',
                            objectFit: 'contain',
                          }}
                        />
                      )}
                      {printSettings.showWatermarkText && printSettings.watermarkText?.trim() && (
                        <span
                          className="font-black text-black text-center leading-tight whitespace-nowrap"
                          style={{ fontSize: `${Math.round(((printSettings.watermarkImageSize || 60) / 60) * 42)}pt` }}
                        >
                          {printSettings.watermarkText}
                        </span>
                      )}
                    </div>
                  )}

                  {/* Paper Content */}
                  <div className="relative z-10 flex flex-col h-full text-black">
                    {/* Header */}
                    {idx === 0 ? (
                      <header className="paper-institutional-header text-center border-b-2 border-black pb-1.5 mb-2">
                        <h1 className="font-black text-[22px] text-black leading-tight uppercase">
                          {effectiveMeta.institution || appName}
                        </h1>
                        <h2 className="text-[13pt] font-bold text-black mt-1 underline">
                          {effectiveMeta.exam}
                        </h2>
                        <div className="flex flex-wrap justify-center items-center gap-4 sm:gap-8 text-[10.5pt] font-bold mt-2 px-2">
                          <span>শ্রেণি: {getClassLabel(effectiveMeta.classId)}</span>
                          {questionsB.length > 0 && <span className="text-[11pt] font-black border border-black px-2 py-0.5">সেট: ক (A)</span>}
                          <span>বিষয়: {effectiveMeta.subject} {effectiveMeta.chapter && `(${effectiveMeta.chapter})`}</span>
                        </div>
                        {effectiveMeta.showTimeMarksInPrint !== false && (effectiveMeta.time || effectiveMeta.totalMarks) && (
                          <div className="flex justify-between items-center text-[10.5pt] font-bold mt-1 px-2">
                            <span>{effectiveMeta.time ? `সময়: ${effectiveMeta.time}` : ''}</span>
                            <span>{effectiveMeta.totalMarks ? `পূর্ণমান: ${effectiveMeta.totalMarks}` : ''}</span>
                          </div>
                        )}
                      </header>
                    ) : (
                      <div className="flex justify-between text-[9pt] font-bold border-b border-black pb-1 mb-2 text-slate-700">
                        <span>{effectiveMeta.institution || appName} - {effectiveMeta.exam}</span>
                        <span>বিষয়: {effectiveMeta.subject}</span>
                      </div>
                    )}

                    {/* Word-like Editable Content Area with Draggable Tables */}
                    <EditableContentArea
                      key={`editable-${idx}-v${repaginateVersion}`}
                      initialHtml={formatMath(
                        (manualPages[idx] !== undefined ? manualPages[idx] : pageHtml)
                          .replace(/border-left:\s*3px\s*solid\s*(?:#16a34a|rgb\(22,\s*163,\s*74\));?\s*/gi, '')
                          .replace(/background(?:-color)?:\s*(?:#f8fafc|rgb\(248,\s*250,\s*252\));?\s*/gi, '')
                      )}
                      style={style}
                      cols={cols}
                      hasRule={hasRule}
                      isActive={activeEditIdx === idx}
                      isEnglish={Boolean(isEnglish)}
                      questionStartOffsets={pageQuestionOffsets[idx]}
                      pageIndex={idx}
                      totalPages={paginatedPages.length}
                      onFocus={() => setActiveEditIdx(idx)}
                      onClick={() => { if (activeEditIdx !== idx) setActiveEditIdx(idx); }}
                      onBlur={(val) => {
                        setManualPages(prev => {
                          const updated = { ...prev, [idx]: val };
                          const sorted = Object.keys(updated).map(Number).sort((a, b) => a - b);
                          const full = sorted.map(k => updated[k] || '').filter(Boolean).join('\n\n');
                          setDocumentContent(full);
                          return updated;
                        });
                      }}
                      onAddNextPage={handleAddNextPage}
                      onRemoveEmptyPage={handleRemoveEmptyPage}
                      onFocusPage={handleFocusPage}
                      onSyncPageContent={handleSyncPageContent}
                      onRenumberPages={renumberAllPages}
                    />

                    {/* Footer */}
                    <footer className="mt-auto pt-2 flex justify-between text-[8.5pt] font-bold border-t border-slate-200 text-slate-500">
                      <span>পাতা: {toBengaliNumber(idx + 1)} / {toBengaliNumber(paginatedPages.length)}</span>
                      <span>{appName} - ডিজিটাল প্রশ্ন ব্যাংক</span>
                    </footer>
                  </div>
                </div>
              );
            })}

            <div className="no-print pt-4 pb-10 w-full flex justify-center px-2">
              <Button onClick={() => handleAddNextPage("")} variant="outline" className="gap-2 border-2 border-dashed border-primary/50 text-primary font-black h-14 sm:h-16 w-full max-w-[8.27in] bg-white/50 hover:bg-white transition-all shadow-lg rounded-2xl">
                <PlusCircle className="w-5 h-5 sm:w-6 sm:h-6" /> নতুন পাতা যোগ করুন
              </Button>
            </div>
          </main>
        </div>
      </div>

      {/* ── AI Question Generator Modal directly in Print Mode ── */}
      <Dialog open={aiModalOpen} onOpenChange={setAiModalOpen}>
        <DialogContent className="font-kalpurush max-w-md bg-white border-2 border-indigo-200">
          <DialogHeader>
            <DialogTitle className="text-lg font-black flex items-center gap-2 text-indigo-900">
              <BrainCircuit className="h-5 w-5 text-indigo-600" /> AI প্রশ্নপত্র সহকারী
            </DialogTitle>
          </DialogHeader>
          <div className="space-y-3 py-2 max-h-[70vh] overflow-y-auto pr-1">
            <p className="text-xs text-slate-600 font-bold">
              বোর্ড পরীক্ষার সিলেবাস অনুযায়ী স্বয়ংক্রিয়ভাবে মানসম্পন্ন প্রশ্ন তৈরি হয়ে সরাসরি পেজে যুক্ত হবে।
            </p>
            <div className="space-y-2">
              <label className="text-xs font-bold text-slate-700">প্রশ্নের ধরণ</label>
              <Select value={aiType} onValueChange={(v: any) => setAiType(v)}>
                <SelectTrigger className="h-9 font-bold text-xs"><SelectValue /></SelectTrigger>
                <SelectContent>
                  {(() => {
                    const cat = getSubjectCategory(meta.subject || '');
                    if (cat === 'bangla_2nd') {
                      return (
                        <>
                          <SelectItem value="mcq">ব্যাকরণ বহুনির্বাচনি (MCQ + ৪টি অপশন)</SelectItem>
                          <SelectItem value="creative">নির্মিতি / রচনামূলক (সারাংশ, ভাবসম্প্রসারণ, পত্র, প্রবন্ধ)</SelectItem>
                          <SelectItem value="short">ব্যাকরণিক সংক্ষিপ্ত প্রশ্ন ও রূপান্তর</SelectItem>
                          <SelectItem value="mixed">পূর্ণাঙ্গ বাংলা ২য় মডেল সেট (ব্যাকরণ + নির্মিতি)</SelectItem>
                        </>
                      );
                    }
                    if (cat === 'bangla_1st') {
                      return (
                        <>
                          <SelectItem value="creative">সৃজনশীল প্রশ্ন (গদ্য / পদ্য / সহপাঠ উদ্দীপক + ক-ঘ)</SelectItem>
                          <SelectItem value="mcq">বহুনির্বাচনি (সাহিত্যভিত্তিক MCQ)</SelectItem>
                          <SelectItem value="short">জ্ঞান, অনুধাবন ও সংক্ষিপ্ত প্রশ্ন</SelectItem>
                          <SelectItem value="mixed">পূর্ণাঙ্গ বাংলা ১ম মডেল সেট (সৃজনশীল + MCQ)</SelectItem>
                        </>
                      );
                    }
                    if (cat === 'english_1st') {
                      return (
                        <>
                          <SelectItem value="creative">Seen Passage Reading Test (MCQ + Q&amp;A + Gap Filling)</SelectItem>
                          <SelectItem value="short">Guided Writing (Paragraph / Story / Letter / Dialogue)</SelectItem>
                          <SelectItem value="mcq">Multiple Choice Questions (MCQ)</SelectItem>
                          <SelectItem value="mixed">Full Board Model Set (Seen + Unseen + Writing)</SelectItem>
                        </>
                      );
                    }
                    if (cat === 'english_2nd') {
                      return (
                        <>
                          <SelectItem value="creative">Composition (CV / Application / Paragraph / Report)</SelectItem>
                          <SelectItem value="short">Grammar Items (Right Forms, Narration, Transformation)</SelectItem>
                          <SelectItem value="mcq">MCQ / Short Grammar Test</SelectItem>
                          <SelectItem value="mixed">Full Board Model Set (Grammar + Composition)</SelectItem>
                        </>
                      );
                    }
                    return (
                      <>
                        <SelectItem value="creative">সৃজনশীল প্রশ্ন (উদ্দীপক + ক, খ, গ, ঘ)</SelectItem>
                        <SelectItem value="mcq">বহুনির্বাচনি (MCQ + ৪টি অপশন)</SelectItem>
                        <SelectItem value="short">সংক্ষিপ্ত ও জ্ঞানমূলক প্রশ্ন</SelectItem>
                        <SelectItem value="mixed">মিশ্রিত প্রশ্ন (সৃজনশীল ও MCQ)</SelectItem>
                      </>
                    );
                  })()}
                </SelectContent>
              </Select>
            </div>
            <div className="space-y-2">
              <label className="text-xs font-bold text-slate-700">প্রশ্নের সংখ্যা</label>
              <Select value={String(aiCount)} onValueChange={(v) => setAiCount(Number(v))}>
                <SelectTrigger className="h-9 font-bold text-xs"><SelectValue /></SelectTrigger>
                <SelectContent>
                  <SelectItem value="1">১টি প্রশ্ন</SelectItem>
                  <SelectItem value="2">২টি প্রশ্ন</SelectItem>
                  <SelectItem value="3">৩টি প্রশ্ন (স্ট্যান্ডার্ড)</SelectItem>
                  <SelectItem value="5">৫টি প্রশ্ন</SelectItem>
                  <SelectItem value="10">১০টি প্রশ্ন</SelectItem>
                </SelectContent>
              </Select>
            </div>
            <div className="space-y-2">
              <label className="text-xs font-bold text-slate-700">কঠিনতার মান (Difficulty)</label>
              <Select value={aiDifficulty} onValueChange={(v: any) => setAiDifficulty(v)}>
                <SelectTrigger className="h-9 font-bold text-xs"><SelectValue /></SelectTrigger>
                <SelectContent>
                  <SelectItem value="easy">🟢 সহজ মান (Textbook Direct)</SelectItem>
                  <SelectItem value="medium">🟡 মধ্যম মান (Board Standard)</SelectItem>
                  <SelectItem value="hard">🔴 কঠিন মান (Advanced / HOTS)</SelectItem>
                  <SelectItem value="mixed">🟣 মিশ্র বোর্ড মান (২০% সহজ, ৩০% মধ্যম, ৫০% কঠিন)</SelectItem>
                </SelectContent>
              </Select>
            </div>
            {printBoardSpecs && (
              <div className="space-y-1.5 bg-indigo-50/60 p-2.5 rounded-xl border border-indigo-200 max-h-44 overflow-y-auto">
                <div className="flex items-center justify-between">
                  <span className="text-[11px] font-black text-indigo-950">বোর্ড প্রশ্ন আইটেম (একাধিক বাছাই ও সংখ্যা দিন)</span>
                  {Object.keys(aiBoardSelection).length > 0 && (
                    <button type="button" onClick={() => setAiBoardSelection({})} className="text-[10px] font-bold text-rose-600 hover:underline">রিসেট</button>
                  )}
                </div>
                {printBoardSpecs.map(spec => {
                  const checked = (aiBoardSelection[spec.id] || 0) > 0;
                  return (
                    <div key={spec.id} className="flex items-center justify-between gap-2 text-xs py-0.5">
                      <label className="flex items-center gap-1.5 cursor-pointer flex-1 min-w-0">
                        <Checkbox
                          checked={checked}
                          onCheckedChange={(c) => {
                            setAiBoardSelection(prev => {
                              const next = { ...prev };
                              if (c) next[spec.id] = spec.defaultCount;
                              else delete next[spec.id];
                              return next;
                            });
                          }}
                        />
                        <span className="font-bold text-slate-800 truncate" title={spec.label}>{spec.label}</span>
                      </label>
                      {checked && (
                        <Input
                          type="number"
                          min={1}
                          max={30}
                          value={aiBoardSelection[spec.id]}
                          onChange={(e) => setAiBoardSelection(prev => ({ ...prev, [spec.id]: Math.max(1, parseInt(e.target.value) || 1) }))}
                          className="h-6 w-12 text-center font-bold text-[11px] p-0 bg-white"
                        />
                      )}
                    </div>
                  );
                })}
              </div>
            )}
            {!isPrintLanguageSubject && (
              <div className="p-2.5 rounded-lg border border-indigo-200 bg-indigo-50/40 space-y-2">
                <label className="flex items-start gap-2 cursor-pointer select-none">
                  <Checkbox
                    checked={aiIncludeDiagrams}
                    onCheckedChange={(c) => {
                      const checked = !!c;
                      setAiIncludeDiagrams(checked);
                      if (checked && aiDiagramTypes.length === 0) {
                        setAiDiagramTypes(['creative']);
                      }
                    }}
                    className="mt-0.5"
                  />
                  <span className="text-xs font-black text-indigo-950 leading-snug">
                    🖼️ চিত্রসহ প্রশ্ন যোগ করুন (উপরের সংখ্যার সাথে অতিরিক্ত যোগ হবে)
                  </span>
                </label>
                {aiIncludeDiagrams && (
                  <div className="space-y-1.5 pt-2 border-t border-indigo-200/70">
                    <span className="text-[11px] font-bold text-slate-700 block">কোন ধরনের প্রশ্নে কয়টি চিত্রসহ প্রশ্ন যোগ হবে:</span>
                    {([
                      { key: 'creative', label: 'সৃজনশীল (CQ)' },
                      { key: 'mcq', label: 'বহুনির্বাচনী (MCQ)' },
                      { key: 'short', label: 'সংক্ষিপ্ত প্রশ্ন' },
                    ] as const).map(opt => {
                      const active = aiDiagramTypes.includes(opt.key);
                      const cnt = aiDiagramCounts[opt.key];
                      return (
                        <div
                          key={opt.key}
                          className={cn(
                            "flex items-center justify-between gap-2 px-2 py-1.5 rounded-md border",
                            active ? "bg-white border-indigo-300" : "bg-white/50 border-slate-200"
                          )}
                        >
                          <label className="flex items-center gap-1.5 text-[11px] font-black text-indigo-900 cursor-pointer select-none">
                            <Checkbox
                              checked={active}
                              onCheckedChange={(c) => {
                                setAiDiagramTypes(prev =>
                                  c
                                    ? Array.from(new Set([...prev, opt.key]))
                                    : prev.filter(x => x !== opt.key)
                                );
                              }}
                            />
                            <span>{opt.label}</span>
                          </label>
                          {active && (
                            <div className="flex items-center gap-1">
                              <Button
                                type="button"
                                variant="outline"
                                size="icon"
                                className="h-6 w-6 border-indigo-200"
                                onClick={() => setAiDiagramCounts(prev => ({ ...prev, [opt.key]: Math.max(1, prev[opt.key] - 1) }))}
                              >
                                <Minus className="w-3 h-3 text-indigo-700" />
                              </Button>
                              <Input
                                type="number"
                                min={1}
                                max={20}
                                value={cnt}
                                onChange={(e) => {
                                  const val = Math.max(1, Math.min(20, parseInt(e.target.value, 10) || 1));
                                  setAiDiagramCounts(prev => ({ ...prev, [opt.key]: val }));
                                }}
                                className="h-6 w-10 text-center font-bold text-xs p-0 border-indigo-200 bg-white"
                              />
                              <Button
                                type="button"
                                variant="outline"
                                size="icon"
                                className="h-6 w-6 border-indigo-200"
                                onClick={() => setAiDiagramCounts(prev => ({ ...prev, [opt.key]: Math.min(20, prev[opt.key] + 1) }))}
                              >
                                <Plus className="w-3 h-3 text-indigo-700" />
                              </Button>
                              <span className="text-[11px] font-bold text-slate-500 ml-0.5">টি</span>
                            </div>
                          )}
                        </div>
                      );
                    })}
                    {totalPrintDiagramQuestionsCount > 0 && (
                      <p className="text-[11px] font-black text-indigo-800 bg-indigo-100/80 rounded-md px-2 py-1 text-center">
                        সাধারণ: {toBengaliNumber(aiCount)}টি + চিত্রসহ: {toBengaliNumber(totalPrintDiagramQuestionsCount)}টি = মোট {toBengaliNumber(aiCount + totalPrintDiagramQuestionsCount)}টি প্রশ্ন তৈরি হবে
                      </p>
                    )}
                  </div>
                )}
              </div>
            )}
            <label className="flex items-center gap-2 p-2.5 rounded-lg border border-emerald-200 bg-emerald-50/50 cursor-pointer select-none">
              <Checkbox checked={aiIncludeAnswers} onCheckedChange={(c) => setAiIncludeAnswers(!!c)} />
              <span className="text-xs font-black text-emerald-950">
                ✅ উত্তরসহ তৈরি করুন (সহজ ভাষায় ও পূর্ণ নম্বর উপযোগী সংক্ষিপ্ত উত্তর)
              </span>
            </label>
            <div className="space-y-2">
              <label className="text-xs font-bold text-slate-700">নির্দিষ্ট টপিক বা ফোকাস এরিয়া (ঐচ্ছিক)</label>
              <Input
                placeholder="যেমন: বল ও গতির সমীকরণ, বা বিশেষ নির্দেশনা..."
                value={aiTopic}
                onChange={(e) => setAiTopic(e.target.value)}
                className="h-9 text-xs font-bold"
              />
            </div>
          </div>
          <DialogFooter className="gap-2 sm:gap-0">
            <Button variant="outline" size="sm" onClick={() => setAiModalOpen(false)}>বাতিল</Button>
            <Button
              onClick={handleAiGenerateQuestions}
              disabled={aiGenerating}
              className="bg-indigo-600 hover:bg-indigo-700 text-white font-black text-xs"
            >
              {aiGenerating ? (
                <><Loader2 className="h-3.5 w-3.5 mr-1.5 animate-spin" /> তৈরি হচ্ছে...</>
              ) : totalPrintDiagramQuestionsCount > 0 ? (
                `মোট ${toBengaliNumber(aiCount + totalPrintDiagramQuestionsCount)}টি প্রশ্ন তৈরি করুন (${toBengaliNumber(aiCount)}+${toBengaliNumber(totalPrintDiagramQuestionsCount)})`
              ) : (
                'প্রশ্ন তৈরি করুন'
              )}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      {/* ── Save & PDF Settings Dialog ── */}
      <Dialog open={saveModalOpen} onOpenChange={setSaveModalOpen}>
        <DialogContent className="font-kalpurush max-w-lg flex flex-col overflow-hidden bg-white border-2 border-indigo-200 shadow-2xl p-4 sm:p-5 z-[160]" style={{ maxHeight: 'calc(100vh - 96px)' }}>
          <DialogHeader className="shrink-0 pb-2 border-b">
            <DialogTitle className="text-base sm:text-lg font-black flex items-center gap-2 text-indigo-950">
              <Save className="w-5 h-5 text-indigo-600" /> প্রশ্নপত্র সংরক্ষণ ও PDF তৈরি
            </DialogTitle>
          </DialogHeader>

          <div className="flex-1 min-h-0 overflow-y-auto custom-scrollbar pr-1 space-y-3 py-2">
            {/* ১. শ্রেণি নির্বাচন বাটনসমূহ */}
            <div className="space-y-1.5">
              <label className="text-xs font-black text-slate-800 flex items-center justify-between">
                <span>🎓 শ্রেণি নির্বাচন করুন:</span>
                <span className="text-[10px] text-indigo-600 font-bold bg-indigo-50 px-2 py-0.5 rounded-full">স্বয়ংক্রিয় সিঙ্ক</span>
              </label>
              <div className="flex flex-wrap gap-1.5">
                {CLASSES.map((c) => {
                  const isSelected = saveClassId === c.id;
                  return (
                    <Button
                      key={c.id}
                      type="button"
                      size="sm"
                      variant={isSelected ? "default" : "outline"}
                      className={cn(
                        "h-8 text-xs font-bold px-3 transition-all",
                        isSelected
                          ? "bg-indigo-600 hover:bg-indigo-700 text-white shadow-xs"
                          : "border-slate-300 text-slate-700 hover:bg-indigo-50"
                      )}
                      onClick={() => {
                        const newClass = c.id;
                        setSaveClassId(newClass);
                        const availableSubs = getSubjectsForClass(newClass);
                        let newSub = saveSubject;
                        if (!availableSubs.includes(saveSubject)) {
                          newSub = availableSubs[0] || '';
                          setSaveSubject(newSub);
                        }
                        const chaps = getChaptersForSubject(newClass, newSub);
                        let newChap = saveChapter;
                        if (chaps.length > 0 && !chaps.includes(saveChapter)) {
                          newChap = chaps[0];
                          setSaveChapter(newChap);
                        }
                        setSaveFileName(computeAutoFileName(newClass, newSub, newChap, saveExamCategory));
                      }}
                    >
                      {c.label} শ্রেণি
                    </Button>
                  );
                })}
              </div>
            </div>

            {/* ২. বিষয় ও অধ্যায় / টপিক */}
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              {/* বিষয় ড্রপডাউন */}
              <div className="space-y-1">
                <label className="text-xs font-black text-slate-800">
                  📚 বিষয় নির্বাচন:
                </label>
                <Select
                  value={saveSubject}
                  onValueChange={(newSub) => {
                    setSaveSubject(newSub);
                    const chaps = getChaptersForSubject(saveClassId, newSub);
                    let newChap = chaps.length > 0 ? chaps[0] : '';
                    setSaveChapter(newChap);
                    setSaveFileName(computeAutoFileName(saveClassId, newSub, newChap, saveExamCategory));
                  }}
                >
                  <SelectTrigger className="h-9 font-bold text-xs bg-slate-50 border-slate-300">
                    <SelectValue placeholder="বিষয় বেছে নিন" />
                  </SelectTrigger>
                  <SelectContent className="max-h-56 z-[160]">
                    {getSubjectsForClass(saveClassId).map((s) => (
                      <SelectItem key={s} value={s} className="font-bold text-xs">
                        {s}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </div>

              {/* অধ্যায় নির্বাচন বা ইনপুট */}
              <div className="space-y-1">
                <label className="text-xs font-black text-slate-800">
                  📖 অধ্যায় / টপিক:
                </label>
                {getChaptersForSubject(saveClassId, saveSubject).length > 0 ? (
                  <Select
                    value={saveChapter}
                    onValueChange={(newChap) => {
                      setSaveChapter(newChap);
                      setSaveFileName(computeAutoFileName(saveClassId, saveSubject, newChap, saveExamCategory));
                    }}
                  >
                    <SelectTrigger className="h-9 font-bold text-xs bg-slate-50 border-slate-300">
                      <SelectValue placeholder="অধ্যায় বেছে নিন" />
                    </SelectTrigger>
                    <SelectContent className="max-h-56 z-[160]">
                      {getChaptersForSubject(saveClassId, saveSubject).map((ch) => (
                        <SelectItem key={ch} value={ch} className="font-bold text-xs">
                          {ch}
                        </SelectItem>
                      ))}
                    </SelectContent>
                  </Select>
                ) : (
                  <Input
                    value={saveChapter}
                    onChange={(e) => {
                      const newChap = e.target.value;
                      setSaveChapter(newChap);
                      setSaveFileName(computeAutoFileName(saveClassId, saveSubject, newChap, saveExamCategory));
                    }}
                    placeholder="অধ্যায়ের নাম লিখুন..."
                    className="h-9 font-bold text-xs bg-slate-50 border-slate-300"
                  />
                )}
              </div>
            </div>

            {/* ৩. পরীক্ষার নাম / ধরণ বাটনসমূহ */}
            <div className="space-y-1.5">
              <label className="text-xs font-black text-slate-800 flex items-center justify-between">
                <span>📝 পরীক্ষার নাম / ধরণ:</span>
              </label>
              <div className="flex flex-wrap gap-1 mb-1">
                {['সাপ্তাহিক পরীক্ষা', '১ম সাময়িক', '২য় সাময়িক', 'অর্ধবার্ষিক', 'বার্ষিক পরীক্ষা', 'মডেল টেস্ট'].map((exName) => {
                  const isExSelected = saveExamCategory === exName;
                  return (
                    <Button
                      key={exName}
                      type="button"
                      size="sm"
                      variant={isExSelected ? "default" : "outline"}
                      className={cn(
                        "h-7 text-[11px] font-bold px-2 py-0 transition-all",
                        isExSelected
                          ? "bg-amber-600 hover:bg-amber-700 text-white shadow-xs"
                          : "border-slate-300 text-slate-700 hover:bg-amber-50"
                      )}
                      onClick={() => {
                        setSaveExamCategory(exName);
                        setSaveFileName(computeAutoFileName(saveClassId, saveSubject, saveChapter, exName));
                      }}
                    >
                      {exName}
                    </Button>
                  );
                })}
              </div>
              <Input
                value={saveExamCategory}
                onChange={(e) => {
                  const newExam = e.target.value;
                  setSaveExamCategory(newExam);
                  setSaveFileName(computeAutoFileName(saveClassId, saveSubject, saveChapter, newExam));
                }}
                placeholder="যেমন: সাপ্তাহিক পরীক্ষা / বার্ষিক পরীক্ষা"
                className="h-8 font-bold text-xs border-slate-300"
              />
            </div>

            {/* ৪. স্বয়ংক্রিয় ফাইলের নাম */}
            <div className="space-y-1.5 bg-slate-50 p-2.5 rounded-xl border border-indigo-100">
              <label className="text-xs font-black text-indigo-950 flex items-center justify-between">
                <span className="flex items-center gap-1.5">
                  <Sparkles className="w-3.5 h-3.5 text-indigo-600" /> ফাইলের নাম (Auto File Name):
                </span>
                <span className="text-[10px] bg-indigo-100 text-indigo-700 font-bold px-1.5 py-0.5 rounded">অটো-সিঙ্ক</span>
              </label>
              <Input
                value={saveFileName}
                onChange={e => setSaveFileName(e.target.value)}
                placeholder="যেমন: ১০ম শ্রেণি - পদার্থবিজ্ঞান - গতি - সাপ্তাহিক পরীক্ষা"
                className="h-9 font-bold text-xs bg-white border-indigo-300 focus-visible:ring-indigo-400"
              />
              <p className="text-[10.5px] text-slate-500 font-medium">
                শ্রেণি, বিষয়, অধ্যায় বা পরীক্ষা পরিবর্তনের সাথে সাথে নামটি স্বয়ংক্রিয়ভাবে আপডেট হবে।
              </p>
            </div>

            {/* ৫. সংরক্ষণের মাধ্যম ও ফরম্যাট নির্ধারণ */}
            <div className="space-y-2">
              <label className="text-xs font-black text-slate-800">
                সংরক্ষণের মাধ্যম ও ফরম্যাট নির্ধারণ করুন
              </label>
              <div className="grid grid-cols-1 gap-2">
                {/* Option 0: Direct PDF to Library */}
                <div
                  onClick={() => setSaveTarget('library_pdf')}
                  className={cn(
                    "cursor-pointer p-3 rounded-xl border-2 transition-all flex items-start gap-3",
                    saveTarget === 'library_pdf'
                      ? "border-rose-600 bg-rose-50/60 shadow-xs"
                      : "border-slate-200 hover:border-rose-200 hover:bg-slate-50"
                  )}
                >
                  <div className={cn(
                    "w-4 h-4 rounded-full mt-0.5 border-2 flex items-center justify-center shrink-0",
                    saveTarget === 'library_pdf' ? "border-rose-600 bg-rose-600" : "border-slate-400"
                  )}>
                    {saveTarget === 'library_pdf' && <div className="w-1.5 h-1.5 rounded-full bg-white" />}
                  </div>
                  <div className="space-y-0.5">
                    <span className="text-xs font-black text-rose-900">
                      📑 সরাসরি PDF হিসেবে লাইব্রেরিতে সেভ (এডিটরে যাবে না)
                    </span>
                    <p className="text-[11px] text-slate-600 font-medium">
                      সম্পূর্ণ প্রশ্নপত্রটি চূড়ান্ত PDF ফাইল হিসেবে লাইব্রেরিতে সেভ হবে—সরাসরি দেখা ও প্রিন্ট করা যাবে।
                    </p>
                  </div>
                </div>

                {/* Option A: Both (Recommended) */}
                <div
                  onClick={() => setSaveTarget('both')}
                  className={cn(
                    "cursor-pointer p-3 rounded-xl border-2 transition-all flex items-start gap-3",
                    saveTarget === 'both'
                      ? "border-indigo-600 bg-indigo-50/60 shadow-xs"
                      : "border-slate-200 hover:border-indigo-200 hover:bg-slate-50"
                  )}
                >
                  <div className={cn(
                    "w-4 h-4 rounded-full mt-0.5 border-2 flex items-center justify-center shrink-0",
                    saveTarget === 'both' ? "border-indigo-600 bg-indigo-600" : "border-slate-400"
                  )}>
                    {saveTarget === 'both' && <div className="w-1.5 h-1.5 rounded-full bg-white" />}
                  </div>
                  <div className="space-y-0.5">
                    <div className="flex items-center gap-2">
                      <span className="text-xs font-black text-slate-900">
                        🚀 সরাসরি PDF ডাউনলোড + প্রশ্নব্যাংকে সংরক্ষণ
                      </span>
                      <span className="text-[10px] bg-indigo-600 text-white font-black px-1.5 py-0.2 rounded-full">প্রস্তাবিত</span>
                    </div>
                    <p className="text-[11px] text-slate-600 font-medium">
                      প্রশ্নব্যাংকে নিখুঁত ফরম্যাটে ক্লাউডে সেভ হবে এবং সাথে সাথে কম্পিউটারে PDF ডাউনলোড করার ডায়ালগ আসবে।
                    </p>
                  </div>
                </div>

                {/* Option B: PDF only */}
                <div
                  onClick={() => setSaveTarget('pdf')}
                  className={cn(
                    "cursor-pointer p-3 rounded-xl border-2 transition-all flex items-start gap-3",
                    saveTarget === 'pdf'
                      ? "border-emerald-600 bg-emerald-50/60 shadow-xs"
                      : "border-slate-200 hover:border-emerald-200 hover:bg-slate-50"
                  )}
                >
                  <div className={cn(
                    "w-4 h-4 rounded-full mt-0.5 border-2 flex items-center justify-center shrink-0",
                    saveTarget === 'pdf' ? "border-emerald-600 bg-emerald-600" : "border-slate-400"
                  )}>
                    {saveTarget === 'pdf' && <div className="w-1.5 h-1.5 rounded-full bg-white" />}
                  </div>
                  <div className="space-y-0.5">
                    <span className="text-xs font-black text-slate-900">
                      📄 শুধুমাত্র PDF ফাইল ডাউনলোড করুন
                    </span>
                    <p className="text-[11px] text-slate-600 font-medium">
                      ক্লাউডে সেভ না করে সরাসরি আপনার কম্পিউটারে A4 সাইজের প্রিন্ট-রেডি PDF ফাইল ডাউনলোড হবে।
                    </p>
                  </div>
                </div>

                {/* Option C: DB only */}
                <div
                  onClick={() => setSaveTarget('db')}
                  className={cn(
                    "cursor-pointer p-3 rounded-xl border-2 transition-all flex items-start gap-3",
                    saveTarget === 'db'
                      ? "border-amber-600 bg-amber-50/60 shadow-xs"
                      : "border-slate-200 hover:border-amber-200 hover:bg-slate-50"
                  )}
                >
                  <div className={cn(
                    "w-4 h-4 rounded-full mt-0.5 border-2 flex items-center justify-center shrink-0",
                    saveTarget === 'db' ? "border-amber-600 bg-amber-600" : "border-slate-400"
                  )}>
                    {saveTarget === 'db' && <div className="w-1.5 h-1.5 rounded-full bg-white" />}
                  </div>
                  <div className="space-y-0.5">
                    <span className="text-xs font-black text-slate-900">
                      ☁️ শুধুমাত্র প্রশ্নব্যাংক ডাটাবেজে সংরক্ষণ করুন
                    </span>
                    <p className="text-[11px] text-slate-600 font-medium">
                      পরবর্তীতে যে কোনো সময় এডিট, প্রিন্ট বা দেখার জন্য বর্তমান সব স্টাইল ও পেজ সহ অক্ষুণ্ণ থাকবে।
                    </p>
                  </div>
                </div>
              </div>
            </div>
          </div>

          <DialogFooter className="gap-2 sm:gap-2 border-t pt-3 flex flex-wrap items-center justify-between">
            <Button
              type="button"
              variant="outline"
              size="sm"
              onClick={handleSaveToQuestionBankFromWord}
              className="text-xs font-bold text-indigo-700 border-indigo-300 hover:bg-indigo-50 gap-1.5"
              title="বর্তমান প্রশ্নগুলো সেন্ট্রাল প্রশ্ন ব্যাংকে সেভ করুন"
            >
              <BrainCircuit className="w-4 h-4 text-indigo-600" /> সেন্ট্রাল প্রশ্ন ব্যাংকে সেভ
            </Button>
            <div className="flex items-center gap-2">
              <Button variant="outline" size="sm" onClick={() => setSaveModalOpen(false)}>
                বাতিল
              </Button>
              <Button
                size="sm"
                onClick={handleConfirmSave}
                disabled={saving}
                className="bg-indigo-600 hover:bg-indigo-700 text-white font-black px-5 gap-1.5"
              >
                {saving ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Save className="w-3.5 h-3.5" />}
                {saveTarget === 'pdf' ? 'PDF তৈরি করুন' : saveTarget === 'library_pdf' ? 'সরাসরি PDF সেভ করুন' : 'নিশ্চিত করুন ও সেভ করুন'}
              </Button>
            </div>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      <style dangerouslySetInnerHTML={{ __html: `
        .content-area table,
        .content-area table.question-data-table,
        .paper table,
        .paper table.question-data-table {
          width: 100% !important;
          border-collapse: collapse !important;
          margin: 6px 0 !important;
          font-size: 0.92em !important;
        }
        .content-area table th,
        .content-area table td,
        .paper table th,
        .paper table td {
          border: 1px solid #0f172a !important;
          padding: 4px 6px !important;
          vertical-align: middle !important;
        }
        .content-area table th,
        .paper table th {
          background-color: #f8fafc !important;
          font-weight: bold !important;
          text-align: center !important;
        }
        @media screen {
          .math-frac { display: inline-flex; flex-direction: column; vertical-align: middle; text-align: center; font-size: 0.85em; margin: 0 2px; }
          .math-num { border-bottom: 0.5pt solid black; padding: 0 1px; }
          .math-den { padding: 0 1px; }
          .math-sqrt { display: inline-flex; align-items: center; }
          .math-sqrt-stem { border-top: 0.5pt solid black; padding-top: 1px; }
          .math-sup { font-size: 0.7em; vertical-align: super; }
          .math-sub { font-size: 0.7em; vertical-align: sub; }
          .paper { color: black !important; }
          .content-area .question-answer-box,
          .paper .question-answer-box {
            background: transparent !important;
            background-color: transparent !important;
            border-left: none !important;
            border-radius: 0 !important;
          }
          .content-area .q-num,
          .content-area strong[contenteditable="false"] {
            display: inline !important;
            font-weight: bold !important;
            color: black !important;
            user-select: text !important;
            margin-right: 6px !important;
          }
          .content-area .cq-item > div,
          .content-area .cq-item div,
          .content-area .short-item div {
            display: block !important;
          }
          .content-area .cq-mark,
          .content-area .short-mark {
            float: right !important;
            display: inline-block !important;
            user-select: text !important;
          }
          .content-area .mcq-item,
          .content-area .cq-item,
          .content-area .short-item,
          .content-area .question-block {
            break-inside: auto !important;
            -webkit-column-break-inside: auto !important;
            page-break-inside: auto !important;
            margin-top: 0 !important;
            margin-bottom: 0 !important;
          }
          .content-area .question-diagram,
          .content-area .mcq-options-row,
          .content-area .cq-sub,
          .content-area .mcq-question {
            break-inside: avoid;
            -webkit-column-break-inside: avoid;
            page-break-inside: avoid;
          }
          .content-area .mcq-question,
          .content-area .cq-stimulus,
          .content-area .cq-sub,
          .content-area .question-answer-box {
            margin-top: 0;
            margin-bottom: 0;
          }
          .content-area .mcq-options-row,
          .content-area .mcq-options-row > div,
          .content-area .mcq-options-row > span {
            text-align: left !important;
            word-spacing: normal !important;
          }
        }
        @media print {
          :root,
          html,
          html.dark,
          body,
          body.dark,
          #__next,
          .dark,
          [data-theme="dark"],
          .print-view-container,
          .print-body-row,
          .print-canvas-col,
          .print-main-area,
          .paper {
            color-scheme: light !important;
            background: #ffffff !important;
            background-color: #ffffff !important;
            color: #000000 !important;
            -webkit-print-color-adjust: exact !important;
            print-color-adjust: exact !important;
          }
          html, body {
            background: #ffffff !important;
            background-color: #ffffff !important;
            color: #000000 !important;
            margin: 0 !important;
            padding: 0 !important;
            height: auto !important;
            min-height: 0 !important;
            width: 100% !important;
            overflow: visible !important;
            position: static !important;
          }
          .no-print,
          .no-print *,
          .backdrop-blur-xs,
          [class*="backdrop"],
          [class*="bg-black/"] {
            display: none !important;
            opacity: 0 !important;
            visibility: hidden !important;
          }
          .paper-institutional-header,
          .paper header {
            display: block !important;
            visibility: visible !important;
          }
          /* Reset all parent containers so the browser paginates naturally across multiple sheets */
          body > div,
          #__next,
          .min-h-screen,
          .print-view-container,
          .print-body-row,
          .print-canvas-col {
            position: static !important;
            display: block !important;
            height: auto !important;
            min-height: 0 !important;
            max-height: none !important;
            width: 100% !important;
            overflow: visible !important;
            margin: 0 !important;
            padding: 0 !important;
            background: #ffffff !important;
            border: none !important;
            box-shadow: none !important;
          }
          .print-main-area {
            position: static !important;
            display: block !important;
            height: auto !important;
            min-height: 0 !important;
            width: 100% !important;
            overflow: visible !important;
            padding: 0 !important;
            margin: 0 !important;
            background: #ffffff !important;
            zoom: 1 !important;
            transform: none !important;
            gap: 0 !important;
          }
          .paper {
            position: relative !important;
            margin: 0 auto !important;
            background: #ffffff !important;
            background-color: #ffffff !important;
            color: #000000 !important;
            box-shadow: none !important;
            filter: none !important;
            backdrop-filter: none !important;
            page-break-after: always !important;
            break-after: page !important;
            page-break-inside: avoid !important;
            break-inside: avoid !important;
            display: block !important;
            box-sizing: border-box !important;
            border: none !important;
            overflow: hidden !important;
          }
          .paper * {
            text-shadow: none !important;
            box-shadow: none !important;
            -webkit-print-color-adjust: exact !important;
            print-color-adjust: exact !important;
          }
          .content-area .mcq-item,
          .content-area .cq-item,
          .content-area .short-item,
          .content-area .question-block {
            margin-top: 0 !important;
            margin-bottom: 0 !important;
          }
          .paper img {
            -webkit-print-color-adjust: exact !important;
            print-color-adjust: exact !important;
          }
          .paper .question-answer-box,
          .content-area .question-answer-box {
            background: transparent !important;
            background-color: transparent !important;
            border-left: none !important;
            border-radius: 0 !important;
          }
          .paper .mcq-item,
          .paper .cq-item,
          .paper .short-item,
          .paper .question-block {
            break-inside: avoid !important;
            -webkit-column-break-inside: avoid !important;
            page-break-inside: avoid !important;
          }
          .paper .mcq-options-row,
          .paper .mcq-options-row > div,
          .paper .mcq-options-row > span {
            text-align: left !important;
            word-spacing: normal !important;
          }
          .paper:last-of-type,
          .paper:last-child {
            page-break-after: auto !important;
            break-after: auto !important;
          }
          @page {
            size: auto;
            margin: 0 !important;
          }
        }
      `}} />
    </div>
  );
}
