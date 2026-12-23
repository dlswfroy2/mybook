
"use client";

import React, { useState, useEffect, Suspense, useMemo, useRef, useCallback, Fragment } from 'react';
import 'katex/dist/katex.min.css';
import katex from 'katex';
import { useSearchParams, useRouter } from 'next/navigation';
import Link from 'next/link';
import { CLASSES, getSubjectsForClass, getChaptersForSubject } from '@/lib/constants';
import { ChapterStatsOverview } from '@/components/ChapterStatsOverview';
import { emitChapterStatsUpdated } from '@/hooks/useChapterStats';
import { incrementChapterStat, logAiGeneration, splitChapterList } from '@/lib/chapter-stats';
import { getSubjectCategory } from '@/lib/subject-utils';
import { repairCorruptedLatex } from '@/lib/math-formatter';
import { pullUpContentFromNextPage, trimEmptyTrailingNodes, trimEmptyLeadingNodes } from '@/lib/editor-reflow';
import { fetchClassSubjectReferences } from '@/lib/book-reference';
import { generatePdfDataUriFromElements } from '@/lib/dom-to-pdf';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardHeader, CardTitle, CardDescription } from '@/components/ui/card';
import { Input } from '@/components/ui/input';
import { Textarea } from '@/components/ui/textarea';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import { 
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
  DialogFooter,
  DialogDescription,
} from "@/components/ui/dialog";
import { Checkbox } from '@/components/ui/checkbox';
import { Badge } from '@/components/ui/badge';
import { 
  Printer, 
  Save, 
  FileText, 
  ArrowLeft, 
  Loader2, 
  BookOpen, 
  ScanText, 
  Eye, 
  Settings2, 
  SlidersHorizontal, 
  Image as ImageIcon, 
  X, 
  Type, 
  Bold, 
  Underline, 
  Italic, 
  Rows3, 
  AlignLeft, 
  AlignCenter, 
  AlignRight, 
  AlignJustify, 
  Edit3, 
  FileDown, 
  Trash2, 
  PlusCircle, 
  CheckCircle2, 
  Camera,
  FileUp,
  FileType,
  BrainCircuit,
  Sparkles,
  Mic,
  MicOff,
  QrCode,
  LayoutTemplate,
  Plus,
  Minus,
  HelpCircle,
  ListChecks,
  PanelLeftClose,
  PanelLeftOpen,
  ZoomIn,
  ZoomOut,
  Ruler,
  Home as HomeIcon,
  Columns as LayoutIcon,
  PlusSquare,
  Library
} from 'lucide-react';
import { useToast } from '@/hooks/use-toast';
import { generateLectureSheet, expandLectureContent } from '@/ai/flows/generate-lecture-sheet-flow';
import { useFirestore, useUser, useDoc, useStorage } from '@/firebase';
import { collection, setDoc, doc, getDoc, serverTimestamp, addDoc, writeBatch, getDocs } from 'firebase/firestore';
import { errorEmitter } from '@/firebase/error-emitter';
import { FirestorePermissionError } from '@/firebase/errors';
import { cn } from '@/lib/utils';
import { useAuth } from '@/hooks/useAuth';
import { PermissionNotice } from '@/components/PermissionNotice';
import { performAiOcr } from '@/ai/flows/ocr-flow';
import { WordToolbar } from '@/components/WordToolbar';
import { Slider } from '@/components/ui/slider';
import { Separator } from '@/components/ui/separator';
import { Progress } from '@/components/ui/progress';
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@/components/ui/tabs';

function toBengaliNumber(n: number | string | undefined | null): string {
  if (n === undefined || n === null || n === '') return '';
  const bengaliDigits = ['০', '১', '২', '৩', '৪', '৫', '৬', '৭', '৮', '৯'];
  return n.toString().replace(/\d/g, (digit) => bengaliDigits[parseInt(digit)]);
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
      el.tagName.toUpperCase() === 'SVG' ||
      Boolean(el.closest('svg')) ||
      el.tagName === 'TABLE' ||
      el.tagName === 'TR' ||
      el.tagName === 'TD' ||
      el.tagName === 'TH'
    ) {
      return;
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

  tmp.querySelectorAll('meta, script').forEach((el) => el.remove());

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
            newP.style.margin = '0 0 4px 0';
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

  // 5. Convert <li> inside lists to independent controllable <p> with margin-left
  tmp.querySelectorAll('ul, ol').forEach((list) => {
    if (list.closest('table')) return;
    const frag = document.createDocumentFragment();
    list.querySelectorAll('li').forEach((li) => {
      const p = document.createElement('p');
      p.style.margin = '0 0 4px 0';
      p.style.marginLeft = '0.35in';
      p.innerHTML = li.innerHTML;
      frag.appendChild(p);
    });
    if (frag.childNodes.length > 0) {
      list.parentNode?.replaceChild(frag, list);
    }
  });

  // 6. Convert blockquotes to independent <p> with margin-left
  tmp.querySelectorAll('blockquote').forEach((bq) => {
    const frag = document.createDocumentFragment();
    Array.from(bq.childNodes).forEach((child) => {
      if (child.nodeType === Node.ELEMENT_NODE) {
        (child as HTMLElement).style.marginLeft = '0.35in';
        frag.appendChild(child);
      } else if (child.textContent?.trim()) {
        const p = document.createElement('p');
        p.style.margin = '0 0 4px 0';
        p.style.marginLeft = '0.35in';
        p.textContent = child.textContent;
        frag.appendChild(p);
      }
    });
    if (frag.childNodes.length > 0) {
      bq.parentNode?.replaceChild(frag, bq);
    }
  });

  // 7. Convert Gemini leading non-breaking spaces or tabs into clean, adjustable margin-left
  tmp.querySelectorAll('p, div').forEach((block) => {
    if (block.closest('table') || block.closest('.katex') || block.closest('.math-frac')) return;
    const match = block.innerHTML.match(/^([\s\t]|&nbsp;|&emsp;|&ensp;|\u00A0|\u2003)+/i);
    if (match && match[0].length >= 2) {
      const currentMl = parseFloat((block as HTMLElement).style.marginLeft || '0') || 0;
      if (currentMl === 0) {
        (block as HTMLElement).style.marginLeft = '0.35in';
      }
      block.innerHTML = block.innerHTML.replace(/^([\s\t]|&nbsp;|&emsp;|&ensp;|\u00A0|\u2003)+/i, '');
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
    p.style.margin = '0 0 4px 0';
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
    p.style.margin = '0 0 4px 0';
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
  text = repairCorruptedLatex(stripDirtyHtml(text));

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

  // Clean stray LaTeX backslashes/spacing outside HTML tags (e.g. \, \; \: \! \\ \ )
  text = text
    .split(/(<[^>]+>)/g)
    .map((part) => {
      if (part.startsWith('<')) return part;
      return part
        .replace(/\\text\{([^}]*)\}/g, '$1')
        .replace(/\\(?:,|;|:|!|\s)/g, ' ')
        .replace(/\\\\+/g, ', ')
        .replace(/(^|\s)\\(?=\s|$)/g, '$1 ');
    })
    .join('');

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

// Accurately measure the bottom of content inside a container (zoom-normalized, works even when clientHeight is fixed)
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
  let maxRight = 0;
  const elRect = el.getBoundingClientRect();
  for (let i = 0; i < el.children.length; i++) {
    const child = el.children[i] as HTMLElement;
    const childRect = child.getBoundingClientRect();
    const right = (childRect.right - elRect.left) / zoom;
    if (right > maxRight) maxRight = right;
  }
  return maxRight;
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
  pageIndex: number;
  totalPages: number;
  onFocus: () => void;
  onClick: () => void;
  onBlur: (val: string) => void;
  onAddNextPage: (initialContent?: string) => void;
  onRemoveEmptyPage: (pageIndex: number) => void;
  onFocusPage: (pageIndex: number, position: 'start' | 'end') => void;
  onSyncPageContent: (pageIndex: number, content: string) => void;
}

function EditableContentArea({
  initialHtml,
  style,
  cols,
  hasRule,
  isActive,
  pageIndex,
  totalPages,
  onFocus,
  onClick,
  onBlur,
  onAddNextPage,
  onRemoveEmptyPage,
  onFocusPage,
  onSyncPageContent,
}: EditableContentAreaProps) {
  const ref = useRef<HTMLDivElement>(null);
  const isLoadedRef = useRef(false);
  const isReflowingRef = useRef(false);
  const inputTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  // Dynamic Word-like auto-reflow (overflow to next page & pull-up on underflow)
  const checkAndReflow = useCallback((allowUnderflow = false, forceSplit = false) => {
    if (isReflowingRef.current) return;
    const el = ref.current;
    if (!el) return;
    const maxH = el.clientHeight;
    if (!maxH || maxH <= 0) return;

    isReflowingRef.current = true;

    try {
      // If content has wrapper divs like .ai-generated-block or single container element, unwrap so individual paragraphs/lines can flow across pages
      Array.from(el.children).forEach((child) => {
        const ch = child as HTMLElement;
        if (ch.classList?.contains('ai-generated-block') || ch.classList?.contains('answer-qa-card') || ch.classList?.contains('answer-sheet-header') || (el.childNodes.length === 1 && /^(DIV|SECTION|ARTICLE)$/i.test(ch.tagName) && !ch.classList.contains('custom-table-container'))) {
          while (ch.firstChild) {
            el.insertBefore(ch.firstChild, ch);
          }
          el.removeChild(ch);
        }
      });

      // Split any <br/>-heavy paragraph/div when overflowing so lines split cleanly onto the next page
      const isColumnModeCheck = cols > 1;
      const checkQuickOverflow = () =>
        isColumnModeCheck
          ? (el.scrollWidth > el.clientWidth + 4 || el.scrollHeight > maxH + 3 || getContentRight(el) > el.clientWidth + 4)
          : (el.scrollHeight > maxH + 2 || getContentBottom(el) > maxH + 2);

      if (checkQuickOverflow()) {
        Array.from(el.querySelectorAll('p, div')).forEach((blk) => {
          if (blk.parentElement !== el) return;
          if (blk.closest('table, .katex, svg') || blk.classList.contains('custom-table-container')) return;
          if (blk.querySelector('br')) {
            const parts = blk.innerHTML.split(/<br\s*\/?>/i).map(s => s.trim()).filter(Boolean);
            if (parts.length > 1) {
              const frag = document.createDocumentFragment();
              parts.forEach(part => {
                const p = document.createElement('p');
                p.style.margin = '0 0 4px 0';
                p.innerHTML = part;
                frag.appendChild(p);
              });
              el.replaceChild(frag, blk);
            }
          }
        });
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
        if (el.scrollHeight > maxH + 3) return true;
        return getContentBottom(el) > maxH + 3;
      };

      // 1. OVERFLOW: content exceeds available page clientHeight or column capacity
      if (isElOverflowing()) {
        const overflowNodes: Node[] = [];

        // Remove last child nodes until content fits inside page (with safety limit to prevent UI hang)
        let overflowGuard = 0;
        while (isElOverflowing() && el.childNodes.length > 1 && overflowGuard++ < 250) {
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
            setTimeout(() => {
              window.dispatchEvent(new CustomEvent('reflow-page', { detail: { pageIndex: pageIndex + 1, allowUnderflow: true } }));
            }, 30);
          } else {
            onSyncPageContent(pageIndex, el.innerHTML);
            onAddNextPage(overflowHtml);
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



  // Load initial content once on mount & immediately overflow-reflow if it exceeds page height
  useEffect(() => {
    if (ref.current && !isLoadedRef.current) {
      ref.current.innerHTML = formatMath(stripDirtyHtml(initialHtml));
      isLoadedRef.current = true;
      const timer = setTimeout(() => {
        checkAndReflow(false);
      }, 90);
      return () => clearTimeout(timer);
    }
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // plain text থেকে LaTeX সহ HTML তৈরি করে (KaTeX render সহ, output: 'html')
  const renderMathInText = (text: string): string => {
    let clean = text
      .replace(/<=""\s*span="">/gi, '')
      .replace(/<\/span">/gi, '')
      .replace(/=""/g, '');

    const lines = clean.split('\n');
    const htmlLines = lines.map((line) => {
      if (line.trim() === '') return '<p style="margin:0 0 4px 0;padding:0"><br/></p>';

      const leadingMatch = line.match(/^([\s\t]|&nbsp;|&emsp;)+/);
      let indentStyle = '';
      let contentLine = line;
      if (leadingMatch && leadingMatch[0].length >= 2) {
        const spaceCount = leadingMatch[0].replace(/\t/g, '    ').length;
        const indentInches = Math.min(2.0, Math.round((spaceCount * 0.08) * 16) / 16);
        if (indentInches > 0) {
          indentStyle = `margin-left:${indentInches}in;`;
        }
        contentLine = line.slice(leadingMatch[0].length);
      }

      const formatted = formatMath(contentLine);
      return `<p style="margin:0 0 4px 0;padding:0;${indentStyle}">${formatted}</p>`;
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
      setTimeout(() => checkAndReflow(true), 40);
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
      setTimeout(() => checkAndReflow(true), 40);
      return;
    }

    // 3. Plain text fallback: wrap lines in <p>
    if (plainText) {
      const lines = plainText.split('\n');
      const frag = document.createDocumentFragment();
      lines.forEach((line) => {
        const p = document.createElement('p');
        p.style.margin = '0 0 4px 0';
        p.textContent = line || '\u00A0';
        frag.appendChild(p);
      });
      range.insertNode(frag);
      range.collapse(false);
      sel.removeAllRanges();
      sel.addRange(range);
      setTimeout(() => checkAndReflow(true), 40);
    }
  };

  const handleInput = () => {
    if (inputTimerRef.current) clearTimeout(inputTimerRef.current);
    inputTimerRef.current = setTimeout(() => {
      checkAndReflow(true);
    }, 100);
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

        // Table cell না হলে: কারসর যে লাইনে আছে সেই লাইনের মার্জিন সামনে/পিছনে সরান (Tab = সামনে, Shift+Tab = পিছনে)
        e.preventDefault();
        let targetBlock: HTMLElement | null = null;
        let currNode: Node | null = sel.anchorNode;
        while (currNode && currNode !== el) {
          if (currNode.nodeType === Node.ELEMENT_NODE && (currNode as HTMLElement).parentElement === el) {
            targetBlock = currNode as HTMLElement;
            break;
          }
          currNode = currNode.parentNode;
        }
        if (targetBlock) {
          if (e.shiftKey) {
            // Shift + Tab: সরাসরি পাতার শুরুতে রিসেট করুন
            targetBlock.style.marginLeft = '';
            targetBlock.style.paddingLeft = '';
            targetBlock.style.textIndent = '';
            targetBlock.innerHTML = targetBlock.innerHTML.replace(/^(\s|&nbsp;|\u00A0)+/, '');
            onSyncPageContent(pageIndex, el.innerHTML);
            setTimeout(updateActiveLineIndent, 30);
          } else {
            // Tab: ট্রু ট্যাব-স্টপ মেকানিজম — কারসর পজিশনে ইনলাইন স্প্যান দিয়ে পরবর্তী ট্যাব স্টপে লাফ দিন
            const sel2 = window.getSelection();
            if (sel2 && sel2.rangeCount > 0) {
              const tabRange = sel2.getRangeAt(0);
              tabRange.deleteContents();
              const cursorRect2 = tabRange.getBoundingClientRect();
              const elRect2 = el.getBoundingClientRect();
              const zoom2 = (style?.zoom || 100) / 100;
              const cursorInches2 = (cursorRect2.left - elRect2.left) / (96 * zoom2);
              let nextStop2: number | null = null;
              if (Array.isArray((style as any)?._tabStops) && (style as any)._tabStops.length > 0) {
                nextStop2 = (style as any)._tabStops.find((s: number) => s > cursorInches2 + 0.05) ?? null;
              }
              if (nextStop2 === null) {
                nextStop2 = Math.ceil((cursorInches2 + 0.05) / 0.5) * 0.5;
              }
              const gapInches2 = Math.max(0.1, nextStop2 - cursorInches2);
              const gapPx2 = Math.round(gapInches2 * 96 * zoom2);
              const tabSpan2 = document.createElement('span');
              tabSpan2.style.display = 'inline-block';
              tabSpan2.style.width = gapPx2 + 'px';
              tabSpan2.style.minWidth = gapPx2 + 'px';
              tabSpan2.innerHTML = '\u200B';
              tabRange.insertNode(tabSpan2);
              const afterRange2 = document.createRange();
              afterRange2.setStartAfter(tabSpan2);
              afterRange2.collapse(true);
              sel2.removeAllRanges();
              sel2.addRange(afterRange2);
              onSyncPageContent(pageIndex, el.innerHTML);
              setTimeout(updateActiveLineIndent, 30);
            } else {
              // fallback: ব্লক মার্জিন ইনডেন্ট
              const currentPx = parseFloat(targetBlock.style.marginLeft || '0') || 0;
              const currentInches = currentPx > 0 ? (targetBlock.style.marginLeft.endsWith('in') ? currentPx : currentPx / 96) : 0;
              const newInches = Math.round((currentInches + 0.25) * 16) / 16;
              targetBlock.style.marginLeft = `${newInches}in`;
              onSyncPageContent(pageIndex, el.innerHTML);
              setTimeout(updateActiveLineIndent, 30);
            }
          }
        }
        return;
      }
    }

    // 2. Enter at bottom of page -> transition to next page
    if (e.key === 'Enter') {
      const isEnd = isCursorAtEnd(el);
      const isFull = el.scrollHeight >= el.clientHeight - 10;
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
      setTimeout(() => checkAndReflow(false), 50);
      return;
    }

    // 3. ArrowDown at bottom of page -> move cursor to next page
    if (e.key === 'ArrowDown') {
      if (isCursorAtEnd(el) && pageIndex < totalPages - 1) {
        e.preventDefault();
        onFocusPage(pageIndex + 1, 'start');
        return;
      }
    }

    // 4. ArrowUp at top of page -> move cursor to previous page
    if (e.key === 'ArrowUp') {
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

          if (isAtStartOfText && (hasInlineIndent || hasLeadingSpaces || textBefore.length > 0)) {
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

          // যদি একই ব্লকে <br> এর পর নতুন লাইন থাকে এবং সেখানে ব্যাকস্পেস চাপা হয়:
          if (isJustAfterBr) {
            // উপরের লাইনে জোড়া না লাগিয়ে লাইন দুটিকে আলাদা দুটি স্বাধীন <p> এ বিভক্ত করুন
            e.preventDefault();
            const parts = blockNode.innerHTML.split(/<br\s*\/?>/i);
            if (parts.length > 1) {
              const frag = document.createDocumentFragment();
              let targetP: HTMLElement | null = null;
              parts.forEach((part, pIdx) => {
                const p = document.createElement('p');
                p.style.margin = '0 0 4px 0';
                p.innerHTML = part.replace(/^([\s\t]|&nbsp;|&emsp;|\u00A0)+/gi, '');
                frag.appendChild(p);
                if (pIdx === 1) targetP = p;
              });
              blockNode.parentNode?.replaceChild(frag, blockNode);
              if (targetP) {
                const newRange = document.createRange();
                newRange.selectNodeContents(targetP);
                newRange.collapse(true);
                sel.removeAllRanges();
                sel.addRange(newRange);
              }
              onSyncPageContent(pageIndex, el.innerHTML);
              setTimeout(() => {
                checkAndReflow(true);
                updateActiveLineIndent();
              }, 40);
              return;
            }
          }
        }
      }

      if (isCursorAtStart(el) && pageIndex > 0) {
        e.preventDefault();
        const prevEl = document.querySelector(`.paper-idx-${pageIndex - 1} .content-area`) as HTMLElement | null;
        trimEmptyLeadingNodes(el);
        if (el.innerText.replace(/[\s\u00A0\u200B\uFEFF]/g, '') === '' && el.querySelectorAll('img, table, svg').length === 0) {
          onFocusPage(pageIndex - 1, 'end');
          onRemoveEmptyPage(pageIndex);
        } else {
          if (prevEl) {
            trimEmptyTrailingNodes(prevEl);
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
      setTimeout(() => {
        checkAndReflow(true);
        updateActiveLineIndent();
      }, 60);
      return;
    }

    // 6. Delete key -> pull up text if at end of page or deleting content
    if (e.key === 'Delete') {
      if (isCursorAtEnd(el) && pageIndex < totalPages - 1) {
        e.preventDefault();
        trimEmptyTrailingNodes(el);
        const nextEl = document.querySelector(`.paper-idx-${pageIndex + 1} .content-area`) as HTMLElement | null;
        if (nextEl) trimEmptyLeadingNodes(nextEl);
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
      if (indentInches === 0) {
        const pageML = parseFloat(String(style.mL || 0.5)) || 0.5;
        indentInches = Math.max(0, Math.round((rulerPos - pageML) * 16) / 16);
      }

      // Real-time font size detection at cursor:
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
            // 1pt = 1.333px in 96 DPI CSS
            const ptSize = Math.round((pxSize * 0.75) * 10) / 10;
            detectedFontSize = ptSize;
          }
        }
      }

      window.dispatchEvent(
        new CustomEvent('active-line-indent-detected', {
          detail: { indentInches, rulerPosInches: rulerPos, pageIndex },
        })
      );
      window.dispatchEvent(
        new CustomEvent('active-cursor-font-detected', {
          detail: { fontSize: detectedFontSize, pageIndex },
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
          setTimeout(() => checkAndReflow(true), 60);
        }}
        onPaste={handlePaste}
        onBlur={(e) => {
          const val = e.currentTarget.innerHTML;
          onBlur(val);
        }}
        className={cn(
          "content-area w-full h-full outline-none overflow-hidden",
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

function CreateLectureSheetContent() {
  const db = useFirestore();
  const storage = useStorage();
  const { user, loading: userLoading } = useUser();
  const { hasPermission } = useAuth();
  const canManageLectureSheets = hasPermission('create:lecture-sheets') || hasPermission('manage:lecture-sheets');
  const canViewLectureSheets = canManageLectureSheets || hasPermission('view:lecture-sheets');
  const { toast } = useToast();
  const searchParams = useSearchParams();
  const router = useRouter();
  const editId = searchParams.get('id');
  const isPrintMode = searchParams.get('print') === 'true';
  const [loading, setLoading] = useState(!!editId);
  const [saving, setSaving] = useState(false);
  const [isScanning, setIsScanning] = useState(false);
  const ocrInputRef = useRef<HTMLInputElement>(null);
  const watermarkInputRef = useRef<HTMLInputElement>(null);
  const fileInputRef = useRef<HTMLInputElement>(null);
  const measurementRef = useRef<HTMLDivElement>(null);
  const hasInitiallyPaginatedRef = useRef(false);
  
  const softwareDocRef = useMemo(() => doc(db, 'config', 'software'), [db]);
  const { data: softwareConfig } = useDoc(softwareDocRef);

  const [data, setData] = useState({
    institution: 'টপ গ্রেড টিউটোরিয়ালস',
    classId: '',
    subject: '',
    topic: '',
    content: '',
    type: 'lecture_sheet'
  });

  // AI Lecture Sheet Generation States
  const [aiModalOpen, setAiModalOpen] = useState(false);
  const [aiGenerating, setAiGenerating] = useState(false);
  const [aiClassId, setAiClassId] = useState<string>('9');
  const [aiSubject, setAiSubject] = useState<string>('পদার্থ');
  const [aiChapter, setAiChapter] = useState('');
  const [aiSheetType, setAiSheetType] = useState<'lecture_sheet' | 'creative' | 'model_test' | 'mcq' | 'answer_key'>('lecture_sheet');
  const [aiCustomTopic, setAiCustomTopic] = useState('');
  const [editorViewMode, setEditorViewMode] = useState<'visual' | 'code'>('visual');

  // Save & PDF Modal States
  const [saveModalOpen, setSaveModalOpen] = useState(false);
  const [saveFileName, setSaveFileName] = useState('');
  const [saveTarget, setSaveTarget] = useState<'both' | 'pdf' | 'db' | 'library_pdf'>('both');
  const [saveClassId, setSaveClassId] = useState<string>('');
  const [saveSubject, setSaveSubject] = useState<string>('');
  const [saveTopic, setSaveTopic] = useState<string>('');

  const formatGeneratedSheetHtml = useCallback((result: Awaited<ReturnType<typeof generateLectureSheet>>, fallbackTitle: string) => {
    const stripDupExPrefix = (s: string) => s.replace(/^\s*(?:উদাহরণ|Example)\s*[০-৯0-9]*\s*[:।-]\s*/i, '').trim();
    const toParagraphsHtml = (txt: string, style = 'margin: 0 0 8px 0; line-height: 1.75; text-align: justify;') => {
      const paras = String(txt || '').split(/\n\s*\n|\n/).map(p => p.trim()).filter(Boolean);
      return paras.map(p => `<p style="${style}">${p}</p>`).join('\n');
    };
    let generatedDoc = `<h3 style="text-align: center; margin-bottom: 10px; border-bottom: 2px solid #1e293b; padding-bottom: 6px;"><strong>${result.title || fallbackTitle}</strong></h3>\n\n`;
    if (result.summary) {
      generatedDoc += `<div class="lecture-summary-section" style="margin-bottom: 12px; padding: 8px 12px; background-color: #f8fafc; border-left: 4px solid #4f46e5; border-radius: 4px;">`;
      generatedDoc += `<p style="margin: 0 0 4px 0;"><strong>পাঠের মূল প্রতিপাদ্য ও সারসংক্ষেপ:</strong></p>`;
      generatedDoc += toParagraphsHtml(result.summary, 'margin: 0 0 6px 0; line-height: 1.75; text-align: justify;');
      generatedDoc += `</div>\n\n`;
    }
    if (result.topics && result.topics.length > 0) {
      generatedDoc += `<h4 style="margin: 10px 0 8px 0; color: #1e3a8a;"><strong>পাঠ্যবইয়ের অধ্যায়ভিত্তিক পূর্ণাঙ্গ আলোচনা, চিত্র ও বাস্তব উদাহরণ:</strong></h4>\n`;
      result.topics.forEach((t) => {
        generatedDoc += `<div class="lecture-topic-section" style="margin-bottom: 14px;">\n`;
        generatedDoc += `<p style="margin: 6px 0 4px 0; font-size: 1.05em; color: #0f172a;"><strong>${t.topicNumber ? `${t.topicNumber} ` : ''}${t.topicTitle}</strong></p>\n`;
        generatedDoc += toParagraphsHtml(t.detailedExplanation || '');
        const topicImgs: string[] = Array.isArray((t as any).imageUrls) && (t as any).imageUrls.length > 0
          ? (t as any).imageUrls
          : ((t as any).imageUrl ? [(t as any).imageUrl] : []);
        topicImgs.forEach((imgSrc, imgIdx) => {
          generatedDoc += `<div class="lecture-diagram-card" style="margin: 8px auto; text-align: center;">
            <img src="${imgSrc}" alt="${t.topicTitle || 'পাঠ্যবইয়ের চিত্র'}" style="max-width: 300px; width: 100%; height: auto; display: inline-block; border: 1px solid #cbd5e1; border-radius: 6px; padding: 4px; background: #ffffff;" />
            <div style="font-size: 11px; color: #475569; margin-top: 3px;"><strong>চিত্র${topicImgs.length > 1 ? ` ${toBengaliNumber(imgIdx + 1)}` : ''}:</strong> ${t.topicTitle}</div>
          </div>\n`;
        });
        if ((t as any).realLifeExample) {
          generatedDoc += `<div class="lecture-example-box" style="padding: 6px 10px; margin: 6px 0; border-left: 3px solid #059669; background-color: #ecfdf5; border-radius: 4px;">
            <p style="margin: 0;"><strong>বাস্তব ও বিজ্ঞানসম্মত উদাহরণ:</strong> ${(t as any).realLifeExample}</p>
          </div>\n`;
        }
        if (t.keyFormulaOrStructure) {
          generatedDoc += `<p style="padding: 6px 10px; margin: 6px 0; border-left: 3px solid #2563eb; background-color: #eff6ff;"><strong>মূল সূত্র / কাঠামো ও চেনার উপায়:</strong> ${t.keyFormulaOrStructure}</p>\n`;
        }
        if (t.examples && t.examples.length > 0) {
          t.examples.forEach((ex, exIdx) => {
            if (typeof ex === 'string') {
              generatedDoc += `<p style="padding-left: 12px; margin: 4px 0; color: #1e293b;"><em>উদাহরণ ${toBengaliNumber(exIdx + 1)}:</em> ${stripDupExPrefix(ex)}</p>\n`;
            } else if (ex && ex.question) {
              generatedDoc += `<p style="padding-left: 12px; margin: 4px 0; color: #1e293b;"><em>উদাহরণ ${toBengaliNumber(exIdx + 1)}:</em> ${stripDupExPrefix(ex.question)}<br/><strong>সমাধান:</strong> ${ex.solution}</p>\n`;
            }
          });
        }
        if (t.boardTipsOrExceptions) {
          generatedDoc += `<p style="padding: 6px 10px; margin: 6px 0; border-left: 3px solid #d97706; background-color: #fffbeb; color: #92400e;"><strong>বোর্ড টিপস ও ব্যতিক্রম:</strong> ${t.boardTipsOrExceptions}</p>\n`;
        }
        generatedDoc += `</div>\n`;
      });
    }
    if (result.formulasOrRules && result.formulasOrRules.length > 0) {
      generatedDoc += `<h4><strong>প্রয়োজনীয় সূত্র, একক-মাত্রা ও নিয়মাবলি:</strong></h4>\n`;
      result.formulasOrRules.forEach((f) => {
        generatedDoc += `<p>✓ ${f}</p>\n`;
      });
      generatedDoc += `\n`;
    }
    if (result.keyConcepts && result.keyConcepts.length > 0) {
      generatedDoc += `<h4><strong>গুরুত্বপূর্ণ জ্ঞান ও অনুধাবনমূলক প্রশ্নোত্তর:</strong></h4>\n`;
      result.keyConcepts.forEach((c) => {
        generatedDoc += `<p>• <strong>${c.heading}:</strong> ${c.details}</p>\n`;
      });
      generatedDoc += `\n`;
    }
    if (result.solvedExamples && result.solvedExamples.length > 0) {
      generatedDoc += `<h4><strong>বোর্ড মানের সমাধানকৃত নমুনা সমস্যা:</strong></h4>\n`;
      result.solvedExamples.forEach((ex, i) => {
        generatedDoc += `<p><strong>নমুনা ${toBengaliNumber(i + 1)}:</strong> ${stripDupExPrefix(ex.question)}<br/><em>সমাধান:</em> ${ex.solution}</p>\n`;
      });
      generatedDoc += `\n`;
    }
    if (result.commonMistakes && result.commonMistakes.length > 0) {
      generatedDoc += `<h4><strong>সাধারণ ভুল ও সঠিক রূপ (সতর্কতা):</strong></h4>\n`;
      result.commonMistakes.forEach((m, i) => {
        generatedDoc += `<p>${toBengaliNumber(i + 1)}. <strong>ভুল:</strong> ${m.wrong} → <strong>শুদ্ধ:</strong> ${m.right}${m.reason ? ` (${m.reason})` : ''}</p>\n`;
      });
      generatedDoc += `\n`;
    }
    if (result.practiceTasks && result.practiceTasks.length > 0) {
      generatedDoc += `<h4><strong>অনুশীলন কাজ ও বাড়ির পড়া:</strong></h4>\n`;
      result.practiceTasks.forEach((t, i) => {
        generatedDoc += `<p>${toBengaliNumber(i + 1)}. ${t}</p>\n`;
      });
    }
    return generatedDoc.trim();
  }, []);

  const handleGenerateAiSheet = async () => {
    if (!aiClassId || !aiSubject || !aiChapter.trim()) {
      toast({
        variant: 'destructive',
        title: 'অসম্পূর্ণ তথ্য',
        description: 'শ্রেণি, বিষয় এবং অধ্যায়ের নাম নির্বাচন করুন।',
      });
      return;
    }

    setAiGenerating(true);
    try {
      const refs = await fetchClassSubjectReferences(db, aiClassId, aiSubject, aiChapter.trim());
      const result = await generateLectureSheet({
        className: aiClassId,
        subject: aiSubject,
        chapter: aiChapter.trim(),
        sheetType: aiSheetType,
        topic: aiCustomTopic.trim(),
        institutionName: data.institution,
        referencePdfUrls: refs.referencePdfUrls,
        referenceTitles: refs.referenceTitles,
      });

      const generatedDoc = formatGeneratedSheetHtml(result, `${aiSubject} - ${aiChapter}`);

      setData((prev) => ({
        ...prev,
        classId: aiClassId,
        subject: aiSubject,
        type: aiSheetType,
        topic: aiChapter.trim(),
        content: generatedDoc,
      }));

      // প্রিন্ট প্রিভিউ মোডে থাকলে সাথে সাথে নতুন জেনারেট হওয়া শিট পেজগুলোতে বিন্যস্ত করা
      if (isPrintMode) {
        hasInitiallyPaginatedRef.current = true;
        repaginateDocument({ sourceContent: generatedDoc });
      }

      setAiModalOpen(false);
      toast({
        title: 'লেকচার শিট তৈরি সফল! 🎉',
        description: 'এনসিটিবি স্ট্যান্ডার্ড অনুযায়ী লেকচার শিট তৈরি হয়েছে।',
      });
    } catch (err: any) {
      console.error(err);
      toast({
        variant: 'destructive',
        title: 'ব্যর্থ হয়েছে',
        description: err.message || 'লেকচার শিট তৈরি করা যায়নি।',
      });
    } finally {
      setAiGenerating(false);
    }
  };

  const [printSettings, setPrintSettings] = useState<any>({
    marginTop: 0.5, marginBottom: 0.5, marginLeft: 0.5, marginRight: 0.5,
    watermarkOpacity: 10, watermarkText: '', watermarkFontSize: 80, watermarkRotation: -45,
    watermarkImageUrl: '', watermarkImageSize: 70, watermarkType: 'text'
  });

  const [activeCreationMode, setActiveCreationMode] = useState<'text' | 'pdf'>('text');
  const [uploadFile, setUploadFile] = useState<File | null>(null);
  const [uploading, setUploading] = useState(false);
  const [uploadProgress, setUploadProgress] = useState(0);

  const [paginatedPages, setPaginatedPages] = useState<string[]>([]);
  const [pageStyles, setPageStyles] = useState<Record<number, any>>({});
  const [activeEditIdx, setActiveEditIdx] = useState<number | null>(0);
  const [manualPages, setManualPages] = useState<Record<number, string>>({});

  // New Lecture Sheet Editor Features: Voice, Templates, QR, AI Assistant
  const [isVoiceListening, setIsVoiceListening] = useState(false);
  const speechRecognitionRef = useRef<any>(null);
  const repaginateDocumentRef = useRef<((opts?: {
    newSize?: number;
    newFont?: string;
    newLineHeight?: number;
    newCols?: number;
    newOrientation?: string;
    newMT?: number;
    newMB?: number;
    newML?: number;
    newMR?: number;
    sourceContent?: string;
  }) => void) | null>(null);

  const [templateModalOpen, setTemplateModalOpen] = useState(false);
  const [qrModalOpen, setQrModalOpen] = useState(false);
  const [qrUrl, setQrUrl] = useState('');
  const [qrCaption, setQrCaption] = useState('ক্লাসের ভিডিও ও সমাধান দেখতে স্ক্যান করুন');
  const [qrSize, setQrSize] = useState('110');

  const [aiAssistantOpen, setAiAssistantOpen] = useState(false);
  const [aiAssistantPrompt, setAiAssistantPrompt] = useState('');
  const [aiAssistantType, setAiAssistantType] = useState<'bullet_points' | 'detailed' | 'qa' | 'formula_examples'>('bullet_points');
  const [isAiExpanding, setIsAiExpanding] = useState(false);

  // Repaginate version to force-refresh all pages instantaneously on font/col changes
  const [repaginateVersion, setRepaginateVersion] = useState(0);
  const [sidebarTab, setSidebarTab] = useState<'home' | 'layout' | 'insert' | 'watermark'>('layout');
  const [sidebarMetaOpen, setSidebarMetaOpen] = useState(true);
  const [clearConfirmOpen, setClearConfirmOpen] = useState(false);
  const [sidebarOpen, setSidebarOpen] = useState(true);

  // New multi-type question assistant states
  const [aiAssistantMode, setAiAssistantMode] = useState<'questions' | 'notes'>('questions');
  const [aiAssistantClassId, setAiAssistantClassId] = useState<string>('9');
  const [aiAssistantSubject, setAiAssistantSubject] = useState<string>('সাধারণ গণিত');
  const [aiAssistantChapter, setAiAssistantChapter] = useState<string>('');
  const [aiAssistantDifficulty, setAiAssistantDifficulty] = useState<'easy' | 'medium' | 'hard' | 'mixed'>('mixed');
  const [aiAssistantIncludeAnswers, setAiAssistantIncludeAnswers] = useState<boolean>(false);
  const [aiSheetFocuses, setAiSheetFocuses] = useState<Array<'easy' | 'medium' | 'hard' | 'mixed'>>(['mixed']);
  const [aiAssistantNoteTypes, setAiAssistantNoteTypes] = useState<Array<'bullet_points' | 'detailed' | 'qa' | 'formula_examples'>>(['bullet_points']);
  const [aiNoteOptions, setAiNoteOptions] = useState({
    focusTopic: '',
    length: 'standard' as 'short' | 'standard' | 'detailed',
    tone: 'simple' as 'simple' | 'academic',
    includeDiagrams: true,
    includeRealLifeExamples: true,
    includeFormulasBox: true,
    includeComparisonTable: true,
    includeSolvedProblems: true,
    includeBoardMistakes: true,
  });
  const [aiQuestionTypes, setAiQuestionTypes] = useState({
    creative: true,
    creativeCount: 2,
    short: true,
    shortCount: 5,
    mcq: true,
    mcqCount: 10,
    knowledge: false,
    knowledgeCount: 4,
    fillInBlanks: false,
    fillInBlanksCount: 5,
  });

  const totalAiQuestionsCount = useMemo(() => {
    let count = 0;
    if (aiQuestionTypes.creative) count += Number(aiQuestionTypes.creativeCount) || 0;
    if (aiQuestionTypes.short) count += Number(aiQuestionTypes.shortCount) || 0;
    if (aiQuestionTypes.mcq) count += Number(aiQuestionTypes.mcqCount) || 0;
    if (aiQuestionTypes.knowledge) count += Number(aiQuestionTypes.knowledgeCount) || 0;
    if (aiQuestionTypes.fillInBlanks) count += Number(aiQuestionTypes.fillInBlanksCount) || 0;
    return count;
  }, [aiQuestionTypes]);

  const handleOpenAiAssistant = useCallback(() => {
    if (data.classId) {
      setAiAssistantClassId(data.classId);
      const subs = getSubjectsForClass(data.classId);
      if (data.subject && subs.includes(data.subject)) {
        setAiAssistantSubject(data.subject);
        const chaps = getChaptersForSubject(data.classId, data.subject);
        if (data.topic && chaps.includes(data.topic)) {
          setAiAssistantChapter(data.topic);
        } else if (chaps.length > 0) {
          setAiAssistantChapter(chaps[0]);
        }
      } else if (subs.length > 0) {
        setAiAssistantSubject(subs[0]);
        const chaps = getChaptersForSubject(data.classId, subs[0]);
        if (chaps.length > 0) setAiAssistantChapter(chaps[0]);
      }
    } else {
      const subs = getSubjectsForClass(aiAssistantClassId);
      if (subs.length > 0 && !subs.includes(aiAssistantSubject)) {
        setAiAssistantSubject(subs[0]);
      }
    }
    setAiAssistantOpen(true);
  }, [data.classId, data.subject, data.topic, aiAssistantClassId, aiAssistantSubject]);

  const insertLectureSnippet = useCallback((snippet: string) => {
    const targetIdx = activeEditIdx !== null ? activeEditIdx : 0;
    const liveAreas = typeof document !== 'undefined' ? document.querySelectorAll('.paper .content-area') : null;
    const currentPages: string[] = liveAreas && liveAreas.length > 0
      ? Array.from(liveAreas).map(el => (el as HTMLElement).innerHTML || '')
      : paginatedPages.map((p, idx) => manualPages[idx] !== undefined ? manualPages[idx] : p);

    const updatedPages = currentPages.length > 0 ? [...currentPages] : [''];
    const cur = updatedPages[targetIdx] || '';
    updatedPages[targetIdx] = cur ? `${cur}\n\n${snippet}` : snippet;
    const mergedFull = updatedPages.filter(Boolean).join('\n\n');

    setData(prev => ({ ...prev, content: mergedFull }));
    hasInitiallyPaginatedRef.current = true;
    repaginateDocumentRef.current?.({ sourceContent: mergedFull });
  }, [activeEditIdx, paginatedPages, manualPages]);

  const toggleVoiceTyping = useCallback(() => {
    if (typeof window === 'undefined') return;

    if (isVoiceListening) {
      if (speechRecognitionRef.current) {
        speechRecognitionRef.current.stop();
      }
      setIsVoiceListening(false);
      return;
    }

    const SpeechRecognition = (window as any).SpeechRecognition || (window as any).webkitSpeechRecognition;
    if (!SpeechRecognition) {
      toast({
        variant: 'destructive',
        title: 'ভয়েস টাইপিং সমর্থিত নয়',
        description: 'আপনার ব্রাউজারে স্পিচ রিকগনিশন সুবিধা নেই। অনুগ্রহ করে Chrome বা Edge ব্যবহার করুন।'
      });
      return;
    }

    try {
      const recognition = new SpeechRecognition();
      recognition.lang = 'bn-BD';
      recognition.continuous = true;
      recognition.interimResults = false;

      recognition.onstart = () => {
        setIsVoiceListening(true);
        toast({
          title: 'মাইক্রোফোন চালু হয়েছে 🎙️',
          description: 'স্পষ্ট বাংলায় কথা বলুন, আপনার কথা সরাসরি এডিটরে টাইপ হবে।'
        });
      };

      recognition.onresult = (event: any) => {
        const transcript = Array.from(event.results)
          .map((result: any) => result[0].transcript)
          .join(' ')
          .trim();
        if (transcript) {
          insertLectureSnippet(` ${transcript} `);
        }
      };

      recognition.onerror = (event: any) => {
        setIsVoiceListening(false);
        if (event.error !== 'no-speech') {
          toast({
            variant: 'destructive',
            title: 'মাইক্রোফোন সংযোগ ত্রুটি',
            description: event.error === 'not-allowed' ? 'মাইক্রোফোনের অনুমতি দেওয়া হয়নি।' : 'ভয়েস টাইপিং বন্ধ হয়েছে।'
          });
        }
      };

      recognition.onend = () => {
        setIsVoiceListening(false);
      };

      speechRecognitionRef.current = recognition;
      recognition.start();
    } catch (e: any) {
      console.error(e);
      setIsVoiceListening(false);
    }
  }, [isVoiceListening, insertLectureSnippet, toast]);

  const handleInsertQrCode = useCallback(() => {
    if (!qrUrl.trim()) {
      toast({ variant: 'destructive', title: 'লিংক দিন', description: 'QR কোডের জন্য লিংক বা টেক্সট লিখুন।' });
      return;
    }
    const cleanUrl = encodeURIComponent(qrUrl.trim());
    const qrSrc = `https://api.qrserver.com/v1/create-qr-code/?size=${qrSize}x${qrSize}&data=${cleanUrl}`;
    const qrHtml = `<div style="text-align: center; margin: 10px auto; display: inline-block; padding: 8px; border: 1.5px dashed #4f46e5; border-radius: 8px; background-color: #ffffff;" contenteditable="false">
  <img src="${qrSrc}" alt="QR Code" style="width: ${qrSize}px; height: ${qrSize}px; display: block; margin: 0 auto;" />
  ${qrCaption ? `<p style="font-size: 10px; font-weight: bold; color: #4338ca; margin-top: 4px; margin-bottom: 0;">${qrCaption}</p>` : ''}
</div>`;
    insertLectureSnippet(qrHtml);
    setQrModalOpen(false);
    setQrUrl('');
    toast({ title: 'QR কোড যুক্ত হয়েছে! 📱', description: 'শিটে QR কোড সফলভাবে যুক্ত করা হয়েছে।' });
  }, [qrUrl, qrSize, qrCaption, insertLectureSnippet, toast]);

  const handleAiExpandContent = useCallback(async () => {
    setIsAiExpanding(true);
    try {
      const refs = await fetchClassSubjectReferences(db, aiAssistantClassId, aiAssistantSubject, aiAssistantChapter);
      const generated = await expandLectureContent({
        referencePdfUrls: refs.referencePdfUrls,
        referenceTitles: refs.referenceTitles,
        topicPrompt: aiAssistantPrompt.trim(),
        className: aiAssistantClassId,
        subject: aiAssistantSubject,
        chapter: aiAssistantChapter,
        difficulty: aiAssistantDifficulty,
        includeAnswers: aiAssistantIncludeAnswers,
        mode: aiAssistantMode,
        questionCounts: aiAssistantMode === 'questions' ? {
          creative: aiQuestionTypes.creative ? aiQuestionTypes.creativeCount : 0,
          short: aiQuestionTypes.short ? aiQuestionTypes.shortCount : 0,
          mcq: aiQuestionTypes.mcq ? aiQuestionTypes.mcqCount : 0,
          knowledge: aiQuestionTypes.knowledge ? aiQuestionTypes.knowledgeCount : 0,
          fillInBlanks: aiQuestionTypes.fillInBlanks ? aiQuestionTypes.fillInBlanksCount : 0,
        } : undefined,
        totalQuestions: totalAiQuestionsCount,
        type: aiAssistantType,
        noteOptions: aiAssistantMode === 'notes' ? { ...aiNoteOptions, sheetFocuses: aiSheetFocuses, noteTypes: aiAssistantNoteTypes } : undefined,
      });
      if (generated) {
        const hasBlockHtml = /<(?:p|h[1-6]|table|div|ul|ol)\b/i.test(generated);
        let formattedHtml = '';
        if (aiAssistantMode === 'notes') {
          if (hasBlockHtml) {
            formattedHtml = generated
              .replace(/>\s*\n+\s*</g, '><')
              .replace(/(?:<br\s*\/?>\s*){2,}/gi, '</p><p style="margin: 0 0 8px 0; line-height: 1.75;">')
              .replace(/\r?\n+/g, '</p><p style="margin: 0 0 8px 0; line-height: 1.75;">');
          } else {
            const lines = generated.split(/\r?\n+/).map(l => l.trim()).filter(Boolean);
            formattedHtml = lines.map((line) => {
              const isTopicHeading = /^(?:[০-৯0-9]+\.[০-৯0-9]+\s+|টপিক\s*[০-৯0-9]+|অধ্যায়|[০-৯0-9]+\s*[।.)]\s+[^।?]{3,60}$)/.test(line) && line.length < 110;
              if (isTopicHeading) {
                return `<p style="margin: 12px 0 5px 0; font-size: 1.05em; font-weight: bold; color: #0f172a;">${line}</p>`;
              }
              return `<p style="margin: 0 0 8px 0; line-height: 1.75; text-align: justify;">${line}</p>`;
            }).join('');
          }
        } else {
          formattedHtml = hasBlockHtml
            ? generated.replace(/>\s*\n+\s*</g, '><').replace(/\n/g, '<br/>')
            : generated.replace(/\n/g, '<br/>');
        }
        insertLectureSnippet(`<div class="ai-generated-block" style="margin: 8px 0;">${formattedHtml}</div>`);
        if (db && user?.uid) {
          const chList = splitChapterList(aiAssistantChapter || data.topic);
          const isNotes = aiAssistantMode === 'notes';
          const breakdown = isNotes
            ? { lectureSheet: 1 }
            : {
                mcq: aiQuestionTypes.mcq ? (Number(aiQuestionTypes.mcqCount) || 0) : 0,
                cq: aiQuestionTypes.creative ? (Number(aiQuestionTypes.creativeCount) || 0) : 0,
                short: (aiQuestionTypes.short ? (Number(aiQuestionTypes.shortCount) || 0) : 0) + (aiQuestionTypes.knowledge ? (Number(aiQuestionTypes.knowledgeCount) || 0) : 0) + (aiQuestionTypes.fillInBlanks ? (Number(aiQuestionTypes.fillInBlanksCount) || 0) : 0),
              };
          logAiGeneration({
            db,
            userId: user.uid,
            classId: aiAssistantClassId || data.classId,
            subject: aiAssistantSubject || data.subject,
            chapters: chList,
            mode: isNotes ? 'lecture-sheet' : 'question',
            breakdown,
            title: isNotes ? 'AI লেকচার শিট' : 'AI প্রশ্নমালা',
          }).then(() => emitChapterStatsUpdated());
        }
        toast({ title: 'AI কন্টেন্ট তৈরি সম্পন্ন! ✨', description: 'প্রশ্নমালা এডিটরে সফলভাবে যুক্ত হয়েছে।' });
        setAiAssistantOpen(false);
        setAiAssistantPrompt('');
      }
    } catch (e: any) {
      toast({ variant: 'destructive', title: 'ত্রুটি', description: e.message || 'কন্টেন্ট তৈরি করা সম্ভব হয়নি।' });
    } finally {
      setIsAiExpanding(false);
    }
  }, [
    aiAssistantPrompt,
    aiAssistantClassId,
    aiAssistantSubject,
    aiAssistantChapter,
    aiAssistantDifficulty,
    aiAssistantIncludeAnswers,
    aiAssistantMode,
    aiQuestionTypes,
    totalAiQuestionsCount,
    aiAssistantType,
    aiNoteOptions,
    aiSheetFocuses,
    aiAssistantNoteTypes,
    insertLectureSnippet,
    toast
  ]);

  const LECTURE_TEMPLATES = useMemo(() => [
    {
      id: 'summary_handout',
      title: '📖 সারসংক্ষেপ ও মূল আলোচনা শিট',
      desc: 'অধ্যায় পরিচিতি, মূল বক্তব্য, গুরুত্বপূর্ণ সংজ্ঞা ও বিশেষ টিপস',
      content: `<div class="template-section">
<h3 style="color: #1e3a8a; border-bottom: 2px solid #1e3a8a; padding-bottom: 4px; margin-bottom: 8px;">📌 পাঠের মূল বিষয়বস্তু ও সারসংক্ষেপ</h3>
<p><strong>অধ্যায়ের মূল বক্তব্য:</strong> এখানে অধ্যায়ের মূল প্রতিপাদ্য বিষয় সহজ ও সাবলীল ভাষায় ব্যাখ্যা করা হলো।</p>

<h4 style="color: #065f46; margin-top: 12px; margin-bottom: 6px;">🔑 গুরুত্বপূর্ণ সংজ্ঞাসমূহ:</h4>
<ul>
  <li><strong>সংজ্ঞা ১:</strong> এই বিষয়ের সুনির্দিষ্ট ও মানসম্মত সংজ্ঞা এখানে লিখুন।</li>
  <li><strong>সংজ্ঞা ২:</strong> প্রাসঙ্গিক দ্বিতীয় বিষয়ের সংজ্ঞা ও বৈজ্ঞানিক তাৎপর্য।</li>
</ul>

<h4 style="color: #92400e; margin-top: 12px; margin-bottom: 6px;">💡 শিক্ষকের বিশেষ পরামর্শ ও সতর্কতা:</h4>
<div style="background-color: #fef3c7; border-left: 4px solid #f59e0b; padding: 8px 12px; border-radius: 4px; font-size: 0.95em;">
  পরীক্ষায় এই টপিক থেকে প্রায়ই প্রশ্ন আসে। বিশেষ করে সূত্র ও উদাহরণের পার্থক্য ভালো করে মনে রাখবে।
</div>
</div>`
    },
    {
      id: 'qa_handout',
      title: '❓ প্রশ্নোত্তর হ্যান্ডআউট (জ্ঞান ও অনুধাবনমূলক)',
      desc: 'বোর্ড স্ট্যান্ডার্ড জ্ঞানমূলক ও অনুধাবনমূলক প্রশ্ন ও নির্ভুল উত্তর',
      content: `<div class="template-section">
<h3 style="color: #1e3a8a; border-bottom: 2px solid #1e3a8a; padding-bottom: 4px; margin-bottom: 8px;">📝 জ্ঞানমূলক ও অনুধাবনমূলক প্রশ্নোত্তর</h3>

<div style="margin-bottom: 12px;">
  <p><strong>প্রশ্ন ১ (জ্ঞানমূলক):</strong> নির্দিষ্ট বৈজ্ঞানিক/পাঠ্য বিষয় কাকে বলে?</p>
  <p style="color: #1f2937; padding-left: 16px;"><strong>উত্তর:</strong> বইয়ের প্রমিত ভাষা অনুযায়ী সুনির্দিষ্ট এক লাইনের সংজ্ঞা লিখুন।</p>
</div>

<div style="margin-bottom: 12px;">
  <p><strong>প্রশ্ন ২ (জ্ঞানমূলক):</strong> এই রাশির এস.আই (S.I) একক কী?</p>
  <p style="color: #1f2937; padding-left: 16px;"><strong>উত্তর:</strong> এই রাশির এস.আই একক হলো নিউটন/জুল/প্যাসকেল ইত্যাদি।</p>
</div>

<div style="margin-bottom: 12px;">
  <p><strong>প্রশ্ন ৩ (অনুধাবনমূলক):</strong> উক্তিটির তাৎপর্য ব্যাখ্যা করো।</p>
  <p style="color: #1f2937; padding-left: 16px;"><strong>উত্তর:</strong> প্রথমে মূল পয়েন্ট উল্লেখ করুন। এরপর দুই বা তিন বাক্যে কারণ ও প্রভাব ব্যাখ্যা করুন।</p>
</div>
</div>`
    },
    {
      id: 'cq_practice',
      title: '🎯 সৃজনশীল প্রশ্নপত্র (CQ)',
      desc: 'বোর্ড স্ট্যান্ডার্ড উদ্দীপক ও ক, খ, গ, ঘ প্রশ্ন কাঠামো',
      content: `<div class="template-section">
<h3 style="color: #1e3a8a; border-bottom: 2px solid #1e3a8a; padding-bottom: 4px; margin-bottom: 8px;">🎯 সৃজনশীল অনুশীলন প্রশ্ন</h3>

<div style="background-color: #f8fafc; border: 1px solid #cbd5e1; border-radius: 6px; padding: 12px; margin-bottom: 12px;">
  <p><strong>উদ্দীপক:</strong> একটি গতিশীল বস্তুর ক্ষেত্রে পর্যবেক্ষণে দেখা গেল যে, আদিবেগ ২০ মি./সে. থেকে সমত্বরণে ৫ সেকেন্ডে বেগ ৪০ মি./সে. হলো। বস্তুর ভর ছিল ৫০ কেজি।</p>
</div>

<ol type="a" style="padding-left: 20px; line-height: 1.8;">
  <li><strong>ক.</strong> ত্বরণ কাকে বলে? <span style="float: right; font-weight: bold;">[১]</span></li>
  <li><strong>খ.</strong> সুষম বেগ ও সমত্বরণের মধ্যে পার্থক্য লিখো। <span style="float: right; font-weight: bold;">[২]</span></li>
  <li><strong>গ.</strong> উদ্দীপকের বস্তুটির ত্বরণ ও অতিক্রান্ত দূরত্ব নির্ণয় করো। <span style="float: right; font-weight: bold;">[৩]</span></li>
  <li><strong>ঘ.</strong> উদ্দীপকের তথ্যানুযায়ী বলের মান পরিবর্তন হলে কী ঘটবে তা গাণিতিকভাবে বিশ্লেষণ করো। <span style="float: right; font-weight: bold;">[৪]</span></li>
</ol>
</div>`
    },
    {
      id: 'mcq_practice',
      title: '🔘 বহুনির্বাচনী প্র্যাকটিস শিট (MCQ)',
      desc: '৪টি অপশনসহ সাজানো বহুনির্বাচনী প্রশ্নের নমুনা গ্রিড',
      content: `<div class="template-section">
<h3 style="color: #1e3a8a; border-bottom: 2px solid #1e3a8a; padding-bottom: 4px; margin-bottom: 8px;">🔘 বহুনির্বাচনী অনুশীলন (MCQ)</h3>

<div style="display: grid; grid-template-columns: 1fr 1fr; gap: 12px; margin-top: 8px;">
  <div style="border: 1px solid #e2e8f0; border-radius: 6px; padding: 8px;">
    <p><strong>১. মৌলিক রাশি কোনটি?</strong></p>
    <p style="font-size: 0.9em; margin-top: 4px;">(ক) বেগ &nbsp;&nbsp;&nbsp; (খ) ত্বরণ<br/>(গ) দৈর্ঘ্য &nbsp;&nbsp;&nbsp; (ঘ) বল</p>
  </div>
  <div style="border: 1px solid #e2e8f0; border-radius: 6px; padding: 8px;">
    <p><strong>২. কাজের এস.আই একক কী?</strong></p>
    <p style="font-size: 0.9em; margin-top: 4px;">(ক) জুল &nbsp;&nbsp;&nbsp; (খ) ওয়াট<br/>(গ) নিউটন &nbsp;&nbsp;&nbsp; (ঘ) ক্যালরি</p>
  </div>
  <div style="border: 1px solid #e2e8f0; border-radius: 6px; padding: 8px;">
    <p><strong>৩. শক্তির সাধারণ রূপ কোনটি?</strong></p>
    <p style="font-size: 0.9em; margin-top: 4px;">(ক) আলোক শক্তি &nbsp;&nbsp;&nbsp; (খ) যান্ত্রিক শক্তি<br/>(গ) শব্দ শক্তি &nbsp;&nbsp;&nbsp; (ঘ) তাপ শক্তি</p>
  </div>
  <div style="border: 1px solid #e2e8f0; border-radius: 6px; padding: 8px;">
    <p><strong>৪. বল ও সরণের গুণফলকে কী বলে?</strong></p>
    <p style="font-size: 0.9em; margin-top: 4px;">(ক) ক্ষমতা &nbsp;&nbsp;&nbsp; (খ) কাজ<br/>(গ) শক্তি &nbsp;&nbsp;&nbsp; (ঘ) ভরবেগ</p>
  </div>
</div>
</div>`
    },
    {
      id: 'math_science',
      title: '📐 গণিত ও বিজ্ঞান সূত্রমালা ও প্র্যাকটিস',
      desc: 'প্রয়োজনীয় সূত্র তালিকা, উদাহরণ সমাধান ও হোমওয়ার্ক বক্স',
      content: `<div class="template-section">
<h3 style="color: #1e3a8a; border-bottom: 2px solid #1e3a8a; padding-bottom: 4px; margin-bottom: 8px;">📐 প্রয়োজনীয় সূত্রাবলী ও গাণিতিক উদাহরণ</h3>

<table style="width: 100%; border-collapse: collapse; margin-bottom: 12px; font-size: 0.95em;">
  <thead>
    <tr style="background-color: #f1f5f9; text-align: left;">
      <th style="border: 1px solid #cbd5e1; padding: 6px 10px;">সূত্র</th>
      <th style="border: 1px solid #cbd5e1; padding: 6px 10px;">বর্ণনা</th>
      <th style="border: 1px solid #cbd5e1; padding: 6px 10px;">একক</th>
    </tr>
  </thead>
  <tbody>
    <tr>
      <td style="border: 1px solid #cbd5e1; padding: 6px 10px;"><strong>v = u + at</strong></td>
      <td style="border: 1px solid #cbd5e1; padding: 6px 10px;">শেষ বেগ নির্ণয়</td>
      <td style="border: 1px solid #cbd5e1; padding: 6px 10px;">মি./সে. (m/s)</td>
    </tr>
    <tr>
      <td style="border: 1px solid #cbd5e1; padding: 6px 10px;"><strong>s = ut + ½at²</strong></td>
      <td style="border: 1px solid #cbd5e1; padding: 6px 10px;">দূরত্ব নির্ণয়</td>
      <td style="border: 1px solid #cbd5e1; padding: 6px 10px;">মিটার (m)</td>
    </tr>
    <tr>
      <td style="border: 1px solid #cbd5e1; padding: 6px 10px;"><strong>F = ma</strong></td>
      <td style="border: 1px solid #cbd5e1; padding: 6px 10px;">প্রযুক্ত বল</td>
      <td style="border: 1px solid #cbd5e1; padding: 6px 10px;">নিউটন (N)</td>
    </tr>
  </tbody>
</table>

<div style="background-color: #ecfdf5; border-left: 4px solid #10b981; padding: 8px 12px; border-radius: 4px; margin-top: 10px;">
  <strong>বাড়ির কাজ (Homework):</strong> উপরের সূত্রগুলো ব্যবহার করে পাঠ্যবইয়ের উদাহরণ ১ ও অনুশীলনীর ৩নং অংক সম্পন্ন করে আনবে।
</div>
</div>`
    }
  ], []);
  const [globalFontSize, setGlobalFontSize] = useState(10.5);
  const [globalFontFamily, setGlobalFontFamily] = useState("'Kalpurush', sans-serif");
  const [globalLineHeight, setGlobalLineHeight] = useState(1.2);
  const [fontSizeDraft, setFontSizeDraft] = useState("");
  const [currentDetectedFontSize, setCurrentDetectedFontSize] = useState<number>(10.5);
  const [lineHeightDraft, setLineHeightDraft] = useState("");
  const [previewZoom, setPreviewZoom] = useState(100);
  // previewZoom সবসময় integer ৪০-২০০ রেঞ্জে থাকবে
  const effectiveZoom = Math.round(Math.max(40, Math.min(200, Number(previewZoom) || 100)));

  // Auto-adapt for mobile view on mount
  useEffect(() => {
    if (typeof window !== 'undefined' && window.innerWidth < 768) {
      setSidebarOpen(false);
      setShowRuler(false);
      const fitZoom = Math.max(40, Math.min(100, Math.floor(((window.innerWidth - 20) / 794) * 100)));
      setPreviewZoom(fitZoom);
    }
  }, []);

  const handleFitToScreen = useCallback(() => {
    if (typeof window === 'undefined') return;
    const isMobile = window.innerWidth < 768;
    const availableWidth = isMobile ? window.innerWidth - 20 : window.innerWidth - (sidebarOpen ? 340 : 40);
    const fitZoom = Math.max(40, Math.min(150, Math.floor((availableWidth / 794) * 100)));
    setPreviewZoom(fitZoom);
  }, [sidebarOpen]);

  // Auto-fit on mobile when opened
  useEffect(() => {
    if (typeof window !== 'undefined' && window.innerWidth < 768) {
      handleFitToScreen();
    }
  }, [handleFitToScreen]);
  const [showRuler, setShowRuler] = useState(true);
  const [tabStops, setTabStops] = useState<number[]>([]);
  const [applyScope, setApplyScope] = useState<'single' | 'all'>('single');
  const [activeLineIndent, setActiveLineIndent] = useState<number>(0);
  const [activeRulerPos, setActiveRulerPos] = useState<number | undefined>(undefined);
  const lastTargetBlockRef = useRef<HTMLElement | null>(null);
  const lastRangeRef = useRef<Range | null>(null);

  // Listen to active line indent & track selected target block continuously
  useEffect(() => {
    const handleLineIndentDetected = (e: any) => {
      if (typeof e.detail?.indentInches === 'number') {
        setActiveLineIndent(e.detail.indentInches);
      }
      if (typeof e.detail?.rulerPosInches === 'number') {
        setActiveRulerPos(e.detail.rulerPosInches);
      }
    };
    const handleSelTrack = () => {
      const sel = window.getSelection();
      if (sel && sel.rangeCount > 0) {
        lastRangeRef.current = sel.getRangeAt(0).cloneRange();
        let node: Node | null = sel.anchorNode;
        while (node) {
          if (node.nodeType === Node.ELEMENT_NODE) {
            const tag = (node as HTMLElement).tagName;
            if (/^(P|H[1-6]|LI|DIV|BLOCKQUOTE|TR)$/i.test(tag) && (node as HTMLElement).closest('.content-area')) {
              lastTargetBlockRef.current = node as HTMLElement;
              break;
            }
          }
          node = node.parentNode;
        }
      }
    };
    const handleCursorFontDetected = (e: any) => {
      if (typeof e.detail?.fontSize === 'number') {
        setCurrentDetectedFontSize(e.detail.fontSize);
        setFontSizeDraft(String(e.detail.fontSize));
      }
    };
    document.addEventListener('selectionchange', handleSelTrack);
    window.addEventListener('active-line-indent-detected', handleLineIndentDetected);
    window.addEventListener('active-cursor-font-detected', handleCursorFontDetected);
    return () => {
      document.removeEventListener('selectionchange', handleSelTrack);
      window.removeEventListener('active-line-indent-detected', handleLineIndentDetected);
      window.removeEventListener('active-cursor-font-detected', handleCursorFontDetected);
    };
  }, []);

  useEffect(() => {
    if (!editId) {
      const classIdParam = searchParams.get('classId');
      const subjectParam = searchParams.get('subject');
      const topicParam = searchParams.get('topic');
      const fromBankParam = searchParams.get('fromBank');

      if (fromBankParam === 'true' && typeof window !== 'undefined') {
        const rawDraft = sessionStorage.getItem('question_bank_lecture_sheet_draft');
        if (rawDraft) {
          sessionStorage.removeItem('question_bank_lecture_sheet_draft');
          try {
            const draft = JSON.parse(rawDraft);
            const draftClass = draft.classId || classIdParam || '9';
            const draftSubject = draft.subject || subjectParam || '';
            const draftChapter = draft.topic || topicParam || '';
            const draftContent = draft.content || '';
            const draftInstitution = draft.institution || '';

            setData(prev => ({
              ...prev,
              classId: draftClass,
              subject: draftSubject || prev.subject,
              topic: draftChapter || prev.topic,
              institution: draftInstitution || prev.institution,
              type: 'lecture_sheet',
              content: draftContent || prev.content,
            }));
            setAiClassId(draftClass);
            if (draftSubject) setAiSubject(draftSubject);
            if (draftChapter) setAiChapter(draftChapter);

            if (draft.autoGenerateRules && draftSubject && draftChapter) {
              setAiGenerating(true);
              toast({
                title: 'পাঠ্যবইয়ের নিয়ম ও লেকচার শিট তৈরি হচ্ছে...',
                description: `"${draftChapter}" অধ্যায়ের বিস্তারিত নিয়ম ও উদাহরণ যুক্ত করা হচ্ছে।`,
              });
              generateLectureSheet({
                className: draftClass,
                subject: draftSubject,
                chapter: draftChapter,
                sheetType: 'lecture_sheet',
                topic: getSubjectCategory(draftSubject) === 'bangla_2nd'
                  ? `${draftChapter} (পাঠ্যবই ও প্রমিত বাংলা ব্যাকরণ/নির্মিতির বিস্তারিত নিয়ম, ছক ও উদাহরণসহ)`
                  : draftChapter,
                institutionName: draftInstitution || 'টপ গ্রেড টিউটোরিয়ালস',
              }).then((result) => {
                const rulesHtml = formatGeneratedSheetHtml(result, `${draftSubject} - ${draftChapter}`);
                const mergedHtml = draftContent
                  ? `${rulesHtml}\n\n<hr style="margin: 16px 0; border-top: 2px solid #cbd5e1;" />\n\n${draftContent}`
                  : rulesHtml;
                setData(prev => ({ ...prev, content: mergedHtml }));
                toast({
                  title: 'লেকচার শিট প্রস্তুত! 🎉',
                  description: draftContent
                    ? 'পাঠ্যবইয়ের বিস্তারিত নিয়মাবলি এবং নির্বাচিত বোর্ড/প্রশ্নব্যাংকের প্রশ্ন একসাথে যুক্ত হয়েছে।'
                    : `"${draftChapter}" অধ্যায়ের বিস্তারিত লেকচার শিট তৈরি হয়েছে।`,
                });
              }).catch((err: any) => {
                console.warn('Auto lecture rule generation error:', err);
                toast({
                  variant: 'destructive',
                  title: 'নিয়মাবলি তৈরিতে ত্রুটি',
                  description: err?.message || 'নির্বাচিত প্রশ্নগুলো লোড হয়েছে; AI বাটন দিয়ে নিয়ম যোগ করতে পারেন।',
                });
              }).finally(() => {
                setAiGenerating(false);
              });
            }
            return;
          } catch (e) {
            console.warn('Failed to parse question bank lecture draft:', e);
          }
        }
      }

      if (classIdParam || subjectParam || topicParam) {
        setData(prev => ({ ...prev, classId: classIdParam || prev.classId, subject: subjectParam || prev.subject, topic: topicParam || prev.topic }));
      }
    }
  }, [searchParams, editId, formatGeneratedSheetHtml, toast]);

  useEffect(() => { if (!userLoading && !user) router.push('/auth'); }, [user, userLoading, router]);
  
  useEffect(() => {
    async function loadSheet() {
      if (!editId || !db || !user) {
        if (!editId) setLoading(false);
        return;
      }
      try {
        const docRef = doc(db, 'lecture-sheets', editId);
        const docSnap = await getDoc(docRef);
        if (docSnap.exists()) {
          const docData = docSnap.data();
          const cleanContent = stripDirtyHtml(docData.content || '');
          setData({
            institution: docData.institution || 'টপ গ্রেড টিউটোরিয়ালস',
            classId: docData.classId || '',
            subject: docData.subject || '',
            topic: docData.topic || '',
            content: cleanContent,
            type: docData.type || 'lecture_sheet'
          });
          if (docData.printSettings) setPrintSettings((prev: any) => ({ ...prev, ...docData.printSettings }));
          if (docData.pageStyles) {
            setPageStyles(docData.pageStyles);
            if (docData.pageStyles[0]?.fontSize) { setGlobalFontSize(docData.pageStyles[0].fontSize); setFontSizeDraft(String(docData.pageStyles[0].fontSize)); }
            if (docData.pageStyles[0]?.fontFamily) { setGlobalFontFamily(docData.pageStyles[0].fontFamily); }
            if (docData.pageStyles[0]?.lineHeight) { setGlobalLineHeight(docData.pageStyles[0].lineHeight); setLineHeightDraft(String(docData.pageStyles[0].lineHeight)); }
          }
          let finalManual: Record<number, string> = {};
          if (docData.hasPageDocs) {
            // Pages stored in sub-collection lecture-sheets/{id}/pages/{pageIdx}
            try {
              const pagesCol = collection(db, 'lecture-sheets', editId, 'pages');
              const pagesSnap = await getDocs(pagesCol);
              const cleanedManual: Record<number, string> = {};
              pagesSnap.forEach(pd => {
                const pageIdx = Number(pd.id);
                cleanedManual[pageIdx] = stripDirtyHtml(pd.data().html || '');
              });
              if (Object.keys(cleanedManual).length > 0) finalManual = cleanedManual;
            } catch (pe) {
              console.warn('Could not load page sub-docs:', pe);
            }
          } else if (docData.manualPages) {
            const cleanedManual: Record<number, string> = {};
            Object.keys(docData.manualPages).forEach(k => {
              cleanedManual[Number(k)] = stripDirtyHtml(docData.manualPages[Number(k)]);
            });
            finalManual = cleanedManual;
          }

          const sortedIndices = Object.keys(finalManual).map(Number).sort((a, b) => a - b);
          const loadedPages = sortedIndices.map(idx => finalManual[idx]).filter(Boolean);
          if (loadedPages.length > 0) {
            setPaginatedPages(loadedPages);
            setManualPages(finalManual);
            hasInitiallyPaginatedRef.current = true;
          } else if (cleanContent) {
            setTimeout(() => {
              repaginateDocument({ sourceContent: cleanContent });
            }, 100);
          }
        }
      } catch (e) {
        toast({ variant: "destructive", title: "ত্রুটি", description: "শীট লোড করা সম্ভব হয়নি।" });
      } finally { setLoading(false); }
    }
    if (user && db) loadSheet();
  }, [editId, db, user, toast]);

  useEffect(() => {
    if (activeEditIdx !== null && pageStyles[activeEditIdx]) {
      setFontSizeDraft(String(pageStyles[activeEditIdx].fontSize));
      setLineHeightDraft(String(pageStyles[activeEditIdx].lineHeight));
    } else { 
      setFontSizeDraft(String(globalFontSize)); 
      setLineHeightDraft(String(globalLineHeight)); 
    }
  }, [activeEditIdx, globalFontSize, globalLineHeight, pageStyles]);

  const mT = printSettings.marginTop;
  const mB = printSettings.marginBottom;
  const mL = printSettings.marginLeft;
  const mR = printSettings.marginRight;

  // Bulletproof full-document repagination: preserves 100% of questions/content across all font sizes, columns, and layout changes
  const repaginateDocument = useCallback((opts?: {
    newFontSize?: number;
    newFontFamily?: string;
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

    const marginT = opts?.newMargin ?? (parseFloat(String(mT)) || 0.5);
    const marginB = opts?.newMargin ?? (parseFloat(String(mB)) || 0.5);
    const marginL = opts?.newMargin ?? (parseFloat(String(mL)) || 0.5);
    const marginR = opts?.newMargin ?? (parseFloat(String(mR)) || 0.5);

    const totalContentWidthInches = Math.max(2, baseWidth - marginL - marginR);
    const colGapInches = 0.35;
    const colWidthInches = currentCols > 1
      ? Math.max(1, (totalContentWidthInches - (currentCols - 1) * colGapInches) / currentCols)
      : totalContentWidthInches;

    const container = measurementRef.current;
    container.style.width = colWidthInches + 'in';
    container.style.fontSize = currentFontSize + 'pt';
    container.style.lineHeight = String(currentLineHeight);
    container.style.fontFamily = currentFontFamily;

    // Retrieve live DOM content first (preserves inline edits/fonts/typing), then manualPages, then data.content
    let sourceText = opts?.sourceContent;
    if (!sourceText && typeof document !== 'undefined') {
      const liveAreas = document.querySelectorAll('.paper .content-area');
      if (liveAreas.length > 0) {
        const liveHtml = Array.from(liveAreas)
          .map(el => (el as HTMLElement).innerHTML?.trim() || '')
          .filter(Boolean)
          .join('\n\n');
        if (liveHtml) sourceText = liveHtml;
      }
    }
    if (!sourceText) {
      if (Object.keys(manualPages).length > 0) {
        const sorted = Object.keys(manualPages).map(Number).sort((a, b) => a - b);
        sourceText = sorted.map(k => manualPages[k] || '').filter(Boolean).join('\n\n');
      } else if (data.content && data.content.trim()) {
        sourceText = data.content;
      } else {
        sourceText = '';
      }
    }

    if (!sourceText || !sourceText.trim()) return;

    const rawFormatted = formatMath(sourceText);

    // Extract blocks cleanly (ensuring each question/heading is an atomic unit)
    const blocks: string[] = [];
    const parserDiv = document.createElement('div');
    parserDiv.innerHTML = rawFormatted;

    const extractBlocks = (parent: HTMLElement) => {
      Array.from(parent.childNodes).forEach(node => {
        if (node.nodeType === Node.ELEMENT_NODE) {
          const el = node as HTMLElement;
          const tag = el.tagName.toUpperCase();
          const isAtomicCard = el.classList.contains('lecture-diagram-card') || el.classList.contains('lecture-example-box') || el.classList.contains('custom-table-container') || el.tagName.toUpperCase() === 'TABLE';
          const isSplittableSection = el.classList.contains('ai-generated-block') || el.classList.contains('template-section') || el.classList.contains('answer-qa-card') || el.classList.contains('answer-sheet-header') || el.classList.contains('lecture-topic-section') || el.classList.contains('lecture-summary-section');
          if (isSplittableSection || (tag === 'DIV' && !isAtomicCard && el.childElementCount > 1 && el.querySelectorAll('table, svg, img').length === 0)) {
            extractBlocks(el);
          } else if (/^(P|H[1-6]|TABLE|BLOCKQUOTE|UL|OL|LI|DIV|HR|SECTION|ARTICLE)$/.test(tag)) {
            if (el.querySelector('br') && !el.closest('table') && !el.classList.contains('custom-table-container') && el.querySelectorAll('table, svg, img').length === 0) {
              const parts = el.innerHTML.split(/<br\s*\/?>/i).map(s => s.trim()).filter(Boolean);
              if (parts.length > 1) {
                parts.forEach(pt => blocks.push(`<p style="margin: 0 0 4px 0;">${pt}</p>`));
                return;
              }
            }
            blocks.push(el.outerHTML);
          } else {
            extractBlocks(el);
          }
        } else if (node.textContent && node.textContent.trim()) {
          blocks.push(`<p style="margin: 0 0 4px 0;">${node.textContent.trim()}</p>`);
        }
      });
    };
    extractBlocks(parserDiv);

    const finalBlocks = blocks.length > 0
      ? blocks
      : rawFormatted.split(/\r?\n/).filter(l => l.trim() !== '').map(l => `<p style="margin: 0 0 4px 0;">${l}</p>`);

    // Measure each block's height at the current column width and font size
    container.innerHTML = finalBlocks.map((b, i) => `<div class="measure-block" data-idx="${i}" style="margin: 0 0 4px 0;">${b}</div>`).join('');

    const headerSpacePx = 105;
    const footerSpacePx = 38;
    const topicSpacePx = 30;
    const totalPageHeightPx = baseHeight * 96;
    const colHeightPx = Math.max(200, totalPageHeightPx - (marginT * 96) - (marginB * 96) - headerSpacePx - footerSpacePx);

    const liveCa0 = typeof document !== 'undefined' ? (document.querySelector('.paper-idx-0 .content-area') as HTMLElement | null) : null;
    const liveCaN = typeof document !== 'undefined' ? (document.querySelector('.paper-idx-1 .content-area') as HTMLElement | null) : null;

    const getPageCapacity = (pageIdx: number) => {
      if (pageIdx === 0 && liveCa0 && liveCa0.clientHeight > 200) {
        return Math.max(150, (liveCa0.clientHeight - 4) * currentCols);
      }
      if (pageIdx > 0 && liveCaN && liveCaN.clientHeight > 200) {
        return Math.max(150, (liveCaN.clientHeight - 4) * currentCols);
      }
      const baseColH = (pageIdx === 0) ? (colHeightPx - topicSpacePx) : colHeightPx;
      return Math.max(150, baseColH * currentCols);
    };

    const measureLines = container.querySelectorAll('.measure-block');
    const newPages: string[] = [];
    let currentPageBlocks: string[] = [];
    let currentHeight = 0;
    let pageIndex = 0;

    measureLines.forEach((line, idx) => {
      const h = (line as HTMLElement).offsetHeight || 24;
      const capacity = getPageCapacity(pageIndex);

      if (currentHeight > 0 && currentHeight + h > capacity) {
        newPages.push(currentPageBlocks.join(''));
        pageIndex++;
        currentPageBlocks = [finalBlocks[idx]];
        currentHeight = h;
      } else {
        currentPageBlocks.push(finalBlocks[idx]);
        currentHeight += h;
      }
    });

    if (currentPageBlocks.length > 0) {
      newPages.push(currentPageBlocks.join(''));
    }

    const pagesToRender = newPages.length > 0 ? newPages : [""];
    setPaginatedPages(pagesToRender);

    const initialStyles: Record<number, any> = {};
    const initialManual: Record<number, string> = {};
    pagesToRender.forEach((p, i) => {
      initialStyles[i] = {
        ...(pageStyles[i] || pageStyles[0] || {}),
        fontSize: currentFontSize,
        fontFamily: currentFontFamily,
        lineHeight: currentLineHeight,
        columns: currentCols,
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
    setRepaginateVersion(v => v + 1);
    setTimeout(() => {
      window.dispatchEvent(new CustomEvent('reflow-page', { detail: { pageIndex: 0, allowUnderflow: true } }));
    }, 90);
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [globalFontSize, globalFontFamily, globalLineHeight, pageStyles, activeEditIdx, mT, mB, mL, mR, manualPages]);

  repaginateDocumentRef.current = repaginateDocument;

  // Reset pagination guard when user exits Print Mode so re-entering triggers fresh pagination
  useEffect(() => {
    if (!isPrintMode) {
      hasInitiallyPaginatedRef.current = false;
      setManualPages({});
      setPaginatedPages([]);
    }
  }, [isPrintMode]);

    // Initial pagination when entering Print Mode — fires only ONCE per print session
  useEffect(() => {
    if (!isPrintMode || !data.content || !measurementRef.current) return;
    if (hasInitiallyPaginatedRef.current) return; // already done — don't re-run on user edits
    if (paginatedPages.length === 0 || Object.keys(manualPages).length === 0) {
      hasInitiallyPaginatedRef.current = true;
      repaginateDocument();
    }
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [isPrintMode, data.content]); // minimal: only triggers on first print-mode entry

  const handleAddNextPage = useCallback((initialContent: string = '') => {
    setPaginatedPages(prev => {
      const nextIdx = prev.length;
      setPageStyles(styles => ({
        ...styles,
        [nextIdx]: styles[nextIdx - 1] || styles[0] || { fontSize: globalFontSize, lineHeight: globalLineHeight, columns: 1 }
      }));
      return [...prev, initialContent];
    });
    setManualPages(prev => {
      const nextIdx = Object.keys(prev).length;
      return { ...prev, [nextIdx]: initialContent };
    });
    setTimeout(() => {
      window.dispatchEvent(new CustomEvent('reflow-page', { detail: { pageIndex: paginatedPages.length, allowUnderflow: true } }));
    }, 80);
  }, [globalFontSize, globalLineHeight, paginatedPages.length]);

  const handleRemoveEmptyPage = useCallback((idxToRemove: number) => {
    setPaginatedPages(prev => {
      if (prev.length <= 1) return prev;
      return prev.filter((_, i) => i !== idxToRemove);
    });
    setManualPages(prev => {
      const updated: Record<number, string> = {};
      const sortedKeys = Object.keys(prev).map(Number).sort((a, b) => a - b).filter(i => i !== idxToRemove);
      sortedKeys.forEach((oldIdx, newIdx) => {
        updated[newIdx] = prev[oldIdx];
      });
      return updated;
    });
  }, []);

  const handleFocusPage = useCallback((pageIdx: number, position: 'start' | 'end') => {
    setActiveEditIdx(pageIdx);
    const targetEl = document.querySelector(`.paper-idx-${pageIdx} .content-area`) as HTMLElement | null;
    if (targetEl) {
      setCursor(targetEl, position);
    }
  }, []);

  const handleSyncPageContent = useCallback((pageIdx: number, content: string) => {
    setManualPages(prev => ({ ...prev, [pageIdx]: content }));
  }, []);

  const subjects = useMemo(() => data.classId ? getSubjectsForClass(data.classId) : [], [data.classId]);
  const chapters = useMemo(() => (data.classId && data.subject) ? getChaptersForSubject(data.classId, data.subject) : [], [data.classId, data.subject]);

  const updatePageStyle = useCallback((idx: number, key: string, val: any) => { 
    setPageStyles(prev => {
      const current = prev[idx] || { fontSize: globalFontSize, lineHeight: globalLineHeight, bold: false, italic: false, underline: false, color: '#000000', align: 'justify', mT: 0.5, mB: 0.5, mL: 0.5, mR: 0.5, columns: 1, columnRule: false, orientation: 'portrait', border: 'none' };
      return { ...prev, [idx]: { ...current, [key]: val } };
    }); 
  }, [globalFontSize, globalLineHeight]);

  // রুলারের 'L' পয়েন্ট বা ইন্ডেন্ট মার্কার ড্র্যাগ করলে কারসরের লাইনে সরাসরি মার্জিন প্রয়োগ
  const handleLineIndentChange = useCallback((newIndentInches: number) => {
    setActiveLineIndent(newIndentInches);
    const activePaperIdx = activeEditIdx !== null ? activeEditIdx : 0;
    const contentArea = document.querySelector(`.paper-idx-${activePaperIdx} .content-area`) as HTMLElement | null;
    if (!contentArea) return;

    const indentStr = newIndentInches > 0.05 ? `${newIndentInches}in` : '';

    if (applyScope === 'all') {
      // সমস্ত পাতায় সব লাইনে একযোগে ইন্ডেন্ট প্রয়োগ / রিসেট
      paginatedPages.forEach((_, pIdx) => {
        const ca = document.querySelector(`.paper-idx-${pIdx} .content-area`) as HTMLElement | null;
        if (ca) {
          Array.from(ca.children).forEach((child) => {
            if (!indentStr) {
              resetBlockToZero(child as HTMLElement, ca);
            } else {
              (child as HTMLElement).style.marginLeft = indentStr;
            }
          });
          handleSyncPageContent(pIdx, ca.innerHTML);
        }
      });
    } else {
      // নির্বাচিত পাতায়: যদি একাধিক ব্লক সিলেক্ট করা থাকে অথবা একটি ব্লকে কারসর থাকে
      const sel = window.getSelection();
      const targetBlocks: HTMLElement[] = [];

      if (sel && sel.rangeCount > 0 && !sel.isCollapsed) {
        const range = sel.getRangeAt(0);
        Array.from(contentArea.children).forEach((child) => {
          if (range.intersectsNode(child)) {
            targetBlocks.push(child as HTMLElement);
          }
        });
      }

      if (targetBlocks.length === 0 && sel && sel.rangeCount > 0 && sel.anchorNode) {
        let node: Node | null = sel.anchorNode;
        while (node && node !== contentArea) {
          if (node.nodeType === Node.ELEMENT_NODE) {
            const tag = (node as HTMLElement).tagName;
            if (/^(P|H[1-6]|LI|DIV|BLOCKQUOTE|TR)$/i.test(tag)) {
              targetBlocks.push(node as HTMLElement);
              break;
            }
          }
          node = node.parentNode;
        }
      }

      // যদি ফোকাস নষ্ট হয়ে থাকে (যেমন বোতামে ক্লিক করার কারণে), সংরক্ষিত lastTargetBlockRef ব্যবহার করুন
      if (targetBlocks.length === 0 && lastTargetBlockRef.current && contentArea.contains(lastTargetBlockRef.current)) {
        targetBlocks.push(lastTargetBlockRef.current);
      }

      if (targetBlocks.length === 0) {
        const first = contentArea.firstElementChild as HTMLElement | null;
        if (first) targetBlocks.push(first);
      }

      targetBlocks.forEach((tb) => {
        if (!indentStr) {
          resetBlockToZero(tb, contentArea);
        } else {
          tb.style.marginLeft = indentStr;
        }
      });

      handleSyncPageContent(activePaperIdx, contentArea.innerHTML);
    }

    if (!indentStr) {
      try { document.execCommand('outdent', false); } catch {}
      setActiveLineIndent(0);
      const curL = parseFloat(String(pageStyles[activePaperIdx]?.mL ?? printSettings.marginLeft)) || 0.5;
      setActiveRulerPos(curL);
      // Force ruler to snap back to page margin
      window.dispatchEvent(new CustomEvent('active-line-indent-detected', {
        detail: { indentInches: 0, rulerPosInches: curL, pageIndex: activePaperIdx }
      }));
    }
  }, [activeEditIdx, applyScope, paginatedPages, handleSyncPageContent, pageStyles, printSettings.marginLeft]);

  const handleFormatting = useCallback((command: string, value: string | null = null) => {
    const selection = window.getSelection();
    const hasSelection = selection && selection.rangeCount > 0 && !selection.isCollapsed;
    
    if (hasSelection) {
      if (command === 'fontSize') { 
        const val = value + 'pt';
        const span = document.createElement('span'); 
        span.style.fontSize = val; 
        const range = selection.getRangeAt(0); 
        try {
          span.appendChild(range.extractContents()); 
          range.insertNode(span);
          const newRange = document.createRange();
          newRange.selectNodeContents(span);
          selection.removeAllRanges();
          selection.addRange(newRange);
        } catch (e) { document.execCommand('fontSize', false, '3'); }
      }
      else document.execCommand(command, false, value || '');
    } else if (activeEditIdx !== null) {
      const numVal = parseFloat(value || '0');
      if (command === 'fontSize' && !isNaN(numVal)) updatePageStyle(activeEditIdx, 'fontSize', numVal);
      else if (command === 'lineHeight' && !isNaN(numVal)) updatePageStyle(activeEditIdx, 'lineHeight', numVal);
      else if (command === 'bold') updatePageStyle(activeEditIdx, 'bold', !pageStyles[activeEditIdx]?.bold);
      else if (command === 'italic') updatePageStyle(activeEditIdx, 'italic', !pageStyles[activeEditIdx]?.italic);
      else if (command === 'underline') updatePageStyle(activeEditIdx, 'underline', !pageStyles[activeEditIdx]?.underline);
      else if (command === 'foreColor') updatePageStyle(activeEditIdx, 'color', value);
      else if (command.startsWith('justify')) { 
        const alignMap: any = { justifyLeft: 'left', justifyCenter: 'center', justifyRight: 'right', justifyFull: 'justify' }; 
        updatePageStyle(activeEditIdx, 'align', alignMap[command]); 
      }
    }
  }, [activeEditIdx, pageStyles, updatePageStyle]);

  const sanitizeFS = (obj: any): any => {
    if (obj === null || obj === undefined) return null;
    if (typeof obj !== 'object') return obj;
    if (Array.isArray(obj)) return obj.map(sanitizeFS);
    const out: Record<string, any> = {};
    for (const key of Object.keys(obj)) {
      if (obj[key] !== undefined) out[key] = sanitizeFS(obj[key]);
    }
    return out;
  };

  // Compress HTML: remove comments, collapse whitespace between tags, trim
  const compressHtml = (html: string): string => {
    return html
      .replace(/<!--[\s\S]*?-->/g, '')
      .replace(/\s{2,}/g, ' ')
      .trim();
  };

  const handleSave = useCallback(async (customFileName?: string): Promise<boolean> => {
    if (!user || !db) return false;
    setSaving(true);

    try {
      let updatedFullContent = data.content;
      let updatedManualPages = { ...manualPages };

      if (isPrintMode) {
        const papers = document.querySelectorAll('.paper');
        const tempManual: Record<number, string> = {};
        papers.forEach(paper => {
          const match = paper.className.match(/paper-idx-(\d+)/);
          if (match) {
            const idx = parseInt(match[1]);
            const contentArea = paper.querySelector('.content-area');
            if (contentArea) tempManual[idx] = contentArea.innerHTML || '';
          }
        });
        updatedManualPages = tempManual;
        const sortedIndices = Object.keys(tempManual).map(Number).sort((a, b) => a - b);
        updatedFullContent = sortedIndices.map(idx => tempManual[idx]).join('\n\n');
      }

      const docId = editId || doc(collection(db, 'lecture-sheets')).id;
      const mainRef = doc(db, 'lecture-sheets', docId);

      // Compress manualPages HTML to reduce size
      const compressedManualPages: Record<number, string> = {};
      Object.entries(updatedManualPages).forEach(([k, v]) => {
        compressedManualPages[Number(k)] = compressHtml(v);
      });
      const compressedContent = compressHtml(updatedFullContent);

      // Build main payload WITHOUT manualPages (to avoid 1MB limit)
      const mainPayload: any = {
        ...data,
        content: compressedContent,
        printSettings,
        pageStyles,
        updatedAt: serverTimestamp(),
        hasPageDocs: true,
        pageCount: Object.keys(compressedManualPages).length,
        fileName: customFileName || data.topic || `${data.subject} লেকচার শিট`,
        isEditorSaved: true,
      };
      mainPayload.userId = user.uid;
      if (!editId) {
        mainPayload.createdAt = serverTimestamp();
      }

      const cleanMain = sanitizeFS(mainPayload);

      // Check size: if content itself is small enough, include manualPages inline
      const manualBytes = new Blob([JSON.stringify(compressedManualPages)]).size;
      const mainBytes = new Blob([JSON.stringify(cleanMain)]).size;
      const totalEstimate = mainBytes + manualBytes;
      const LIMIT = 850_000; // 850KB UTF-8 byte safety limit under Firestore 1 MiB ceiling

      let savePromise: Promise<void>;

      if (totalEstimate < LIMIT) {
        // Inline save — fits in one document
        const inlinePayload = { ...cleanMain, manualPages: compressedManualPages, hasPageDocs: false };
        try {
          localStorage.setItem('lecture_sheet_backup_' + docId, JSON.stringify({ ...inlinePayload, _savedAt: new Date().toISOString() }));
        } catch {}
        savePromise = setDoc(mainRef, inlinePayload, { merge: true });
      } else {
        // Split save — store pages in sub-collection
        try {
          localStorage.setItem('lecture_sheet_backup_' + docId, JSON.stringify({ ...cleanMain, manualPages: compressedManualPages, _savedAt: new Date().toISOString() }));
        } catch {}

        // Save main doc first (no manualPages)
        await setDoc(mainRef, cleanMain, { merge: true });

        // Save each page as a separate sub-doc in batches
        const pageEntries = Object.entries(compressedManualPages);
        const BATCH_SIZE = 10;
        for (let i = 0; i < pageEntries.length; i += BATCH_SIZE) {
          const batch = writeBatch(db);
          pageEntries.slice(i, i + BATCH_SIZE).forEach(([pageIdx, html]) => {
            const pageRef = doc(db, 'lecture-sheets', docId, 'pages', String(pageIdx));
            batch.set(pageRef, { html, updatedAt: serverTimestamp() });
          });
          await batch.commit();
        }
        savePromise = Promise.resolve();
      }

      await savePromise;
      setSaving(false);
      setManualPages(updatedManualPages);
      setData(prev => ({ ...prev, content: updatedFullContent }));
      if (!editId && db && user?.uid) {
        incrementChapterStat({ db, userId: user.uid, classId: data.classId, subject: data.subject, chapters: splitChapterList(data.topic), field: 'lectureSheetCount' }).then(() => emitChapterStatsUpdated());
      }
      toast({ title: 'সফল!', description: 'শিটটি সংরক্ষিত হয়েছে।' });
      if (!editId) router.replace(isPrintMode ? `/create-lecture-sheet?id=${docId}&print=true` : `/create-lecture-sheet?id=${docId}`);
      return true;

    } catch (error: any) {
      setSaving(false);
      console.error('Save error:', error);
      if (error?.code === 'permission-denied') {
        errorEmitter.emit('permission-error', new FirestorePermissionError({
          path: `lecture-sheets/${editId || 'new'}`,
          operation: 'write',
          requestResourceData: {}
        }));
      } else {
        toast({ variant: 'destructive', title: 'সেভ করতে সমস্যা হয়েছে', description: error?.message || 'অজানা ত্রুটি' });
      }
      return false;
    }
  }, [user, db, editId, data, printSettings, pageStyles, manualPages, router, toast, isPrintMode]);

  const computeAutoFileName = useCallback((cId: string, subj: string, top: string) => {
    const cls = CLASSES.find(c => c.id === cId);
    const parts = [
      cls ? `${cls.label} শ্রেণি` : (cId ? `${cId} শ্রেণি` : ''),
      subj || '',
      top || '',
      'লেকচার শিট'
    ].map(s => String(s).trim()).filter(Boolean);
    return parts.length > 0 ? parts.join(' - ') : 'লেকচার শিট';
  }, []);

  const handleOpenSaveModal = useCallback(() => {
    const cId = data.classId || '9';
    const subj = data.subject || '';
    const top = data.topic || '';
    setSaveClassId(cId);
    setSaveSubject(subj);
    setSaveTopic(top);
    setSaveFileName(computeAutoFileName(cId, subj, top));
    setSaveModalOpen(true);
  }, [data.classId, data.subject, data.topic, computeAutoFileName]);

  const handleConfirmSave = useCallback(async () => {
    const finalFileName = (saveFileName || computeAutoFileName(saveClassId, saveSubject, saveTopic)).trim();

    if (saveTarget === 'library_pdf') {
      if (!db) {
        toast({ variant: 'destructive', title: 'সার্ভার সংযোগ পাওয়া যায়নি' });
        return;
      }
      setSaving(true);
      try {
        const papers = Array.from(document.querySelectorAll('.paper')) as HTMLElement[];
        if (papers.length === 0) {
          throw new Error('প্রিন্ট পৃষ্ঠা পাওয়া যায়নি');
        }
        const selectedFont = pageStyles[0]?.fontFamily || globalFontFamily || "'Kalpurush', sans-serif";
        const pdfDataUri = await generatePdfDataUriFromElements(papers, 850_000, selectedFont);
        const cleanFileName = finalFileName.toLowerCase().endsWith('.pdf') ? finalFileName : `${finalFileName}.pdf`;

        await Promise.race([
          addDoc(collection(db, 'pdf-sheets'), {
            category: data.type === 'lecture_sheet' ? 'lecture_sheet' : (data.type || 'lecture_sheet'),
            classId: saveClassId || data.classId || '9',
            subject: saveSubject || data.subject || 'সাধারণ',
            chapterName: saveTopic || data.topic || finalFileName,
            fileName: cleanFileName,
            pdfUrl: pdfDataUri,
            uploadedAt: serverTimestamp(),
            userId: user?.uid || '',
          }),
          new Promise<void>((resolve) => setTimeout(resolve, 6000)),
        ]);

        if (db && user?.uid) {
          incrementChapterStat({ db, userId: user.uid, classId: saveClassId || data.classId || '9', subject: saveSubject || data.subject || 'সাধারণ', chapters: splitChapterList(saveTopic || data.topic || finalFileName), field: 'savedPdfCount' }).then(() => emitChapterStatsUpdated());
        }
        setSaveModalOpen(false);
        toast({
          title: 'লাইব্রেরিতে সরাসরি PDF হিসেবে সেভ হয়েছে ✓',
          description: `"${cleanFileName}" সরাসরি PDF আকারে যুক্ত হয়েছে — কখনো এডিটরে যাবে না, সরাসরি দেখা ও প্রিন্ট করা যাবে।`,
        });
      } catch (err: any) {
        console.error('Save lecture PDF to library failed:', err);
        toast({
          variant: 'destructive',
          title: 'PDF সেভ করা যায়নি',
          description: err?.message || 'আবার চেষ্টা করুন।',
        });
      } finally {
        setSaving(false);
      }
      return;
    }

    if (saveTarget === 'pdf') {
      const originalTitle = document.title;
      document.title = finalFileName || 'লেকচার শিট';
      setSaveModalOpen(false);
      setTimeout(() => {
        window.print();
        document.title = originalTitle;
      }, 300);
      return;
    }

    // Update data with new class, subject, topic
    setData(prev => ({
      ...prev,
      classId: saveClassId || prev.classId,
      subject: saveSubject || prev.subject,
      topic: saveTopic || prev.topic,
    }));

    const success = await handleSave(finalFileName);
    if (success) {
      if (saveTarget === 'both') {
        const originalTitle = document.title;
        document.title = finalFileName || 'লেকচার শিট';
        setSaveModalOpen(false);
        setTimeout(() => {
          window.print();
          document.title = originalTitle;
        }, 300);
      } else {
        setSaveModalOpen(false);
      }
    }
  }, [saveTarget, saveFileName, handleSave, saveClassId, saveSubject, saveTopic, computeAutoFileName, db, pageStyles, globalFontFamily, data.type, data.classId, data.subject, data.topic, user?.uid, toast]);

  const handleFileUpload = async () => {
    if (!db || !user || !uploadFile || !data.classId || !data.subject || !data.type) {
      toast({ variant: "destructive", title: "তথ্য অসম্পূর্ণ", description: "শ্রেণি, বিষয় ও ফাইল নিশ্চিত করুন।" });
      return;
    }

    setUploading(true);
    setUploadProgress(10);

    try {
      const base64String = await fileToBase64(uploadFile);
      setUploadProgress(60);

      const sheetData = {
        category: data.type === 'lecture_sheet' ? 'lecture_sheet' : (data.type === 'creative' ? 'creative' : (data.type === 'mcq' ? 'mcq' : (data.type === 'model_test' ? 'model_test' : 'answer_key'))),
        classId: data.classId,
        subject: data.subject,
        chapterName: data.topic || 'সাধারণ',
        fileName: uploadFile.name,
        pdfUrl: base64String, 
        uploadedAt: serverTimestamp(),
        userId: user.uid
      };

      await addDoc(collection(db, 'pdf-sheets'), sheetData);
      setUploadProgress(100);
      toast({ title: "সফল", description: "ফাইলটি সফলভাবে সংরক্ষিত হয়েছে।" });
      setUploading(false);
      setUploadFile(null);
      if (fileInputRef.current) fileInputRef.current.value = '';
    } catch (e: any) {
      toast({ variant: "destructive", title: "ত্রুটি", description: e.message });
      setUploading(false);
    }
  };

  useEffect(() => {
    const handleKeyDown = (e: KeyboardEvent) => { 
      if ((e.ctrlKey || e.metaKey)) { 
        const key = e.key.toLowerCase();
        if (['s', 'n', 'd', 'l', 'e', 'r', '[', ']', 'x', 'z', 'y', 'b', 'i', 'u', 'c', 'v', 'a'].includes(key)) {
          if (['x', 'c', 'v', 'a', 'z', 'y'].includes(key)) return; 
          e.preventDefault();
          if (key === 's') handleOpenSaveModal();
          else if (key === 'n') setPaginatedPages(prev => [...prev, ""]);
          else if (key === 'b') handleFormatting('bold');
          else if (key === 'i') handleFormatting('italic');
          else if (key === 'u' || key === 'd') handleFormatting('underline');
          else if (key === 'l') handleFormatting('justifyLeft');
          else if (key === 'e') handleFormatting('justifyCenter');
          else if (key === 'r') handleFormatting('justifyRight');
          else if (key === '[') { 
            const selection = window.getSelection();
            if (selection && selection.rangeCount > 0 && !selection.isCollapsed) {
              const parent = selection.anchorNode?.parentElement;
              let currentSize = 10.5;
              if (parent) { 
                const style = window.getComputedStyle(parent);
                const fs = parseFloat(style.fontSize);
                currentSize = (fs * 0.75) || 10.5;
              }
              const nextVal = Math.max(1, currentSize - 0.5);
              handleFormatting('fontSize', nextVal.toString());
            } else if (activeEditIdx !== null) {
              const currentSize = pageStyles[activeEditIdx]?.fontSize || globalFontSize || 10.5;
              const nextVal = Math.max(1, currentSize - 0.5);
              updatePageStyle(activeEditIdx, 'fontSize', nextVal);
              setFontSizeDraft(nextVal.toString());
            }
          }
          else if (key === ']') { 
            const selection = window.getSelection();
            if (selection && selection.rangeCount > 0 && !selection.isCollapsed) {
              const parent = selection.anchorNode?.parentElement;
              let currentSize = 10.5;
              if (parent) { 
                const style = window.getComputedStyle(parent);
                const fs = parseFloat(style.fontSize);
                currentSize = (fs * 0.75) || 10.5;
              }
              const nextVal = Math.min(100, currentSize + 0.5);
              handleFormatting('fontSize', nextVal.toString());
            } else if (activeEditIdx !== null) {
              const currentSize = pageStyles[activeEditIdx]?.fontSize || globalFontSize || 10.5;
              const nextVal = Math.min(100, currentSize + 0.5);
              updatePageStyle(activeEditIdx, 'fontSize', nextVal);
              setFontSizeDraft(nextVal.toString());
            }
          }
        }
      } 
    };
    window.addEventListener('keydown', handleKeyDown); return () => window.removeEventListener('keydown', handleKeyDown);
  }, [handleSave, handleFormatting, activeEditIdx, pageStyles, globalFontSize, updatePageStyle]);

  const compressImageForOcr = async (file: File): Promise<string> => {
    return new Promise((resolve, reject) => {
      const reader = new FileReader();
      reader.onload = (e) => {
        const img = new Image();
        img.onload = () => {
          const canvas = document.createElement('canvas');
          const maxSide = 1800;
          let width = img.width;
          let height = img.height;
          if (width > maxSide || height > maxSide) {
            if (width > height) {
              height = Math.round((height * maxSide) / width);
              width = maxSide;
            } else {
              width = Math.round((width * maxSide) / height);
              height = maxSide;
            }
          }
          canvas.width = width;
          canvas.height = height;
          const ctx = canvas.getContext('2d');
          if (!ctx) return resolve(e.target?.result as string);
          ctx.drawImage(img, 0, 0, width, height);
          resolve(canvas.toDataURL('image/jpeg', 0.85));
        };
        img.onerror = () => resolve(e.target?.result as string);
        img.src = e.target?.result as string;
      };
      reader.onerror = reject;
      reader.readAsDataURL(file);
    });
  };

  const handleOCR = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;

    if (file.size > 20 * 1024 * 1024) {
      toast({
        variant: 'destructive',
        title: 'ফাইলটি অনেক বড়',
        description: 'দয়া করে ২০ মেগাবাইট বা তার ছোট ফাইল আপলোড করুন।',
      });
      return;
    }

    setIsScanning(true);
    toast({
      title: 'AI স্ক্যান শুরু হয়েছে...',
      description: `${file.name} — টেক্সট উদ্ধার করা হচ্ছে, অনুগ্রহ করে অপেক্ষা করুন।`,
    });

    try {
      let fileDataUri = '';
      const mimeType = file.type || 'image/jpeg';

      if (file.type === 'application/pdf') {
        fileDataUri = await fileToBase64(file);
      } else {
        fileDataUri = await compressImageForOcr(file);
      }

      const result = await performAiOcr({ fileDataUri, mimeType });
      if (result?.text) {
        setData((prev) => ({
          ...prev,
          content: prev.content ? prev.content + '\n\n' + result.text : result.text,
        }));
        toast({
          title: 'AI স্ক্যান সম্পন্ন! 🎉',
          description: 'সফলভাবে টেক্সট উদ্ধার করে শিটে যুক্ত করা হয়েছে।',
        });
      } else {
        throw new Error('কোনো টেক্সট পাওয়া যায়নি।');
      }
    } catch (error: any) {
      console.error('OCR Error:', error);
      toast({
        variant: 'destructive',
        title: 'স্ক্যান ব্যর্থ হয়েছে',
        description: error?.message || 'পুনরায় চেষ্টা করুন।',
      });
    } finally {
      setIsScanning(false);
      if (ocrInputRef.current) ocrInputRef.current.value = '';
    }
  };

  const handleWatermarkUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0]; if (!file) return;
    try { const base64 = await processWatermarkImage(file); setPrintSettings((prev: any) => ({...prev, watermarkImageUrl: base64})); toast({title: "সফল", description: "লোগো আপলোড হয়েছে।"}); }
    catch (err) { toast({variant: "destructive", title: "ত্রুটি", description: "লোগো প্রসেস করা সম্ভব হয়নি।"}); }
  };

  const handleGlobalFontSizeChange = (size: string) => {
    const val = parseFloat(size);
    if (!isNaN(val)) {
      // ✅ Feature 3: Immutable State — ফন্ট সাইজ বদলানোর আগে লাইভ DOM থেকে সব কন্টেন্ট সংরক্ষণ
      if (typeof document !== 'undefined') {
        const contentAreas = document.querySelectorAll('.content-area');
        if (contentAreas && contentAreas.length > 0) {
          setManualPages((prev: Record<number, string>) => {
            const updated = { ...prev };
            contentAreas.forEach((ca, idx) => {
              const html = (ca as HTMLElement).innerHTML?.trim();
              if (html) updated[idx] = html;
            });
            return updated;
          });
        }
      }
      setGlobalFontSize(val);
      repaginateDocument({ newFontSize: val });
    }
  };
  const handleGlobalLineHeightChange = (val: string) => {
    const num = parseFloat(val);
    if (isNaN(num) || num < 0.8 || num > 4) return;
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
    if (applyScope === 'single' && activeEditIdx !== null) {
      updatePageStyle(activeEditIdx, 'lineHeight', num);
    } else {
      setGlobalLineHeight(num);
      paginatedPages.forEach((_, i) => updatePageStyle(i, 'lineHeight', num));
      repaginateDocument({ newLineHeight: num });
    }
  };

  if (loading || userLoading) return <div className="flex flex-col items-center justify-center p-20 min-h-[50vh]"><Loader2 className="w-12 h-12 animate-spin text-primary mb-4" /><p className="font-bold">অ্যাক্সেস চেক করা হচ্ছে...</p></div>;

  if (!canViewLectureSheets) {
    return <PermissionNotice title="লেকচার শিট নির্মাতা দেখার অনুমতি নেই" />;
  }

  return (
    <div className="max-w-[1400px] mx-auto space-y-6 sm:space-y-8 px-2.5 sm:px-4 md:px-6 pb-16 font-kalpurush w-full max-w-full overflow-x-clip box-border">
      <div ref={measurementRef} style={{ position: 'fixed', top: '-10000px', left: '-10000px', visibility: 'hidden', pointerEvents: 'none', width: '7.27in', lineHeight: '1.2' }} />
      <div className={cn("no-print space-y-6 sm:space-y-8 w-full max-w-full overflow-x-clip", isPrintMode && "hidden")}>
        <header className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 border-b pb-4">
          <div className="flex items-center gap-4">
            <div className="w-12 h-12 rounded-xl bg-orange-500 text-white flex items-center justify-center shadow-sm"><BookOpen className="w-7 h-7" /></div>
            <h2 className="text-2xl font-bold text-primary">লেকচার শিট নির্মাতা</h2>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <Button variant="ghost" onClick={() => router.back()} className="gap-1.5 font-bold text-xs h-9"><ArrowLeft className="w-3.5 h-3.5" /> ফিরে যান</Button>
            <Button variant="outline" onClick={() => router.push('/question-bank')} className="gap-1.5 font-bold border-indigo-200 text-indigo-700 hover:bg-indigo-50 text-xs h-9">
              <BrainCircuit className="w-3.5 h-3.5 text-indigo-600" /> প্রশ্ন ব্যাংক
            </Button>
            <Button variant="secondary" onClick={() => { const sp = new URLSearchParams(window.location.search); sp.set('print', 'true'); if (editId) sp.set('id', editId); router.push(`${window.location.pathname}?${sp.toString()}`); }} className="gap-1.5 font-bold text-xs h-9"><Printer className="w-3.5 h-3.5" /> প্রিন্ট</Button>
          </div>
        </header>

        <div className="flex flex-col lg:flex-row gap-8 items-start">
          <aside className="w-full lg:w-80 shrink-0 space-y-6 lg:h-full lg:overflow-y-auto no-scrollbar pb-4">
            <Card className="shadow-md border-primary/10">
              <CardHeader className="bg-primary/5 border-b py-3">
                <CardTitle className="text-base flex items-center gap-2 font-bold text-primary"><FileText className="w-4 h-4" /> শিট সংক্রান্ত তথ্য</CardTitle>
              </CardHeader>
              <CardContent className="pt-4 space-y-4">
                {canManageLectureSheets && (
                <Button
                  type="button"
                  onClick={() => setAiModalOpen(true)}
                  className="w-full bg-gradient-to-r from-emerald-600 via-teal-600 to-indigo-700 hover:from-emerald-700 hover:to-indigo-800 text-white font-black text-xs h-10 shadow-md"
                >
                  <BrainCircuit className="w-4 h-4 mr-2 text-amber-300 animate-pulse" /> AI দিয়ে লেকচার শিট তৈরি করুন
                </Button>
                )}

                {/* Template Library Dialog */}
                <Dialog open={templateModalOpen} onOpenChange={setTemplateModalOpen}>
                  <DialogContent className="font-kalpurush max-w-2xl bg-white border-2 border-emerald-200">
                    <DialogHeader>
                      <DialogTitle className="text-lg font-black flex items-center gap-2 text-emerald-950">
                        <LayoutTemplate className="h-5 w-5 text-emerald-600" /> রেডিমেড লেকচার শিট টেমপ্লেট
                      </DialogTitle>
                    </DialogHeader>
                    <div className="space-y-3 py-2 max-h-[70vh] overflow-y-auto pr-1">
                      <p className="text-xs text-slate-600 font-bold">
                        যেকোনো একটি রেডিমেড টেমপ্লেট বেছে নিন। এটি বর্তমান পাতায় সুন্দরভাবে ফরম্যাট আকারে যুক্ত হবে।
                      </p>
                      <div className="grid grid-cols-1 gap-2.5">
                        {LECTURE_TEMPLATES.map(tmpl => (
                          <div
                            key={tmpl.id}
                            className="p-3 border-2 border-slate-200 hover:border-emerald-500 rounded-xl transition-all cursor-pointer bg-slate-50/50 hover:bg-emerald-50/30 flex items-center justify-between"
                            onClick={() => {
                              insertLectureSnippet(tmpl.content);
                              setTemplateModalOpen(false);
                              toast({ title: 'টেমপ্লেট যুক্ত হয়েছে! 📑', description: `${tmpl.title} সফলভাবে যুক্ত হয়েছে।` });
                            }}
                          >
                            <div>
                              <p className="font-black text-sm text-slate-900">{tmpl.title}</p>
                              <p className="text-xs text-slate-500 font-bold mt-0.5">{tmpl.desc}</p>
                            </div>
                            <Button size="sm" className="font-bold bg-emerald-600 hover:bg-emerald-700 text-white shrink-0 ml-3">
                              যুক্ত করুন
                            </Button>
                          </div>
                        ))}
                      </div>
                    </div>
                  </DialogContent>
                </Dialog>

                {/* QR Code Dialog */}
                <Dialog open={qrModalOpen} onOpenChange={setQrModalOpen}>
                  <DialogContent className="font-kalpurush max-w-md max-h-[calc(100vh-140px)] overflow-y-auto custom-scrollbar bg-white border-2 border-indigo-200 p-4 sm:p-5 z-[120]">
                    <DialogHeader>
                      <DialogTitle className="text-lg font-black flex items-center gap-2 text-indigo-950">
                        <QrCode className="h-5 w-5 text-indigo-600" /> শিটে QR কোড যুক্ত করুন
                      </DialogTitle>
                    </DialogHeader>
                    <div className="space-y-3 py-2">
                      <div className="space-y-1">
                        <label className="text-xs font-bold text-slate-700">লিংক বা ইউআরএল (URL) *</label>
                        <Input
                          placeholder="যেমন: https://youtube.com/watch?v=... বা ড্রাইভ লিংক"
                          value={qrUrl}
                          onChange={e => setQrUrl(e.target.value)}
                          className="h-9 text-xs font-bold"
                        />
                      </div>
                      <div className="space-y-1">
                        <label className="text-xs font-bold text-slate-700">ক্যাপশন / শিরোনাম</label>
                        <Input
                          placeholder="যেমন: ক্লাসের ভিডিও দেখতে স্ক্যান করুন"
                          value={qrCaption}
                          onChange={e => setQrCaption(e.target.value)}
                          className="h-9 text-xs font-bold"
                        />
                      </div>
                      <div className="space-y-1">
                        <label className="text-xs font-bold text-slate-700">সাইজ</label>
                        <Select value={qrSize} onValueChange={setQrSize}>
                          <SelectTrigger className="h-9 font-bold text-xs">
                            <SelectValue />
                          </SelectTrigger>
                          <SelectContent>
                            <SelectItem value="90" className="font-bold text-xs">ছোট (90px)</SelectItem>
                            <SelectItem value="110" className="font-bold text-xs">মাঝারি (110px)</SelectItem>
                            <SelectItem value="140" className="font-bold text-xs">বড় (140px)</SelectItem>
                          </SelectContent>
                        </Select>
                      </div>
                    </div>
                    <DialogFooter className="gap-2 sm:gap-0">
                      <Button variant="outline" size="sm" onClick={() => setQrModalOpen(false)}>বাতিল</Button>
                      <Button onClick={handleInsertQrCode} className="font-bold bg-indigo-600 hover:bg-indigo-700 text-white">QR কোড বসান</Button>
                    </DialogFooter>
                  </DialogContent>
                </Dialog>

                {/* AI Assistant Content Expander Dialog */}
                <Dialog open={aiAssistantOpen} onOpenChange={setAiAssistantOpen}>
                  <DialogContent className="font-kalpurush max-w-2xl overflow-y-auto bg-white border-2 border-purple-200 p-4 sm:p-5 custom-scrollbar z-[120]" style={{ maxHeight: 'calc(100vh - 110px)' }}>
                    <DialogHeader className="border-b pb-3">
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <DialogTitle className="text-xl font-black flex items-center gap-2 text-purple-950">
                          <Sparkles className="h-5 w-5 text-purple-600 animate-pulse" /> AI কন্টেন্ট ও প্রশ্ন সহকারী
                        </DialogTitle>
                        <Badge variant="outline" className="bg-purple-50 text-purple-700 border-purple-300 font-bold text-xs px-2.5 py-0.5">
                          NCTB কারিকুলাম ও বোর্ড স্ট্যান্ডার্ড
                        </Badge>
                      </div>
                      <DialogDescription className="text-xs text-slate-500 font-bold mt-1">
                        শ্রেণি, বিষয়, অধ্যায় ও কাঠিন্য মান অনুযায়ী এক ক্লিকে যেকোনো ধরণের প্রশ্ন ও লেকচার নোট তৈরি করুন।
                      </DialogDescription>
                    </DialogHeader>

                    <div className="space-y-4 py-3">
                      {/* ১. মোড নির্বাচন (প্রশ্নমালা বনাম লেকচার নোট) */}
                      <div className="flex gap-2 p-1 bg-slate-100 rounded-xl">
                        <button
                          type="button"
                          onClick={() => setAiAssistantMode('questions')}
                          className={cn(
                            "flex-1 py-2 px-3 rounded-lg text-xs font-black transition-all flex items-center justify-center gap-2",
                            aiAssistantMode === 'questions'
                              ? "bg-gradient-to-r from-purple-600 to-indigo-600 text-white shadow-sm"
                              : "text-slate-600 hover:text-slate-900 hover:bg-slate-200/50"
                          )}
                        >
                          <HelpCircle className="w-3.5 h-3.5" /> বহু-ধরণের প্রশ্ন সম্ভার তৈরি
                        </button>
                        <button
                          type="button"
                          onClick={() => setAiAssistantMode('notes')}
                          className={cn(
                            "flex-1 py-2 px-3 rounded-lg text-xs font-black transition-all flex items-center justify-center gap-2",
                            aiAssistantMode === 'notes'
                              ? "bg-gradient-to-r from-purple-600 to-indigo-600 text-white shadow-sm"
                              : "text-slate-600 hover:text-slate-900 hover:bg-slate-200/50"
                          )}
                        >
                          <BookOpen className="w-3.5 h-3.5" /> লেকচার নোট ও সারসংক্ষেপ
                        </button>
                      </div>

                      {/* ২. ড্রপডাউন: শ্রেণি ও বিষয় */}
                      <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                        {/* শ্রেণি ড্রপডাউন বাটন */}
                        <div className="space-y-1">
                          <label className="text-xs font-black text-slate-700 flex items-center gap-1.5">
                            🎓 শ্রেণি নির্বাচন করুন *
                          </label>
                          <Select
                            value={aiAssistantClassId}
                            onValueChange={(val) => {
                              setAiAssistantClassId(val);
                              const availableSubs = getSubjectsForClass(val);
                              if (availableSubs.length > 0) {
                                setAiAssistantSubject(availableSubs[0]);
                                const chaps = getChaptersForSubject(val, availableSubs[0]);
                                if (chaps.length > 0) setAiAssistantChapter(chaps[0]);
                                else setAiAssistantChapter('');
                              }
                            }}
                          >
                            <SelectTrigger className="h-9 font-bold text-xs bg-slate-50 border-purple-200">
                              <SelectValue placeholder="শ্রেণি নির্বাচন করুন" />
                            </SelectTrigger>
                            <SelectContent className="z-[160]">
                              {CLASSES.map((c) => (
                                <SelectItem key={c.id} value={c.id} className="font-bold text-xs">
                                  {c.label} শ্রেণি
                                </SelectItem>
                              ))}
                            </SelectContent>
                          </Select>
                        </div>

                        {/* বিষয় ড্রপডাউন বাটন */}
                        <div className="space-y-1">
                          <label className="text-xs font-black text-slate-700 flex items-center gap-1.5">
                            📚 বিষয় নির্বাচন করুন *
                          </label>
                          <Select
                            value={aiAssistantSubject}
                            onValueChange={(val) => {
                              setAiAssistantSubject(val);
                              const chaps = getChaptersForSubject(aiAssistantClassId, val);
                              if (chaps.length > 0) setAiAssistantChapter(chaps[0]);
                              else setAiAssistantChapter('');
                            }}
                          >
                            <SelectTrigger className="h-9 font-bold text-xs bg-slate-50 border-purple-200">
                              <SelectValue placeholder="বিষয় নির্বাচন করুন" />
                            </SelectTrigger>
                            <SelectContent className="z-[160]">
                              {getSubjectsForClass(aiAssistantClassId).map((s) => (
                                <SelectItem key={s} value={s} className="font-bold text-xs">
                                  {s}
                                </SelectItem>
                              ))}
                            </SelectContent>
                          </Select>
                        </div>
                      </div>

                      {/* ৩. ড্রপডাউন: অধ্যায় ও প্রশ্নের কাঠিন্য মান */}
                      <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                        {/* অধ্যায় ড্রপডাউন বাটন */}
                        <div className="space-y-1">
                          <label className="text-xs font-black text-slate-700 flex items-center gap-1.5">
                            📖 অধ্যায় নির্বাচন
                          </label>
                          {getChaptersForSubject(aiAssistantClassId, aiAssistantSubject).length > 0 ? (
                            <Select value={aiAssistantChapter} onValueChange={setAiAssistantChapter}>
                              <SelectTrigger className="h-9 font-bold text-xs bg-slate-50 border-purple-200">
                                <SelectValue placeholder="অধ্যায় বেছে নিন" />
                              </SelectTrigger>
                              <SelectContent className="max-h-56 z-[160]">
                                {getChaptersForSubject(aiAssistantClassId, aiAssistantSubject).map((ch) => (
                                  <SelectItem key={ch} value={ch} className="font-bold text-xs">
                                    {ch}
                                  </SelectItem>
                                ))}
                              </SelectContent>
                            </Select>
                          ) : (
                            <Input
                              placeholder="অধ্যায়ের নাম বা নম্বর লিখুন..."
                              value={aiAssistantChapter}
                              onChange={e => setAiAssistantChapter(e.target.value)}
                              className="h-9 font-bold text-xs bg-slate-50 border-purple-200"
                            />
                          )}
                          <ChapterStatsOverview
                            db={db}
                            userId={user?.uid}
                            classId={aiAssistantClassId}
                            subject={aiAssistantSubject}
                            chapters={splitChapterList(aiAssistantChapter)}
                            compact
                          />
                        </div>

                        {/* কাঠিন্য মান / লেকচার শিটের লক্ষ্য (একসাথে একাধিক নির্বাচনযোগ্য) */}
                        <div className="space-y-1">
                          <label className="text-xs font-black text-slate-700 flex items-center gap-1.5">
                            {aiAssistantMode === 'notes' ? '🎯 লেকচার শিটের মান ও লক্ষ্য (একাধিক সিলেক্ট করা যাবে)' : '🎯 প্রশ্নের কাঠিন্য মান (Difficulty)'}
                          </label>
                          {aiAssistantMode === 'notes' ? (
                            <div className="p-2 rounded-lg border border-purple-200 bg-slate-50 space-y-1.5">
                              {([
                                { id: 'easy', label: '🟢 প্রাথমিক ও মৌলিক ধারণা (সহজ ব্যাখ্যা)' },
                                { id: 'medium', label: '🟡 ক্লাস ও বোর্ড স্ট্যান্ডার্ড (সব টপিক ও উদাহরণ)' },
                                { id: 'hard', label: '🔴 গভীর বিশ্লেষণ ও সৃজনশীল দক্ষতা (জটিল অংক/প্রতিপাদন)' },
                                { id: 'mixed', label: '🟣 পূর্ণাঙ্গ বোর্ড প্রস্তুতি (সহজ ব্যাখ্যা + পাঠ্যবইয়ের চিত্র + টিপস)' },
                              ] as const).map((opt) => {
                                const checked = aiSheetFocuses.includes(opt.id);
                                return (
                                  <label key={opt.id} className="flex items-center gap-2 text-[11px] font-bold text-slate-800 cursor-pointer hover:bg-purple-50 px-1.5 py-1 rounded select-none">
                                    <Checkbox
                                      checked={checked}
                                      onCheckedChange={(c) => {
                                        setAiSheetFocuses((prev) => {
                                          if (c) return prev.includes(opt.id) ? prev : [...prev, opt.id];
                                          const next = prev.filter((x) => x !== opt.id);
                                          return next.length > 0 ? next : [opt.id];
                                        });
                                      }}
                                    />
                                    <span className="leading-tight">{opt.label}</span>
                                  </label>
                                );
                              })}
                            </div>
                          ) : (
                            <Select
                              value={aiAssistantDifficulty}
                              onValueChange={(val: any) => setAiAssistantDifficulty(val)}
                            >
                              <SelectTrigger className="h-9 font-bold text-xs bg-slate-50 border-purple-200">
                                <SelectValue />
                              </SelectTrigger>
                              <SelectContent className="z-[160]">
                                <SelectItem value="easy" className="font-bold text-xs">🟢 সহজ মান (Easy - প্রাথমিক ধারণা ও মূল বই)</SelectItem>
                                <SelectItem value="medium" className="font-bold text-xs">🟡 মধ্যম মান (Medium - বোর্ড পরীক্ষার আদর্শ মান)</SelectItem>
                                <SelectItem value="hard" className="font-bold text-xs">🔴 কঠিন মান (Hard - উচ্চতর চিন্তন ও বিশ্লেষণ)</SelectItem>
                                <SelectItem value="mixed" className="font-bold text-xs">🟣 বোর্ড স্ট্যান্ডার্ড মিশ্র (সহজ ২০%, মধ্যম ৩০%, কঠিন ৫০% + ৪০% চিত্রভিত্তিক)</SelectItem>
                              </SelectContent>
                            </Select>
                          )}
                        </div>
                      </div>

                      {/* ৪. এক সাথে এক বা একাধিক ধরনের প্রশ্ন ও তাদের সংখ্যা নিয়ন্ত্রণ */}
                      {aiAssistantMode === 'questions' ? (
                        <div className="p-4 rounded-xl border-2 border-purple-100 bg-purple-50/30 space-y-3">
                          <div className="flex flex-wrap items-center justify-between gap-2">
                            <span className="text-xs font-black text-purple-900 flex items-center gap-1.5">
                              <ListChecks className="w-4 h-4 text-purple-600" /> প্রশ্নের ধরণ নির্বাচন ও কোনটি কয়টি তৈরি হবে:
                            </span>
                            <Badge className="bg-purple-600 hover:bg-purple-700 text-white font-black text-xs px-2.5 py-0.5">
                              মোট প্রশ্ন: {toBengaliNumber(totalAiQuestionsCount)}টি
                            </Badge>
                          </div>

                          <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5 pt-1">
                            {/* সৃজনশীল প্রশ্ন */}
                            <div className={cn(
                              "flex items-center justify-between p-2.5 rounded-lg border transition-all",
                              aiQuestionTypes.creative ? "bg-white border-purple-300 shadow-xs" : "bg-slate-50/60 border-slate-200 opacity-60"
                            )}>
                              <label className="flex items-center gap-2 cursor-pointer select-none">
                                <Checkbox
                                  checked={aiQuestionTypes.creative}
                                  onCheckedChange={(c) => setAiQuestionTypes(prev => ({ ...prev, creative: !!c }))}
                                />
                                <span className="text-xs font-black text-slate-800">
                                  {(() => {
                                    const cat = getSubjectCategory(aiAssistantSubject || '');
                                    if (cat === 'bangla_2nd') return '📝 নির্মিতি (সারাংশ, ভাবসম্প্রসারণ, পত্র, প্রবন্ধ)';
                                    if (cat === 'bangla_1st') return '📝 সৃজনশীল প্রশ্ন (গদ্য/পদ্য/সহপাঠ)';
                                    if (cat === 'english_1st') return '📖 Reading Test (Seen/Unseen Passage + Q&A)';
                                    if (cat === 'english_2nd') return '📝 Composition (CV/Application/Paragraph)';
                                    return '📝 সৃজনশীল প্রশ্ন (CQ)';
                                  })()}
                                </span>
                              </label>
                              {aiQuestionTypes.creative && (
                                <div className="flex items-center gap-1">
                                  <Button
                                    type="button"
                                    variant="outline"
                                    size="icon"
                                    className="h-6 w-6 rounded-md hover:bg-purple-50"
                                    onClick={() => setAiQuestionTypes(prev => ({ ...prev, creativeCount: Math.max(1, prev.creativeCount - 1) }))}
                                  >
                                    <Minus className="w-3 h-3 text-purple-700" />
                                  </Button>
                                  <Input
                                    type="number"
                                    min={1}
                                    max={20}
                                    value={aiQuestionTypes.creativeCount}
                                    onChange={(e) => {
                                      const val = parseInt(e.target.value) || 1;
                                      setAiQuestionTypes(prev => ({ ...prev, creativeCount: val }));
                                    }}
                                    className="h-6 w-10 text-center font-bold text-xs p-0 no-arrows border-purple-200"
                                  />
                                  <Button
                                    type="button"
                                    variant="outline"
                                    size="icon"
                                    className="h-6 w-6 rounded-md hover:bg-purple-50"
                                    onClick={() => setAiQuestionTypes(prev => ({ ...prev, creativeCount: Math.min(20, prev.creativeCount + 1) }))}
                                  >
                                    <Plus className="w-3 h-3 text-purple-700" />
                                  </Button>
                                  <span className="text-[11px] font-bold text-slate-500 ml-1">টি</span>
                                </div>
                              )}
                            </div>

                            {/* সংক্ষিপ্ত প্রশ্ন */}
                            <div className={cn(
                              "flex items-center justify-between p-2.5 rounded-lg border transition-all",
                              aiQuestionTypes.short ? "bg-white border-purple-300 shadow-xs" : "bg-slate-50/60 border-slate-200 opacity-60"
                            )}>
                              <label className="flex items-center gap-2 cursor-pointer select-none">
                                <Checkbox
                                  checked={aiQuestionTypes.short}
                                  onCheckedChange={(c) => setAiQuestionTypes(prev => ({ ...prev, short: !!c }))}
                                />
                                <span className="text-xs font-black text-slate-800">
                                  {(() => {
                                    const cat = getSubjectCategory(aiAssistantSubject || '');
                                    if (cat === 'bangla_2nd') return '✍️ ব্যাকরণিক সংক্ষিপ্ত প্রশ্ন ও রূপান্তর';
                                    if (cat === 'bangla_1st') return '✍️ অনুধাবন ও পাঠভিত্তিক সংক্ষিপ্ত';
                                    if (cat === 'english_1st') return '✍️ Guided Writing (Paragraph/Story/Letter)';
                                    if (cat === 'english_2nd') return '✍️ Grammar Items (Right Forms/Narration/Tags)';
                                    return '✍️ সংক্ষিপ্ত প্রশ্নাবলী';
                                  })()}
                                </span>
                              </label>
                              {aiQuestionTypes.short && (
                                <div className="flex items-center gap-1">
                                  <Button
                                    type="button"
                                    variant="outline"
                                    size="icon"
                                    className="h-6 w-6 rounded-md hover:bg-purple-50"
                                    onClick={() => setAiQuestionTypes(prev => ({ ...prev, shortCount: Math.max(1, prev.shortCount - 1) }))}
                                  >
                                    <Minus className="w-3 h-3 text-purple-700" />
                                  </Button>
                                  <Input
                                    type="number"
                                    min={1}
                                    max={50}
                                    value={aiQuestionTypes.shortCount}
                                    onChange={(e) => {
                                      const val = parseInt(e.target.value) || 1;
                                      setAiQuestionTypes(prev => ({ ...prev, shortCount: val }));
                                    }}
                                    className="h-6 w-10 text-center font-bold text-xs p-0 no-arrows border-purple-200"
                                  />
                                  <Button
                                    type="button"
                                    variant="outline"
                                    size="icon"
                                    className="h-6 w-6 rounded-md hover:bg-purple-50"
                                    onClick={() => setAiQuestionTypes(prev => ({ ...prev, shortCount: Math.min(50, prev.shortCount + 1) }))}
                                  >
                                    <Plus className="w-3 h-3 text-purple-700" />
                                  </Button>
                                  <span className="text-[11px] font-bold text-slate-500 ml-1">টি</span>
                                </div>
                              )}
                            </div>

                            {/* বহুনির্বাচনী প্রশ্ন (MCQ) */}
                            <div className={cn(
                              "flex items-center justify-between p-2.5 rounded-lg border transition-all",
                              aiQuestionTypes.mcq ? "bg-white border-purple-300 shadow-xs" : "bg-slate-50/60 border-slate-200 opacity-60"
                            )}>
                              <label className="flex items-center gap-2 cursor-pointer select-none">
                                <Checkbox
                                  checked={aiQuestionTypes.mcq}
                                  onCheckedChange={(c) => setAiQuestionTypes(prev => ({ ...prev, mcq: !!c }))}
                                />
                                <span className="text-xs font-black text-slate-800">
                                  {(() => {
                                    const cat = getSubjectCategory(aiAssistantSubject || '');
                                    if (cat === 'bangla_2nd') return '🔘 ব্যাকরণ বহুনির্বাচনি (MCQ)';
                                    if (cat === 'english_1st' || cat === 'english_2nd') return '🔘 MCQ / Objective Test';
                                    return '🔘 বহুনির্বাচনী (MCQ)';
                                  })()}
                                </span>
                              </label>
                              {aiQuestionTypes.mcq && (
                                <div className="flex items-center gap-1">
                                  <Button
                                    type="button"
                                    variant="outline"
                                    size="icon"
                                    className="h-6 w-6 rounded-md hover:bg-purple-50"
                                    onClick={() => setAiQuestionTypes(prev => ({ ...prev, mcqCount: Math.max(1, prev.mcqCount - 1) }))}
                                  >
                                    <Minus className="w-3 h-3 text-purple-700" />
                                  </Button>
                                  <Input
                                    type="number"
                                    min={1}
                                    max={50}
                                    value={aiQuestionTypes.mcqCount}
                                    onChange={(e) => {
                                      const val = parseInt(e.target.value) || 1;
                                      setAiQuestionTypes(prev => ({ ...prev, mcqCount: val }));
                                    }}
                                    className="h-6 w-10 text-center font-bold text-xs p-0 no-arrows border-purple-200"
                                  />
                                  <Button
                                    type="button"
                                    variant="outline"
                                    size="icon"
                                    className="h-6 w-6 rounded-md hover:bg-purple-50"
                                    onClick={() => setAiQuestionTypes(prev => ({ ...prev, mcqCount: Math.min(50, prev.mcqCount + 1) }))}
                                  >
                                    <Plus className="w-3 h-3 text-purple-700" />
                                  </Button>
                                  <span className="text-[11px] font-bold text-slate-500 ml-1">টি</span>
                                </div>
                              )}
                            </div>

                            {/* জ্ঞান ও অনুধাবনমূলক প্রশ্ন */}
                            <div className={cn(
                              "flex items-center justify-between p-2.5 rounded-lg border transition-all",
                              aiQuestionTypes.knowledge ? "bg-white border-purple-300 shadow-xs" : "bg-slate-50/60 border-slate-200 opacity-60"
                            )}>
                              <label className="flex items-center gap-2 cursor-pointer select-none">
                                <Checkbox
                                  checked={aiQuestionTypes.knowledge}
                                  onCheckedChange={(c) => setAiQuestionTypes(prev => ({ ...prev, knowledge: !!c }))}
                                />
                                <span className="text-xs font-black text-slate-800">
                                  {(() => {
                                    const cat = getSubjectCategory(aiAssistantSubject || '');
                                    if (cat === 'bangla_2nd') return '❓ ব্যাকরণিক নিয়ম ও উদাহরণ প্রশ্ন';
                                    if (cat === 'english_1st' || cat === 'english_2nd') return '❓ Short Answer / Matching';
                                    return '❓ জ্ঞান ও অনুধাবনমূলক';
                                  })()}
                                </span>
                              </label>
                              {aiQuestionTypes.knowledge && (
                                <div className="flex items-center gap-1">
                                  <Button
                                    type="button"
                                    variant="outline"
                                    size="icon"
                                    className="h-6 w-6 rounded-md hover:bg-purple-50"
                                    onClick={() => setAiQuestionTypes(prev => ({ ...prev, knowledgeCount: Math.max(1, prev.knowledgeCount - 1) }))}
                                  >
                                    <Minus className="w-3 h-3 text-purple-700" />
                                  </Button>
                                  <Input
                                    type="number"
                                    min={1}
                                    max={30}
                                    value={aiQuestionTypes.knowledgeCount}
                                    onChange={(e) => {
                                      const val = parseInt(e.target.value) || 1;
                                      setAiQuestionTypes(prev => ({ ...prev, knowledgeCount: val }));
                                    }}
                                    className="h-6 w-10 text-center font-bold text-xs p-0 no-arrows border-purple-200"
                                  />
                                  <Button
                                    type="button"
                                    variant="outline"
                                    size="icon"
                                    className="h-6 w-6 rounded-md hover:bg-purple-50"
                                    onClick={() => setAiQuestionTypes(prev => ({ ...prev, knowledgeCount: Math.min(30, prev.knowledgeCount + 1) }))}
                                  >
                                    <Plus className="w-3 h-3 text-purple-700" />
                                  </Button>
                                  <span className="text-[11px] font-bold text-slate-500 ml-1">টি</span>
                                </div>
                              )}
                            </div>

                            {/* শূন্যস্থান পূরণ */}
                            <div className={cn(
                              "flex items-center justify-between p-2.5 rounded-lg border transition-all col-span-1 sm:col-span-2",
                              aiQuestionTypes.fillInBlanks ? "bg-white border-purple-300 shadow-xs" : "bg-slate-50/60 border-slate-200 opacity-60"
                            )}>
                              <label className="flex items-center gap-2 cursor-pointer select-none">
                                <Checkbox
                                  checked={aiQuestionTypes.fillInBlanks}
                                  onCheckedChange={(c) => setAiQuestionTypes(prev => ({ ...prev, fillInBlanks: !!c }))}
                                />
                                <span className="text-xs font-black text-slate-800">
                                  {(() => {
                                    const cat = getSubjectCategory(aiAssistantSubject || '');
                                    if (cat === 'bangla_2nd') return '✏️ শুদ্ধিকরণ / শূন্যস্থান / সন্ধি-সমাস বিচ্ছেদ';
                                    if (cat === 'english_1st' || cat === 'english_2nd') return '✏️ Gap Filling (Cloze Test with/without Clues)';
                                    return '✏️ শূন্যস্থান পূরণ';
                                  })()}
                                </span>
                              </label>
                              {aiQuestionTypes.fillInBlanks && (
                                <div className="flex items-center gap-1">
                                  <Button
                                    type="button"
                                    variant="outline"
                                    size="icon"
                                    className="h-6 w-6 rounded-md hover:bg-purple-50"
                                    onClick={() => setAiQuestionTypes(prev => ({ ...prev, fillInBlanksCount: Math.max(1, prev.fillInBlanksCount - 1) }))}
                                  >
                                    <Minus className="w-3 h-3 text-purple-700" />
                                  </Button>
                                  <Input
                                    type="number"
                                    min={1}
                                    max={30}
                                    value={aiQuestionTypes.fillInBlanksCount}
                                    onChange={(e) => {
                                      const val = parseInt(e.target.value) || 1;
                                      setAiQuestionTypes(prev => ({ ...prev, fillInBlanksCount: val }));
                                    }}
                                    className="h-6 w-10 text-center font-bold text-xs p-0 no-arrows border-purple-200"
                                  />
                                  <Button
                                    type="button"
                                    variant="outline"
                                    size="icon"
                                    className="h-6 w-6 rounded-md hover:bg-purple-50"
                                    onClick={() => setAiQuestionTypes(prev => ({ ...prev, fillInBlanksCount: Math.min(30, prev.fillInBlanksCount + 1) }))}
                                  >
                                    <Plus className="w-3 h-3 text-purple-700" />
                                  </Button>
                                  <span className="text-[11px] font-bold text-slate-500 ml-1">টি</span>
                                </div>
                              )}
                            </div>
                          </div>
                          <div className="pt-1">
                            <label className="flex items-start gap-2.5 p-2.5 rounded-lg border border-emerald-300 bg-emerald-50/60 cursor-pointer select-none">
                              <Checkbox
                                checked={aiAssistantIncludeAnswers}
                                onCheckedChange={(c) => setAiAssistantIncludeAnswers(!!c)}
                                className="mt-0.5"
                              />
                              <div>
                                <span className="text-xs font-black text-emerald-950 block">
                                  ✅ উত্তরসহ তৈরি করুন (সহজ ভাষায় ও পূর্ণ-নম্বর উপযোগী উত্তর)
                                </span>
                                <span className="text-[11px] font-bold text-emerald-800">
                                  টিক দিলে শুধু তৈরিকৃত প্রশ্নগুলোর সংক্ষিপ্ত ও সহজ উত্তর (ক=১, খ=২, গ=৩, ঘ=৪ ও গণিতে পূর্ণ নম্বর মান অনুযায়ী) সাথে যুক্ত হবে।
                                </span>
                              </div>
                            </label>
                          </div>
                        </div>
                      ) : (
                        /* লেকচার নোট ও সারসংক্ষেপের ধরণ (একসাথে একাধিক নির্বাচনযোগ্য) */
                        <div className="space-y-1.5">
                          <label className="text-xs font-black text-slate-700">নোট ও সারসংক্ষেপের ধরণ (একাধিক সিলেক্ট করা যাবে)</label>
                          <div className="grid grid-cols-1 sm:grid-cols-2 gap-1.5 p-2.5 rounded-lg border border-purple-200 bg-slate-50">
                            {(() => {
                              const cat = getSubjectCategory(aiAssistantSubject || '');
                              const opts = [
                                {
                                  id: 'bullet_points' as const,
                                  label: cat === 'bangla_2nd'
                                    ? '📌 ব্যাকরণিক মূল সূত্র ও সংক্ষিপ্ত নিয়মাবলি'
                                    : (cat === 'english_1st' || cat === 'english_2nd')
                                      ? '📌 Key Rules, Summary & Vocabulary Notes'
                                      : '📌 গুরুত্বপূর্ণ বুলেট পয়েন্ট ও সারসংক্ষেপ',
                                },
                                {
                                  id: 'detailed' as const,
                                  label: cat === 'bangla_2nd'
                                    ? '📖 পাঠ্যবই ও প্রমিত নিয়ম অনুযায়ী বিস্তারিত আলোচনা'
                                    : (cat === 'english_1st' || cat === 'english_2nd')
                                      ? '📖 Detailed Grammar Rules & Passage Explanation'
                                      : '📖 বিস্তারিত সহজ আলোচনা',
                                },
                                {
                                  id: 'qa' as const,
                                  label: cat === 'bangla_2nd'
                                    ? '❓ বোর্ড ও অনুশীলনী প্রশ্নোত্তর'
                                    : (cat === 'english_1st' || cat === 'english_2nd')
                                      ? '❓ Worked Examples & Q&A Practice'
                                      : '❓ জ্ঞান ও অনুধাবনমূলক প্রশ্নোত্তর',
                                },
                                {
                                  id: 'formula_examples' as const,
                                  label: cat === 'bangla_2nd'
                                    ? '📐 ব্যাকরণিক কাঠামো, ছক ও পর্যাপ্ত উদাহরণ'
                                    : (cat === 'english_1st' || cat === 'english_2nd')
                                      ? '📐 Sentence Structures, Rules & Worked Examples'
                                      : '📐 গাণিতিক সূত্র ও উদাহরণ সমস্যা',
                                },
                              ];
                              return opts.map((opt) => {
                                const checked = aiAssistantNoteTypes.includes(opt.id);
                                return (
                                  <label key={opt.id} className="flex items-center gap-2 text-[11px] font-bold text-slate-800 cursor-pointer hover:bg-purple-50 px-1.5 py-1 rounded select-none">
                                    <Checkbox
                                      checked={checked}
                                      onCheckedChange={(c) => {
                                        setAiAssistantNoteTypes((prev) => {
                                          let next: typeof prev;
                                          if (c) next = prev.includes(opt.id) ? prev : [...prev, opt.id];
                                          else {
                                            const filtered = prev.filter((x) => x !== opt.id);
                                            next = filtered.length > 0 ? filtered : [opt.id];
                                          }
                                          setAiAssistantType(next[0]);
                                          return next;
                                        });
                                      }}
                                    />
                                    <span className="leading-tight">{opt.label}</span>
                                  </label>
                                );
                              });
                            })()}
                          </div>

                          {/* নির্দিষ্ট টপিক (ঐচ্ছিক) */}
                          <div className="space-y-1 pt-1">
                            <label className="text-[11px] font-black text-slate-700">🎯 নির্দিষ্ট টপিক / অংশ (ঐচ্ছিক):</label>
                            <Input
                              value={aiNoteOptions.focusTopic}
                              onChange={(e) => setAiNoteOptions(prev => ({ ...prev, focusTopic: e.target.value }))}
                              placeholder="যেমন: সেটের প্রকারভেদ বা নিউটনের ২য় সূত্র (খালি রাখলে পুরো অধ্যায়)"
                              className="h-8 text-xs font-bold bg-slate-50 border-purple-200"
                            />
                          </div>

                          {/* নোটের ব্যাপ্তি ও ভাষার ধরন */}
                          <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5 pt-1">
                            <div className="space-y-1">
                              <label className="text-[11px] font-black text-slate-700">📏 নোটের ব্যাপ্তি / গভীরতা:</label>
                              <Select
                                value={aiNoteOptions.length}
                                onValueChange={(v: 'short' | 'standard' | 'detailed') => setAiNoteOptions(prev => ({ ...prev, length: v }))}
                              >
                                <SelectTrigger className="h-8 text-xs font-bold bg-slate-50 border-purple-200">
                                  <SelectValue />
                                </SelectTrigger>
                                <SelectContent className="z-[160]">
                                  <SelectItem value="short" className="text-xs font-bold">⚡ সংক্ষিপ্ত রিভিশন (১–২ পাতা)</SelectItem>
                                  <SelectItem value="standard" className="text-xs font-bold">📘 আদর্শ লেকচার শিট (৩–৫ পাতা)</SelectItem>
                                  <SelectItem value="detailed" className="text-xs font-bold">📚 বিস্তারিত সেলফ-স্টাডি (৬+ পাতা)</SelectItem>
                                </SelectContent>
                              </Select>
                            </div>
                            <div className="space-y-1">
                              <label className="text-[11px] font-black text-slate-700">🗣️ ভাষার ধরন:</label>
                              <Select
                                value={aiNoteOptions.tone}
                                onValueChange={(v: 'simple' | 'academic') => setAiNoteOptions(prev => ({ ...prev, tone: v }))}
                              >
                                <SelectTrigger className="h-8 text-xs font-bold bg-slate-50 border-purple-200">
                                  <SelectValue />
                                </SelectTrigger>
                                <SelectContent className="z-[160]">
                                  <SelectItem value="simple" className="text-xs font-bold">💡 সহজ ও প্রাঞ্জল (নিজে বোঝার মতো)</SelectItem>
                                  <SelectItem value="academic" className="text-xs font-bold">🎓 একাডেমিক ও বোর্ড স্ট্যান্ডার্ড</SelectItem>
                                </SelectContent>
                              </Select>
                            </div>
                          </div>

                          {/* নোটের উপাদান চেকলিস্ট */}
                          <div className="p-2.5 rounded-lg border border-purple-200 bg-purple-50/40 space-y-2">
                            <label className="text-[11px] font-black text-purple-900 block">✅ নোটে যা যা যুক্ত থাকবে:</label>
                            <div className="grid grid-cols-1 sm:grid-cols-2 gap-1.5 text-xs font-bold text-slate-700">
                              <label className="flex items-center gap-2 cursor-pointer">
                                <Checkbox checked={aiNoteOptions.includeDiagrams} onCheckedChange={(c) => setAiNoteOptions(prev => ({ ...prev, includeDiagrams: !!c }))} />
                                <span>পাঠ্যবইয়ের অরিজিনাল চিত্র</span>
                              </label>
                              <label className="flex items-center gap-2 cursor-pointer">
                                <Checkbox checked={aiNoteOptions.includeRealLifeExamples} onCheckedChange={(c) => setAiNoteOptions(prev => ({ ...prev, includeRealLifeExamples: !!c }))} />
                                <span>বাস্তব ও বিজ্ঞানসম্মত উদাহরণ</span>
                              </label>
                              <label className="flex items-center gap-2 cursor-pointer">
                                <Checkbox checked={aiNoteOptions.includeFormulasBox} onCheckedChange={(c) => setAiNoteOptions(prev => ({ ...prev, includeFormulasBox: !!c }))} />
                                <span>মূল সূত্র ও শর্টকাট টিপস বক্স</span>
                              </label>
                              <label className="flex items-center gap-2 cursor-pointer">
                                <Checkbox checked={aiNoteOptions.includeComparisonTable} onCheckedChange={(c) => setAiNoteOptions(prev => ({ ...prev, includeComparisonTable: !!c }))} />
                                <span>তুলনামূলক ছক / পার্থক্য টেবিল</span>
                              </label>
                              <label className="flex items-center gap-2 cursor-pointer">
                                <Checkbox checked={aiNoteOptions.includeSolvedProblems} onCheckedChange={(c) => setAiNoteOptions(prev => ({ ...prev, includeSolvedProblems: !!c }))} />
                                <span>সমাধানকৃত সমস্যা ও বাড়ির কাজ</span>
                              </label>
                              <label className="flex items-center gap-2 cursor-pointer">
                                <Checkbox checked={aiNoteOptions.includeBoardMistakes} onCheckedChange={(c) => setAiNoteOptions(prev => ({ ...prev, includeBoardMistakes: !!c }))} />
                                <span>বোর্ডের সাধারণ ভুল ও সতর্কতা</span>
                              </label>
                            </div>
                          </div>

                          {/* বিশেষ নির্দেশনা */}
                          <div className="space-y-1">
                            <label className="text-[11px] font-black text-slate-700">✍️ বিশেষ নির্দেশনা (ঐচ্ছিক):</label>
                            <Input
                              value={aiAssistantPrompt}
                              onChange={(e) => setAiAssistantPrompt(e.target.value)}
                              placeholder="যেমন: সংজ্ঞাগুলো বক্স করে দিবে এবং প্রতিটি সূত্রে একক-মাত্রা উল্লেখ করবে"
                              className="h-8 text-xs font-bold bg-slate-50 border-purple-200"
                            />
                          </div>
                        </div>
                      )}


                    </div>

                    <DialogFooter className="gap-2 sm:gap-0 border-t pt-3">
                      <Button variant="outline" size="sm" onClick={() => setAiAssistantOpen(false)} className="font-bold">
                        বাতিল
                      </Button>
                      <Button
                        onClick={handleAiExpandContent}
                        disabled={isAiExpanding || (aiAssistantMode === 'questions' && totalAiQuestionsCount === 0)}
                        className="font-bold bg-gradient-to-r from-purple-600 to-indigo-600 hover:from-purple-700 hover:to-indigo-700 text-white gap-2 shadow-sm"
                      >
                        {isAiExpanding ? <Loader2 className="w-4 h-4 animate-spin" /> : <Sparkles className="w-4 h-4 text-amber-300" />}
                        {isAiExpanding ? "প্রশ্ন তৈরি হচ্ছে..." : "এডিটরে যুক্ত করুন"}
                      </Button>
                    </DialogFooter>
                  </DialogContent>                </Dialog>

                {/* AI Lecture Sheet Dialog */}
                <Dialog open={aiModalOpen} onOpenChange={setAiModalOpen}>
                  <DialogContent className="font-kalpurush max-w-md bg-white border-2 border-emerald-200">
                    <DialogHeader>
                      <DialogTitle className="text-lg font-black flex items-center gap-2 text-emerald-950">
                        <BrainCircuit className="h-5 w-5 text-emerald-600" /> AI লেকচার শিট জেনারেটর
                      </DialogTitle>
                    </DialogHeader>
                    <div className="space-y-3 py-2">
                      <p className="text-xs text-slate-600 font-bold">
                        সার্ভারের নির্ধারিত বিষয় ও অধ্যায় সিলেক্ট করে এক ক্লিকে সম্পূর্ণ শিট তৈরি করুন।
                      </p>

                      {/* 1. Sheet Type Dropdown */}
                      <div className="space-y-1">
                        <label className="text-xs font-bold text-slate-700">শিটের ধরণ</label>
                        <Select value={aiSheetType} onValueChange={(v: any) => setAiSheetType(v)}>
                          <SelectTrigger className="h-9 font-black text-xs bg-slate-50 border-emerald-300">
                            <SelectValue />
                          </SelectTrigger>
                          <SelectContent>
                            {(() => {
                              const cat = getSubjectCategory(aiSubject || '');
                              return (
                                <>
                                  <SelectItem value="lecture_sheet" className="font-bold text-xs">
                                    {cat === 'bangla_2nd'
                                      ? '📖 ব্যাকরণ ও নির্মিতি লেকচার শিট (পাঠ্যবই নিয়মসহ)'
                                      : cat === 'english_1st'
                                        ? '📖 English 1st Lecture Sheet (Passage + Vocab + Writing)'
                                        : cat === 'english_2nd'
                                          ? '📖 English 2nd Grammar & Composition Sheet'
                                          : '📖 লেকচার শিট (হ্যান্ডআউট)'}
                                  </SelectItem>
                                  <SelectItem value="creative" className="font-bold text-xs">
                                    {cat === 'bangla_2nd'
                                      ? '📝 নির্মিতি ও ব্যাকরণ প্রশ্নপত্র (সৃজনশীল নয়)'
                                      : cat === 'english_1st'
                                        ? '📝 Reading & Writing Test Paper'
                                        : cat === 'english_2nd'
                                          ? '📝 Grammar & Composition Test Paper'
                                          : '📝 সৃজনশীল প্রশ্নপত্র'}
                                  </SelectItem>
                                  <SelectItem value="model_test" className="font-bold text-xs">
                                    {cat === 'bangla_2nd'
                                      ? '🏆 পূর্ণাঙ্গ বাংলা ২য় মডেল টেস্ট (ব্যাকরণ + নির্মিতি)'
                                      : cat === 'english_1st' || cat === 'english_2nd'
                                        ? '🏆 Full NCTB Board Model Test'
                                        : '🏆 মডেল টেস্ট প্রশ্নপত্র'}
                                  </SelectItem>
                                  <SelectItem value="mcq" className="font-bold text-xs">
                                    {cat === 'bangla_2nd'
                                      ? '🔘 ব্যাকরণ বহুনির্বাচনি (MCQ)'
                                      : '🔘 বহুনির্বাচনী প্রশ্ন (MCQ)'}
                                  </SelectItem>
                                  <SelectItem value="answer_key" className="font-bold text-xs">✅ উত্তরমালা ও সমাধান</SelectItem>
                                </>
                              );
                            })()}
                          </SelectContent>
                        </Select>
                      </div>

                      {/* 2. Class Dropdown */}
                      <div className="space-y-1">
                        <label className="text-xs font-bold text-slate-700">শ্রেণি</label>
                        <Select 
                          value={aiClassId} 
                          onValueChange={(v) => {
                            setAiClassId(v);
                            const availableSubs = getSubjectsForClass(v);
                            if (availableSubs.length > 0) {
                              setAiSubject(availableSubs[0]);
                              const chaps = getChaptersForSubject(v, availableSubs[0]);
                              if (chaps.length > 0) setAiChapter(chaps[0]);
                            }
                          }}
                        >
                          <SelectTrigger className="h-9 font-bold text-xs">
                            <SelectValue placeholder="শ্রেণি নির্বাচন করুন" />
                          </SelectTrigger>
                          <SelectContent>
                            {CLASSES.map((c) => (
                              <SelectItem key={c.id} value={c.id} className="font-bold text-xs">
                                {c.label} শ্রেণি
                              </SelectItem>
                            ))}
                          </SelectContent>
                        </Select>
                      </div>

                      {/* 3. Subject Dropdown */}
                      <div className="space-y-1">
                        <label className="text-xs font-bold text-slate-700">বিষয়</label>
                        <Select 
                          value={aiSubject} 
                          onValueChange={(v) => {
                            setAiSubject(v);
                            const chaps = getChaptersForSubject(aiClassId, v);
                            if (chaps.length > 0) setAiChapter(chaps[0]);
                          }}
                        >
                          <SelectTrigger className="h-9 font-bold text-xs">
                            <SelectValue placeholder="বিষয় নির্বাচন করুন" />
                          </SelectTrigger>
                          <SelectContent>
                            {getSubjectsForClass(aiClassId).map((s) => (
                              <SelectItem key={s} value={s} className="font-bold text-xs">
                                {s}
                              </SelectItem>
                            ))}
                          </SelectContent>
                        </Select>
                      </div>

                      {/* 4. Chapter Dropdown from Server Constants */}
                      <div className="space-y-1">
                        <label className="text-xs font-bold text-slate-700">অধ্যায় নির্বাচন *</label>
                        {getChaptersForSubject(aiClassId, aiSubject).length > 0 ? (
                          <Select value={aiChapter} onValueChange={setAiChapter}>
                            <SelectTrigger className="h-9 font-black text-xs border-emerald-400 bg-emerald-50/50">
                              <SelectValue placeholder="অধ্যায় বেছে নিন" />
                            </SelectTrigger>
                            <SelectContent className="max-h-64">
                              {getChaptersForSubject(aiClassId, aiSubject).map((ch) => (
                                <SelectItem key={ch} value={ch} className="font-bold text-xs">
                                  {ch}
                                </SelectItem>
                              ))}
                            </SelectContent>
                          </Select>
                        ) : (
                          <Input
                            placeholder="যেমন: ১ম অধ্যায়, ২য় অধ্যায়..."
                            value={aiChapter}
                            onChange={(e) => setAiChapter(e.target.value)}
                            className="h-9 text-xs font-bold border-emerald-300"
                          />
                        )}
                      </div>

                      {/* 5. Specific Topic / Subtopic (Optional) */}
                      <div className="space-y-1">
                        <label className="text-xs font-bold text-slate-700">নির্দিষ্ট টপিক বা ফোকাস (ঐচ্ছিক)</label>
                        <Input
                          placeholder="যেমন: নিউটনের ৩য় সূত্র ও ভরবেগের নিত্যতা..."
                          value={aiCustomTopic}
                          onChange={(e) => setAiCustomTopic(e.target.value)}
                          className="h-9 text-xs font-bold"
                        />
                      </div>
                    </div>
                    <DialogFooter className="gap-2 sm:gap-0">
                      <Button variant="outline" size="sm" onClick={() => setAiModalOpen(false)}>
                        বাতিল
                      </Button>
                      <Button
                        onClick={handleGenerateAiSheet}
                        disabled={aiGenerating || !aiClassId || !aiSubject || !aiChapter.trim()}
                        className="bg-emerald-600 hover:bg-emerald-700 text-white font-black text-xs"
                      >
                        {aiGenerating ? (
                          <>
                            <Loader2 className="h-3.5 w-3.5 mr-1.5 animate-spin" /> তৈরি হচ্ছে...
                          </>
                        ) : (
                          'তৈরি করুন'
                        )}
                      </Button>
                    </DialogFooter>
                  </DialogContent>
                </Dialog>

                <div className="space-y-2">
                  <label className="text-sm font-semibold">শিটের ধরণ</label>
                  <Select onValueChange={v => setData(prev => ({...prev, type: v}))} value={data.type}>
                    <SelectTrigger className="font-bold"><SelectValue placeholder="ধরণ নির্বাচন" /></SelectTrigger>
                    <SelectContent>
                      {(() => {
                        const cat = getSubjectCategory(data.subject || '');
                        return (
                          <>
                            <SelectItem value="lecture_sheet">
                              {cat === 'bangla_2nd' ? 'লেকচার শিট (ব্যাকরণ ও নির্মিতি)' : 'লেকচার শিট'}
                            </SelectItem>
                            <SelectItem value="creative">
                              {cat === 'bangla_2nd'
                                ? 'ব্যাকরণ ও নির্মিতি প্রশ্ন'
                                : cat === 'english_1st'
                                  ? 'Reading & Writing Test'
                                  : cat === 'english_2nd'
                                    ? 'Grammar & Composition Test'
                                    : 'সৃজনশীল প্রশ্ন'}
                            </SelectItem>
                            <SelectItem value="mcq">বহুনির্বাচনী প্রশ্ন</SelectItem>
                            <SelectItem value="model_test">মডেল টেস্ট</SelectItem>
                            <SelectItem value="answer_key">উত্তরমালা</SelectItem>
                          </>
                        );
                      })()}
                    </SelectContent>
                  </Select>
                </div>
                <div className="space-y-2">
                  <label className="text-sm font-semibold">প্রতিষ্ঠানের নাম</label>
                  <Input value={data.institution || ''} onChange={e => setData(prev => ({...prev, institution: e.target.value}))} />
                </div>
                <div className="space-y-2">
                  <label className="text-sm font-semibold">শ্রেণি</label>
                  <Select onValueChange={v => setData(prev => ({...prev, classId: v}))} value={data.classId}>
                    <SelectTrigger className="font-bold"><SelectValue placeholder="শ্রেণি" /></SelectTrigger>
                    <SelectContent>
                      {CLASSES.map(c => <SelectItem key={c.id} value={c.id}>{c.label} শ্রেণি</SelectItem>)}
                    </SelectContent>
                  </Select>
                </div>
                <div className="space-y-2">
                  <label className="text-sm font-semibold">বিষয়</label>
                  <Select onValueChange={v => setData(prev => ({...prev, subject: v}))} value={data.subject} disabled={!data.classId}>
                    <SelectTrigger className="font-bold"><SelectValue placeholder="বিষয়" /></SelectTrigger>
                    <SelectContent>
                      {subjects.map(s => <SelectItem key={s} value={s}>{s}</SelectItem>)}
                    </SelectContent>
                  </Select>
                </div>
                <div className="space-y-2">
                  <label className="text-sm font-semibold">টপিক / শিরোনাম</label>
                  {chapters.length > 0 ? (
                    <Select onValueChange={v => setData(prev => ({...prev, topic: v}))} value={data.topic}>
                      <SelectTrigger className="font-bold"><SelectValue placeholder="অধ্যায় নির্বাচন করুন" /></SelectTrigger>
                      <SelectContent>
                        {chapters.map(ch => <SelectItem key={ch} value={ch}>{ch}</SelectItem>)}
                      </SelectContent>
                    </Select>
                  ) : (
                    <Input value={data.topic || ''} onChange={e => setData(prev => ({...prev, topic: e.target.value}))} placeholder="যেমন: ৩য় অধ্যায়" />
                  )}
                </div>
              </CardContent>
            </Card>

            <div className="space-y-3">
              <Button
                onClick={() => {
                  const p = new URLSearchParams(window.location.search);
                  p.set('print', 'true');
                  if (editId) p.set('id', editId);
                  router.push(`${window.location.pathname}?${p.toString()}`);
                }}
                disabled={activeCreationMode === 'pdf'}
                className="w-full gap-1.5 font-black min-h-[44px] h-auto py-2 px-3 bg-indigo-600 hover:bg-indigo-700 text-white shadow-md text-xs whitespace-normal text-center leading-tight"
              >
                <Printer className="w-4 h-4 text-white shrink-0" /> <span>এডিটর ও প্রিন্ট প্রিভিউতে যান (সেভ ও PDF তৈরি) ↗</span>
              </Button>
            </div>
          </aside>

          <div className="flex-1 w-full min-w-0 space-y-6 lg:h-full lg:overflow-y-auto no-scrollbar pb-10">
            <Tabs value={activeCreationMode} onValueChange={(v: any) => setActiveCreationMode(v)} className="w-full">
              <TabsList className="grid w-full grid-cols-2 mb-4 bg-secondary/50 p-1 h-auto min-h-[48px]">
                <TabsTrigger value="text" className="gap-1.5 font-bold min-h-[40px] px-2 text-xs sm:text-sm whitespace-normal text-center leading-tight">
                  <Edit3 className="w-3.5 h-3.5 sm:w-4 sm:h-4 shrink-0" /> <span>এডিটর ব্যবহার করুন</span>
                </TabsTrigger>
                <TabsTrigger value="pdf" className="gap-1.5 font-bold min-h-[40px] px-2 text-xs sm:text-sm whitespace-normal text-center leading-tight">
                  <FileType className="w-3.5 h-3.5 sm:w-4 sm:h-4 shrink-0" /> <span>ফাইল আপলোড (PDF/Word)</span>
                </TabsTrigger>
              </TabsList>

              <TabsContent value="text" className="animate-in fade-in duration-300">
                <Card className="shadow-md border-2 border-indigo-100 overflow-hidden">
                  <CardHeader className="bg-slate-50 border-b p-3 sm:px-5 flex flex-col gap-3">
                    <div className="flex items-center gap-2 min-w-0">
                      <BookOpen className="w-4 h-4 text-primary shrink-0" />
                      <span className="text-sm font-black text-slate-800 truncate">কন্টেন্ট এডিটর (প্রিন্ট লেআউট ভিউ)</span>
                    </div>

                    <div className="grid grid-cols-2 sm:flex sm:flex-wrap items-center gap-2 w-full sm:w-auto">
                      {/* View Mode Toggle: Visual vs Code */}
                      {/* Voice Typing */}
                      <Button
                        type="button"
                        onClick={toggleVoiceTyping}
                        size="sm"
                        className={cn(
                          "h-8 px-2.5 gap-1.5 font-bold transition-all text-xs shrink-0 whitespace-nowrap",
                          isVoiceListening
                            ? "bg-rose-600 hover:bg-rose-700 text-white animate-pulse shadow-md"
                            : "bg-slate-50 hover:bg-slate-100 text-slate-700 border border-slate-300"
                        )}
                        title="মাইক্রোফোনে বাংলায় কথা বলে সরাসরি টাইপ করুন"
                      >
                        {isVoiceListening ? <Mic className="w-3.5 h-3.5 text-white animate-ping shrink-0" /> : <Mic className="w-3.5 h-3.5 text-rose-600 shrink-0" />}
                        {isVoiceListening ? "রেকর্ডিং হচ্ছে..." : "ভয়েস টাইপিং"}
                      </Button>

                      {/* AI Assistant */}
                      <Button
                        type="button"
                        onClick={handleOpenAiAssistant}
                        size="sm"
                        className="h-8 px-2.5 gap-1.5 font-bold text-xs bg-gradient-to-r from-purple-600 to-indigo-600 hover:from-purple-700 hover:to-indigo-700 text-white shadow-xs shrink-0 whitespace-nowrap"
                        title="টপিক অনুযায়ী AI দিয়ে কন্টেন্ট সম্প্রসারণ করুন"
                      >
                        <Sparkles className="w-3.5 h-3.5 text-amber-300 animate-spin shrink-0" /> AI সহকারী
                      </Button>

                      <input type="file" ref={ocrInputRef} className="hidden" accept="image/*,application/pdf" onChange={handleOCR} />
                      <Button onClick={() => ocrInputRef.current?.click()} disabled={isScanning} variant="outline" size="sm" className="h-8 px-2.5 gap-1.5 border-indigo-600 text-indigo-700 font-bold text-xs shrink-0 whitespace-nowrap">
                        {isScanning ? <Loader2 className="w-3.5 h-3.5 animate-spin shrink-0" /> : <ScanText className="w-3.5 h-3.5 shrink-0" />} এআই স্ক্যান
                      </Button>

                      <Button
                        type="button"
                        onClick={() => setClearConfirmOpen(true)}
                        variant="outline"
                        size="sm"
                        className="h-8 px-2.5 gap-1.5 border-rose-300 text-rose-600 hover:bg-rose-50 font-bold text-xs shrink-0 whitespace-nowrap"
                        title="ক্যানভাসের লেখা ক্লিয়ার করুন"
                      >
                        <Trash2 className="w-3.5 h-3.5 shrink-0" /> ক্লিয়ার
                      </Button>
                    </div>
                  </CardHeader>

                  <CardContent className="p-4 sm:p-6 bg-slate-100/50 min-h-[650px]">
                    {editorViewMode === 'visual' ? (
                      /* 1. Live Visual Print-Style Layout Editor */
                      <div className="bg-white rounded-xl border-2 border-slate-200 shadow-lg p-6 sm:p-10 font-kalpurush min-h-[600px] text-slate-900 leading-relaxed">
                        <div
                          contentEditable
                          suppressContentEditableWarning
                          onBlur={(e) => {
                            const newHtml = e.currentTarget.innerHTML;
                            setData((prev) => ({ ...prev, content: newHtml }));
                          }}
                          className="outline-none focus:ring-2 focus:ring-indigo-300 rounded-lg p-2 min-h-[550px] space-y-3 prose max-w-none text-base"
                          dangerouslySetInnerHTML={{
                            __html: formatMath(data.content || '')
                          }}
                        />
                      </div>
                    ) : (
                      /* 2. Raw HTML / Source Code Editor */
                      <div className="bg-slate-900 rounded-xl p-4 shadow-inner">
                        <Textarea 
                          placeholder="HTML বা টেক্সট লিখুন..." 
                          value={data.content || ''} 
                          onChange={e => setData(prev => ({ ...prev, content: e.target.value }))} 
                          className="min-h-[580px] font-mono text-sm leading-relaxed text-emerald-400 bg-transparent border-none focus-visible:ring-0 shadow-none p-0 resize-y" 
                        />
                      </div>
                    )}
                  </CardContent>
                </Card>
              </TabsContent>

              <TabsContent value="pdf" className="animate-in fade-in duration-300">
                <Card className="shadow-md border-indigo-100 border-2">
                  <CardHeader className="bg-indigo-50/50 border-b">
                    <CardTitle className="text-lg flex items-center gap-2 font-bold text-indigo-700">
                      <FileUp className="w-6 h-6" /> সরাসরি ফাইল আপলোড (PDF/Word)
                    </CardTitle>
                    <CardDescription className="font-bold">আপনার তৈরিকৃত পিডিএফ বা ওয়ার্ড ফাইলটি এখানে সিলেক্ট করে সরাসরি আপলোড করুন।</CardDescription>
                  </CardHeader>
                  <CardContent className="py-10 flex flex-col items-center justify-center space-y-6">
                    <div 
                      onClick={() => !uploading && fileInputRef.current?.click()}
                      className="w-full max-w-md border-2 border-dashed border-indigo-300 rounded-3xl p-10 flex flex-col items-center justify-center gap-4 bg-indigo-50/20 hover:bg-indigo-50/40 transition-all cursor-pointer group"
                    >
                      <div className="w-20 h-20 rounded-full bg-indigo-100 flex items-center justify-center text-indigo-600 group-hover:scale-110 transition-transform">
                        <FileType className="w-10 h-10" />
                      </div>
                      <div className="text-center">
                        <p className="font-black text-indigo-800 text-lg">{uploadFile ? uploadFile.name : 'ফাইল নির্বাচন করুন'}</p>
                        <p className="text-xs text-muted-foreground font-bold mt-1">ফাইল সাইজ ১ এমবি এর কম হওয়া বাঞ্ছনীয়</p>
                      </div>
                      <input type="file" ref={fileInputRef} className="hidden" accept=".pdf,.doc,.docx" onChange={e => setUploadFile(e.target.files?.[0] || null)} />
                    </div>

                    {uploading && (
                      <div className="w-full max-w-md space-y-2">
                        <div className="flex justify-between text-xs font-black text-indigo-600">
                          <span>প্রসেসিং ও আপলোড হচ্ছে...</span>
                          <span>{uploadProgress}%</span>
                        </div>
                        <Progress value={uploadProgress} className="h-2" />
                      </div>
                    )}

                    <Button 
                      onClick={handleFileUpload} 
                      disabled={uploading || !uploadFile || !data.classId || !data.subject} 
                      className="w-full max-w-md h-12 text-lg font-black bg-indigo-600 hover:bg-indigo-700 shadow-lg gap-2"
                    >
                      {uploading ? <Loader2 className="w-5 h-5 animate-spin" /> : <Save className="w-5 h-5" />}
                      ফাইল আপলোড ও সেভ করুন
                    </Button>
                  </CardContent>
                </Card>
              </TabsContent>
            </Tabs>
          </div>
        </div>
      </div>

      {isPrintMode && (
        <div className="print-view-container flex flex-col h-screen fixed inset-0 top-0 left-0 bg-slate-100 z-[40] font-kalpurush overflow-hidden">
          <header className="no-print bg-white border-b shrink-0 shadow-sm z-50 select-none">
            {/* Tier 1 / Main Row: Always fits cleanly on both mobile & desktop without overlapping */}
            <div className="min-h-11 md:min-h-12 flex items-center justify-between gap-1.5 sm:gap-2 px-2 sm:px-3 py-1 w-full max-w-full overflow-hidden">
              {/* Left: Sidebar toggle + Back to Editor + Library + Question Bank + Title */}
              <div className="flex items-center gap-1 sm:gap-1.5 min-w-0 flex-1 overflow-hidden">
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
                  onClick={() => {
                    const p = new URLSearchParams(window.location.search);
                    p.delete('print');
                    router.push(`${window.location.pathname}?${p.toString()}`);
                  }}
                  className="h-8 gap-1 font-bold border-indigo-200 text-indigo-800 bg-indigo-50/70 hover:bg-indigo-100 px-2 shrink-0 text-xs"
                  title="মেইন এডিটরে ফিরে যান"
                >
                  <ArrowLeft className="w-3.5 h-3.5" /> <span className="hidden sm:inline">মেইন এডিটর</span>
                </Button>
                <Link href="/my-questions" className="shrink-0">
                  <Button
                    variant="outline"
                    size="sm"
                    className="h-8 gap-1 font-bold border-slate-300 text-slate-700 bg-white hover:bg-slate-50 px-2 shrink-0 text-xs"
                    title="আমার লাইব্রেরিতে যান"
                  >
                    <Library className="w-3.5 h-3.5 text-indigo-600" /> <span className="hidden lg:inline">লাইব্রেরি</span>
                  </Button>
                </Link>
                <Link href="/question-bank" className="shrink-0">
                  <Button
                    variant="outline"
                    size="sm"
                    className="h-8 gap-1 font-bold border-indigo-200 text-indigo-700 bg-white hover:bg-indigo-50 px-2 shrink-0 text-xs"
                    title="প্রশ্ন ব্যাংকে যান"
                  >
                    <BrainCircuit className="w-3.5 h-3.5 text-indigo-600" /> <span className="hidden lg:inline">প্রশ্ন ব্যাংক</span>
                  </Button>
                </Link>
                <h3
                  className="font-bold text-xs hidden xl:block text-slate-800 truncate min-w-0 ml-1"
                  title={`প্রিন্ট প্রিভিউ ও লেআউট${data.topic ? ` - ${data.topic}` : ''}`}
                >
                  প্রিন্ট প্রিভিউ ও লেআউট {data.topic ? `- ${data.topic}` : ''}
                </h3>
              </div>

              {/* Desktop Middle Tools (Font, Zoom, Ruler, Page Count) */}
              <div className="hidden md:flex items-center gap-1 lg:gap-1.5 shrink-0">
                {/* ফন্ট সাইজ কন্ট্রোল */}
                <div className="flex items-center bg-slate-100 rounded-lg p-0.5 border border-slate-200 gap-0.5 shrink-0" title="ফন্ট সাইজ পরিবর্তন করুন">
                  <button
                    type="button"
                    onClick={() => {
                      const newSize = Math.max(6, (parseFloat(fontSizeDraft) || globalFontSize) - 0.5);
                      setFontSizeDraft(String(newSize));
                      handleGlobalFontSizeChange(String(newSize));
                    }}
                    className="p-1 hover:bg-white rounded text-slate-600 transition-colors font-bold text-xs"
                    title="ফন্ট ছোট করুন"
                  >−</button>
                  <input
                    type="number"
                    min={6} max={72} step={0.5}
                    value={fontSizeDraft || globalFontSize}
                    onChange={e => setFontSizeDraft(e.target.value)}
                    onBlur={e => {
                      if (e.target.value) handleGlobalFontSizeChange(e.target.value);
                    }}
                    onKeyDown={e => {
                      if (e.key === 'Enter' && (e.target as HTMLInputElement).value) {
                        handleGlobalFontSizeChange((e.target as HTMLInputElement).value);
                      }
                    }}
                    className="w-10 text-center text-[11px] font-bold bg-transparent border-none outline-none text-slate-800 no-arrows"
                    title="ফন্ট সাইজ লিখুন (pt)"
                  />
                  <span className="text-[9px] text-slate-500 font-bold pr-0.5">pt</span>
                  <button
                    type="button"
                    onClick={() => {
                      const newSize = Math.min(72, (parseFloat(fontSizeDraft) || globalFontSize) + 0.5);
                      setFontSizeDraft(String(newSize));
                      handleGlobalFontSizeChange(String(newSize));
                    }}
                    className="p-1 hover:bg-white rounded text-slate-600 transition-colors font-bold text-xs"
                    title="ফন্ট বড় করুন"
                  >+</button>
                </div>

                {/* জুম কন্ট্রোল */}
                <div className="flex items-center bg-slate-100 rounded-lg p-0.5 border border-slate-200 shrink-0 gap-0.5">
                  <button type="button" onClick={handleFitToScreen} className="text-[11px] font-bold px-1.5 py-0.5 bg-white text-indigo-700 hover:bg-indigo-50 rounded border border-indigo-200 transition-colors shrink-0" title="মোবাইল স্ক্রিনে ফিট করুন">ফিট</button>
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

                {/* রুলার টগল */}
                <Button
                  variant={showRuler ? "secondary" : "ghost"}
                  size="sm"
                  onClick={() => setShowRuler(prev => !prev)}
                  className={cn("h-8 text-xs font-bold gap-1 px-2 shrink-0", showRuler && "bg-indigo-100 text-indigo-700")}
                  title="রুলার দেখান / লুকান"
                >
                  <Ruler className="w-3.5 h-3.5" />
                  <span className="hidden lg:inline">রুলার</span>
                </Button>

                {/* পেজ সংখ্যা ব্যাজ */}
                <div className="text-[11px] font-bold text-slate-600 bg-slate-100 px-2 py-1 rounded-md border border-slate-200 shrink-0 whitespace-nowrap">
                  পাতা: {toBengaliNumber(paginatedPages.length)}
                </div>
              </div>

              {/* Right: Save & Print (ALWAYS 100% visible on both mobile and desktop!) */}
              <div className="flex items-center gap-1 sm:gap-1.5 shrink-0">
                <Button
                  size="sm"
                  onClick={() => {
                    setSaveTarget('library_pdf');
                    handleOpenSaveModal();
                  }}
                  disabled={saving}
                  className="h-8 gap-1 font-bold bg-rose-600 hover:bg-rose-700 text-white px-2 sm:px-2.5 shrink-0 text-xs shadow-xs whitespace-nowrap"
                  title="সরাসরি PDF হিসেবে লাইব্রেরিতে সেভ করুন (এডিটরে যাবে না)"
                >
                  {saving ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <FileText className="w-3.5 h-3.5" />} <span>PDF সেভ</span>
                </Button>
                <Button 
                  size="sm" 
                  onClick={() => {
                    setSaveTarget('both');
                    handleOpenSaveModal();
                  }} 
                  disabled={saving} 
                  className="h-8 gap-1 font-bold bg-green-600 hover:bg-green-700 text-white px-2 sm:px-2.5 shrink-0 text-xs shadow-xs whitespace-nowrap" 
                  title="সেভ ও PDF তৈরি করুন"
                >
                  {saving ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Save className="w-3.5 h-3.5" />} <span>সেভ ও PDF</span>
                </Button>
                <Button 
                  size="sm" 
                  onClick={() => window.print()} 
                  className="h-8 gap-1 font-bold bg-primary hover:bg-primary/90 text-white px-2 sm:px-3 shrink-0 text-xs shadow-xs whitespace-nowrap" 
                  title="প্রিন্ট করুন"
                >
                  <Printer className="w-3.5 h-3.5" /> <span>প্রিন্ট</span>
                </Button>
              </div>
            </div>

            {/* Tier 2 / Mobile-only Formatting & Zoom Bar: 100% visible, horizontally safe */}
            <div className="flex md:hidden items-center justify-between px-2 py-1 bg-slate-50 border-t border-slate-200 text-xs gap-1 overflow-x-auto">
              {/* Mobile Font Size +/- */}
              <div className="flex items-center bg-white rounded-md p-0.5 border border-slate-300 gap-0.5 shrink-0">
                <button
                  type="button"
                  onClick={() => {
                    const newSize = Math.max(6, (parseFloat(fontSizeDraft) || globalFontSize) - 0.5);
                    setFontSizeDraft(String(newSize));
                    handleGlobalFontSizeChange(String(newSize));
                  }}
                  className="p-1 hover:bg-slate-100 rounded text-slate-700 font-black text-xs"
                  title="ফন্ট ছোট করুন"
                >−</button>
                <input
                  type="number"
                  min={6} max={72} step={0.5}
                  value={fontSizeDraft || globalFontSize}
                  onChange={e => setFontSizeDraft(e.target.value)}
                  onBlur={e => {
                    if (e.target.value) handleGlobalFontSizeChange(e.target.value);
                  }}
                  className="w-8 text-center text-[11px] font-bold bg-transparent border-none outline-none text-slate-800 no-arrows"
                  title="ফন্ট সাইজ (pt)"
                />
                <span className="text-[9px] text-slate-500 font-bold pr-0.5">pt</span>
                <button
                  type="button"
                  onClick={() => {
                    const newSize = Math.min(72, (parseFloat(fontSizeDraft) || globalFontSize) + 0.5);
                    setFontSizeDraft(String(newSize));
                    handleGlobalFontSizeChange(String(newSize));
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

          <div className="flex-1 flex overflow-hidden">
            {/* Backdrop on mobile */}
            {sidebarOpen && (
              <div
                className="no-print fixed inset-0 bg-black/40 z-40 md:hidden backdrop-blur-xs transition-opacity"
                onClick={() => setSidebarOpen(false)}
              />
            )}
            {/* ═══════════ স্ট্যান্ডার্ড বাম সাইড মেনুবার ═══════════ */}
            <aside
              className={cn(
                "no-print bg-white border-r flex flex-col shrink-0 transition-all duration-300 font-kalpurush select-none",
                "fixed inset-y-0 left-0 z-50 md:static md:z-30",
                sidebarOpen
                  ? "w-[85vw] max-w-[320px] md:w-80 lg:w-88 shadow-2xl md:shadow-none translate-x-0"
                  : "-translate-x-full md:translate-x-0 md:w-0 md:overflow-hidden md:border-none"
              )}
            >
              {/* Mobile drawer header with close button */}
              <div className="md:hidden flex items-center justify-between px-3 py-2 border-b bg-indigo-900 text-white shrink-0">
                <span className="font-bold text-xs flex items-center gap-1.5">
                  <LayoutIcon className="w-4 h-4 text-amber-300" /> ফরম্যাটিং ও পেজ টুলস
                </span>
                <button
                  type="button"
                  onClick={() => setSidebarOpen(false)}
                  className="p-1 rounded-md hover:bg-white/20 text-white"
                >
                  <X className="w-4 h-4" />
                </button>
              </div>
              {/* সাইড মেনুবার ৪টি ট্যাব */}
              <div className="grid grid-cols-4 border-b bg-slate-50 text-xs font-black p-1 gap-1 shrink-0">
                <button
                  type="button"
                  onClick={() => setSidebarTab('home')}
                  className={cn(
                    "py-2 px-1 rounded-lg transition-all text-center flex flex-col items-center gap-1",
                    sidebarTab === 'home' ? "bg-white text-indigo-700 shadow-xs border border-slate-200" : "text-slate-500 hover:text-slate-800"
                  )}
                >
                  <HomeIcon className="w-4 h-4" />
                  <span className="text-[11px]">হোম</span>
                </button>
                <button
                  type="button"
                  onClick={() => setSidebarTab('layout')}
                  className={cn(
                    "py-2 px-1 rounded-lg transition-all text-center flex flex-col items-center gap-1",
                    sidebarTab === 'layout' ? "bg-white text-indigo-700 shadow-xs border border-slate-200" : "text-slate-500 hover:text-slate-800"
                  )}
                >
                  <LayoutIcon className="w-4 h-4" />
                  <span className="text-[11px]">লেআউট</span>
                </button>
                <button
                  type="button"
                  onClick={() => setSidebarTab('insert')}
                  className={cn(
                    "py-2 px-1 rounded-lg transition-all text-center flex flex-col items-center gap-1",
                    sidebarTab === 'insert' ? "bg-white text-indigo-700 shadow-xs border border-slate-200" : "text-slate-500 hover:text-slate-800"
                  )}
                >
                  <PlusSquare className="w-4 h-4" />
                  <span className="text-[11px]">ইনসার্ট</span>
                </button>
                <button
                  type="button"
                  onClick={() => setSidebarTab('watermark')}
                  className={cn(
                    "py-2 px-1 rounded-lg transition-all text-center flex flex-col items-center gap-1",
                    sidebarTab === 'watermark' ? "bg-white text-indigo-700 shadow-xs border border-slate-200" : "text-slate-500 hover:text-slate-800"
                  )}
                >
                  <SlidersHorizontal className="w-4 h-4" />
                  <span className="text-[11px]">জলছাপ</span>
                </button>
              </div>

              {/* নির্বাচিত পাতা নির্দেশক ব্যানার */}
              {activeEditIdx !== null && (
                <div className="px-3 py-1.5 bg-indigo-50 border-b border-indigo-100 flex items-center justify-between text-xs font-bold text-indigo-900 shrink-0">
                  <span>✏️ পাতা {toBengaliNumber(activeEditIdx + 1)} এডিট হচ্ছে</span>
                  <button type="button" onClick={() => setActiveEditIdx(null)} className="text-[11px] text-indigo-600 hover:text-indigo-900 underline">রিলিজ করুন</button>
                </div>
              )}

              {/* ট্যাব কন্টেন্ট কনটেইনার */}
              <div className="flex-1 overflow-hidden flex flex-col">
                {/* শ্রেণি, বিষয় ও অধ্যায় সেট করার প্যানেল */}
                <div className="border-b border-slate-200 bg-slate-50/80 px-3 py-2 shrink-0">
                  <button
                    type="button"
                    onClick={() => setSidebarMetaOpen(v => !v)}
                    className="w-full flex items-center justify-between text-[11px] font-black text-indigo-900"
                  >
                    <span>শ্রেণি, বিষয় ও অধ্যায়</span>
                    <span className="text-[10px] text-indigo-600">{sidebarMetaOpen ? 'লুকান ▲' : 'দেখান ▼'}</span>
                  </button>
                  {sidebarMetaOpen && (
                    <div className="mt-2 space-y-1.5">
                      <div className="grid grid-cols-2 gap-1.5">
                        <div>
                          <label className="text-[10px] font-bold text-slate-500 block mb-0.5">শ্রেণি</label>
                          <Select
                            value={data.classId || ''}
                            onValueChange={(v) => {
                              const availSubs = getSubjectsForClass(v);
                              const nextSub = availSubs.includes(data.subject) ? data.subject : (availSubs[0] || '');
                              const availChaps = nextSub ? getChaptersForSubject(v, nextSub) : [];
                              const nextTop = availChaps.includes(data.topic) ? data.topic : '';
                              setData(prev => ({ ...prev, classId: v, subject: nextSub, topic: nextTop }));
                            }}
                          >
                            <SelectTrigger className="h-7 text-[11px] font-bold bg-white border-slate-300 px-2">
                              <SelectValue placeholder="শ্রেণি" />
                            </SelectTrigger>
                            <SelectContent>
                              {CLASSES.map(c => (
                                <SelectItem key={c.id} value={c.id} className="text-xs font-bold">{c.label} শ্রেণি</SelectItem>
                              ))}
                            </SelectContent>
                          </Select>
                        </div>
                        <div>
                          <label className="text-[10px] font-bold text-slate-500 block mb-0.5">বিষয়</label>
                          <Select
                            value={data.subject || ''}
                            disabled={!data.classId}
                            onValueChange={(v) => {
                              const availChaps = data.classId ? getChaptersForSubject(data.classId, v) : [];
                              const nextTop = availChaps.includes(data.topic) ? data.topic : '';
                              setData(prev => ({ ...prev, subject: v, topic: nextTop }));
                            }}
                          >
                            <SelectTrigger className="h-7 text-[11px] font-bold bg-white border-slate-300 px-2">
                              <SelectValue placeholder="বিষয়" />
                            </SelectTrigger>
                            <SelectContent className="max-h-56">
                              {subjects.map(sub => (
                                <SelectItem key={sub} value={sub} className="text-xs font-bold">{sub}</SelectItem>
                              ))}
                            </SelectContent>
                          </Select>
                        </div>
                      </div>
                      <div>
                        <label className="text-[10px] font-bold text-slate-500 block mb-0.5">অধ্যায় / টপিক</label>
                        {chapters.length > 0 ? (
                          <Select
                            value={data.topic || ''}
                            onValueChange={(v) => setData(prev => ({ ...prev, topic: v }))}
                          >
                            <SelectTrigger className="h-7 text-[11px] font-bold bg-white border-slate-300 px-2">
                              <SelectValue placeholder="অধ্যায় নির্বাচন করুন" />
                            </SelectTrigger>
                            <SelectContent className="max-h-56">
                              {chapters.map(ch => (
                                <SelectItem key={ch} value={ch} className="text-xs font-bold">{ch}</SelectItem>
                              ))}
                            </SelectContent>
                          </Select>
                        ) : (
                          <Input
                            value={data.topic || ''}
                            onChange={(e) => setData(prev => ({ ...prev, topic: e.target.value }))}
                            placeholder="অধ্যায় / শিরোনাম লিখুন"
                            className="h-7 text-[11px] font-bold bg-white border-slate-300 px-2"
                          />
                        )}
                      </div>
                      <ChapterStatsOverview
                        db={db}
                        userId={user?.uid}
                        classId={data.classId}
                        subject={data.subject}
                        chapters={splitChapterList(data.topic)}
                        compact
                      />
                    </div>
                  )}
                </div>
                {sidebarTab === 'watermark' ? (
                  <div className="flex-1 min-h-0 overflow-y-auto p-4 pb-16 space-y-4 custom-scrollbar text-xs">
                    <div className="p-3.5 rounded-xl border border-slate-200 bg-slate-50/50 space-y-4">
                      <h4 className="text-[11px] font-black text-slate-500 uppercase flex items-center gap-1.5">
                        <SlidersHorizontal className="w-3.5 h-3.5 text-indigo-600" /> জলছাপ সেটিংস
                      </h4>

                      <div className="flex gap-2">
                        <Button variant={printSettings.watermarkType === 'text' ? 'default' : 'outline'} className="flex-1 h-8 text-[11px] font-bold gap-1" onClick={() => setPrintSettings((p: any) => ({...p, watermarkType: 'text'}))}><Type className="w-3 h-3" /> টেক্সট</Button>
                        <Button variant={printSettings.watermarkType === 'image' ? 'default' : 'outline'} className="flex-1 h-8 text-[11px] font-bold gap-1" onClick={() => setPrintSettings((p: any) => ({...p, watermarkType: 'image'}))}><ImageIcon className="w-3 h-3" /> লোগো</Button>
                      </div>
                      
                      {printSettings.watermarkType === 'text' ? (
                        <div className="space-y-1">
                          <label className="text-[10px] font-bold text-slate-500">জলছাপ টেক্সট</label>
                          <Input value={printSettings.watermarkText || ''} onChange={e => setPrintSettings((p: any) => ({...p, watermarkText: e.target.value}))} placeholder="প্রতিষ্ঠানের নাম" className="h-8 text-xs font-bold" />
                        </div>
                      ) : (
                        <div className="space-y-2">
                          <label className="text-[10px] font-bold text-slate-500">লোগো ছবি আপলোড</label>
                          <input type="file" ref={watermarkInputRef} className="hidden" accept="image/*" onChange={handleWatermarkUpload} />
                          <Button variant="outline" size="sm" className="w-full h-8 gap-2 border-primary text-primary font-bold text-xs" onClick={() => watermarkInputRef.current?.click()}>
                            <Camera className="w-3.5 h-3.5" /> ছবি নির্বাচন করুন
                          </Button>
                          {printSettings.watermarkImageUrl && <div className="mt-2 h-12 w-full bg-white rounded border flex items-center justify-center p-1"><img src={printSettings.watermarkImageUrl} className="max-h-full object-contain" /></div>}
                        </div>
                      )}

                      <div className="space-y-1">
                        <label className="text-[10px] font-bold text-slate-500">ঘূর্ণন কোণ (এঙ্গেল)</label>
                        <Input type="number" value={printSettings.watermarkRotation} onChange={e => setPrintSettings((p: any) => ({...p, watermarkRotation: parseInt(e.target.value) || 0}))} className="h-8 text-xs font-bold" />
                      </div>

                      <div className="space-y-2">
                        <label className="text-[10px] font-bold text-slate-500 flex justify-between">জলছাপ সাইজ (%) <span>{toBengaliNumber(printSettings.watermarkImageSize)}%</span></label>
                        <Slider value={[printSettings.watermarkImageSize || 70]} min={10} max={200} step={1} onValueChange={([v]) => setPrintSettings((p: any) => ({...p, watermarkImageSize: v}))} />
                      </div>

                      <div className="space-y-2">
                        <label className="text-[10px] font-bold text-slate-500 flex justify-between">জলছাপ ব্রাইটনেস / অপাসিটি <span>{toBengaliNumber(printSettings.watermarkOpacity)}%</span></label>
                        <Slider value={[printSettings.watermarkOpacity || 10]} min={0} max={100} step={1} onValueChange={([v]) => setPrintSettings((p: any) => ({...p, watermarkOpacity: v}))} />
                      </div>
                    </div>
                  </div>
                ) : (
                  <WordToolbar
                    mode="sidebar"
                    externalTab={sidebarTab}
                    onExternalTabChange={(t) => setSidebarTab(t)}
                    applyScope={applyScope}
                    onApplyScopeChange={setApplyScope}
                    onResetLineIndent={() => handleLineIndentChange(0)}
                    onAddPage={() => setPaginatedPages(prev => [...prev, ""])}
                    onDeletePage={() => {
                      if (activeEditIdx === null) {
                        if (paginatedPages.length <= 1) return;
                        const newP = paginatedPages.slice(0, -1);
                        setPaginatedPages(newP);
                        return;
                      }
                      if (!confirm(`পাতা ${activeEditIdx + 1} মুছে ফেলবেন?`)) return;
                      const newP = paginatedPages.filter((_, i) => i !== activeEditIdx);
                      setPaginatedPages(newP);
                      setActiveEditIdx(null);
                    }}
                    activePageIndex={activeEditIdx}
                    totalPages={paginatedPages.length}
                    zoomLevel={previewZoom}
                    onZoomChange={setPreviewZoom}
                    currentColumns={pageStyles[activeEditIdx !== null ? activeEditIdx : 0]?.columns || 1}
                    currentColumnRule={pageStyles[activeEditIdx !== null ? activeEditIdx : 0]?.columnRule || false}
                    onColumnsChange={(cols, hasRule) => {
                      repaginateDocument({ newCols: cols, newColumnRule: hasRule });
                      // Also update all existing page styles immediately (non-repaginated pages)
                      if (applyScope === 'all') {
                        paginatedPages.forEach((_, i) => {
                          updatePageStyle(i, 'columnRule', cols > 1 ? (hasRule ? '1.5px solid #000' : undefined) : undefined);
                        });
                      } else if (activeEditIdx !== null) {
                        updatePageStyle(activeEditIdx, 'columnRule', cols > 1 ? (hasRule ? '1.5px solid #000' : undefined) : undefined);
                      }
                    }}
                    currentOrientation={pageStyles[activeEditIdx !== null ? activeEditIdx : 0]?.orientation || 'portrait'}
                    onOrientationChange={(orient) => {
                      repaginateDocument({ newOrientation: orient });
                    }}
                    onMarginPresetChange={(preset) => {
                      const mVal = preset === 'narrow' ? 0.25 : preset === 'wide' ? 1.0 : 0.5;
                      setPrintSettings((p: any) => ({ ...p, marginTop: mVal, marginBottom: mVal, marginLeft: mVal, marginRight: mVal }));
                      repaginateDocument({ newMargin: mVal });
                    }}
                    currentPageBorder={pageStyles[activeEditIdx !== null ? activeEditIdx : 0]?.border || 'none'}
                    onPageBorderChange={(border) => {
                      if (applyScope === 'all') {
                        paginatedPages.forEach((_, i) => { updatePageStyle(i, 'border', border); });
                      } else if (activeEditIdx !== null) {
                        updatePageStyle(activeEditIdx, 'border', border);
                      } else {
                        paginatedPages.forEach((_, i) => { updatePageStyle(i, 'border', border); });
                      }
                    }}
                    showRuler={showRuler}
                    onToggleRuler={() => setShowRuler(prev => !prev)}
                    currentPageSize={pageStyles[activeEditIdx !== null ? activeEditIdx : 0]?.pageSize || 'a4'}
                    onPageSizeChange={(size) => {
                      if (applyScope === 'all') {
                        paginatedPages.forEach((_, i) => { updatePageStyle(i, 'pageSize', size); });
                      } else if (activeEditIdx !== null) {
                        updatePageStyle(activeEditIdx, 'pageSize', size);
                      } else {
                        paginatedPages.forEach((_, i) => { updatePageStyle(i, 'pageSize', size); });
                      }
                    }}
                    onInsertPageBreak={() => {
                      handleAddNextPage('<p><br/></p>');
                      setTimeout(() => {
                        const nextIdx = (activeEditIdx !== null ? activeEditIdx : 0) + 1;
                        handleFocusPage(nextIdx, 'start');
                      }, 60);
                    }}
                    currentFontSize={currentDetectedFontSize}
                    onFontSizeChange={(size) => {
                      setCurrentDetectedFontSize(size);
                      setFontSizeDraft(String(size));
                      const sel = window.getSelection();
                      if (sel && sel.rangeCount > 0 && !sel.isCollapsed) {
                        document.execCommand('fontSize', false, '7');
                        document.querySelectorAll('font[size="7"]').forEach(el => {
                          const span = document.createElement('span');
                          span.style.fontSize = `${size}pt`;
                          el.parentNode?.insertBefore(span, el);
                          while (el.firstChild) span.appendChild(el.firstChild);
                          el.parentNode?.removeChild(el);
                        });
                      } else {
                        setGlobalFontSize(size);
                        paginatedPages.forEach((_, i) => updatePageStyle(i, 'fontSize', size));
                        repaginateDocument({ newFontSize: size });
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
                          activeCa.querySelectorAll('font[face]').forEach(el => { el.removeAttribute('face'); });
                          handleSyncPageContent(activeEditIdx, activeCa.innerHTML);
                        }
                      } else {
                        paginatedPages.forEach((_, i) => {
                          updatePageStyle(i, 'fontFamily', fontFamily);
                          const ca = document.querySelector(`.paper-idx-${i} .content-area`) as HTMLElement | null;
                          if (ca) {
                            ca.querySelectorAll('[style]').forEach(el => { (el as HTMLElement).style.fontFamily = ''; });
                            ca.querySelectorAll('font[face]').forEach(el => { el.removeAttribute('face'); });
                            handleSyncPageContent(i, ca.innerHTML);
                          }
                        });
                      }
                      repaginateDocument({ newFontFamily: fontFamily });
                    }}
                    onIndentChange={(_dir, delta) => handleLineIndentChange(Math.max(0, activeLineIndent + delta))}
                    currentLineHeight={pageStyles[activeEditIdx !== null ? activeEditIdx : 0]?.lineHeight || globalLineHeight}
                    onLineHeightChange={(lh) => handleGlobalLineHeightChange(String(lh))}
                  />
                )}
              </div>
            </aside>
            <div className="flex-1 flex flex-col overflow-hidden w-full">
              {/* Horizontal Interactive Word Ruler - Fixed at Top, Never Overlaps Content */}
              {showRuler && (
                <div className="no-print bg-[#1e2329] border-b border-[#121519] py-1.5 flex justify-center w-full shrink-0 shadow-md z-30">
                  {(() => {
                    const curStyle = pageStyles[activeEditIdx !== null ? activeEditIdx : 0] || {};
                    const isLand = curStyle.orientation === 'landscape';
                    const pSize = curStyle.pageSize || 'a4';
                    const bW = pSize === 'letter' ? 8.5 : pSize === 'legal' ? 8.5 : 8.27;
                    const bH = pSize === 'letter' ? 11.0 : pSize === 'legal' ? 14.0 : 11.69;
                    const rulerWidth = isLand ? bH : bW;
                    const curL = parseFloat(String(curStyle.mL ?? printSettings.marginLeft)) || 0.5;
                    const curR = parseFloat(String(curStyle.mR ?? printSettings.marginRight)) || 0.5;
                    return (
                      <WordRuler
                        paperWidthInches={rulerWidth}
                        marginLeft={curL}
                        marginRight={curR}
                        zoomLevel={previewZoom}
                        tabStops={tabStops}
                        onTabStopsChange={setTabStops}
                        activeLineIndent={activeLineIndent}
                        activeRulerPos={activeRulerPos}
                        onLineIndentChange={handleLineIndentChange}
                        onMarginChange={(newLeft, newRight) => {
                          if (applyScope === 'all') {
                            setPrintSettings((p: any) => ({ ...p, marginLeft: newLeft, marginRight: newRight }));
                            paginatedPages.forEach((_, i) => {
                              updatePageStyle(i, 'mL', newLeft);
                              updatePageStyle(i, 'mR', newRight);
                            });
                          } else if (activeEditIdx !== null) {
                            updatePageStyle(activeEditIdx, 'mL', newLeft);
                            updatePageStyle(activeEditIdx, 'mR', newRight);
                          } else {
                            setPrintSettings((p: any) => ({ ...p, marginLeft: newLeft, marginRight: newRight }));
                            paginatedPages.forEach((_, i) => {
                              updatePageStyle(i, 'mL', newLeft);
                              updatePageStyle(i, 'mR', newRight);
                            });
                          }
                        }}
                      />
                    );
                  })()}
                </div>
              )}
              <main className="print-main-area flex-1 overflow-x-auto overflow-y-auto bg-slate-200 py-3 sm:py-6 px-1 sm:px-4 flex flex-col items-center gap-4 sm:gap-8 relative overscroll-contain" style={{ zoom: effectiveZoom !== 100 ? `${effectiveZoom}%` : undefined }}>
                {paginatedPages.map((pageHtml, idx) => {
                 const baseStyle = pageStyles[idx] || { fontSize: globalFontSize, fontFamily: globalFontFamily, lineHeight: globalLineHeight, bold: false, italic: false, underline: false, color: '#000000', align: 'justify', mT: 0.5, mB: 0.5, mL: 0.5, mR: 0.5, pageSize: 'a4' };
                 const pageFontFamily = baseStyle.fontFamily || globalFontFamily || "'Kalpurush', sans-serif";
                 const style = { ...baseStyle, fontFamily: pageFontFamily };
                 const marginT = parseFloat(String(style.mT)) || 0.5, marginB = parseFloat(String(style.mB)) || 0.5, marginL = parseFloat(String(style.mL)) || 0.5, marginR = parseFloat(String(style.mR)) || 0.5;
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
                 const hasRule = style.columnRule || false;
                 return (
                 <div key={`paper-${idx}-v${repaginateVersion}`} className={cn(`paper paper-idx-${idx} shadow-2xl bg-white relative overflow-hidden shrink-0 group transition-all`, activeEditIdx === idx && "ring-4 ring-blue-500 shadow-blue-200")} style={{ width: pWidth, height: pHeight, padding: `${marginT}in ${marginR}in ${marginB}in ${marginL}in`, fontFamily: pageFontFamily, lineHeight: String(style.lineHeight || globalLineHeight), boxSizing: 'border-box', border: borderCss }}>
                    <div className="no-print absolute top-2 right-2 opacity-0 group-hover:opacity-100 transition-opacity z-50 flex gap-2"><Button size="sm" variant={activeEditIdx === idx ? 'default' : 'secondary'} className="gap-2 font-bold shadow-lg" onClick={() => setActiveEditIdx(idx)}><Edit3 className="w-3.5 h-3.5" /> এডিট করুন</Button><Button size="sm" variant="destructive" className="gap-2 font-bold shadow-lg" onClick={() => { if(!confirm("মুছে ফেলবেন?")) return; const newP = paginatedPages.filter((_, i) => i !== idx); setPaginatedPages(newP); }}><Trash2 className="w-3.5 h-3.5" /> মুছে ফেলুন</Button></div>
                    <div className="absolute inset-0 flex items-center justify-center pointer-events-none z-0 overflow-hidden" style={{ opacity: (printSettings.watermarkOpacity || 0) / 100, transform: `rotate(${printSettings.watermarkRotation || 0}deg)`, whiteSpace: 'nowrap' }}>
                      {printSettings.watermarkType === 'image' && printSettings.watermarkImageUrl ? (<img src={printSettings.watermarkImageUrl} alt="Watermark" style={{ width: `${printSettings.watermarkImageSize || 70}%`, height: 'auto', objectFit: 'contain' }} />) : (<span className="font-black text-black" style={{ fontSize: `${(printSettings.watermarkImageSize || 80) * 1.2}pt` }}>{printSettings.watermarkText || data.institution || softwareConfig?.appName || 'টপ গ্রেড'}</span>)}
                    </div>
                    <div className="relative z-10 flex flex-col h-full text-black">
                      <header className="text-center border-b-2 border-black pb-1 mb-2">
                        <h1 className="font-black text-[23px] text-black leading-tight">{data.institution || softwareConfig?.appName || 'টপ গ্রেড টিউটোরিয়ালস'}</h1>
                        <div className="flex justify-center gap-8 text-[10pt] font-bold mt-1">{data.classId ? <span>শ্রেণি: {CLASSES.find(c => c.id === data.classId)?.label || ''} শ্রেণি</span> : null}{data.subject ? <span>বিষয়: {data.subject}</span> : null}</div>
                      </header>
                      {idx === 0 && <h2 className="text-[13pt] font-bold text-center underline uppercase mb-4">{data.topic || 'লেকচার শিট'}</h2>}
                      <EditableContentArea
                        key={`editable-${idx}-v${repaginateVersion}`}
                        initialHtml={formatMath(manualPages[idx] !== undefined ? manualPages[idx] : pageHtml)}
                        style={style}
                        cols={cols}
                        hasRule={hasRule}
                        isActive={activeEditIdx === idx}
                        pageIndex={idx}
                        totalPages={paginatedPages.length}
                        onFocus={() => setActiveEditIdx(idx)}
                        onClick={() => { if (activeEditIdx !== idx) setActiveEditIdx(idx); }}
                        onBlur={(val) => {
                          // Only keep manualPages in sync. Do NOT call setData here —
                          // updating data.content triggers repaginateDocument which wipes all edits.
                          setManualPages(prev => ({ ...prev, [idx]: val }));
                        }}
                        onAddNextPage={handleAddNextPage}
                        onRemoveEmptyPage={handleRemoveEmptyPage}
                        onFocusPage={handleFocusPage}
                        onSyncPageContent={handleSyncPageContent}
                      />
                      <footer className="mt-auto pt-4 flex justify-between text-[9pt] font-bold border-t border-slate-200"><span>পাতা: {toBengaliNumber(idx + 1)} / {toBengaliNumber(paginatedPages.length)}</span><span>{softwareConfig?.appName || 'টপ গ্রেড টিউটোরিয়ালস'}</span></footer>
                    </div>
                 </div>
               )})}
               <div className="no-print pt-4 pb-10 w-full flex justify-center px-2"><Button onClick={() => handleAddNextPage("")} variant="outline" className="gap-2 border-2 border-dashed border-primary/50 text-primary font-black h-14 sm:h-16 w-full max-w-[8.27in] bg-white/50 hover:bg-white transition-all shadow-lg rounded-2xl"><PlusCircle className="w-5 h-5 sm:w-6 sm:h-6" /> নতুন পাতা যোগ করুন</Button></div>
            </main>
            </div>
          </div>
        </div>
      )}
      {/* ক্যানভাস ক্লিয়ার কনফার্মেশন মডাল */}
      <Dialog open={clearConfirmOpen} onOpenChange={setClearConfirmOpen}>
        <DialogContent className="font-kalpurush max-w-md bg-white border-2 border-rose-200 z-[120]">
          <DialogHeader>
            <DialogTitle className="text-base font-black text-rose-900 flex items-center gap-2">
              <Trash2 className="w-5 h-5 text-rose-600" /> ক্যানভাসের লেখা ক্লিয়ার করবেন?
            </DialogTitle>
          </DialogHeader>
          <div className="py-2 text-xs font-bold text-slate-700 leading-relaxed">
            ক্যানভাস পরিষ্কার করার আগে বর্তমান লেকচার শিটটি সেভ করতে চান কি?
          </div>
          <DialogFooter className="gap-2 flex-wrap sm:justify-end">
            <Button type="button" variant="outline" size="sm" onClick={() => setClearConfirmOpen(false)}>
              বাতিল
            </Button>
            <Button
              type="button"
              variant="destructive"
              size="sm"
              onClick={() => {
                setData(prev => ({ ...prev, content: '' }));
                setManualPages({});
                setPaginatedPages([]);
                setClearConfirmOpen(false);
                toast({ title: 'ক্যানভাস ক্লিয়ার করা হয়েছে' });
              }}
              className="font-black"
            >
              সেভ ছাড়াই ক্লিয়ার করুন
            </Button>
            <Button
              type="button"
              size="sm"
              disabled={saving}
              onClick={async () => {
                const ok = await handleSave();
                if (ok) {
                  setData(prev => ({ ...prev, content: '' }));
                  setManualPages({});
                  setPaginatedPages([]);
                  setClearConfirmOpen(false);
                }
              }}
              className="bg-indigo-600 hover:bg-indigo-700 text-white font-black"
            >
              {saving ? 'সেভ হচ্ছে...' : 'আগে সেভ করে ক্লিয়ার করুন'}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      {/* ═══════════════ সেভ ও PDF ডায়ালগ মডাল ═══════════════ */}
      <Dialog open={saveModalOpen} onOpenChange={setSaveModalOpen}>
        <DialogContent className="font-kalpurush max-w-md flex flex-col overflow-hidden bg-white border-2 border-indigo-200 p-4 sm:p-5 z-[120]" style={{ maxHeight: 'calc(100vh - 96px)' }}>
          <DialogHeader className="shrink-0 pb-2 border-b">
            <DialogTitle className="text-base sm:text-lg font-black flex items-center gap-2 text-indigo-950">
              <Save className="h-5 w-5 text-indigo-600" /> লেকচার শিট সেভ ও PDF তৈরি
            </DialogTitle>
            <DialogDescription className="text-xs text-slate-500">
              ফাইলটির নাম ও সেভ করার মাধ্যম নির্ধারণ করুন।
            </DialogDescription>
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
                        let newTop = saveTopic;
                        if (chaps.length > 0 && !chaps.includes(saveTopic)) {
                          newTop = chaps[0];
                          setSaveTopic(newTop);
                        }
                        setSaveFileName(computeAutoFileName(newClass, newSub, newTop));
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
                    let newTop = chaps.length > 0 ? chaps[0] : '';
                    setSaveTopic(newTop);
                    setSaveFileName(computeAutoFileName(saveClassId, newSub, newTop));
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

              {/* অধ্যায় / টপিক */}
              <div className="space-y-1">
                <label className="text-xs font-black text-slate-800">
                  📖 অধ্যায় / টপিক:
                </label>
                {getChaptersForSubject(saveClassId, saveSubject).length > 0 ? (
                  <Select
                    value={saveTopic}
                    onValueChange={(newTop) => {
                      setSaveTopic(newTop);
                      setSaveFileName(computeAutoFileName(saveClassId, saveSubject, newTop));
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
                    value={saveTopic}
                    onChange={(e) => {
                      const newTop = e.target.value;
                      setSaveTopic(newTop);
                      setSaveFileName(computeAutoFileName(saveClassId, saveSubject, newTop));
                    }}
                    placeholder="অধ্যায় বা টপিকের নাম লিখুন..."
                    className="h-9 font-bold text-xs bg-slate-50 border-slate-300"
                  />
                )}
              </div>
            </div>

            {/* ৩. স্বয়ংক্রিয় ফাইলের নাম */}
            <div className="space-y-1.5 bg-slate-50 p-2.5 rounded-xl border border-indigo-100">
              <label className="text-xs font-black text-indigo-950 flex items-center justify-between">
                <span className="flex items-center gap-1.5">
                  <Sparkles className="w-3.5 h-3.5 text-indigo-600" /> ফাইলের নাম (Auto File Name):
                </span>
                <span className="text-[10px] bg-indigo-100 text-indigo-700 font-bold px-1.5 py-0.5 rounded">অটো-সিঙ্ক</span>
              </label>
              <Input
                value={saveFileName}
                onChange={(e) => setSaveFileName(e.target.value)}
                placeholder="ফাইলের নাম লিখুন"
                className="font-bold text-xs h-9 bg-white border-indigo-300 focus:border-indigo-500"
              />
              <p className="text-[10.5px] text-slate-500 font-medium">
                শ্রেণি, বিষয় বা অধ্যায় পরিবর্তনের সাথে সাথে নামটি স্বয়ংক্রিয়ভাবে আপডেট হবে।
              </p>
            </div>

            <div className="space-y-2">
              <label className="text-xs font-bold text-slate-700">কোথায় ও কিভাবে সেভ করতে চান?</label>
              <div className="grid grid-cols-1 gap-2">
                <label className={cn(
                  "flex items-center gap-3 p-3 rounded-xl border-2 cursor-pointer transition-all",
                  saveTarget === 'library_pdf' ? "border-rose-600 bg-rose-50/60" : "border-slate-200 hover:border-slate-300"
                )}>
                  <input
                    type="radio"
                    name="saveTargetLecture"
                    checked={saveTarget === 'library_pdf'}
                    onChange={() => setSaveTarget('library_pdf')}
                    className="accent-rose-600 w-4 h-4"
                  />
                  <div>
                    <p className="font-bold text-xs text-rose-900">সরাসরি PDF হিসেবে লাইব্রেরিতে সেভ (এডিটরে যাবে না)</p>
                    <p className="text-[11px] text-slate-600">সম্পূর্ণ শিটটি চূড়ান্ত PDF ফাইল হিসেবে লাইব্রেরিতে সেভ হবে—সরাসরি দেখা ও প্রিন্ট করা যাবে।</p>
                  </div>
                </label>

                <label className={cn(
                  "flex items-center gap-3 p-3 rounded-xl border-2 cursor-pointer transition-all",
                  saveTarget === 'both' ? "border-indigo-600 bg-indigo-50/50" : "border-slate-200 hover:border-slate-300"
                )}>
                  <input
                    type="radio"
                    name="saveTargetLecture"
                    checked={saveTarget === 'both'}
                    onChange={() => setSaveTarget('both')}
                    className="accent-indigo-600 w-4 h-4"
                  />
                  <div>
                    <p className="font-bold text-xs text-slate-900">ডাটাবেজে সেভ + সরাসরি PDF ডাউনলোড</p>
                    <p className="text-[11px] text-slate-500">পরবর্তীতে এডিট করার জন্য ক্লাউডে থাকবে এবং সাথে সাথে PDF ডাউনলোড হবে।</p>
                  </div>
                </label>

                <label className={cn(
                  "flex items-center gap-3 p-3 rounded-xl border-2 cursor-pointer transition-all",
                  saveTarget === 'pdf' ? "border-indigo-600 bg-indigo-50/50" : "border-slate-200 hover:border-slate-300"
                )}>
                  <input
                    type="radio"
                    name="saveTargetLecture"
                    checked={saveTarget === 'pdf'}
                    onChange={() => setSaveTarget('pdf')}
                    className="accent-indigo-600 w-4 h-4"
                  />
                  <div>
                    <p className="font-bold text-xs text-slate-900">শুধুমাত্র সরাসরি PDF ডাউনলোড (সরাসরি প্রিন্ট)</p>
                    <p className="text-[11px] text-slate-500">কোনো ক্লাউড ডাটাবেজ ছাড়া সরাসরি কম্পিউটারে PDF হিসেবে সংরক্ষণ করুন।</p>
                  </div>
                </label>

                <label className={cn(
                  "flex items-center gap-3 p-3 rounded-xl border-2 cursor-pointer transition-all",
                  saveTarget === 'db' ? "border-indigo-600 bg-indigo-50/50" : "border-slate-200 hover:border-slate-300"
                )}>
                  <input
                    type="radio"
                    name="saveTargetLecture"
                    checked={saveTarget === 'db'}
                    onChange={() => setSaveTarget('db')}
                    className="accent-indigo-600 w-4 h-4"
                  />
                  <div>
                    <p className="font-bold text-xs text-slate-900">শুধুমাত্র ডাটাবেজে ক্লাউড সেভ</p>
                    <p className="text-[11px] text-slate-500">আপনার একাউন্টে সেভ থাকবে, যেকোনো সময় আবার ওপেন ও এডিট করতে পারবেন।</p>
                  </div>
                </label>
              </div>
            </div>
          </div>

          <DialogFooter className="gap-2 sm:gap-0 pt-2 border-t">
            <Button variant="ghost" onClick={() => setSaveModalOpen(false)} className="font-bold text-xs">
              বাতিল
            </Button>
            <Button
              onClick={handleConfirmSave}
              disabled={saving}
              className="bg-indigo-600 hover:bg-indigo-700 text-white font-bold text-xs px-6 gap-2"
            >
              {saving ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Save className="w-3.5 h-3.5" />}
              {saveTarget === 'pdf' ? 'PDF তৈরি করুন' : saveTarget === 'library_pdf' ? 'সরাসরি PDF সেভ করুন' : 'সেভ সম্পন্ন করুন'}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      <style dangerouslySetInnerHTML={{ __html: `
        .math-frac { display: inline-flex; flex-direction: column; vertical-align: middle; text-align: center; font-size: 0.85em; margin: 0 2px; }
        .math-num { border-bottom: 0.5pt solid black; padding: 0 1px; }
        .math-den { padding: 0 1px; }
        .math-dot { position: relative; display: inline-block; }
        .math-dot::after { content: "·"; position: absolute; top: -0.6em; left: 50%; transform: translateX(-50%); font-weight: bold; font-size: 1.2em; }
        .math-sqrt { display: inline-flex; align-items: center; }
        .math-sqrt-stem { border-top: 0.5pt solid black; padding-top: 1px; }
        .math-sup { font-size: 0.7em; vertical-align: super; }
        .math-sub { font-size: 0.7em; vertical-align: sub; }
        .math-text { font-family: inherit; font-style: normal; }
        .katex { font-size: 1.15em; line-height: 1.2; text-indent: 0; text-rendering: auto; }
        .katex .mfrac .vlist-t { display: inline-table; table-layout: fixed; vertical-align: middle; }
        .katex .mfrac .frac-line { border-bottom: 1.5px solid currentColor !important; display: inline-block; width: 100%; min-height: 1.5px; }
        .content-area table { width: 100% !important; border-collapse: collapse !important; margin: 10px 0 !important; border: 1.5px solid #222 !important; }
        .content-area table td, .content-area table th { border: 1px solid #333 !important; min-width: 35px !important; height: 32px !important; min-height: 32px !important; padding: 8px 10px !important; vertical-align: top !important; word-break: break-word !important; }
        .content-area table th { background-color: #f1f5f9 !important; font-weight: bold !important; }
        .content-area .answer-sheet-header,
        .content-area .answer-meta-table,
        .content-area .mcq-answer-grid-section { column-span: all !important; -webkit-column-span: all !important; }
        .content-area table.answer-meta-table,
        .content-area table.mcq-answer-table { margin: 4px 0 8px 0 !important; border: 1px solid #000 !important; table-layout: auto !important; }
        .content-area table.answer-meta-table td,
        .content-area table.mcq-answer-table td { min-width: 0 !important; height: auto !important; min-height: 0 !important; padding: 3px 5px !important; border: 1px solid #000 !important; word-break: normal !important; }
        .content-area .answer-q-row,
        .content-area .answer-a-header,
        .content-area .answer-a-line { box-sizing: border-box !important; }
        .content-area p { margin: 0 0 4px 0; }
        @media screen {
          body { pointer-events: auto !important; }
          .paper { color: black !important; overflow: hidden; display: flex; flex-direction: column; }
          .callout-note-box { position: relative; }
          .callout-note-box .callout-delete-btn { opacity: 0.6; transition: opacity 0.2s, background 0.2s; }
          .callout-note-box:hover .callout-delete-btn { opacity: 1; }
          .callout-delete-btn:hover { background: #fee2e2 !important; color: #b91c1c !important; }
          .content-area { overflow: hidden; min-height: 0; flex: 1 1 0%; display: block; }
          .content-area table td, .content-area table th { cursor: text; user-select: text; -webkit-user-select: text; }
          .content-area table td:focus, .content-area table td:focus-visible { outline: 2px solid #2563eb !important; background-color: #eff6ff !important; }
          .content-area table td * { pointer-events: auto; }
          .no-arrows::-webkit-inner-spin-button, .no-arrows::-webkit-outer-spin-button { -webkit-appearance: none; margin: 0; }
          .no-arrows { -moz-appearance: textfield; }
          .custom-scrollbar::-webkit-scrollbar { width: 6px; }
          .custom-scrollbar::-webkit-scrollbar-track { background: transparent; }
          .custom-scrollbar::-webkit-scrollbar-thumb { background: #cbd5e1; border-radius: 10px; }
        }
        @media print {
          html, body { background: white !important; margin: 0 !important; padding: 0 !important; height: auto !important; overflow: visible !important; width: 100% !important; -webkit-print-color-adjust: exact !important; print-color-adjust: exact !important; }
          .no-print, [class*="bg-black/"], [class*="backdrop-blur"], .toaster, [data-radix-toast-viewport], ol[tabindex], [role="region"], [role="status"], [data-state], [class*="toast"], [class*="Toast"] { display: none !important; opacity: 0 !important; visibility: hidden !important; height: 0 !important; width: 0 !important; pointer-events: none !important; }
          .print-view-container { position: absolute !important; top: 0 !important; left: 0 !important; margin: 0 !important; padding: 0 !important; height: auto !important; overflow: visible !important; display: block !important; background: white !important; width: 100% !important; zoom: 1 !important; transform: none !important; }
          .print-main-area { background: white !important; padding: 0 !important; margin: 0 !important; overflow: visible !important; display: block !important; height: auto !important; position: static !important; width: 100% !important; zoom: 100% !important; transform: none !important; }
          .paper { background: white !important; background-color: #ffffff !important; color: #000000 !important; position: relative !important; margin: 0 !important; box-shadow: none !important; width: 8.27in !important; height: 11.69in !important; zoom: 1 !important; transform: none !important; page-break-after: always !important; break-after: page !important; break-inside: avoid !important; display: block !important; box-sizing: border-box !important; border: none !important; overflow: hidden !important; }
          .paper:last-of-type { page-break-after: auto !important; break-after: auto !important; }
          @page { size: A4; margin: 0 !important; }
        }
      `}} />
    </div>
  );
}

export default function CreateLectureSheetPage() { return <Suspense fallback={<div className="flex justify-center p-20 font-kalpurush"><Loader2 className="animate-spin text-primary" /></div>}><CreateLectureSheetContent /></Suspense>; }
