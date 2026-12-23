"use client";

import React, { useState, useRef, useEffect, useCallback } from 'react';
import { Button } from '@/components/ui/button';
import { 
  Bold, 
  Italic, 
  Underline, 
  Strikethrough, 
  Subscript, 
  Superscript, 
  AlignLeft, 
  AlignCenter, 
  AlignRight, 
  AlignJustify, 
  List, 
  ListOrdered, 
  Indent, 
  Outdent, 
  Table as TableIcon, 
  Image as ImageIcon, 
  Minus, 
  Undo, 
  Redo, 
  RemoveFormatting, 
  Highlighter, 
  Palette, 
  Heading1, 
  Heading2, 
  Heading3, 
  Plus, 
  Trash2, 
  ZoomIn, 
  ZoomOut, 
  FileText,
  Sparkles,
  ChevronDown,
  Info,
  Check,
  Calculator,
  Type,
  Columns2,
  Columns3,
  Square,
  RectangleHorizontal,
  RectangleVertical,
  Calendar,
  Divide,
  CornerDownLeft,
  Scissors,
  Copy,
  TableProperties,
  ArrowRight,
  Maximize2,
  Ruler,
  Split,
  Sliders,
  ArrowUpDown,
  ArrowLeftRight
} from 'lucide-react';
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
  DropdownMenuSeparator,
  DropdownMenuSub,
  DropdownMenuSubContent,
  DropdownMenuSubTrigger,
} from "@/components/ui/dropdown-menu";
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
  DialogFooter,
} from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { cn } from '@/lib/utils';
import {
  applyWordLineSpacing,
  applyParagraphSpacingAfter,
  detectLineSpacingFromNode,
} from '@/lib/line-spacing';

export interface WordToolbarProps {
  mode?: 'ribbon' | 'sidebar';
  externalTab?: 'home' | 'insert' | 'layout';
  onExternalTabChange?: (tab: 'home' | 'insert' | 'layout') => void;
  applyScope?: 'single' | 'all';
  onApplyScopeChange?: (scope: 'single' | 'all') => void;
  onResetLineIndent?: () => void;
  onAddPage?: () => void;
  onDeletePage?: () => void;
  activePageIndex?: number | null;
  totalPages?: number;
  zoomLevel?: number;
  onZoomChange?: (zoom: number) => void;
  // Page Layout Props
  onColumnsChange?: (cols: number, hasRule?: boolean) => void;
  currentColumns?: number;
  currentColumnRule?: boolean;
  onOrientationChange?: (orientation: 'portrait' | 'landscape') => void;
  currentOrientation?: 'portrait' | 'landscape';
  onMarginPresetChange?: (preset: 'normal' | 'narrow' | 'wide' | 'moderate') => void;
  onPageBorderChange?: (borderStyle: 'none' | 'thin' | 'double' | 'box') => void;
  currentPageBorder?: string;
  onPageSizeChange?: (size: 'a4' | 'letter' | 'legal') => void;
  currentPageSize?: string;
  onInsertPageBreak?: () => void;
  showRuler?: boolean;
  onToggleRuler?: () => void;
  indentLeft?: number;
  indentRight?: number;
  onIndentChange?: (direction: 'left' | 'right', delta: number) => void;
  spacingBefore?: number;
  spacingAfter?: number;
  onSpacingChange?: (type: 'before' | 'after', delta: number) => void;
  currentFontSize?: number | string;
  onFontSizeChange?: (size: number) => void;
  currentFontFamily?: string;
  onFontFamilyChange?: (fontFamily: string) => void;
  currentLineHeight?: number | string;
  onLineHeightChange?: (lineHeight: number) => void;
  className?: string;
}

export function WordToolbar({
  mode = 'sidebar',
  externalTab,
  onExternalTabChange,
  applyScope = 'all',
  onApplyScopeChange,
  onResetLineIndent,
  onAddPage,
  onDeletePage,
  activePageIndex = 0,
  totalPages = 1,
  zoomLevel = 100,
  onZoomChange,
  onColumnsChange,
  currentColumns = 1,
  currentColumnRule = false,
  onOrientationChange,
  currentOrientation = 'portrait',
  onMarginPresetChange,
  onPageBorderChange,
  currentPageBorder = 'none',
  onPageSizeChange,
  currentPageSize = 'a4',
  onInsertPageBreak,
  showRuler = true,
  onToggleRuler,
  indentLeft = 0,
  indentRight = 0,
  onIndentChange,
  spacingBefore = 0,
  spacingAfter = 4,
  onSpacingChange,
  currentFontSize = 10.5,
  onFontSizeChange,
  currentFontFamily = "'Kalpurush', sans-serif",
  onFontFamilyChange,
  currentLineHeight = 1.2,
  onLineHeightChange,
  className
}: WordToolbarProps) {
  const [internalTab, setInternalTab] = useState<'home' | 'insert' | 'layout'>('home');
  const activeTab = externalTab || internalTab;
  const setActiveTab = (t: 'home' | 'insert' | 'layout') => {
    if (onExternalTabChange) onExternalTabChange(t);
    else setInternalTab(t);
  };
  const [tableDialogOpen, setTableDialogOpen] = useState(false);
  const [tableRows, setTableRows] = useState(3);
  const [tableCols, setTableCols] = useState(3);
  const [gridHover, setGridHover] = useState<{ r: number; c: number }>({ r: 3, c: 3 });
  const [tableBorderType, setTableBorderType] = useState<'solid' | 'double' | 'dashed'>('solid');
  const [imageDialogOpen, setImageDialogOpen] = useState(false);
  const [imageUrl, setImageUrl] = useState('');
  const [symbolsOpen, setSymbolsOpen] = useState(false);
  const imageFileInputRef = useRef<HTMLInputElement>(null);
  const savedRangeRef = useRef<Range | null>(null);
  const savedTargetAreaRef = useRef<HTMLElement | null>(null);
  const [activeLineHeight, setActiveLineHeight] = useState<string>(String(currentLineHeight || '1.2'));
  const [customLineHeight, setCustomLineHeight] = useState<string>('');

  useEffect(() => {
    if (currentLineHeight !== undefined && currentLineHeight !== null) {
      const n = parseFloat(String(currentLineHeight));
      if (!isNaN(n)) {
        setActiveLineHeight(n === 1 ? '1.0' : n === 2 ? '2.0' : String(n));
      }
    }
  }, [currentLineHeight]);

  // Continuously capture cursor position inside content-area
  const captureCurrentSelection = useCallback(() => {
    const sel = window.getSelection();
    if (!sel || sel.rangeCount === 0 || !sel.anchorNode) return;
    let node: Node | null = sel.anchorNode;
    while (node) {
      if (node.nodeType === Node.ELEMENT_NODE && (node as HTMLElement).classList.contains('content-area')) {
        savedRangeRef.current = sel.getRangeAt(0).cloneRange();
        savedTargetAreaRef.current = node as HTMLElement;
        const detectedLh = detectLineSpacingFromNode(sel.anchorNode);
        if (detectedLh) {
          setActiveLineHeight(detectedLh);
        }
        break;
      }
      node = node.parentNode;
    }
  }, []);

  useEffect(() => {
    const handleSelChange = () => {
      captureCurrentSelection();
    };
    document.addEventListener('selectionchange', handleSelChange);
    return () => document.removeEventListener('selectionchange', handleSelChange);
  }, [captureCurrentSelection]);

  // Helper to execute standard execCommand preserving selection
  const exec = (command: string, value: string = '') => {
    try {
      document.execCommand(command, false, value);
    } catch (e) {
      console.warn('execCommand failed:', command, e);
    }
  };

  // Helper to insert arbitrary HTML at cursor in the currently focused contentEditable
  const insertHtmlAtCursor = (html: string) => {
    const activePaperIdx = typeof activePageIndex === 'number' ? activePageIndex : 0;
    let targetArea = savedTargetAreaRef.current;
    if (!targetArea || !document.body.contains(targetArea)) {
      targetArea = (document.querySelector(`.paper-idx-${activePaperIdx} .content-area`) || 
                    document.querySelector('.paper.ring-4 .content-area') ||
                    document.querySelector('.content-area')) as HTMLElement | null;
    }

    if (!targetArea) return;

    // 1. Check if the current live selection is inside targetArea
    const sel = window.getSelection();
    let range: Range | null = null;

    if (sel && sel.rangeCount > 0 && sel.anchorNode) {
      let node: Node | null = sel.anchorNode;
      while (node) {
        if (node === targetArea) {
          range = sel.getRangeAt(0);
          break;
        }
        node = node.parentNode;
      }
    }

    // 2. If live selection was blurred by clicking toolbar/dialog, restore from savedRangeRef
    if (!range && savedRangeRef.current) {
      if (targetArea.contains(savedRangeRef.current.commonAncestorContainer)) {
        range = savedRangeRef.current;
      }
    }

    // 3. Insert cleanly at cursor position (splitting blocks so tables push content down)
    if (range && targetArea.contains(range.commonAncestorContainer)) {
      try {
        // Find top-level block inside targetArea (e.g. <p>, <div>, etc.)
        let blockNode: Node | null = range.startContainer;
        while (blockNode && blockNode.parentNode !== targetArea) {
          blockNode = blockNode.parentNode;
        }

        const tempContainer = document.createElement('div');
        tempContainer.innerHTML = html;

        if (blockNode && blockNode.parentNode === targetArea) {
          // If block is an empty paragraph (<p><br></p>), replace it directly!
          if (!blockNode.textContent?.trim() && (blockNode as HTMLElement).querySelectorAll && (blockNode as HTMLElement).querySelectorAll('img, table').length === 0) {
            const frag = document.createDocumentFragment();
            while (tempContainer.firstChild) {
              frag.appendChild(tempContainer.firstChild);
            }
            targetArea.replaceChild(frag, blockNode);
          } else {
            // Split the block node at cursor position so the table is placed between paragraphs
            const preRange = document.createRange();
            preRange.selectNodeContents(blockNode);
            preRange.setEnd(range.startContainer, range.startOffset);
            const preFrag = preRange.cloneContents();

            const postRange = document.createRange();
            postRange.selectNodeContents(blockNode);
            postRange.setStart(range.endContainer, range.endOffset);
            const postFrag = postRange.cloneContents();

            const tagName = (blockNode as HTMLElement).tagName.toLowerCase();
            const preEl = document.createElement(tagName);
            preEl.appendChild(preFrag);

            const postEl = document.createElement(tagName);
            postEl.appendChild(postFrag);

            const frag = document.createDocumentFragment();
            if (preEl.textContent?.trim() || preEl.querySelectorAll('img').length > 0) {
              frag.appendChild(preEl);
            }
            while (tempContainer.firstChild) {
              frag.appendChild(tempContainer.firstChild);
            }
            if (postEl.textContent?.trim() || postEl.querySelectorAll('img').length > 0) {
              frag.appendChild(postEl);
            } else {
              const emptyP = document.createElement('p');
              emptyP.innerHTML = '<br/>';
              frag.appendChild(emptyP);
            }

            targetArea.replaceChild(frag, blockNode);
          }
        } else {
          // Direct range replacement
          const frag = document.createDocumentFragment();
          while (tempContainer.firstChild) {
            frag.appendChild(tempContainer.firstChild);
          }
          range.deleteContents();
          range.insertNode(frag);
        }

        targetArea.dispatchEvent(new Event('input', { bubbles: true }));
        return;
      } catch (err) {
        console.warn('Block-splitting range insertion error, falling back:', err);
      }
    }

    // Default fallback: focus into targetArea and append
    targetArea.focus();
    targetArea.insertAdjacentHTML('beforeend', html);
    targetArea.dispatchEvent(new Event('input', { bubbles: true }));
  };

    // Table manipulation helpers
  const getActiveTableCell = (): HTMLTableCellElement | null => {
    const sel = window.getSelection();
    if (!sel || sel.rangeCount === 0 || !sel.anchorNode) return null;
    let node: Node | null = sel.anchorNode;
    while (node) {
      if (node.nodeName === 'TD' || node.nodeName === 'TH') return node as HTMLTableCellElement;
      if (node instanceof HTMLElement && node.classList.contains('content-area')) break;
      node = node.parentNode;
    }
    return null;
  };

  const getActiveTable = (): HTMLTableElement | null => {
    const td = getActiveTableCell();
    if (td) return td.closest('table');
    const activePaperIdx = typeof activePageIndex === 'number' ? activePageIndex : 0;
    const paper = document.querySelector(`.paper-idx-${activePaperIdx}`);
    if (paper) {
      const t = paper.querySelector('table');
      if (t) return t;
    }
    return document.querySelector('.content-area table');
  };

  const insertTableRow = (below = true) => {
    const td = getActiveTableCell();
    const table = td ? td.closest('table') : getActiveTable();
    if (!table) return alert('প্রথমে যেকোনো টেবিল বা সেলে ক্লিক করুন।');

    const tr = td ? td.closest('tr') : (below ? table.querySelector('tr:last-child') : table.querySelector('tr:first-child'));
    if (!tr) return;

    const colCount = tr.children.length;
    const newTr = document.createElement('tr');
    for (let i = 0; i < colCount; i++) {
      const newTd = document.createElement('td');
      newTd.style.border = '1px solid #333';
      newTd.style.padding = '8px 10px';
      newTd.style.height = '32px';
      newTd.style.minWidth = '40px';
      newTd.style.verticalAlign = 'top';
      newTd.innerHTML = '<br/>';
      newTr.appendChild(newTd);
    }
    if (below) {
      tr.parentNode?.insertBefore(newTr, tr.nextSibling);
    } else {
      tr.parentNode?.insertBefore(newTr, tr);
    }
    const firstCell = newTr.firstElementChild as HTMLElement;
    if (firstCell) firstCell.focus();
  };

  const insertTableColumn = (right = true) => {
    const td = getActiveTableCell();
    const table = td ? td.closest('table') : getActiveTable();
    if (!table) return alert('প্রথমে যেকোনো টেবিল বা সেলে ক্লিক করুন।');

    const tr = td ? td.closest('tr') : table.querySelector('tr');
    if (!tr) return;
    const colIndex = td ? Array.from(tr.children).indexOf(td) : (right ? tr.children.length - 1 : 0);
    const rows = table.querySelectorAll('tr');
    rows.forEach(r => {
      const newTd = document.createElement('td');
      newTd.style.border = '1px solid #333';
      newTd.style.padding = '8px 10px';
      newTd.style.height = '32px';
      newTd.style.minWidth = '40px';
      newTd.style.verticalAlign = 'top';
      newTd.innerHTML = '<br/>';
      const refChild = r.children[right ? colIndex + 1 : colIndex];
      if (refChild) {
        r.insertBefore(newTd, refChild);
      } else {
        r.appendChild(newTd);
      }
    });
  };

  const deleteTableRow = () => {
    const td = getActiveTableCell();
    const table = td ? td.closest('table') : getActiveTable();
    if (!table) return alert('প্রথমে যেকোনো টেবিল বা সেলে ক্লিক করুন।');

    const tr = td ? td.closest('tr') : table.querySelector('tr:last-child');
    if (tr) {
      const allRows = table.querySelectorAll('tr');
      if (allRows.length <= 1) {
        if (confirm('এটি টেবিলের শেষ সারি। পুরো টেবিল মুছে ফেলবেন?')) {
          table.remove();
        }
        return;
      }
      tr.remove();
    }
  };

  const deleteTableColumn = () => {
    const td = getActiveTableCell();
    const table = td ? td.closest('table') : getActiveTable();
    if (!table) return alert('প্রথমে যেকোনো টেবিল বা সেলে ক্লিক করুন।');

    const tr = td ? td.closest('tr') : table.querySelector('tr');
    if (!tr) return;
    if (tr.children.length <= 1) {
      if (confirm('এটি টেবিলের শেষ কলাম। পুরো টেবিল মুছে ফেলবেন?')) {
        table.remove();
      }
      return;
    }
    const colIndex = td ? Array.from(tr.children).indexOf(td) : tr.children.length - 1;
    const rows = table.querySelectorAll('tr');
    rows.forEach(r => {
      if (r.children[colIndex]) {
        r.children[colIndex].remove();
      }
    });
  };

  const deleteActiveTable = () => {
    const table = getActiveTable();
    if (!table) return alert('প্রথমে যেকোনো টেবিল বা সেলে ক্লিক করুন।');
    if (confirm('সম্পূর্ণ টেবিলটি মুছে ফেলতে চান?')) {
      const container = table.closest('.custom-table-container') || table;
      const contentArea = container.closest('.content-area');
      container.remove();
      if (contentArea) {
        contentArea.dispatchEvent(new Event('input', { bubbles: true }));
      }
    }
  };

    // Adjust Table Width (টেবিলের প্রস্থ বাড়ানো / কমানো)
  const setTableWidth = (width: '100%' | '80%' | '60%' | 'auto') => {
    const table = getActiveTable();
    if (!table) return alert('প্রথমে যেকোনো টেবিল বা সেলে ক্লিক করুন।');
    table.style.width = width;
    if (width !== '100%') {
      table.style.marginLeft = 'auto';
      table.style.marginRight = 'auto';
    } else {
      table.style.marginLeft = '0';
      table.style.marginRight = '0';
    }
  };

  // Adjust Cell Padding / Height (সেলের ঘর বড় / মাঝারি / ছোট করা)
  const setTableCellPadding = (size: 'compact' | 'normal' | 'spacious') => {
    const table = getActiveTable();
    if (!table) return alert('প্রথমে যেকোনো টেবিল বা সেলে ক্লিক করুন।');
    const cells = table.querySelectorAll('td, th');
    cells.forEach(c => {
      const el = c as HTMLElement;
      if (size === 'compact') {
        el.style.padding = '4px 6px';
        el.style.height = '24px';
        el.style.minHeight = '24px';
      } else if (size === 'spacious') {
        el.style.padding = '14px 16px';
        el.style.height = '48px';
        el.style.minHeight = '48px';
      } else {
        el.style.padding = '8px 10px';
        el.style.height = '32px';
        el.style.minHeight = '32px';
      }
    });
  };

  // Adjust Column Width (কলাম চওড়া বা সরু করা)
  const adjustColumnWidth = (deltaPx: number) => {
    const td = getActiveTableCell();
    if (!td) return alert('প্রথমে যেকোনো সেলে ক্লিক করুন।');
    const tr = td.closest('tr');
    const table = td.closest('table');
    if (!tr || !table) return;
    const colIndex = Array.from(tr.children).indexOf(td);
    const rows = table.querySelectorAll('tr');
    rows.forEach(r => {
      const cell = r.children[colIndex] as HTMLElement;
      if (cell) {
        const currentW = cell.offsetWidth || 60;
        const newW = Math.max(30, currentW + deltaPx);
        cell.style.width = `${newW}px`;
      }
    });
  };

  // Delete active callout box
  const deleteActiveNoteBox = () => {
    const sel = window.getSelection();
    if (!sel || sel.rangeCount === 0) return alert('মুছে ফেলার জন্য নোট বক্সের ভেতরে ক্লিক করুন।');
    let node: Node | null = sel.anchorNode;
    while (node) {
      if (node instanceof HTMLElement && node.classList.contains('callout-note-box')) {
        node.remove();
        return;
      }
      node = node.parentNode;
    }
    // Fallback: look for last callout box in active paper
    const activeEl = document.querySelector('.paper.ring-4 .callout-note-box') || 
                     document.querySelector('.callout-note-box:hover') ||
                     document.querySelector('.callout-note-box');
    if (activeEl) {
      activeEl.remove();
    } else {
      alert('কোনো নোট বক্স খুঁজে পাওয়া যায়নি। নোট বক্সের ভেতরে ক্লিক করে আবার চাপুন।');
    }
  };

  // Font families supported
  const FONT_FAMILIES = [
    { label: 'কালপুরুষ (Kalpurush)', shortLabel: 'কালপুরুষ', value: "'Kalpurush', sans-serif" },
    { label: 'সোলাইমান লিপি (SolaimanLipi)', shortLabel: 'সোলাইমান লিপি', value: "'SolaimanLipi', sans-serif" },
    { label: 'নিকষ (Nikosh)', shortLabel: 'নিকষ', value: "'Nikosh', sans-serif" },
    { label: 'সুতোন্নীএমজে (SutonnyMJ)', shortLabel: 'সুতোন্নীএমজে', value: "'SutonnyMJ', sans-serif" },
    { label: 'Noto Sans Bengali', shortLabel: 'Noto Sans', value: "'Noto Sans Bengali', sans-serif" },
    { label: 'Arial', shortLabel: 'Arial', value: 'Arial, Helvetica, sans-serif' },
    { label: 'Times New Roman', shortLabel: 'Times New Roman', value: "'Times New Roman', Times, serif" },
    { label: 'Courier New (মোনোস্পেস)', shortLabel: 'Courier New', value: "'Courier New', Courier, monospace" },
  ];

  const activeFontOption = FONT_FAMILIES.find(f => f.value === currentFontFamily) || FONT_FAMILIES[0];

  const FONT_SIZES = [8, 9, 10, 10.5, 11, 12, 14, 16, 18, 20, 24, 28, 36, 48];

  const LINE_SPACINGS = [
    { label: '1.0 (একক)', value: '1.0' },
    { label: '1.15 (স্ট্যান্ডার্ড)', value: '1.15' },
    { label: '1.2 (ডিফল্ট)', value: '1.2' },
    { label: '1.5 (দেড় গুণ)', value: '1.5' },
    { label: '2.0 (দ্বিগুণ)', value: '2.0' },
  ];

  const TEXT_COLORS = [
    { label: 'কালো', value: '#000000' },
    { label: 'গাঢ় নীল', value: '#1e3a8a' },
    { label: 'নীল', value: '#2563eb' },
    { label: 'লাল', value: '#dc2626' },
    { label: 'সবুজ', value: '#16a34a' },
    { label: 'বেগুনি', value: '#7c3aed' },
    { label: 'কমলা', value: '#ea580c' },
  ];

  const HIGHLIGHT_COLORS = [
    { label: 'হলুদ', value: '#fef08a' },
    { label: 'হালকা সবুজ', value: '#bbf7d0' },
    { label: 'হালকা নীল', value: '#bae6fd' },
    { label: 'গোলাপি', value: '#fbcfe8' },
    { label: 'কমলা', value: '#fed7aa' },
    { label: 'মুছুন (কোনো রং নয়)', value: 'transparent' },
  ];

  // Math & Special Symbols Palette
  const MATH_SYMBOLS = [
    '√', '∛', '∑', '∏', 'π', 'θ', 'α', 'β', 'γ', 'δ', 'λ', 'μ', 'σ', 'φ', 'ω',
    '±', '×', '÷', '≠', '≈', '≤', '≥', '≡', '∞', '°', '∠', '△', '⊥', '∥', '→',
    '²', '³', '⁴', 'ⁿ', '₁', '₂', '₃', '½', '¼', '¾', '∈', '∉', '⊂', '⊆', '∪', '∩'
  ];

  // Callout Boxes - with explicit delete button and proper container
  const CALLOUT_BOXES = [
    {
      title: 'বিশেষ দ্রষ্টব্য (নীল)',
      border: '#2563eb',
      bg: '#eff6ff',
      icon: '💡',
      label: 'বিশেষ দ্রষ্টব্য:'
    },
    {
      title: 'গুরুত্বপূর্ণ সূত্র (বেগুনি)',
      border: '#7c3aed',
      bg: '#f5f3ff',
      icon: '📐',
      label: 'প্রয়োজনীয় সূত্র:'
    },
    {
      title: 'সতর্কতা / মনে রেখো (কমলা)',
      border: '#ea580c',
      bg: '#fff7ed',
      icon: '⚠️',
      label: 'মনে রেখো:'
    },
    {
      title: 'নমুনা উদাহরণ / সমাধান (সবুজ)',
      border: '#16a34a',
      bg: '#f0fdf4',
      icon: '✓',
      label: 'উদাহরণ:'
    },
    {
      title: 'প্রশ্ন বা টাস্ক বক্স (গাঢ় ধূসর)',
      border: '#475569',
      bg: '#f8fafc',
      icon: '📝',
      label: 'অনুশীলন কাজ:'
    }
  ];

  // Insert Table
  const handleInsertTable = (customRows?: number, customCols?: number, customBorderType?: 'solid' | 'double' | 'dashed') => {
    const rCount = customRows || tableRows || 3;
    const cCount = customCols || tableCols || 3;
    const bType = customBorderType || tableBorderType || 'solid';
    const borderStyleCss = bType === 'double' ? '3px double #000' : 
                           bType === 'dashed' ? '1.5px dashed #000' : '1.5px solid #000';
    let tableHtml = `<div class="custom-table-container relative group my-2.5" draggable="true" style="position: relative; margin: 12px 0; clear: both;">
  <div class="no-print table-controls-bar opacity-0 group-hover:opacity-100 transition-opacity flex items-center justify-between" style="position: absolute; top: -16px; left: 0; right: 0; z-index: 25; pointer-events: auto;">
    <div class="table-drag-handle" draggable="true" title="মাউস দিয়ে টেনে যেকোনো পাতায় বা অবস্থানে বসান" style="background: #4f46e5; color: #ffffff; border-radius: 4px; padding: 2px 8px; font-size: 11px; font-weight: bold; cursor: grab; display: inline-flex; align-items: center; gap: 4px; box-shadow: 0 1px 3px rgba(0,0,0,0.15); user-select: none;">
      ✥ টেবিল সরান (টেনে নিয়ে বসান)
    </div>
    <button type="button" contenteditable="false" class="table-delete-btn" onclick="const p=this.closest('.custom-table-container') || this.closest('table'); const ca=p?.closest('.content-area'); p?.remove(); if(ca) ca.dispatchEvent(new Event('input', {bubbles:true}));" title="সম্পূর্ণ টেবিলটি মুছে ফেলুন" style="background: #fee2e2; color: #dc2626; border: 1px solid #f87171; border-radius: 4px; padding: 2px 7px; font-size: 11px; font-weight: bold; cursor: pointer; display: inline-flex; align-items: center; gap: 4px; box-shadow: 0 1px 3px rgba(0,0,0,0.1);">
      ✕ টেবিল মুছুন
    </button>
  </div>
  <table style="width: 100%; border-collapse: collapse; margin: 0; border: ${borderStyleCss}; font-size: inherit; table-layout: fixed;">
<tbody>\n`;
    for (let r = 0; r < rCount; r++) {
      tableHtml += `  <tr>\n`;
      for (let c = 0; c < cCount; c++) {
        const isHeader = r === 0;
        tableHtml += `    <td style="border: ${borderStyleCss}; padding: 8px 10px; height: 32px; min-width: 40px; vertical-align: top; font-weight: ${isHeader ? 'bold' : 'normal'}; background-color: ${isHeader ? '#f8fafc' : 'transparent'};"><br/></td>\n`;
      }
      tableHtml += `  </tr>\n`;
    }
    tableHtml += `</tbody>\n</table>\n</div>\n<p><br/></p>`;
        insertHtmlAtCursor(tableHtml);
    setTableDialogOpen(false);
  };

  // Insert Callout Box WITH 1-click delete button (hidden on print)
  const handleInsertCallout = (box: typeof CALLOUT_BOXES[0]) => {
    const boxHtml = `
      <div class="callout-note-box relative group" style="border-left: 4px solid ${box.border}; background-color: ${box.bg}; padding: 10px 14px; margin: 12px 0; border-radius: 4px; box-shadow: 0 1px 2px rgba(0,0,0,0.05); position: relative;">
        <button type="button" contenteditable="false" class="no-print callout-delete-btn" onclick="const p=this.closest('.callout-note-box'); const ca=p?.closest('.content-area'); p?.remove(); if(ca) ca.dispatchEvent(new Event('input', {bubbles:true}));" title="নোট বক্সটি মুছে ফেলুন" style="position: absolute; top: 6px; right: 6px; width: 22px; height: 22px; background: rgba(0,0,0,0.08); color: #dc2626; border: 1px solid rgba(0,0,0,0.15); border-radius: 4px; cursor: pointer; display: flex; align-items: center; justify-content: center; font-weight: bold; font-size: 13px; line-height: 1;">✕</button>
        <p style="margin: 0; font-weight: bold; color: ${box.border}; display: flex; align-items: center; gap: 6px;">
          <span>${box.icon}</span> <span>${box.label}</span>
        </p>
        <p style="margin: 4px 0 0 0; color: #1e293b;">এখানে বিবরণ বা টেক্সট লিখুন...</p>
      </div>
      <p><br/></p>
    `;
    insertHtmlAtCursor(boxHtml);
  };

  // Insert MCQ 4-Option Grid (ক, খ, গ, ঘ)
  const handleInsertMcqGrid = () => {
    const mcqHtml = `
      <table style="width: 100%; border-collapse: collapse; margin: 8px 0; border: none; font-size: inherit;">
        <tbody>
          <tr>
            <td style="width: 50%; padding: 6px 8px; border: none;">(ক)&nbsp;</td>
            <td style="width: 50%; padding: 6px 8px; border: none;">(খ)&nbsp;</td>
          </tr>
          <tr>
            <td style="width: 50%; padding: 6px 8px; border: none;">(গ)&nbsp;</td>
            <td style="width: 50%; padding: 6px 8px; border: none;">(ঘ)&nbsp;</td>
          </tr>
        </tbody>
      </table>
      <p><br/></p>
    `;
    insertHtmlAtCursor(mcqHtml);
  };

  // Insert Fraction (ভগ্নাংশ)
  const handleInsertFraction = () => {
    const fracHtml = `
      <span class="math-frac" style="display: inline-flex; flex-direction: column; vertical-align: middle; text-align: center; font-size: 0.9em; margin: 0 3px;">
        <span class="math-num" style="border-bottom: 1px solid currentColor; padding: 0 3px;">১</span>
        <span class="math-den" style="padding: 0 3px;">২</span>
      </span>&nbsp;
    `;
    insertHtmlAtCursor(fracHtml);
  };

  // Insert Today's Date
  const handleInsertDate = (bengali = true) => {
    const today = new Date();
    const day = String(today.getDate()).padStart(2, '0');
    const month = String(today.getMonth() + 1).padStart(2, '0');
    const year = today.getFullYear();
    const bengaliDigits = ['০', '১', '২', '৩', '৪', '৫', '৬', '৭', '৮', '৯'];
    const dateStr = `${day}/${month}/${year}`;
    const resultStr = bengali ? dateStr.replace(/\d/g, d => bengaliDigits[parseInt(d)]) : dateStr;
    insertHtmlAtCursor(`<strong>তারিখ: ${resultStr}</strong> `);
  };

  // Insert Image from file
  const handleImageUpload = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    const reader = new FileReader();
    reader.onload = (event) => {
      const dataUri = event.target?.result as string;
      const imgHtml = `<p style="text-align: center; margin: 12px 0;"><img src="${dataUri}" alt="Image" style="max-width: 100%; max-height: 4in; height: auto; border-radius: 4px; display: inline-block;" /></p><p><br/></p>`;
      insertHtmlAtCursor(imgHtml);
      if (imageFileInputRef.current) imageFileInputRef.current.value = '';
      setImageDialogOpen(false);
    };
    reader.readAsDataURL(file);
  };

  // Insert Image from URL
  const handleInsertImageUrl = () => {
    if (!imageUrl.trim()) return;
    const imgHtml = `<p style="text-align: center; margin: 12px 0;"><img src="${imageUrl.trim()}" alt="Image" style="max-width: 100%; max-height: 4in; height: auto; border-radius: 4px; display: inline-block;" /></p><p><br/></p>`;
    insertHtmlAtCursor(imgHtml);
    setImageUrl('');
    setImageDialogOpen(false);
  };

  // Change font family (works cleanly for both highlighted text selection and full page/document)
  const handleFontFamily = (fontVal: string) => {
    const sel = window.getSelection();
    let activeRange: Range | null = null;
    const targetArea = savedTargetAreaRef.current;

    if (sel && sel.rangeCount > 0 && !sel.isCollapsed && sel.anchorNode) {
      let node: Node | null = sel.anchorNode;
      while (node) {
        if (node.nodeType === Node.ELEMENT_NODE && (node as HTMLElement).classList.contains('content-area')) {
          activeRange = sel.getRangeAt(0);
          break;
        }
        node = node.parentNode;
      }
    } else if (savedRangeRef.current && !savedRangeRef.current.collapsed && targetArea && targetArea.contains(savedRangeRef.current.commonAncestorContainer)) {
      activeRange = savedRangeRef.current;
    }

    if (activeRange && !activeRange.collapsed) {
      try {
        const span = document.createElement('span');
        span.style.fontFamily = fontVal;
        const fragment = activeRange.extractContents();
        fragment.querySelectorAll('[style]').forEach((el) => {
          (el as HTMLElement).style.fontFamily = '';
        });
        fragment.querySelectorAll('font[face]').forEach((el) => {
          el.removeAttribute('face');
        });
        span.appendChild(fragment);
        activeRange.insertNode(span);
        const newRange = document.createRange();
        newRange.selectNodeContents(span);
        savedRangeRef.current = newRange;
        if (sel) {
          sel.removeAllRanges();
          sel.addRange(newRange);
        }
        const hostArea = (span.closest('.content-area') || targetArea) as HTMLElement | null;
        hostArea?.dispatchEvent(new Event('input', { bubbles: true }));
        return;
      } catch {
        // Fallback below
      }
    }

    if (onFontFamilyChange) {
      onFontFamilyChange(fontVal);
    } else {
      exec('fontName', fontVal);
    }
  };

  // Change font size
  const handleFontSize = (pt: number) => {
    const sel = window.getSelection();
    if (sel && sel.rangeCount > 0 && !sel.isCollapsed) {
      const span = document.createElement('span');
      span.style.fontSize = `${pt}pt`;
      const range = sel.getRangeAt(0);
      try {
        span.appendChild(range.extractContents());
        range.insertNode(span);
        const newRange = document.createRange();
        newRange.selectNodeContents(span);
        sel.removeAllRanges();
        sel.addRange(newRange);
      } catch (e) {
        exec('fontSize', '3');
      }
    } else {
      const activeEl = document.querySelector('.content-area:focus') || 
                       document.querySelector('.paper.ring-4 .content-area');
      if (activeEl instanceof HTMLElement) {
        activeEl.style.fontSize = `${pt}pt`;
      }
    }
  };

  // Change Line Spacing (MS Word-style: selected lines/paragraphs, caret paragraph, or whole page/doc)
  const getTargetFallbackAreas = (): HTMLElement[] => {
    if (typeof document === 'undefined') return [];
    if (applyScope === 'all' || activePageIndex === null || activePageIndex === undefined) {
      return Array.from(document.querySelectorAll<HTMLElement>('.content-area'));
    }
    const single = (
      document.querySelector(`.paper-idx-${activePageIndex} .content-area`) ||
      document.querySelector('.paper.ring-4 .content-area') ||
      document.querySelector('.content-area')
    ) as HTMLElement | null;
    return single ? [single] : [];
  };

  const handleLineHeight = (val: string) => {
    const parsed = parseFloat(val);
    if (isNaN(parsed) || parsed < 0.8 || parsed > 4.0) return;
    const normalizedVal = parsed === 1 ? '1.0' : parsed === 2 ? '2.0' : parsed === 3 ? '3.0' : String(parsed);

    // Check whether user is actively selecting/editing inside a page or released editing to adjust page/doc scope
    const sel = typeof window !== 'undefined' ? window.getSelection() : null;
    const hasLiveAreaSelection = Boolean(
      sel &&
      sel.rangeCount > 0 &&
      sel.anchorNode &&
      (sel.anchorNode.nodeType === Node.ELEMENT_NODE
        ? (sel.anchorNode as HTMLElement).closest('.content-area')
        : sel.anchorNode.parentElement?.closest('.content-area'))
    );
    const hasSavedNonCollapsedSelection = Boolean(
      savedRangeRef.current &&
      !savedRangeRef.current.collapsed &&
      savedTargetAreaRef.current &&
      document.body.contains(savedTargetAreaRef.current)
    );
    const hasFocusedPageCaret = Boolean(
      activePageIndex !== null &&
      activePageIndex !== undefined &&
      savedRangeRef.current &&
      savedTargetAreaRef.current &&
      document.body.contains(savedTargetAreaRef.current)
    );

    const useSelectionScope = hasLiveAreaSelection || hasSavedNonCollapsedSelection || hasFocusedPageCaret;
    const result = applyWordLineSpacing({
      value: normalizedVal,
      savedRange: useSelectionScope ? savedRangeRef.current : null,
      savedArea: useSelectionScope ? savedTargetAreaRef.current : null,
      fallbackAreas: getTargetFallbackAreas(),
    });

    setActiveLineHeight(normalizedVal);

    if (result.mode === 'area' && onLineHeightChange) {
      onLineHeightChange(parsed);
    }
  };

  const handleParagraphGap = (marginBottomPx: string) => {
    const hasPageTarget = activePageIndex !== null && activePageIndex !== undefined;
    applyParagraphSpacingAfter({
      marginBottomPx,
      savedRange: hasPageTarget || (savedRangeRef.current && !savedRangeRef.current.collapsed) ? savedRangeRef.current : null,
      savedArea: hasPageTarget || (savedRangeRef.current && !savedRangeRef.current.collapsed) ? savedTargetAreaRef.current : null,
      fallbackAreas: getTargetFallbackAreas(),
    });
  };

  // Format Heading (H1, H2, H3, P)
  const handleHeading = (tag: string) => {
    exec('formatBlock', tag);
  };

  // ────────────────── SIDEBAR MODE RENDER ──────────────────
  if (mode === 'sidebar') {
    return (
      <div className={cn("flex flex-col h-full min-h-0 bg-white select-none font-kalpurush overflow-hidden text-slate-800", className)}>
        {/* Navigation Tabs (only if not controlled externally) */}
        {!externalTab && (
          <div className="grid grid-cols-3 border-b bg-slate-50 text-xs font-black p-1 gap-1 shrink-0">
            <button
              type="button"
              onClick={() => setActiveTab('home')}
              className={cn("py-2 px-1 rounded-md transition-all text-center flex items-center justify-center gap-1.5", activeTab === 'home' ? "bg-white text-indigo-700 shadow-xs border border-slate-200" : "text-slate-500 hover:text-slate-800")}
            >
              <Type className="w-3.5 h-3.5" />
              <span>হোম</span>
            </button>
            <button
              type="button"
              onClick={() => setActiveTab('layout')}
              className={cn("py-2 px-1 rounded-md transition-all text-center flex items-center justify-center gap-1.5", activeTab === 'layout' ? "bg-white text-indigo-700 shadow-xs border border-slate-200" : "text-slate-500 hover:text-slate-800")}
            >
              <Columns2 className="w-3.5 h-3.5" />
              <span>লেআউট</span>
            </button>
            <button
              type="button"
              onClick={() => setActiveTab('insert')}
              className={cn("py-2 px-1 rounded-md transition-all text-center flex items-center justify-center gap-1.5", activeTab === 'insert' ? "bg-white text-indigo-700 shadow-xs border border-slate-200" : "text-slate-500 hover:text-slate-800")}
            >
              <Plus className="w-3.5 h-3.5" />
              <span>ইনসার্ট</span>
            </button>
          </div>
        )}

        {/* Scrollable Body */}
        <div className="flex-1 min-h-0 overflow-y-auto p-4 pb-16 space-y-4 custom-scrollbar text-xs">
          {/* ═══════════ TAB 1: HOME ═══════════ */}
          {activeTab === 'home' && (
            <div className="space-y-4 animate-in fade-in duration-300">
              {/* Section 1: Font & Formatting */}
              <div className="p-3.5 rounded-xl border border-slate-200 bg-slate-50/50 space-y-3">
                <h4 className="text-[11px] font-black text-slate-500 uppercase flex items-center gap-1.5">
                  <Type className="w-3.5 h-3.5 text-indigo-600" /> ফন্ট ও টেক্সট সাইজ
                </h4>
                
                {/* Font Family */}
                <div className="space-y-1">
                  <label className="text-[10px] font-bold text-slate-500">ফন্ট ফ্যামিলি</label>
                  <select
                    className="w-full h-8 text-xs font-bold bg-white rounded-md border border-slate-200 px-2 outline-none focus:border-indigo-500"
                    value={activeFontOption.value}
                    onChange={e => handleFontFamily(e.target.value)}
                  >
                    {FONT_FAMILIES.map(f => (
                      <option key={f.value} value={f.value} style={{ fontFamily: f.value }}>{f.label}</option>
                    ))}
                  </select>
                </div>

                {/* Font Size Buttons */}
                <div className="space-y-1.5">
                  <div className="flex justify-between items-center">
                    <label className="text-[10px] font-bold text-slate-500">ফন্ট সাইজ (pt)</label>
                    <span className="text-xs font-black text-indigo-600">{currentFontSize}pt</span>
                  </div>
                  <div className="grid grid-cols-5 gap-1">
                    {[9, 10, 10.5, 11, 12, 14, 16, 18, 20, 24].map(sz => (
                      <button
                        key={sz}
                        type="button"
                        onClick={() => {
                          if (onFontSizeChange) onFontSizeChange(sz);
                          else handleFontSize(sz);
                        }}
                        className={cn(
                          "h-7 text-[10px] font-bold rounded border transition-all",
                          Number(currentFontSize) === sz ? "bg-indigo-600 text-white border-indigo-600" : "bg-white text-slate-700 border-slate-200 hover:border-indigo-300"
                        )}
                      >
                        {sz}
                      </button>
                    ))}
                  </div>
                </div>

                {/* Text Formatting Toolbar */}
                <div className="space-y-1 pt-1">
                  <label className="text-[10px] font-bold text-slate-500">টেক্সট স্টাইল</label>
                  <div className="flex flex-wrap gap-1 bg-white p-1 rounded-md border border-slate-200">
                    <button type="button" onMouseDown={e => e.preventDefault()} onClick={() => exec('bold')} className="h-7 w-7 rounded flex items-center justify-center hover:bg-slate-100 font-bold" title="বোল্ড (Ctrl+B)"><Bold className="w-3.5 h-3.5" /></button>
                    <button type="button" onMouseDown={e => e.preventDefault()} onClick={() => exec('italic')} className="h-7 w-7 rounded flex items-center justify-center hover:bg-slate-100 italic" title="ইটালিক (Ctrl+I)"><Italic className="w-3.5 h-3.5" /></button>
                    <button type="button" onMouseDown={e => e.preventDefault()} onClick={() => exec('underline')} className="h-7 w-7 rounded flex items-center justify-center hover:bg-slate-100 underline" title="আন্ডারলাইন (Ctrl+U)"><Underline className="w-3.5 h-3.5" /></button>
                    <button type="button" onMouseDown={e => e.preventDefault()} onClick={() => exec('strikeThrough')} className="h-7 w-7 rounded flex items-center justify-center hover:bg-slate-100" title="মাঝখান দিয়ে কাটা"><Strikethrough className="w-3.5 h-3.5" /></button>
                    <button type="button" onMouseDown={e => e.preventDefault()} onClick={() => exec('subscript')} className="h-7 w-7 rounded flex items-center justify-center hover:bg-slate-100" title="সাবস্ক্রিপ্ট (পাদটীকা)"><Subscript className="w-3.5 h-3.5" /></button>
                    <button type="button" onMouseDown={e => e.preventDefault()} onClick={() => exec('superscript')} className="h-7 w-7 rounded flex items-center justify-center hover:bg-slate-100" title="সুপারস্ক্রিপ্ট (পাওয়ার)"><Superscript className="w-3.5 h-3.5" /></button>
                    <button type="button" onMouseDown={e => e.preventDefault()} onClick={() => exec('removeFormat')} className="h-7 w-7 rounded flex items-center justify-center hover:bg-slate-100 text-red-500" title="ফরম্যাটিং মুছুন"><RemoveFormatting className="w-3.5 h-3.5" /></button>
                  </div>
                </div>

                {/* Text & Highlight Color */}
                <div className="grid grid-cols-2 gap-2 pt-1">
                  <div className="space-y-1">
                    <label className="text-[10px] font-bold text-slate-500">টেক্সট রং</label>
                    <div className="flex items-center gap-1">
                      <input type="color" defaultValue="#000000" onChange={e => exec('foreColor', e.target.value)} className="w-8 h-7 rounded border border-slate-200 cursor-pointer p-0 bg-white" />
                      <div className="flex gap-0.5">
                        {['#000000', '#1e3a8a', '#dc2626', '#16a34a'].map(col => (
                          <button key={col} type="button" onMouseDown={e => e.preventDefault()} onClick={() => exec('foreColor', col)} className="w-4 h-7 rounded-sm border border-slate-300" style={{ backgroundColor: col }} />
                        ))}
                      </div>
                    </div>
                  </div>
                  <div className="space-y-1">
                    <label className="text-[10px] font-bold text-slate-500">হাইলাইট রং</label>
                    <div className="flex gap-1">
                      {['#fef08a', '#bbf7d0', '#bae6fd', '#fbcfe8'].map(col => (
                        <button key={col} type="button" onMouseDown={e => e.preventDefault()} onClick={() => exec('hiliteColor', col)} className="flex-1 h-7 rounded-sm border border-slate-300" style={{ backgroundColor: col }} />
                      ))}
                    </div>
                  </div>
                </div>
              </div>

              {/* Section 2: Paragraph & Alignment */}
              <div className="p-3.5 rounded-xl border border-slate-200 bg-slate-50/50 space-y-3">
                <h4 className="text-[11px] font-black text-slate-500 uppercase flex items-center gap-1.5">
                  <AlignLeft className="w-3.5 h-3.5 text-indigo-600" /> প্যারাগ্রাফ ও সাজসজ্জা
                </h4>

                {/* Alignment */}
                <div className="flex gap-1 bg-white p-1 rounded-md border border-slate-200">
                  <button type="button" onMouseDown={e => e.preventDefault()} onClick={() => exec('justifyLeft')} className="flex-1 h-7 rounded flex items-center justify-center hover:bg-slate-100" title="বামে"><AlignLeft className="w-3.5 h-3.5" /></button>
                  <button type="button" onMouseDown={e => e.preventDefault()} onClick={() => exec('justifyCenter')} className="flex-1 h-7 rounded flex items-center justify-center hover:bg-slate-100" title="মাঝে"><AlignCenter className="w-3.5 h-3.5" /></button>
                  <button type="button" onMouseDown={e => e.preventDefault()} onClick={() => exec('justifyRight')} className="flex-1 h-7 rounded flex items-center justify-center hover:bg-slate-100" title="ডানে"><AlignRight className="w-3.5 h-3.5" /></button>
                  <button type="button" onMouseDown={e => e.preventDefault()} onClick={() => exec('justifyFull')} className="flex-1 h-7 rounded flex items-center justify-center hover:bg-slate-100" title="সমান (Justify)"><AlignJustify className="w-3.5 h-3.5" /></button>
                </div>

                {/* Line Spacing (MS Word style) */}
                <div className="space-y-1.5">
                  <div className="flex items-center justify-between">
                    <label className="text-[10px] font-bold text-slate-500 flex items-center gap-1">
                      <ArrowUpDown className="w-3 h-3 text-indigo-600" /> লাইন স্পেসিং
                    </label>
                    <span className="text-[10px] font-black text-indigo-700 bg-indigo-50 px-1.5 py-0.5 rounded">
                      {activeLineHeight}
                    </span>
                  </div>
                  <div className="grid grid-cols-5 gap-1">
                    {LINE_SPACINGS.map(sp => {
                      const isActive = activeLineHeight === sp.value;
                      return (
                        <button
                          key={sp.value}
                          type="button"
                          onMouseDown={e => e.preventDefault()}
                          onClick={() => handleLineHeight(sp.value)}
                          title={sp.label}
                          className={cn(
                            "h-7 text-[10px] font-bold rounded border transition-colors",
                            isActive
                              ? "bg-indigo-600 text-white border-indigo-600 shadow-xs"
                              : "bg-white text-slate-700 border-slate-200 hover:border-indigo-400"
                          )}
                        >
                          {sp.value}
                        </button>
                      );
                    })}
                  </div>
                  <div className="flex items-center gap-1 pt-0.5">
                    {['2.5', '3.0'].map(extraVal => (
                      <button
                        key={extraVal}
                        type="button"
                        onMouseDown={e => e.preventDefault()}
                        onClick={() => handleLineHeight(extraVal)}
                        className={cn(
                          "h-6 px-2 text-[10px] font-bold rounded border transition-colors",
                          activeLineHeight === extraVal
                            ? "bg-indigo-600 text-white border-indigo-600"
                            : "bg-white text-slate-600 border-slate-200 hover:border-indigo-400"
                        )}
                      >
                        {extraVal}
                      </button>
                    ))}
                    <input
                      type="number"
                      step="0.05"
                      min="0.8"
                      max="4"
                      value={customLineHeight}
                      onChange={e => setCustomLineHeight(e.target.value)}
                      onKeyDown={e => {
                        if (e.key === 'Enter') {
                          e.preventDefault();
                          if (customLineHeight.trim()) handleLineHeight(customLineHeight.trim());
                        }
                      }}
                      placeholder="কাস্টম"
                      className="h-6 w-14 text-[10px] font-bold text-center rounded border border-slate-200 bg-white px-1 focus:outline-none focus:border-indigo-500"
                    />
                    <button
                      type="button"
                      onMouseDown={e => e.preventDefault()}
                      onClick={() => { if (customLineHeight.trim()) handleLineHeight(customLineHeight.trim()); }}
                      className="h-6 px-2 text-[10px] font-bold rounded border border-indigo-200 bg-indigo-50 text-indigo-700 hover:bg-indigo-100"
                      title="কাস্টম লাইন স্পেসিং প্রয়োগ করুন"
                    >
                      সেট
                    </button>
                  </div>
                  <div className="flex items-center gap-1 pt-0.5">
                    <span className="text-[9px] font-bold text-slate-400 mr-0.5">প্যারা ফাঁক:</span>
                    <button
                      type="button"
                      onMouseDown={e => e.preventDefault()}
                      onClick={() => handleParagraphGap('0px')}
                      className="flex-1 h-6 text-[9px] font-bold rounded border border-slate-200 bg-white text-slate-600 hover:border-indigo-400"
                      title="প্যারাগ্রাফের নিচের ফাঁক বাদ দিন"
                    >
                      আঁটসাঁট
                    </button>
                    <button
                      type="button"
                      onMouseDown={e => e.preventDefault()}
                      onClick={() => handleParagraphGap('6px')}
                      className="flex-1 h-6 text-[9px] font-bold rounded border border-slate-200 bg-white text-slate-600 hover:border-indigo-400"
                      title="সাধারণ প্যারাগ্রাফ ফাঁক (6px)"
                    >
                      মাঝারি
                    </button>
                    <button
                      type="button"
                      onMouseDown={e => e.preventDefault()}
                      onClick={() => handleParagraphGap('12px')}
                      className="flex-1 h-6 text-[9px] font-bold rounded border border-slate-200 bg-white text-slate-600 hover:border-indigo-400"
                      title="প্যারাগ্রাফের পরে বাড়তি ফাঁক (12px)"
                    >
                      বেশি ফাঁক
                    </button>
                  </div>
                </div>

                {/* Lists & Indents */}
                <div className="flex flex-wrap gap-1">
                  <button type="button" onMouseDown={e => e.preventDefault()} onClick={() => exec('insertUnorderedList')} className="flex-1 h-7 text-[11px] font-bold rounded border border-slate-200 bg-white hover:bg-slate-100 flex items-center justify-center gap-1" title="বুলেট লিস্ট"><List className="w-3.5 h-3.5 text-indigo-600" /> বুলেট</button>
                  <button type="button" onMouseDown={e => e.preventDefault()} onClick={() => exec('insertOrderedList')} className="flex-1 h-7 text-[11px] font-bold rounded border border-slate-200 bg-white hover:bg-slate-100 flex items-center justify-center gap-1" title="নম্বর লিস্ট"><ListOrdered className="w-3.5 h-3.5 text-indigo-600" /> ১, ২, ৩</button>
                  <button type="button" onMouseDown={e => e.preventDefault()} onClick={() => exec('outdent')} className="h-7 px-2 rounded border border-slate-200 bg-white hover:bg-slate-100" title="ইন্ডেন্ট কমান"><Outdent className="w-3.5 h-3.5" /></button>
                  <button type="button" onMouseDown={e => e.preventDefault()} onClick={() => exec('indent')} className="h-7 px-2 rounded border border-slate-200 bg-white hover:bg-slate-100" title="ইন্ডেন্ট বাড়ান"><Indent className="w-3.5 h-3.5" /></button>
                </div>

                {/* Return to Line Start Button */}
                {onResetLineIndent && (
                  <button
                    type="button"
                    onMouseDown={e => e.preventDefault()}
                    onClick={onResetLineIndent}
                    className="w-full h-7 rounded border border-amber-300 bg-amber-50 hover:bg-amber-100 text-amber-900 font-bold text-[11px] flex items-center justify-center gap-1.5 transition-all cursor-pointer"
                  >
                    ⬅ পাতার শুরুতে ফিরিয়ে আনুন
                  </button>
                )}
              </div>

              {/* Section 3: Headings & Undo */}
              <div className="p-3.5 rounded-xl border border-slate-200 bg-slate-50/50 space-y-3">
                <h4 className="text-[11px] font-black text-slate-500 uppercase flex items-center gap-1.5">
                  <Heading1 className="w-3.5 h-3.5 text-indigo-600" /> হেডিং ও হিস্টোরি
                </h4>
                <div className="grid grid-cols-4 gap-1">
                  <button type="button" onMouseDown={e => e.preventDefault()} onClick={() => handleHeading('h1')} className="h-7 text-[10px] font-black rounded border border-slate-200 bg-white hover:bg-slate-100">H1</button>
                  <button type="button" onMouseDown={e => e.preventDefault()} onClick={() => handleHeading('h2')} className="h-7 text-[10px] font-black rounded border border-slate-200 bg-white hover:bg-slate-100">H2</button>
                  <button type="button" onMouseDown={e => e.preventDefault()} onClick={() => handleHeading('h3')} className="h-7 text-[10px] font-black rounded border border-slate-200 bg-white hover:bg-slate-100">H3</button>
                  <button type="button" onMouseDown={e => e.preventDefault()} onClick={() => handleHeading('p')} className="h-7 text-[10px] font-bold rounded border border-slate-200 bg-white hover:bg-slate-100">প্যারাগ্রাফ</button>
                </div>
                <div className="flex gap-2 pt-1">
                  <button type="button" onMouseDown={e => e.preventDefault()} onClick={() => exec('undo')} className="flex-1 h-7 rounded border border-slate-200 bg-white hover:bg-slate-100 font-bold text-[11px] flex items-center justify-center gap-1"><Undo className="w-3 h-3" /> আনডু (Ctrl+Z)</button>
                  <button type="button" onMouseDown={e => e.preventDefault()} onClick={() => exec('redo')} className="flex-1 h-7 rounded border border-slate-200 bg-white hover:bg-slate-100 font-bold text-[11px] flex items-center justify-center gap-1"><Redo className="w-3 h-3" /> রিডু (Ctrl+Y)</button>
                </div>
              </div>
            </div>
          )}

          {/* ═══════════ TAB 2: LAYOUT ═══════════ */}
          {activeTab === 'layout' && (
            <div className="space-y-4 animate-in fade-in duration-300">
              {/* Section 1: Apply Scope */}
              {onApplyScopeChange && (
                <div className="p-3.5 rounded-xl border border-amber-200 bg-amber-50/50 space-y-2">
                  <span className="text-[11px] font-black text-amber-900 uppercase">সেটিংস প্রয়োগের পরিধি</span>
                  <div className="flex gap-1.5">
                    <button
                      type="button"
                      onClick={() => onApplyScopeChange('single')}
                      className={cn("flex-1 py-1.5 rounded-lg border font-bold text-[11px] transition-all", applyScope === 'single' ? "bg-blue-600 text-white border-blue-600 shadow-xs" : "bg-white text-slate-700 border-slate-300")}
                    >
                      📄 এই পাতায়
                    </button>
                    <button
                      type="button"
                      onClick={() => onApplyScopeChange('all')}
                      className={cn("flex-1 py-1.5 rounded-lg border font-bold text-[11px] transition-all", applyScope === 'all' ? "bg-indigo-600 text-white border-indigo-600 shadow-xs" : "bg-white text-slate-700 border-slate-300")}
                    >
                      📑 সব পাতায়
                    </button>
                  </div>
                  <p className="text-[10px] text-amber-800 font-bold">
                    {applyScope === 'all' ? '✓ মার্জিন ও কলাম সকল পাতায় একযোগে প্রয়োগ হবে' : '• শুধুমাত্র বর্তমান পাতায় প্রয়োগ হবে'}
                  </p>
                </div>
              )}

              {/* Section 2: Page Setup */}
              <div className="p-3.5 rounded-xl border border-slate-200 bg-slate-50/50 space-y-3">
                <h4 className="text-[11px] font-black text-slate-500 uppercase flex items-center gap-1.5">
                  <Columns2 className="w-3.5 h-3.5 text-indigo-600" /> পেজ সেটআপ ও মার্জিন
                </h4>

                {/* Margins */}
                <div className="space-y-1">
                  <label className="text-[10px] font-bold text-slate-500">মার্জিন প্রিসেট</label>
                  <div className="grid grid-cols-3 gap-1">
                    <button type="button" onClick={() => onMarginPresetChange?.('normal')} className="h-7 text-[10px] font-bold rounded border bg-white border-slate-200 hover:border-indigo-400">সাধারণ (০.৫")</button>
                    <button type="button" onClick={() => onMarginPresetChange?.('narrow')} className="h-7 text-[10px] font-bold rounded border bg-white border-slate-200 hover:border-indigo-400">সরু (০.২৫")</button>
                    <button type="button" onClick={() => onMarginPresetChange?.('wide')} className="h-7 text-[10px] font-bold rounded border bg-white border-slate-200 hover:border-indigo-400">প্রশস্ত (১.০")</button>
                  </div>
                </div>

                {/* Columns */}
                <div className="space-y-1 pt-1">
                  <div className="flex justify-between items-center">
                    <label className="text-[10px] font-bold text-slate-500">কলাম সংখ্যা</label>
                    <label className="text-[10px] font-bold text-slate-500 flex items-center gap-1 cursor-pointer">
                      <input type="checkbox" checked={currentColumnRule} onChange={e => onColumnsChange?.(currentColumns, e.target.checked)} className="rounded" /> কলামের দাগ
                    </label>
                  </div>
                  <div className="grid grid-cols-3 gap-1.5">
                    {[1, 2, 3].map(c => (
                      <button
                        key={c}
                        type="button"
                        onClick={() => onColumnsChange?.(c, currentColumnRule)}
                        className={cn(
                          "h-8 text-xs font-black rounded-lg border transition-all flex items-center justify-center gap-1",
                          currentColumns === c ? "bg-indigo-600 text-white border-indigo-600 shadow-xs" : "bg-white text-slate-700 border-slate-200 hover:border-indigo-300"
                        )}
                      >
                        {c === 1 ? <Square className="w-3.5 h-3.5" /> : c === 2 ? <Columns2 className="w-3.5 h-3.5" /> : <Columns3 className="w-3.5 h-3.5" />}
                        <span>{c} কলাম</span>
                      </button>
                    ))}
                  </div>
                </div>

                {/* Orientation & Size */}
                <div className="grid grid-cols-2 gap-2 pt-1">
                  <div className="space-y-1">
                    <label className="text-[10px] font-bold text-slate-500">ওরিয়েন্টেশন</label>
                    <div className="flex gap-1">
                      <button type="button" onClick={() => onOrientationChange?.('portrait')} className={cn("flex-1 h-7 rounded border font-bold text-[10px] flex items-center justify-center gap-1", currentOrientation === 'portrait' ? "bg-indigo-600 text-white border-indigo-600" : "bg-white text-slate-700 border-slate-200")}>
                        <RectangleVertical className="w-3 h-3" /> খাড়া
                      </button>
                      <button type="button" onClick={() => onOrientationChange?.('landscape')} className={cn("flex-1 h-7 rounded border font-bold text-[10px] flex items-center justify-center gap-1", currentOrientation === 'landscape' ? "bg-indigo-600 text-white border-indigo-600" : "bg-white text-slate-700 border-slate-200")}>
                        <RectangleHorizontal className="w-3 h-3" /> শোয়ানো
                      </button>
                    </div>
                  </div>
                  <div className="space-y-1">
                    <label className="text-[10px] font-bold text-slate-500">পেজ সাইজ</label>
                    <select
                      className="w-full h-7 text-xs font-bold bg-white rounded border border-slate-200 px-1.5 outline-none"
                      value={currentPageSize}
                      onChange={e => onPageSizeChange?.(e.target.value as any)}
                    >
                      <option value="a4">A4 (বোর্ড)</option>
                      <option value="letter">Letter</option>
                      <option value="legal">Legal</option>
                    </select>
                  </div>
                </div>

                {/* Page Border */}
                <div className="space-y-1 pt-1">
                  <label className="text-[10px] font-bold text-slate-500">পেজ বর্ডার</label>
                  <div className="grid grid-cols-4 gap-1">
                    <button type="button" onClick={() => onPageBorderChange?.('none')} className={cn("h-7 rounded border font-bold text-[10px]", currentPageBorder === 'none' ? "bg-indigo-600 text-white border-indigo-600" : "bg-white border-slate-200")}>বর্ডারহীন</button>
                    <button type="button" onClick={() => onPageBorderChange?.('thin')} className={cn("h-7 rounded border font-bold text-[10px]", currentPageBorder === 'thin' ? "bg-indigo-600 text-white border-indigo-600" : "bg-white border-slate-200")}>চিকন</button>
                    <button type="button" onClick={() => onPageBorderChange?.('double')} className={cn("h-7 rounded border font-bold text-[10px]", currentPageBorder === 'double' ? "bg-indigo-600 text-white border-indigo-600" : "bg-white border-slate-200")}>ডাবল</button>
                    <button type="button" onClick={() => onPageBorderChange?.('box')} className={cn("h-7 rounded border font-bold text-[10px]", currentPageBorder === 'box' ? "bg-indigo-600 text-white border-indigo-600" : "bg-white border-slate-200")}>বক্স ফ্রেম</button>
                  </div>
                </div>
              </div>

              {/* Section 3: Page Management Actions */}
              <div className="p-3.5 rounded-xl border border-slate-200 bg-slate-50/50 space-y-2">
                <h4 className="text-[11px] font-black text-slate-500 uppercase flex items-center gap-1.5">
                  <FileText className="w-3.5 h-3.5 text-indigo-600" /> পাতা ব্যবস্থাপনা
                </h4>
                <div className="flex gap-2">
                  <button
                    type="button"
                    onClick={onAddPage}
                    className="flex-1 h-8 rounded-lg bg-indigo-600 hover:bg-indigo-700 text-white font-bold text-xs flex items-center justify-center gap-1.5 shadow-xs transition-all"
                  >
                    <Plus className="w-3.5 h-3.5" /> নতুন পাতা যোগ
                  </button>
                  <button
                    type="button"
                    onClick={onDeletePage}
                    className="flex-1 h-8 rounded-lg bg-red-50 hover:bg-red-100 text-red-600 border border-red-200 font-bold text-xs flex items-center justify-center gap-1.5 transition-all"
                  >
                    <Trash2 className="w-3.5 h-3.5" /> পাতা মুছুন
                  </button>
                </div>
                {onInsertPageBreak && (
                  <button
                    type="button"
                    onClick={onInsertPageBreak}
                    className="w-full h-7 rounded border border-slate-200 bg-white hover:bg-slate-100 text-slate-700 font-bold text-[11px] flex items-center justify-center gap-1"
                  >
                    <Split className="w-3 h-3 text-indigo-600" /> এই স্থান হতে পরবর্তী পাতায় পাঠান (Page Break)
                  </button>
                )}
              </div>
            </div>
          )}

          {/* ═══════════ TAB 3: INSERT & TABLES ═══════════ */}
          {activeTab === 'insert' && (
            <div className="space-y-4 animate-in fade-in duration-300">
              {/* Section 1: Table & Row/Col Controls */}
              <div className="p-3.5 rounded-xl border border-slate-200 bg-slate-50/50 space-y-3">
                <h4 className="text-[11px] font-black text-slate-500 uppercase flex items-center gap-1.5">
                  <TableIcon className="w-3.5 h-3.5 text-indigo-600" /> টেবিল ও সারি-কলাম টুলস
                </h4>

                {/* Create Table Button */}
                <button
                  type="button"
                  onMouseDown={() => captureCurrentSelection()}
                  onClick={() => {
                    captureCurrentSelection();
                    setTableDialogOpen(true);
                  }}
                  className="w-full h-8 rounded-lg bg-indigo-600 hover:bg-indigo-700 text-white font-bold text-xs flex items-center justify-center gap-1.5 shadow-xs"
                >
                  <Plus className="w-3.5 h-3.5" /> নতুন টেবিল তৈরি করুন
                </button>

                                {/* Row & Column Actions */}
                <div className="space-y-1.5 pt-1">
                  <label className="text-[10px] font-bold text-slate-500">সারি ও কলাম বাড়ানো/কমানো</label>
                  <div className="grid grid-cols-2 gap-1.5">
                    <button
                      type="button"
                      onMouseDown={e => e.preventDefault()}
                      onClick={() => insertTableRow(true)}
                      className="h-8 rounded-lg bg-white border border-slate-200 hover:bg-indigo-50 hover:text-indigo-700 font-bold text-xs flex items-center justify-center gap-1 shadow-xs"
                    >
                      <Plus className="w-3.5 h-3.5 text-indigo-600" /> সারি বাড়ান
                    </button>
                    <button
                      type="button"
                      onMouseDown={e => e.preventDefault()}
                      onClick={deleteTableRow}
                      className="h-8 rounded-lg bg-white border border-slate-200 hover:bg-red-50 hover:text-red-600 font-bold text-xs flex items-center justify-center gap-1 shadow-xs"
                    >
                      <Minus className="w-3.5 h-3.5 text-red-500" /> সারি কমান
                    </button>
                    <button
                      type="button"
                      onMouseDown={e => e.preventDefault()}
                      onClick={() => insertTableColumn(true)}
                      className="h-8 rounded-lg bg-white border border-slate-200 hover:bg-indigo-50 hover:text-indigo-700 font-bold text-xs flex items-center justify-center gap-1 shadow-xs"
                    >
                      <Plus className="w-3.5 h-3.5 text-indigo-600" /> কলাম বাড়ান
                    </button>
                    <button
                      type="button"
                      onMouseDown={e => e.preventDefault()}
                      onClick={deleteTableColumn}
                      className="h-8 rounded-lg bg-white border border-slate-200 hover:bg-red-50 hover:text-red-600 font-bold text-xs flex items-center justify-center gap-1 shadow-xs"
                    >
                      <Minus className="w-3.5 h-3.5 text-red-500" /> কলাম কমান
                    </button>
                  </div>
                </div>

                {/* Table Width & Cell Size */}
                <div className="space-y-1.5 pt-1">
                  <label className="text-[10px] font-bold text-slate-500">টেবিলের প্রস্থ</label>
                  <div className="grid grid-cols-4 gap-1">
                    <button type="button" onClick={() => setTableWidth('100%')} className="h-7 text-[10px] font-bold rounded border bg-white hover:bg-slate-100">১০০%</button>
                    <button type="button" onClick={() => setTableWidth('80%')} className="h-7 text-[10px] font-bold rounded border bg-white hover:bg-slate-100">৮০%</button>
                    <button type="button" onClick={() => setTableWidth('60%')} className="h-7 text-[10px] font-bold rounded border bg-white hover:bg-slate-100">৬০%</button>
                    <button type="button" onClick={() => setTableWidth('auto')} className="h-7 text-[10px] font-bold rounded border bg-white hover:bg-slate-100">অটো</button>
                  </div>
                </div>

                <button
                  type="button"
                  onClick={deleteActiveTable}
                  className="w-full h-7 rounded border border-red-200 bg-red-50 hover:bg-red-100 text-red-600 font-bold text-[11px] flex items-center justify-center gap-1"
                >
                  <Trash2 className="w-3 h-3" /> সম্পূর্ণ টেবিলটি মুছে ফেলুন
                </button>
              </div>

              {/* Section 2: Special Content Elements */}
              <div className="p-3.5 rounded-xl border border-slate-200 bg-slate-50/50 space-y-3">
                <h4 className="text-[11px] font-black text-slate-500 uppercase flex items-center gap-1.5">
                  <Sparkles className="w-3.5 h-3.5 text-indigo-600" /> বিশেষ উপাদান ইনসার্ট
                </h4>

                {/* MCQ 4-Option Grid */}
                <button
                  type="button"
                  onClick={handleInsertMcqGrid}
                  className="w-full h-8 rounded-lg bg-white border border-slate-200 hover:bg-indigo-50 hover:text-indigo-700 font-bold text-xs flex items-center justify-center gap-1.5 shadow-xs transition-all"
                >
                  🔘 MCQ ৪-অপশন গ্রিড (ক, খ, গ, ঘ)
                </button>

                {/* Callout Note Boxes */}
                <div className="space-y-1">
                  <label className="text-[10px] font-bold text-slate-500">নোট ও বিশেষ বক্স</label>
                  <div className="grid grid-cols-3 gap-1">
                    {CALLOUT_BOXES.map(box => (
                      <button
                        key={box.title}
                        type="button"
                        onClick={() => handleInsertCallout(box)}
                        className="h-8 rounded border font-bold text-[10px] flex items-center justify-center gap-1"
                        style={{ borderColor: box.border, backgroundColor: box.bg, color: box.border }}
                      >
                        <span>{box.icon}</span> <span>{box.label.replace(':', '')}</span>
                      </button>
                    ))}
                  </div>
                </div>

                {/* Fraction, Date, Image */}
                <div className="grid grid-cols-3 gap-1 pt-1">
                  <button type="button" onClick={handleInsertFraction} className="h-7 text-[10px] font-bold rounded border bg-white hover:bg-slate-100">½ ভগ্নাংশ</button>
                  <button type="button" onClick={() => handleInsertDate(true)} className="h-7 text-[10px] font-bold rounded border bg-white hover:bg-slate-100">📅 আজকের তারিখ</button>
                  <button type="button" onClick={() => setImageDialogOpen(true)} className="h-7 text-[10px] font-bold rounded border bg-white hover:bg-slate-100 flex items-center justify-center gap-1"><ImageIcon className="w-3 h-3 text-indigo-600" /> ছবি</button>
                </div>
              </div>

              {/* Section 3: Math & Science Symbols */}
              <div className="p-3.5 rounded-xl border border-slate-200 bg-slate-50/50 space-y-2">
                <h4 className="text-[11px] font-black text-slate-500 uppercase flex items-center gap-1.5">
                  <Calculator className="w-3.5 h-3.5 text-indigo-600" /> গণিত ও বিজ্ঞান প্রতীক প্যালেট
                </h4>
                <div className="grid grid-cols-8 gap-1 bg-white p-2 rounded-lg border border-slate-200">
                  {MATH_SYMBOLS.slice(0, 32).map(sym => (
                    <button
                      key={sym}
                      type="button"
                      onMouseDown={e => e.preventDefault()}
                      onClick={() => insertHtmlAtCursor(`${sym}&nbsp;`)}
                      className="h-7 text-xs font-bold hover:bg-indigo-50 hover:text-indigo-700 rounded transition-colors flex items-center justify-center"
                    >
                      {sym}
                    </button>
                  ))}
                </div>
              </div>
            </div>
          )}
        </div>

        {/* Dialogs */}
        <Dialog open={tableDialogOpen} onOpenChange={setTableDialogOpen}>
          <DialogContent className="sm:max-w-md font-kalpurush">
            <DialogHeader>
              <DialogTitle className="flex items-center gap-2 text-indigo-900 font-bold"><TableIcon className="w-5 h-5 text-indigo-600" /> নতুন টেবিল তৈরি করুন</DialogTitle>
            </DialogHeader>
            <div className="space-y-4 py-3">
              <div className="grid grid-cols-2 gap-4">
                <div className="space-y-1"><Label className="text-xs font-bold">সারি (Rows)</Label><Input type="number" min={1} max={20} value={tableRows} onChange={e => setTableRows(parseInt(e.target.value) || 1)} className="font-bold" /></div>
                <div className="space-y-1"><Label className="text-xs font-bold">কলাম (Columns)</Label><Input type="number" min={1} max={10} value={tableCols} onChange={e => setTableCols(parseInt(e.target.value) || 1)} className="font-bold" /></div>
              </div>
            </div>
            <DialogFooter className="gap-2 sm:gap-0">
              <Button variant="outline" size="sm" onClick={() => setTableDialogOpen(false)}>বাতিল</Button>
              <Button size="sm" onClick={() => handleInsertTable(tableRows, tableCols)} className="bg-indigo-600 hover:bg-indigo-700 text-white font-bold">টেবিল যোগ করুন</Button>
            </DialogFooter>
          </DialogContent>
        </Dialog>

        <Dialog open={imageDialogOpen} onOpenChange={setImageDialogOpen}>
          <DialogContent className="sm:max-w-md font-kalpurush">
            <DialogHeader>
              <DialogTitle className="flex items-center gap-2 font-bold"><ImageIcon className="w-5 h-5 text-indigo-600" /> ছবি যুক্ত করুন</DialogTitle>
            </DialogHeader>
            <div className="space-y-4 py-2">
              <div className="space-y-2">
                <Label className="text-xs font-bold">কম্পিউটার থেকে ছবি আপলোড</Label>
                <input type="file" ref={imageFileInputRef} accept="image/*" onChange={handleImageUpload} className="w-full text-xs" />
              </div>
              <div className="space-y-2">
                <Label className="text-xs font-bold">অথবা ছবির ওয়েব লিংক (URL)</Label>
                <Input placeholder="https://example.com/image.png" value={imageUrl} onChange={e => setImageUrl(e.target.value)} className="text-xs" />
              </div>
            </div>
            <DialogFooter>
              <Button variant="outline" size="sm" onClick={() => setImageDialogOpen(false)}>বাতিল</Button>
              <Button size="sm" onClick={handleInsertImageUrl} disabled={!imageUrl.trim()} className="bg-indigo-600 hover:bg-indigo-700 text-white font-bold">যুক্ত করুন</Button>
            </DialogFooter>
          </DialogContent>
        </Dialog>
      </div>
    );
  }

  // ────────────────── RIBBON MODE RENDER (Fallback) ──────────────────
  return (
    <div className={cn("no-print bg-slate-50 border-b border-slate-200 shadow-sm z-40 select-none font-kalpurush", className)}>
      {/* ── Word Ribbon Tabs ── */}
      <div className="flex items-center gap-1 px-4 pt-1.5 border-b border-slate-200 bg-white">
        <button
          type="button"
          onClick={() => setActiveTab('home')}
          className={cn(
            "px-4 py-1.5 text-xs font-black rounded-t-md transition-all border-t-2",
            activeTab === 'home' 
              ? "bg-slate-50 text-indigo-700 border-indigo-600 shadow-sm" 
              : "border-transparent text-slate-600 hover:text-slate-900"
          )}
        >
          হোম (Home)
        </button>
        <button
          type="button"
          onClick={() => setActiveTab('insert')}
          className={cn(
            "px-4 py-1.5 text-xs font-black rounded-t-md transition-all border-t-2",
            activeTab === 'insert' 
              ? "bg-slate-50 text-indigo-700 border-indigo-600 shadow-sm" 
              : "border-transparent text-slate-600 hover:text-slate-900"
          )}
        >
          ইনসার্ট (Insert)
        </button>
        <button
          type="button"
          onClick={() => setActiveTab('layout')}
          className={cn(
            "px-4 py-1.5 text-xs font-black rounded-t-md transition-all border-t-2",
            activeTab === 'layout' 
              ? "bg-slate-50 text-indigo-700 border-indigo-600 shadow-sm" 
              : "border-transparent text-slate-600 hover:text-slate-900"
          )}
        >
          পেজ লেআউট (Layout)
        </button>

        {/* Right side page indicator & zoom */}
        <div className="ml-auto flex items-center gap-2 text-xs font-bold text-slate-600 py-1">
          {totalPages > 0 && (
            <span className="bg-slate-100 px-2.5 py-0.5 rounded-full border border-slate-200 text-[11px] font-black text-indigo-700">
              পাতা: {(activePageIndex !== null ? activePageIndex + 1 : 1)} / {totalPages}
            </span>
          )}
          {onZoomChange && (
            <div className="flex items-center gap-1 bg-slate-100 px-1 py-0.5 rounded border border-slate-200">
              <button 
                onMouseDown={e => e.preventDefault()}
                onClick={() => onZoomChange(Math.max(50, zoomLevel - 10))}
                className="p-1 hover:bg-white rounded text-slate-700" 
                title="জুম কমান"
              >
                <ZoomOut className="w-3.5 h-3.5" />
              </button>
              <span className="text-[10px] font-black w-8 text-center">{zoomLevel}%</span>
              <button 
                onMouseDown={e => e.preventDefault()}
                onClick={() => onZoomChange(Math.min(150, zoomLevel + 10))}
                className="p-1 hover:bg-white rounded text-slate-700" 
                title="জুম বাড়ান"
              >
                <ZoomIn className="w-3.5 h-3.5" />
              </button>
            </div>
          )}
        </div>
      </div>

      {/* ── Ribbon Toolbar Panels ── */}
      <div className="px-4 py-2 flex flex-wrap items-center gap-2 text-slate-700 min-h-[46px]">
        {/* ═══════════ TAB 1: HOME (হোম) ═══════════ */}
        {activeTab === 'home' && (
          <>
            {/* Undo / Redo */}
            <div className="flex items-center gap-0.5 border-r border-slate-300 pr-2">
              <button
                type="button"
                onMouseDown={e => e.preventDefault()}
                onClick={() => exec('undo')}
                className="p-1.5 hover:bg-slate-200 active:bg-slate-300 rounded transition-colors"
                title="পূর্বাবস্থা (Undo - Ctrl+Z)"
              >
                <Undo className="w-4 h-4" />
              </button>
              <button
                type="button"
                onMouseDown={e => e.preventDefault()}
                onClick={() => exec('redo')}
                className="p-1.5 hover:bg-slate-200 active:bg-slate-300 rounded transition-colors"
                title="পুনরাবৃত্তি (Redo - Ctrl+Y)"
              >
                <Redo className="w-4 h-4" />
              </button>
            </div>

            {/* Font Family Dropdown */}
            <DropdownMenu>
              <DropdownMenuTrigger asChild>
                <button
                  onMouseDown={e => e.preventDefault()}
                  className="h-8 px-2.5 text-xs font-bold bg-white border border-slate-300 rounded hover:bg-slate-100 flex items-center gap-1.5 min-w-[130px] justify-between shadow-xs"
                >
                  <span className="truncate">{activeFontOption.shortLabel}</span>
                  <ChevronDown className="w-3.5 h-3.5 opacity-60" />
                </button>
              </DropdownMenuTrigger>
              <DropdownMenuContent align="start" className="font-kalpurush w-52 bg-white border border-slate-200">
                {FONT_FAMILIES.map((f) => (
                  <DropdownMenuItem
                    key={f.value}
                    onMouseDown={e => e.preventDefault()}
                    onClick={() => handleFontFamily(f.value)}
                    className="text-xs font-bold cursor-pointer hover:bg-indigo-50 hover:text-indigo-700"
                    style={{ fontFamily: f.value }}
                  >
                    {f.label}
                  </DropdownMenuItem>
                ))}
              </DropdownMenuContent>
            </DropdownMenu>

            {/* Font Size Dropdown */}
            <DropdownMenu>
              <DropdownMenuTrigger asChild>
                <button
                  onMouseDown={e => e.preventDefault()}
                  className="h-8 px-2 text-xs font-bold bg-white border border-slate-300 rounded hover:bg-slate-100 flex items-center gap-1 min-w-[54px] justify-between shadow-xs"
                  title="ফন্ট সাইজ (রিয়েল-টাইম)"
                >
                  <span>{currentFontSize || 10.5}</span>
                  <ChevronDown className="w-3 h-3 opacity-60" />
                </button>
              </DropdownMenuTrigger>
              <DropdownMenuContent align="start" className="font-kalpurush max-h-56 overflow-y-auto bg-white border border-slate-200">
                {FONT_SIZES.map((size) => (
                  <DropdownMenuItem
                    key={size}
                    onMouseDown={e => e.preventDefault()}
                    onClick={() => {
                      if (onFontSizeChange) {
                        onFontSizeChange(size);
                      } else {
                        handleFontSize(size);
                      }
                    }}
                    className="text-xs font-bold cursor-pointer hover:bg-indigo-50"
                  >
                    {size} pt
                  </DropdownMenuItem>
                ))}
              </DropdownMenuContent>
            </DropdownMenu>

            {/* Heading / Style Dropdown */}
            <DropdownMenu>
              <DropdownMenuTrigger asChild>
                <button
                  onMouseDown={e => e.preventDefault()}
                  className="h-8 px-2.5 text-xs font-bold bg-white border border-slate-300 rounded hover:bg-slate-100 flex items-center gap-1.5 shadow-xs"
                  title="শিরোনাম ও স্টাইল"
                >
                  <Type className="w-3.5 h-3.5 text-indigo-600" />
                  <span>স্টাইল</span>
                  <ChevronDown className="w-3 h-3 opacity-60" />
                </button>
              </DropdownMenuTrigger>
              <DropdownMenuContent align="start" className="font-kalpurush w-44 bg-white border border-slate-200">
                <DropdownMenuItem onMouseDown={e => e.preventDefault()} onClick={() => handleHeading('p')} className="text-xs font-bold cursor-pointer">স্বাভাবিক টেক্সট (Normal)</DropdownMenuItem>
                <DropdownMenuSeparator />
                <DropdownMenuItem onMouseDown={e => e.preventDefault()} onClick={() => handleHeading('h1')} className="text-base font-black cursor-pointer text-indigo-700">শিরোনাম ১ (H1)</DropdownMenuItem>
                <DropdownMenuItem onMouseDown={e => e.preventDefault()} onClick={() => handleHeading('h2')} className="text-sm font-black cursor-pointer text-blue-700">শিরোনাম ২ (H2)</DropdownMenuItem>
                <DropdownMenuItem onMouseDown={e => e.preventDefault()} onClick={() => handleHeading('h3')} className="text-xs font-black cursor-pointer text-slate-800">শিরোনাম ৩ (H3)</DropdownMenuItem>
                <DropdownMenuSeparator />
                <DropdownMenuItem onMouseDown={e => e.preventDefault()} onClick={() => handleHeading('blockquote')} className="text-xs italic cursor-pointer">উদ্ধৃতি (Blockquote)</DropdownMenuItem>
              </DropdownMenuContent>
            </DropdownMenu>

            {/* Text Formatting Group */}
            <div className="flex items-center gap-0.5 border-l border-r border-slate-300 px-2">
              <button
                type="button"
                onMouseDown={e => e.preventDefault()}
                onClick={() => exec('bold')}
                className="p-1.5 hover:bg-slate-200 active:bg-slate-300 rounded transition-colors font-black"
                title="বোল্ড / মোটা (Ctrl+B)"
              >
                <Bold className="w-4 h-4" />
              </button>
              <button
                type="button"
                onMouseDown={e => e.preventDefault()}
                onClick={() => exec('italic')}
                className="p-1.5 hover:bg-slate-200 active:bg-slate-300 rounded transition-colors italic"
                title="ইটালিক / বাঁকা (Ctrl+I)"
              >
                <Italic className="w-4 h-4" />
              </button>
              <button
                type="button"
                onMouseDown={e => e.preventDefault()}
                onClick={() => exec('underline')}
                className="p-1.5 hover:bg-slate-200 active:bg-slate-300 rounded transition-colors underline"
                title="আন্ডারলাইন / নিচে দাগ (Ctrl+U)"
              >
                <Underline className="w-4 h-4" />
              </button>
              <button
                type="button"
                onMouseDown={e => e.preventDefault()}
                onClick={() => exec('strikeThrough')}
                className="p-1.5 hover:bg-slate-200 active:bg-slate-300 rounded transition-colors line-through"
                title="স্ট্রাইক / মাঝে দাগ"
              >
                <Strikethrough className="w-4 h-4" />
              </button>
              <button
                type="button"
                onMouseDown={e => e.preventDefault()}
                onClick={() => exec('subscript')}
                className="p-1.5 hover:bg-slate-200 active:bg-slate-300 rounded transition-colors"
                title="সাবস্ক্রিপ্ট (x₂)"
              >
                <Subscript className="w-4 h-4" />
              </button>
              <button
                type="button"
                onMouseDown={e => e.preventDefault()}
                onClick={() => exec('superscript')}
                className="p-1.5 hover:bg-slate-200 active:bg-slate-300 rounded transition-colors"
                title="সুপারস্ক্রিপ্ট (x²)"
              >
                <Superscript className="w-4 h-4" />
              </button>
            </div>

            {/* Colors: Text & Highlight */}
            <div className="flex items-center gap-1 border-r border-slate-300 pr-2">
              <DropdownMenu>
                <DropdownMenuTrigger asChild>
                  <button
                    onMouseDown={e => e.preventDefault()}
                    className="p-1.5 hover:bg-slate-200 rounded flex items-center gap-0.5"
                    title="টেক্সট রং (Font Color)"
                  >
                    <Palette className="w-4 h-4 text-indigo-700" />
                    <ChevronDown className="w-2.5 h-2.5 opacity-60" />
                  </button>
                </DropdownMenuTrigger>
                <DropdownMenuContent align="start" className="font-kalpurush p-2 bg-white border border-slate-200 w-44">
                  <div className="text-[10px] font-black text-slate-500 uppercase mb-1.5">টেক্সটের রং নির্বাচন:</div>
                  <div className="grid grid-cols-4 gap-1.5 mb-2">
                    {TEXT_COLORS.map(c => (
                      <button
                        key={c.value}
                        onMouseDown={e => e.preventDefault()}
                        onClick={() => exec('foreColor', c.value)}
                        className="w-7 h-7 rounded border border-slate-300 hover:scale-110 transition-transform shadow-xs"
                        style={{ backgroundColor: c.value }}
                        title={c.label}
                      />
                    ))}
                  </div>
                  <div className="flex items-center gap-2 pt-1 border-t border-slate-100">
                    <span className="text-[10px] font-bold">কাস্টম:</span>
                    <input 
                      type="color" 
                      onChange={e => exec('foreColor', e.target.value)} 
                      className="w-full h-6 cursor-pointer p-0 border-0" 
                    />
                  </div>
                </DropdownMenuContent>
              </DropdownMenu>

              <DropdownMenu>
                <DropdownMenuTrigger asChild>
                  <button
                    onMouseDown={e => e.preventDefault()}
                    className="p-1.5 hover:bg-slate-200 rounded flex items-center gap-0.5"
                    title="টেক্সট হাইলাইটার (Highlight)"
                  >
                    <Highlighter className="w-4 h-4 text-amber-500" />
                    <ChevronDown className="w-2.5 h-2.5 opacity-60" />
                  </button>
                </DropdownMenuTrigger>
                <DropdownMenuContent align="start" className="font-kalpurush p-2 bg-white border border-slate-200 w-40">
                  <div className="text-[10px] font-black text-slate-500 uppercase mb-1.5">হাইলাইট মার্কার:</div>
                  <div className="grid grid-cols-3 gap-1.5">
                    {HIGHLIGHT_COLORS.map(h => (
                      <button
                        key={h.value}
                        onMouseDown={e => e.preventDefault()}
                        onClick={() => exec('hiliteColor', h.value)}
                        className="h-6 rounded border border-slate-300 hover:scale-105 transition-transform flex items-center justify-center text-[10px] font-bold"
                        style={{ backgroundColor: h.value }}
                        title={h.label}
                      >
                        {h.value === 'transparent' ? '✕' : ''}
                      </button>
                    ))}
                  </div>
                </DropdownMenuContent>
              </DropdownMenu>

              <button
                type="button"
                onMouseDown={e => e.preventDefault()}
                onClick={() => exec('removeFormat')}
                className="p-1.5 hover:bg-slate-200 active:bg-slate-300 rounded transition-colors text-slate-500 hover:text-destructive"
                title="ফরম্যাটিং মুছুন (Clear Formatting)"
              >
                <RemoveFormatting className="w-4 h-4" />
              </button>
            </div>

            {/* Alignment Group */}
            <div className="flex items-center gap-0.5 border-r border-slate-300 pr-2">
              <button
                type="button"
                onMouseDown={e => e.preventDefault()}
                onClick={() => exec('justifyLeft')}
                className="p-1.5 hover:bg-slate-200 active:bg-slate-300 rounded transition-colors"
                title="বাম সারিবদ্ধ (Align Left - Ctrl+L)"
              >
                <AlignLeft className="w-4 h-4" />
              </button>
              <button
                type="button"
                onMouseDown={e => e.preventDefault()}
                onClick={() => exec('justifyCenter')}
                className="p-1.5 hover:bg-slate-200 active:bg-slate-300 rounded transition-colors"
                title="মাঝখানে সারিবদ্ধ (Center - Ctrl+E)"
              >
                <AlignCenter className="w-4 h-4" />
              </button>
              <button
                type="button"
                onMouseDown={e => e.preventDefault()}
                onClick={() => exec('justifyRight')}
                className="p-1.5 hover:bg-slate-200 active:bg-slate-300 rounded transition-colors"
                title="ডান সারিবদ্ধ (Align Right - Ctrl+R)"
              >
                <AlignRight className="w-4 h-4" />
              </button>
              <button
                type="button"
                onMouseDown={e => e.preventDefault()}
                onClick={() => exec('justifyFull')}
                className="p-1.5 hover:bg-slate-200 active:bg-slate-300 rounded transition-colors"
                title="উভয় পাশে সমান (Justify)"
              >
                <AlignJustify className="w-4 h-4" />
              </button>
            </div>

            {/* Lists & Indentation */}
            <div className="flex items-center gap-0.5 border-r border-slate-300 pr-2">
              <button
                type="button"
                onMouseDown={e => e.preventDefault()}
                onClick={() => exec('insertUnorderedList')}
                className="p-1.5 hover:bg-slate-200 active:bg-slate-300 rounded transition-colors"
                title="বুলেট পয়েন্ট তালিকা (Bullet List)"
              >
                <List className="w-4 h-4" />
              </button>
              <button
                type="button"
                onMouseDown={e => e.preventDefault()}
                onClick={() => exec('insertOrderedList')}
                className="p-1.5 hover:bg-slate-200 active:bg-slate-300 rounded transition-colors"
                title="ক্রমিক সংখ্যা তালিকা (Numbered List)"
              >
                <ListOrdered className="w-4 h-4" />
              </button>
              <button
                type="button"
                onMouseDown={e => e.preventDefault()}
                onClick={() => {
                  exec('outdent');
                  onIndentChange?.('left', -0.25);
                }}
                className="p-1.5 hover:bg-slate-200 active:bg-slate-300 rounded transition-colors"
                title="ইনডেন্ট কমান (Outdent)"
              >
                <Outdent className="w-4 h-4" />
              </button>
              <button
                type="button"
                onMouseDown={e => e.preventDefault()}
                onClick={() => {
                  exec('indent');
                  onIndentChange?.('left', 0.25);
                }}
                className="p-1.5 hover:bg-slate-200 active:bg-slate-300 rounded transition-colors"
                title="ইনডেন্ট বাড়ান (Indent)"
              >
                <Indent className="w-4 h-4" />
              </button>
            </div>

            {/* Line Spacing Dropdown */}
            <DropdownMenu>
              <DropdownMenuTrigger asChild>
                <button
                  onMouseDown={e => e.preventDefault()}
                  className="h-8 px-2 text-xs font-bold bg-white border border-slate-300 rounded hover:bg-slate-100 flex items-center gap-1 shadow-xs"
                  title="লাইন স্পেসিং"
                >
                  <span>লাইন ফাঁক</span>
                  <ChevronDown className="w-3 h-3 opacity-60" />
                </button>
              </DropdownMenuTrigger>
              <DropdownMenuContent align="start" className="font-kalpurush bg-white border border-slate-200">
                {[...LINE_SPACINGS, { label: '2.5', value: '2.5' }, { label: '3.0 (তিন গুণ)', value: '3.0' }].map(ls => (
                  <DropdownMenuItem
                    key={ls.value}
                    onMouseDown={e => e.preventDefault()}
                    onClick={() => handleLineHeight(ls.value)}
                    className={cn(
                      "text-xs font-bold cursor-pointer hover:bg-indigo-50 flex items-center justify-between gap-2",
                      activeLineHeight === ls.value && "bg-indigo-50 text-indigo-700"
                    )}
                  >
                    <span>{ls.label}</span>
                    {activeLineHeight === ls.value && <Check className="w-3.5 h-3.5 text-indigo-600" />}
                  </DropdownMenuItem>
                ))}
                <DropdownMenuSeparator />
                <DropdownMenuItem onMouseDown={e => e.preventDefault()} onClick={() => handleParagraphGap('0px')} className="text-xs font-bold cursor-pointer hover:bg-indigo-50">
                  প্যারাগ্রাফের নিচে ফাঁক বাদ দিন
                </DropdownMenuItem>
                <DropdownMenuItem onMouseDown={e => e.preventDefault()} onClick={() => handleParagraphGap('10px')} className="text-xs font-bold cursor-pointer hover:bg-indigo-50">
                  প্যারাগ্রাফের নিচে ফাঁক যোগ করুন
                </DropdownMenuItem>
              </DropdownMenuContent>
            </DropdownMenu>
          </>
        )}

        {/* ═══════════ TAB 2: INSERT (ইনসার্ট) ═══════════ */}
        {activeTab === 'insert' && (
          <>
            {/* 1. Table Menu with Complete Controls */}
            <DropdownMenu>
              <DropdownMenuTrigger asChild>
                <Button
                  type="button"
                  variant="outline"
                  size="sm"
                  onMouseDown={e => e.preventDefault()}
                  className="h-8 gap-1.5 font-bold text-xs bg-white border-slate-300 hover:bg-indigo-50 hover:text-indigo-700 shadow-xs"
                >
                  <TableIcon className="w-4 h-4 text-indigo-600" />
                  ছক / টেবিল
                  <ChevronDown className="w-3 h-3 opacity-60" />
                </Button>
              </DropdownMenuTrigger>
              <DropdownMenuContent align="start" className="font-kalpurush w-64 p-3 bg-white border border-slate-200 shadow-xl">
                <div className="text-xs font-black text-slate-700 mb-2 flex items-center justify-between">
                  <span className="flex items-center gap-1.5"><TableIcon className="w-3.5 h-3.5 text-indigo-600" /> টেবিল নির্বাচন করুন</span>
                  <span className="text-[11px] font-bold text-indigo-600 bg-indigo-50 px-2 py-0.5 rounded border border-indigo-200">
                    {gridHover.r} × {gridHover.c}
                  </span>
                </div>

                {/* 5x5 Visual Quick Selector */}
                <div className="grid grid-cols-5 gap-1.5 p-2 bg-slate-50 border border-slate-200 rounded-lg mb-3">
                  {[1, 2, 3, 4, 5].map(r => 
                    [1, 2, 3, 4, 5].map(c => {
                      const isHovered = r <= gridHover.r && c <= gridHover.c;
                      return (
                        <div
                          key={`${r}-${c}`}
                          onMouseEnter={() => setGridHover({ r, c })}
                          onClick={() => handleInsertTable(r, c)}
                          className={cn(
                            "w-8 h-7 rounded border transition-all cursor-pointer flex items-center justify-center text-[10px]",
                            isHovered 
                              ? "bg-indigo-600 border-indigo-700 shadow-xs" 
                              : "bg-white border-slate-300 hover:border-slate-400"
                          )}
                          title={`${r} সারি × ${c} কলাম টেবিল ইনসার্ট`}
                        />
                      );
                    })
                  )}
                </div>

                {/* Quick Rows & Cols Inputs */}
                <div className="space-y-2 pt-2 border-t border-slate-100">
                  <div className="flex items-center gap-2">
                    <div className="flex-1 space-y-1">
                      <label className="text-[10px] font-bold text-slate-500">সারি (Rows)</label>
                      <Input
                        type="number"
                        min={1}
                        max={30}
                        value={tableRows}
                        onChange={e => setTableRows(Math.max(1, parseInt(e.target.value) || 1))}
                        className="h-7 text-xs font-bold"
                      />
                    </div>
                    <div className="flex-1 space-y-1">
                      <label className="text-[10px] font-bold text-slate-500">কলাম (Cols)</label>
                      <Input
                        type="number"
                        min={1}
                        max={15}
                        value={tableCols}
                        onChange={e => setTableCols(Math.max(1, parseInt(e.target.value) || 1))}
                        className="h-7 text-xs font-bold"
                      />
                    </div>
                  </div>
                  <Button
                    type="button"
                    size="sm"
                    onClick={() => handleInsertTable(tableRows, tableCols)}
                    className="w-full h-8 text-xs font-bold bg-indigo-600 hover:bg-indigo-700 text-white gap-1.5 shadow-xs"
                  >
                    <Plus className="w-3.5 h-3.5" /> টেবিল তৈরি করুন
                  </Button>
                </div>

                <DropdownMenuSeparator className="my-2" />
                <div className="px-1 py-1 text-[10px] font-black text-slate-400 uppercase">টেবিল এডিটিং টুলস:</div>
                <DropdownMenuItem onMouseDown={e => e.preventDefault()} onClick={() => insertTableRow(false)} className="text-xs font-bold cursor-pointer">
                  উপরে সারি যোগ করুন (Row Above)
                </DropdownMenuItem>
                <DropdownMenuItem onMouseDown={e => e.preventDefault()} onClick={() => insertTableRow(true)} className="text-xs font-bold cursor-pointer">
                  নিচে সারি যোগ করুন (Row Below)
                </DropdownMenuItem>
                <DropdownMenuItem onMouseDown={e => e.preventDefault()} onClick={() => insertTableColumn(false)} className="text-xs font-bold cursor-pointer">
                  বামে কলাম যোগ করুন (Column Left)
                </DropdownMenuItem>
                <DropdownMenuItem onMouseDown={e => e.preventDefault()} onClick={() => insertTableColumn(true)} className="text-xs font-bold cursor-pointer">
                  ডানে কলাম যোগ করুন (Column Right)
                </DropdownMenuItem>
                <DropdownMenuSeparator />
                <DropdownMenuItem onMouseDown={e => e.preventDefault()} onClick={deleteTableRow} className="text-xs font-bold cursor-pointer text-amber-700">
                  বর্তমান সারি মুছুন (Delete Row)
                </DropdownMenuItem>
                <DropdownMenuItem onMouseDown={e => e.preventDefault()} onClick={deleteTableColumn} className="text-xs font-bold cursor-pointer text-amber-700">
                  বর্তমান কলাম মুছুন (Delete Column)
                </DropdownMenuItem>
                <DropdownMenuItem onMouseDown={e => e.preventDefault()} onClick={deleteActiveTable} className="text-xs font-bold cursor-pointer text-destructive">
                  পুরো টেবিল মুছুন (Delete Table)
                </DropdownMenuItem>
              </DropdownMenuContent>
            </DropdownMenu>

            {/* Table Expand / Shrink & Size Toolbar Group */}
            <div className="flex items-center gap-1 bg-slate-100 p-0.5 rounded-md border border-slate-200">
              <button
                type="button"
                onMouseDown={e => e.preventDefault()}
                onClick={() => insertTableRow(true)}
                className="h-7 px-2 text-[11px] font-bold bg-white hover:bg-indigo-50 hover:text-indigo-700 text-slate-700 rounded border border-slate-200 shadow-xs flex items-center gap-1 transition-all"
                title="টেবিলের নিচে নতুন ১টি সারি বাড়ান (+১ সারি)"
              >
                <Plus className="w-3 h-3 text-indigo-600" />
                <span>সারি বাড়ান</span>
              </button>
              <button
                type="button"
                onMouseDown={e => e.preventDefault()}
                onClick={deleteTableRow}
                className="h-7 px-2 text-[11px] font-bold bg-white hover:bg-red-50 hover:text-red-700 text-slate-700 rounded border border-slate-200 shadow-xs flex items-center gap-1 transition-all"
                title="টেবিল থেকে ১টি সারি কমান (-১ সারি)"
              >
                <Minus className="w-3 h-3 text-red-500" />
                <span>সারি কমান</span>
              </button>
              <button
                type="button"
                onMouseDown={e => e.preventDefault()}
                onClick={() => insertTableColumn(true)}
                className="h-7 px-2 text-[11px] font-bold bg-white hover:bg-indigo-50 hover:text-indigo-700 text-slate-700 rounded border border-slate-200 shadow-xs flex items-center gap-1 transition-all"
                title="টেবিলের ডানে নতুন ১টি কলাম বাড়ান (+১ কলাম)"
              >
                <Plus className="w-3 h-3 text-indigo-600" />
                <span>কলাম বাড়ান</span>
              </button>
              <button
                type="button"
                onMouseDown={e => e.preventDefault()}
                onClick={deleteTableColumn}
                className="h-7 px-2 text-[11px] font-bold bg-white hover:bg-red-50 hover:text-red-700 text-slate-700 rounded border border-slate-200 shadow-xs flex items-center gap-1 transition-all"
                title="টেবিল থেকে ১টি কলাম কমান (-১ কলাম)"
              >
                <Minus className="w-3 h-3 text-red-500" />
                <span>কলাম কমান</span>
              </button>

              {/* Table Size & Padding Dropdown */}
              <DropdownMenu>
                <DropdownMenuTrigger asChild>
                  <button
                    type="button"
                    onMouseDown={e => e.preventDefault()}
                    className="h-7 px-2 text-[11px] font-bold bg-white hover:bg-slate-50 text-slate-700 rounded border border-slate-200 shadow-xs flex items-center gap-1 transition-all"
                    title="টেবিলের আকার ও ঘরের ফাঁকা পরিবর্তন"
                  >
                    <Maximize2 className="w-3 h-3 text-slate-600" />
                    <span>টেবিলের আকার</span>
                    <ChevronDown className="w-2.5 h-2.5 opacity-60" />
                  </button>
                </DropdownMenuTrigger>
                <DropdownMenuContent align="start" className="font-kalpurush w-52 bg-white border border-slate-200 shadow-lg">
                  <div className="px-2 py-1 text-[10px] font-black text-slate-400 uppercase">টেবিলের প্রস্থ (Width):</div>
                  <DropdownMenuItem onMouseDown={e => e.preventDefault()} onClick={() => setTableWidth('100%')} className="text-xs font-bold cursor-pointer">
                    পুরো পেজ (১০০% Width)
                  </DropdownMenuItem>
                  <DropdownMenuItem onMouseDown={e => e.preventDefault()} onClick={() => setTableWidth('80%')} className="text-xs font-bold cursor-pointer">
                    মাঝারি সাইজ (৮০% Width)
                  </DropdownMenuItem>
                  <DropdownMenuItem onMouseDown={e => e.preventDefault()} onClick={() => setTableWidth('60%')} className="text-xs font-bold cursor-pointer">
                    ছোট সাইজ (৬০% Width)
                  </DropdownMenuItem>
                  
                  <DropdownMenuSeparator />
                  <div className="px-2 py-1 text-[10px] font-black text-slate-400 uppercase">ঘরের উচ্চতা / ফাঁকা:</div>
                  <DropdownMenuItem onMouseDown={e => e.preventDefault()} onClick={() => setTableCellPadding('spacious')} className="text-xs font-bold cursor-pointer">
                    বড় ঘর (Spacious ফাঁকা)
                  </DropdownMenuItem>
                  <DropdownMenuItem onMouseDown={e => e.preventDefault()} onClick={() => setTableCellPadding('normal')} className="text-xs font-bold cursor-pointer">
                    সাধারণ ঘর (Normal ফাঁকা)
                  </DropdownMenuItem>
                  <DropdownMenuItem onMouseDown={e => e.preventDefault()} onClick={() => setTableCellPadding('compact')} className="text-xs font-bold cursor-pointer">
                    ছোট ঘর (Compact ফাঁকা)
                  </DropdownMenuItem>

                  <DropdownMenuSeparator />
                  <div className="px-2 py-1 text-[10px] font-black text-slate-400 uppercase">কলামের চওড়া:</div>
                  <DropdownMenuItem onMouseDown={e => e.preventDefault()} onClick={() => adjustColumnWidth(25)} className="text-xs font-bold cursor-pointer text-indigo-700">
                    বর্তমান কলাম চওড়া করুন (+২৫px)
                  </DropdownMenuItem>
                  <DropdownMenuItem onMouseDown={e => e.preventDefault()} onClick={() => adjustColumnWidth(-25)} className="text-xs font-bold cursor-pointer text-slate-600">
                    বর্তমান কলাম সরু করুন (-২৫px)
                  </DropdownMenuItem>
                </DropdownMenuContent>
              </DropdownMenu>
            </div>

            {/* 2. Insert Image Button */}
            <Button
              type="button"
              variant="outline"
              size="sm"
              onMouseDown={e => e.preventDefault()}
              onClick={() => setImageDialogOpen(true)}
              className="h-8 gap-1.5 font-bold text-xs bg-white border-slate-300 hover:bg-indigo-50 hover:text-indigo-700 shadow-xs"
            >
              <ImageIcon className="w-4 h-4 text-emerald-600" />
              ছবি যোগ করুন
            </Button>

            {/* 3. Callout Box Dropdown & Delete Tool */}
            <div className="flex items-center gap-1 border-l border-r border-slate-300 px-2">
              <DropdownMenu>
                <DropdownMenuTrigger asChild>
                  <Button
                    type="button"
                    variant="outline"
                    size="sm"
                    onMouseDown={e => e.preventDefault()}
                    className="h-8 gap-1.5 font-bold text-xs bg-white border-slate-300 hover:bg-indigo-50 hover:text-indigo-700 shadow-xs"
                  >
                    <Sparkles className="w-4 h-4 text-amber-500" />
                    নোট বক্স
                    <ChevronDown className="w-3 h-3 opacity-60" />
                  </Button>
                </DropdownMenuTrigger>
                <DropdownMenuContent align="start" className="font-kalpurush w-56 bg-white border border-slate-200">
                  {CALLOUT_BOXES.map(box => (
                    <DropdownMenuItem
                      key={box.title}
                      onMouseDown={e => e.preventDefault()}
                      onClick={() => handleInsertCallout(box)}
                      className="text-xs font-bold cursor-pointer flex items-center gap-2 hover:bg-indigo-50"
                    >
                      <span>{box.icon}</span>
                      <span>{box.title}</span>
                    </DropdownMenuItem>
                  ))}
                </DropdownMenuContent>
              </DropdownMenu>

              {/* Dedicated Note Box Delete Button to fix user issue! */}
              <button
                type="button"
                onMouseDown={e => e.preventDefault()}
                onClick={deleteActiveNoteBox}
                className="h-8 px-2 text-xs font-bold rounded border border-red-200 text-red-600 hover:bg-red-50 flex items-center gap-1 shadow-xs transition-colors"
                title="কার্সর যেখানে আছে সেই নোট বক্সটি সম্পূর্ণ মুছে ফেলুন"
              >
                <Trash2 className="w-3.5 h-3.5 text-red-500" />
                নোট বক্স মুছুন
              </button>
            </div>

            {/* 4. MCQ 4-Option Grid */}
            <Button
              type="button"
              variant="outline"
              size="sm"
              onMouseDown={e => e.preventDefault()}
              onClick={handleInsertMcqGrid}
              className="h-8 gap-1.5 font-bold text-xs bg-white border-slate-300 hover:bg-indigo-50 hover:text-indigo-700 shadow-xs"
              title="MCQ এর ৪টি অপশন ক, খ, গ, ঘ গ্রিড ছক ইনসার্ট করুন"
            >
              <FileText className="w-4 h-4 text-orange-600" />
              MCQ অপশন ছক
            </Button>

            {/* 5. Math Fraction */}
            <Button
              type="button"
              variant="outline"
              size="sm"
              onMouseDown={e => e.preventDefault()}
              onClick={handleInsertFraction}
              className="h-8 gap-1.5 font-bold text-xs bg-white border-slate-300 hover:bg-indigo-50 hover:text-indigo-700 shadow-xs"
              title="লব ও হর যুক্ত ভগ্নাংশ যোগ করুন"
            >
              <Divide className="w-4 h-4 text-purple-600" />
              ভগ্নাংশ
            </Button>

            {/* 6. Math & Special Symbols Palette Dropdown */}
            <DropdownMenu open={symbolsOpen} onOpenChange={setSymbolsOpen}>
              <DropdownMenuTrigger asChild>
                <Button
                  type="button"
                  variant="outline"
                  size="sm"
                  onMouseDown={e => e.preventDefault()}
                  className="h-8 gap-1.5 font-bold text-xs bg-white border-slate-300 hover:bg-indigo-50 hover:text-indigo-700 shadow-xs"
                >
                  <Calculator className="w-4 h-4 text-purple-600" />
                  প্রতীক ও চিহ্ন
                  <ChevronDown className="w-3 h-3 opacity-60" />
                </Button>
              </DropdownMenuTrigger>
              <DropdownMenuContent align="start" className="font-kalpurush p-3 bg-white border border-slate-200 w-72">
                <div className="text-[10px] font-black text-slate-500 uppercase mb-2">ক্লিক করে পেস্ট করুন:</div>
                <div className="grid grid-cols-7 gap-1">
                  {MATH_SYMBOLS.map(sym => (
                    <button
                      key={sym}
                      type="button"
                      onMouseDown={e => e.preventDefault()}
                      onClick={() => {
                        insertHtmlAtCursor(` ${sym} `);
                        setSymbolsOpen(false);
                      }}
                      className="h-8 w-8 text-sm font-black rounded hover:bg-indigo-100 hover:text-indigo-700 border border-slate-200 transition-colors flex items-center justify-center bg-slate-50"
                    >
                      {sym}
                    </button>
                  ))}
                </div>
              </DropdownMenuContent>
            </DropdownMenu>

            {/* 7. Date & Horizontal Line */}
            <div className="flex items-center gap-1 border-l border-slate-300 pl-2">
              <Button
                type="button"
                variant="outline"
                size="sm"
                onMouseDown={e => e.preventDefault()}
                onClick={() => handleInsertDate(true)}
                className="h-8 gap-1.5 font-bold text-xs bg-white border-slate-300 hover:bg-indigo-50 hover:text-indigo-700 shadow-xs"
                title="আজকের তারিখ যোগ করুন"
              >
                <Calendar className="w-3.5 h-3.5 text-blue-600" />
                তারিখ
              </Button>

              <Button
                type="button"
                variant="outline"
                size="sm"
                onMouseDown={e => e.preventDefault()}
                onClick={() => insertHtmlAtCursor('<hr style="border: none; border-top: 1.5px solid #000; margin: 12px 0;" /><p><br/></p>')}
                className="h-8 gap-1.5 font-bold text-xs bg-white border-slate-300 hover:bg-indigo-50 hover:text-indigo-700 shadow-xs"
                title="অনুভূমিক বিভাজক দাগ যোগ করুন"
              >
                <Minus className="w-4 h-4" />
                দাগ
              </Button>
            </div>
          </>
        )}

        {/* ═══════════ TAB 3: PAGE LAYOUT (পেজ লেআউট) ═══════════ */}
        {activeTab === 'layout' && (
          <>
            {/* GROUP 1: PAGE SETUP (পৃষ্ঠা সেটআপ) */}
            <div className="flex items-center gap-1.5 pr-2 border-r border-slate-300">
              <span className="text-[10px] font-black text-slate-400 uppercase hidden xl:inline">সেটআপ:</span>

              {/* 1. Margins */}
              <DropdownMenu>
                <DropdownMenuTrigger asChild>
                  <Button
                    type="button"
                    variant="outline"
                    size="sm"
                    onMouseDown={e => e.preventDefault()}
                    className="h-8 gap-1.5 font-bold text-xs bg-white border-slate-300 hover:bg-slate-100 shadow-xs"
                    title="পৃষ্ঠার মার্জিন নির্ধারণ করুন"
                  >
                    <Square className="w-3.5 h-3.5 text-slate-600" />
                    <span>মার্জিন</span>
                    <ChevronDown className="w-3 h-3 opacity-60" />
                  </Button>
                </DropdownMenuTrigger>
                <DropdownMenuContent align="start" className="font-kalpurush w-52 bg-white border border-slate-200">
                  <DropdownMenuItem onMouseDown={e => e.preventDefault()} onClick={() => onMarginPresetChange?.('normal')} className="text-xs font-bold cursor-pointer">
                    সাধারণ (Normal - ০.৫ ইঞ্চি)
                  </DropdownMenuItem>
                  <DropdownMenuItem onMouseDown={e => e.preventDefault()} onClick={() => onMarginPresetChange?.('narrow')} className="text-xs font-bold cursor-pointer">
                    ন্যারো / টাইট (Narrow - ০.২৫ ইঞ্চি)
                  </DropdownMenuItem>
                  <DropdownMenuItem onMouseDown={e => e.preventDefault()} onClick={() => onMarginPresetChange?.('moderate')} className="text-xs font-bold cursor-pointer">
                    মডারেট (Moderate - ০.৭৫ ইঞ্চি)
                  </DropdownMenuItem>
                  <DropdownMenuItem onMouseDown={e => e.preventDefault()} onClick={() => onMarginPresetChange?.('wide')} className="text-xs font-bold cursor-pointer">
                    চওড়া (Wide - ১.০ ইঞ্চি)
                  </DropdownMenuItem>
                </DropdownMenuContent>
              </DropdownMenu>

              {/* 2. Orientation */}
              <DropdownMenu>
                <DropdownMenuTrigger asChild>
                  <Button
                    type="button"
                    variant="outline"
                    size="sm"
                    onMouseDown={e => e.preventDefault()}
                    className="h-8 gap-1.5 font-bold text-xs bg-white border-slate-300 hover:bg-slate-100 shadow-xs"
                    title="কাগজের দিকবিন্যাস (Orientation)"
                  >
                    {currentOrientation === 'landscape' ? <RectangleHorizontal className="w-4 h-4 text-blue-600" /> : <RectangleVertical className="w-4 h-4 text-blue-600" />}
                    <span>{currentOrientation === 'landscape' ? 'ল্যান্ডস্কেপ' : 'পোর্ট্রেট'}</span>
                    <ChevronDown className="w-3 h-3 opacity-60" />
                  </Button>
                </DropdownMenuTrigger>
                <DropdownMenuContent align="start" className="font-kalpurush w-44 bg-white border border-slate-200">
                  <DropdownMenuItem 
                    onMouseDown={e => e.preventDefault()} 
                    onClick={() => onOrientationChange?.('portrait')} 
                    className={cn("text-xs font-bold cursor-pointer flex items-center justify-between", currentOrientation === 'portrait' && "bg-indigo-50 text-indigo-700")}
                  >
                    <div className="flex items-center gap-2">
                      <RectangleVertical className="w-4 h-4" />
                      <span>পোর্ট্রেট (খাড়া পাতা)</span>
                    </div>
                    {currentOrientation === 'portrait' && <Check className="w-3.5 h-3.5" />}
                  </DropdownMenuItem>
                  <DropdownMenuItem 
                    onMouseDown={e => e.preventDefault()} 
                    onClick={() => onOrientationChange?.('landscape')} 
                    className={cn("text-xs font-bold cursor-pointer flex items-center justify-between", currentOrientation === 'landscape' && "bg-indigo-50 text-indigo-700")}
                  >
                    <div className="flex items-center gap-2">
                      <RectangleHorizontal className="w-4 h-4" />
                      <span>ল্যান্ডস্কেপ (আড়াআড়ি)</span>
                    </div>
                    {currentOrientation === 'landscape' && <Check className="w-3.5 h-3.5" />}
                  </DropdownMenuItem>
                </DropdownMenuContent>
              </DropdownMenu>

              {/* 3. Page Size */}
              <DropdownMenu>
                <DropdownMenuTrigger asChild>
                  <Button
                    type="button"
                    variant="outline"
                    size="sm"
                    onMouseDown={e => e.preventDefault()}
                    className="h-8 gap-1.5 font-bold text-xs bg-white border-slate-300 hover:bg-slate-100 shadow-xs"
                    title="কাগজের সাইজ নির্বাচন করুন"
                  >
                    <FileText className="w-3.5 h-3.5 text-indigo-600" />
                    <span>সাইজ ({currentPageSize.toUpperCase()})</span>
                    <ChevronDown className="w-3 h-3 opacity-60" />
                  </Button>
                </DropdownMenuTrigger>
                <DropdownMenuContent align="start" className="font-kalpurush w-52 bg-white border border-slate-200">
                  <DropdownMenuItem 
                    onMouseDown={e => e.preventDefault()} 
                    onClick={() => onPageSizeChange?.('a4')} 
                    className={cn("text-xs font-bold cursor-pointer flex items-center justify-between", currentPageSize === 'a4' && "bg-indigo-50 text-indigo-700")}
                  >
                    <div>
                      <div>A4 (সাধারণ)</div>
                      <div className="text-[10px] text-slate-400">৮.২৭" × ১১.৬৯"</div>
                    </div>
                    {currentPageSize === 'a4' && <Check className="w-3.5 h-3.5" />}
                  </DropdownMenuItem>
                  <DropdownMenuItem 
                    onMouseDown={e => e.preventDefault()} 
                    onClick={() => onPageSizeChange?.('letter')} 
                    className={cn("text-xs font-bold cursor-pointer flex items-center justify-between", currentPageSize === 'letter' && "bg-indigo-50 text-indigo-700")}
                  >
                    <div>
                      <div>Letter (লেটার)</div>
                      <div className="text-[10px] text-slate-400">৮.৫" × ১১.০"</div>
                    </div>
                    {currentPageSize === 'letter' && <Check className="w-3.5 h-3.5" />}
                  </DropdownMenuItem>
                  <DropdownMenuItem 
                    onMouseDown={e => e.preventDefault()} 
                    onClick={() => onPageSizeChange?.('legal')} 
                    className={cn("text-xs font-bold cursor-pointer flex items-center justify-between", currentPageSize === 'legal' && "bg-indigo-50 text-indigo-700")}
                  >
                    <div>
                      <div>Legal (লিগ্যাল)</div>
                      <div className="text-[10px] text-slate-400">৮.৫" × ১৪.০"</div>
                    </div>
                    {currentPageSize === 'legal' && <Check className="w-3.5 h-3.5" />}
                  </DropdownMenuItem>
                </DropdownMenuContent>
              </DropdownMenu>

              {/* 4. Columns */}
              <DropdownMenu>
                <DropdownMenuTrigger asChild>
                  <Button
                    type="button"
                    variant="outline"
                    size="sm"
                    onMouseDown={e => e.preventDefault()}
                    className="h-8 gap-1.5 font-bold text-xs bg-white border-indigo-400 text-indigo-700 hover:bg-indigo-50 shadow-xs"
                    title="পৃষ্ঠার লেখাগুলো একাধিক কলামে বিভক্ত করুন"
                  >
                    <Columns2 className="w-4 h-4 text-indigo-600" />
                    <span>কলাম ({currentColumns === 2 ? '২টি' : currentColumns === 3 ? '৩টি' : '১টি'})</span>
                    <ChevronDown className="w-3 h-3 opacity-60" />
                  </Button>
                </DropdownMenuTrigger>
                <DropdownMenuContent align="start" className="font-kalpurush w-56 bg-white border border-slate-200">
                  <div className="px-2 py-1 text-[10px] font-black text-slate-500 uppercase">কলামের সংখ্যা নির্বাচন:</div>
                  <DropdownMenuItem 
                    onMouseDown={e => e.preventDefault()} 
                    onClick={() => onColumnsChange?.(1, false)} 
                    className={cn("text-xs font-bold cursor-pointer flex items-center justify-between", currentColumns === 1 && "bg-indigo-50 text-indigo-700")}
                  >
                    <div className="flex items-center gap-2">
                      <Square className="w-4 h-4 text-slate-500" />
                      <span>১টি কলাম (সাধারণ / ফুল পেজ)</span>
                    </div>
                    {currentColumns === 1 && <Check className="w-3.5 h-3.5" />}
                  </DropdownMenuItem>
                  <DropdownMenuItem 
                    onMouseDown={e => e.preventDefault()} 
                    onClick={() => onColumnsChange?.(2, currentColumnRule)} 
                    className={cn("text-xs font-bold cursor-pointer flex items-center justify-between", currentColumns === 2 && "bg-indigo-50 text-indigo-700")}
                  >
                    <div className="flex items-center gap-2">
                      <Columns2 className="w-4 h-4 text-indigo-600" />
                      <span>২টি কলাম (প্রশ্নপত্র ও লেকচার শিট)</span>
                    </div>
                    {currentColumns === 2 && <Check className="w-3.5 h-3.5" />}
                  </DropdownMenuItem>
                  <DropdownMenuItem 
                    onMouseDown={e => e.preventDefault()} 
                    onClick={() => onColumnsChange?.(3, currentColumnRule)} 
                    className={cn("text-xs font-bold cursor-pointer flex items-center justify-between", currentColumns === 3 && "bg-indigo-50 text-indigo-700")}
                  >
                    <div className="flex items-center gap-2">
                      <Columns3 className="w-4 h-4 text-indigo-600" />
                      <span>৩টি কলাম (নিউজলেটার / তিন সারি)</span>
                    </div>
                    {currentColumns === 3 && <Check className="w-3.5 h-3.5" />}
                  </DropdownMenuItem>

                  <DropdownMenuSeparator />
                  <div className="px-2 py-1 text-[10px] font-black text-slate-500 uppercase">কলামের মাঝে বিভাজক দাগ:</div>
                  <DropdownMenuItem 
                    onMouseDown={e => e.preventDefault()} 
                    onClick={() => onColumnsChange?.(currentColumns || 2, !currentColumnRule)} 
                    className="text-xs font-bold cursor-pointer flex items-center justify-between"
                  >
                    <span>কলামের মাঝে কালো দাগ (Line Between)</span>
                    <span className={cn("px-1.5 py-0.5 rounded text-[10px] font-black", currentColumnRule ? "bg-emerald-100 text-emerald-700" : "bg-slate-100 text-slate-600")}>
                      {currentColumnRule ? 'চালু আছে' : 'বন্ধ'}
                    </span>
                  </DropdownMenuItem>
                </DropdownMenuContent>
              </DropdownMenu>

              {/* 5. Breaks (ব্রেক) */}
              <DropdownMenu>
                <DropdownMenuTrigger asChild>
                  <Button
                    type="button"
                    variant="outline"
                    size="sm"
                    onMouseDown={e => e.preventDefault()}
                    className="h-8 gap-1.5 font-bold text-xs bg-white border-slate-300 hover:bg-slate-100 shadow-xs"
                    title="পেজ বা কলাম ব্রেক যোগ করুন"
                  >
                    <Split className="w-3.5 h-3.5 text-purple-600" />
                    <span>ব্রেক</span>
                    <ChevronDown className="w-3 h-3 opacity-60" />
                  </Button>
                </DropdownMenuTrigger>
                <DropdownMenuContent align="start" className="font-kalpurush w-52 bg-white border border-slate-200">
                  <DropdownMenuItem 
                    onMouseDown={e => e.preventDefault()} 
                    onClick={() => {
                      if (onInsertPageBreak) {
                        onInsertPageBreak();
                      } else if (onAddPage) {
                        onAddPage();
                      }
                    }} 
                    className="text-xs font-bold cursor-pointer flex items-center gap-2"
                  >
                    <CornerDownLeft className="w-4 h-4 text-purple-600" />
                    <div>
                      <div>পৃষ্ঠা ব্রেক (Page Break)</div>
                      <div className="text-[10px] text-slate-400">কার্সর থেকে নতুন পাতা শুরু করুন</div>
                    </div>
                  </DropdownMenuItem>
                </DropdownMenuContent>
              </DropdownMenu>
            </div>

            {/* GROUP 2: PARAGRAPH (প্যারাগ্রাফ ইন্ডেন্ট ও স্পেসিং) */}
            <div className="flex items-center gap-2 px-2 border-r border-slate-300">
              <span className="text-[10px] font-black text-slate-400 uppercase hidden xl:inline">প্যারাগ্রাফ:</span>
              
              {/* Indent Left & Right */}
              <div className="flex flex-col gap-0.5 bg-slate-50 border border-slate-200 rounded px-1.5 py-0.5">
                <div className="flex items-center gap-1 text-[10px] font-bold text-slate-600">
                  <ArrowLeftRight className="w-3 h-3 text-slate-500" />
                  <span>ইন্ডেন্ট:</span>
                  <button
                    type="button"
                    onMouseDown={e => e.preventDefault()}
                    onClick={() => {
                      exec('outdent');
                      onIndentChange?.('left', -0.25);
                    }}
                    className="h-4 w-4 flex items-center justify-center rounded bg-white hover:bg-slate-200 border border-slate-200 font-black text-xs"
                    title="বাম ইন্ডেন্ট কমান"
                  >
                    -
                  </button>
                  <span className="font-mono text-[10px] px-0.5">বাম</span>
                  <button
                    type="button"
                    onMouseDown={e => e.preventDefault()}
                    onClick={() => {
                      exec('indent');
                      onIndentChange?.('left', 0.25);
                    }}
                    className="h-4 w-4 flex items-center justify-center rounded bg-white hover:bg-slate-200 border border-slate-200 font-black text-xs"
                    title="বাম ইন্ডেন্ট বাড়ান"
                  >
                    +
                  </button>
                </div>
              </div>

              {/* Spacing Before & After */}
              <div className="flex flex-col gap-0.5 bg-slate-50 border border-slate-200 rounded px-1.5 py-0.5">
                <div className="flex items-center gap-1 text-[10px] font-bold text-slate-600">
                  <ArrowUpDown className="w-3 h-3 text-slate-500" />
                  <span>স্পেসিং:</span>
                  <button
                    type="button"
                    onMouseDown={e => e.preventDefault()}
                    onClick={() => onSpacingChange?.('after', -2)}
                    className="h-4 w-4 flex items-center justify-center rounded bg-white hover:bg-slate-200 border border-slate-200 font-black text-xs"
                    title="প্যারাগ্রাফের পরে ফাঁকা জায়গা কমান"
                  >
                    -
                  </button>
                  <span className="font-mono text-[10px] px-0.5">ফাঁকা</span>
                  <button
                    type="button"
                    onMouseDown={e => e.preventDefault()}
                    onClick={() => onSpacingChange?.('after', 2)}
                    className="h-4 w-4 flex items-center justify-center rounded bg-white hover:bg-slate-200 border border-slate-200 font-black text-xs"
                    title="প্যারাগ্রাফের পরে ফাঁকা জায়গা বাড়ান"
                  >
                    +
                  </button>
                </div>
              </div>
            </div>

            {/* GROUP 3: VIEW & RULER (ভিউ ও রুলার) */}
            <div className="flex items-center gap-1.5 px-2 border-r border-slate-300">
              {/* Ruler Toggle Button */}
              <Button
                type="button"
                variant={showRuler ? "default" : "outline"}
                size="sm"
                onMouseDown={e => e.preventDefault()}
                onClick={() => onToggleRuler?.()}
                className={cn(
                  "h-8 gap-1.5 font-bold text-xs shadow-xs",
                  showRuler ? "bg-indigo-600 hover:bg-indigo-700 text-white" : "bg-white border-slate-300 text-slate-700 hover:bg-slate-100"
                )}
                title="কাগজের উপরে অনুভূমিক রুলার চালু বা বন্ধ করুন"
              >
                <Ruler className="w-3.5 h-3.5" />
                <span>রুলার</span>
                {showRuler && <span className="text-[10px] bg-white/20 px-1 rounded">অন</span>}
              </Button>

              {/* Page Border Style */}
              <DropdownMenu>
                <DropdownMenuTrigger asChild>
                  <Button
                    type="button"
                    variant="outline"
                    size="sm"
                    onMouseDown={e => e.preventDefault()}
                    className="h-8 gap-1.5 font-bold text-xs bg-white border-slate-300 hover:bg-slate-100 shadow-xs"
                    title="কাগজের বর্ডার বা ফ্রেম নির্ধারণ করুন"
                  >
                    <Square className="w-3.5 h-3.5 text-purple-600" />
                    <span>পেজ বর্ডার</span>
                    <ChevronDown className="w-3 h-3 opacity-60" />
                  </Button>
                </DropdownMenuTrigger>
                <DropdownMenuContent align="start" className="font-kalpurush w-44 bg-white border border-slate-200">
                  <DropdownMenuItem onMouseDown={e => e.preventDefault()} onClick={() => onPageBorderChange?.('none')} className={cn("text-xs font-bold cursor-pointer flex items-center justify-between", currentPageBorder === 'none' && "bg-indigo-50")}>
                    <span>বর্ডার ছাড়া (None)</span>
                    {currentPageBorder === 'none' && <Check className="w-3.5 h-3.5" />}
                  </DropdownMenuItem>
                  <DropdownMenuItem onMouseDown={e => e.preventDefault()} onClick={() => onPageBorderChange?.('thin')} className={cn("text-xs font-bold cursor-pointer flex items-center justify-between", currentPageBorder === 'thin' && "bg-indigo-50")}>
                    <span>চিকন বর্ডার (Thin)</span>
                    {currentPageBorder === 'thin' && <Check className="w-3.5 h-3.5" />}
                  </DropdownMenuItem>
                  <DropdownMenuItem onMouseDown={e => e.preventDefault()} onClick={() => onPageBorderChange?.('double')} className={cn("text-xs font-bold cursor-pointer flex items-center justify-between", currentPageBorder === 'double' && "bg-indigo-50")}>
                    <span>ডাবল বর্ডার (Double)</span>
                    {currentPageBorder === 'double' && <Check className="w-3.5 h-3.5" />}
                  </DropdownMenuItem>
                  <DropdownMenuItem onMouseDown={e => e.preventDefault()} onClick={() => onPageBorderChange?.('box')} className={cn("text-xs font-bold cursor-pointer flex items-center justify-between", currentPageBorder === 'box' && "bg-indigo-50")}>
                    <span>বক্স ফ্রেম (Box)</span>
                    {currentPageBorder === 'box' && <Check className="w-3.5 h-3.5" />}
                  </DropdownMenuItem>
                </DropdownMenuContent>
              </DropdownMenu>
            </div>

            {/* Table Layout Controls */}
            <div className="flex items-center gap-1 bg-slate-100 p-0.5 rounded-md border border-slate-200">
              <button
                type="button"
                onMouseDown={e => e.preventDefault()}
                onClick={() => insertTableRow(true)}
                className="h-7 px-2 text-[11px] font-bold bg-white hover:bg-indigo-50 hover:text-indigo-700 text-slate-700 rounded border border-slate-200 shadow-xs flex items-center gap-1 transition-all"
                title="টেবিলের নিচে নতুন ১টি সারি বাড়ান (+১ সারি)"
              >
                <Plus className="w-3 h-3 text-indigo-600" />
                <span>সারি বাড়ান</span>
              </button>
              <button
                type="button"
                onMouseDown={e => e.preventDefault()}
                onClick={deleteTableRow}
                className="h-7 px-2 text-[11px] font-bold bg-white hover:bg-red-50 hover:text-red-700 text-slate-700 rounded border border-slate-200 shadow-xs flex items-center gap-1 transition-all"
                title="টেবিল থেকে ১টি সারি কমান (-১ সারি)"
              >
                <Minus className="w-3 h-3 text-red-500" />
                <span>সারি কমান</span>
              </button>
              <button
                type="button"
                onMouseDown={e => e.preventDefault()}
                onClick={() => insertTableColumn(true)}
                className="h-7 px-2 text-[11px] font-bold bg-white hover:bg-indigo-50 hover:text-indigo-700 text-slate-700 rounded border border-slate-200 shadow-xs flex items-center gap-1 transition-all"
                title="টেবিলের ডানে নতুন ১টি কলাম বাড়ান (+১ কলাম)"
              >
                <Plus className="w-3 h-3 text-indigo-600" />
                <span>কলাম বাড়ান</span>
              </button>
              <button
                type="button"
                onMouseDown={e => e.preventDefault()}
                onClick={deleteTableColumn}
                className="h-7 px-2 text-[11px] font-bold bg-white hover:bg-red-50 hover:text-red-700 text-slate-700 rounded border border-slate-200 shadow-xs flex items-center gap-1 transition-all"
                title="টেবিল থেকে ১টি কলাম কমান (-১ কলাম)"
              >
                <Minus className="w-3 h-3 text-red-500" />
                <span>কলাম কমান</span>
              </button>

              {/* Table Size Dropdown */}
              <DropdownMenu>
                <DropdownMenuTrigger asChild>
                  <button
                    type="button"
                    onMouseDown={e => e.preventDefault()}
                    className="h-7 px-2 text-[11px] font-bold bg-white hover:bg-slate-50 text-slate-700 rounded border border-slate-200 shadow-xs flex items-center gap-1 transition-all"
                    title="টেবিলের আকার ও ঘরের ফাঁকা পরিবর্তন"
                  >
                    <Maximize2 className="w-3 h-3 text-slate-600" />
                    <span>টেবিলের আকার</span>
                    <ChevronDown className="w-2.5 h-2.5 opacity-60" />
                  </button>
                </DropdownMenuTrigger>
                <DropdownMenuContent align="start" className="font-kalpurush w-52 bg-white border border-slate-200 shadow-lg">
                  <div className="px-2 py-1 text-[10px] font-black text-slate-400 uppercase">টেবিলের প্রস্থ (Width):</div>
                  <DropdownMenuItem onMouseDown={e => e.preventDefault()} onClick={() => setTableWidth('100%')} className="text-xs font-bold cursor-pointer">
                    পুরো পেজ (১০০% Width)
                  </DropdownMenuItem>
                  <DropdownMenuItem onMouseDown={e => e.preventDefault()} onClick={() => setTableWidth('80%')} className="text-xs font-bold cursor-pointer">
                    মাঝারি সাইজ (৮০% Width)
                  </DropdownMenuItem>
                  <DropdownMenuItem onMouseDown={e => e.preventDefault()} onClick={() => setTableWidth('60%')} className="text-xs font-bold cursor-pointer">
                    ছোট সাইজ (৬০% Width)
                  </DropdownMenuItem>
                  
                  <DropdownMenuSeparator />
                  <div className="px-2 py-1 text-[10px] font-black text-slate-400 uppercase">ঘরের উচ্চতা / ফাঁকা:</div>
                  <DropdownMenuItem onMouseDown={e => e.preventDefault()} onClick={() => setTableCellPadding('spacious')} className="text-xs font-bold cursor-pointer">
                    বড় ঘর (Spacious ফাঁকা)
                  </DropdownMenuItem>
                  <DropdownMenuItem onMouseDown={e => e.preventDefault()} onClick={() => setTableCellPadding('normal')} className="text-xs font-bold cursor-pointer">
                    সাধারণ ঘর (Normal ফাঁকা)
                  </DropdownMenuItem>
                  <DropdownMenuItem onMouseDown={e => e.preventDefault()} onClick={() => setTableCellPadding('compact')} className="text-xs font-bold cursor-pointer">
                    ছোট ঘর (Compact ফাঁকা)
                  </DropdownMenuItem>

                  <DropdownMenuSeparator />
                  <div className="px-2 py-1 text-[10px] font-black text-slate-400 uppercase">কলামের চওড়া:</div>
                  <DropdownMenuItem onMouseDown={e => e.preventDefault()} onClick={() => adjustColumnWidth(25)} className="text-xs font-bold cursor-pointer text-indigo-700">
                    বর্তমান কলাম চওড়া করুন (+২৫px)
                  </DropdownMenuItem>
                  <DropdownMenuItem onMouseDown={e => e.preventDefault()} onClick={() => adjustColumnWidth(-25)} className="text-xs font-bold cursor-pointer text-slate-600">
                    বর্তমান কলাম সরু করুন (-২৫px)
                  </DropdownMenuItem>
                </DropdownMenuContent>
              </DropdownMenu>
            </div>

            {/* 5. Page Management Controls */}
            <div className="flex items-center gap-1 border-l border-slate-300 pl-2">
              {onAddPage && (
                <Button
                  type="button"
                  variant="outline"
                  size="sm"
                  onMouseDown={e => e.preventDefault()}
                  onClick={onAddPage}
                  className="h-8 gap-1.5 font-bold text-xs bg-white border-emerald-500 text-emerald-700 hover:bg-emerald-50 shadow-xs"
                >
                  <Plus className="w-4 h-4" />
                  নতুন পাতা যোগ
                </Button>
              )}

              {onDeletePage && (
                <Button
                  type="button"
                  variant="outline"
                  size="sm"
                  onMouseDown={e => e.preventDefault()}
                  onClick={onDeletePage}
                  className="h-8 gap-1.5 font-bold text-xs bg-white border-red-300 text-red-600 hover:bg-red-50 shadow-xs"
                >
                  <Trash2 className="w-4 h-4" />
                  বর্তমান পাতা মুছুন
                </Button>
              )}
            </div>
          </>
        )}
      </div>

      {/* ── Dialog: Insert Table ── */}
      <Dialog open={tableDialogOpen} onOpenChange={setTableDialogOpen}>
        <DialogContent className="font-kalpurush max-w-sm bg-white border border-slate-300">
          <DialogHeader>
            <DialogTitle className="text-base font-black flex items-center gap-2 text-indigo-700">
              <TableIcon className="w-5 h-5 text-indigo-600" />
              ছক / টেবিল যোগ করুন
            </DialogTitle>
          </DialogHeader>
          <div className="space-y-4 py-2">
            <div className="grid grid-cols-2 gap-4">
              <div className="space-y-1.5">
                <Label className="text-xs font-bold">সারি (Rows)</Label>
                <Input
                  type="number"
                  min={1}
                  max={50}
                  value={tableRows}
                  onChange={e => setTableRows(Math.max(1, parseInt(e.target.value) || 1))}
                  className="h-9 font-bold text-xs"
                />
              </div>
              <div className="space-y-1.5">
                <Label className="text-xs font-bold">কলাম (Columns)</Label>
                <Input
                  type="number"
                  min={1}
                  max={20}
                  value={tableCols}
                  onChange={e => setTableCols(Math.max(1, parseInt(e.target.value) || 1))}
                  className="h-9 font-bold text-xs"
                />
              </div>
            </div>

            <div className="space-y-1.5">
              <Label className="text-xs font-bold">বর্ডার স্টাইল</Label>
              <div className="grid grid-cols-3 gap-2">
                <button
                  type="button"
                  onClick={() => setTableBorderType('solid')}
                  className={cn("h-8 text-xs font-bold rounded border transition-all", tableBorderType === 'solid' ? "bg-indigo-50 border-indigo-600 text-indigo-700" : "border-slate-200")}
                >
                  সাধারণ বর্ডার
                </button>
                <button
                  type="button"
                  onClick={() => setTableBorderType('double')}
                  className={cn("h-8 text-xs font-bold rounded border transition-all", tableBorderType === 'double' ? "bg-indigo-50 border-indigo-600 text-indigo-700" : "border-slate-200")}
                >
                  ডাবল বর্ডার
                </button>
                <button
                  type="button"
                  onClick={() => setTableBorderType('dashed')}
                  className={cn("h-8 text-xs font-bold rounded border transition-all", tableBorderType === 'dashed' ? "bg-indigo-50 border-indigo-600 text-indigo-700" : "border-slate-200")}
                >
                  ড্যাশড বর্ডার
                </button>
              </div>
            </div>

            <p className="text-[11px] text-slate-500 font-bold">
              * ইনসার্ট করার পর উপরের 'ছক / টেবিল' মেনু থেকে সারি বা কলাম যোগ/মুছে ফেলতে পারবেন।
            </p>
          </div>
          <DialogFooter className="gap-2 sm:gap-0">
            <Button variant="outline" size="sm" onClick={() => setTableDialogOpen(false)}>
              বাতিল
            </Button>
            <Button size="sm" onClick={() => handleInsertTable(tableRows, tableCols)} className="bg-indigo-600 hover:bg-indigo-700 text-white font-bold">
              টেবিল তৈরি করুন
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      {/* ── Dialog: Insert Image ── */}
      <Dialog open={imageDialogOpen} onOpenChange={setImageDialogOpen}>
        <DialogContent className="font-kalpurush max-w-md bg-white border border-slate-300">
          <DialogHeader>
            <DialogTitle className="text-base font-black flex items-center gap-2 text-emerald-700">
              <ImageIcon className="w-5 h-5 text-emerald-600" />
              ছবি যোগ করুন
            </DialogTitle>
          </DialogHeader>
          <div className="space-y-4 py-2">
            <div className="space-y-2">
              <Label className="text-xs font-bold">১. ডিভাইস থেকে ছবি আপলোড করুন</Label>
              <input
                type="file"
                ref={imageFileInputRef}
                accept="image/*"
                onChange={handleImageUpload}
                className="hidden"
              />
              <Button
                type="button"
                variant="outline"
                onClick={() => imageFileInputRef.current?.click()}
                className="w-full h-10 border-dashed border-2 border-slate-300 hover:border-emerald-500 font-bold text-xs gap-2"
              >
                <ImageIcon className="w-4 h-4 text-emerald-600" />
                ফাইল নির্বাচন করুন (JPG, PNG)
              </Button>
            </div>

            <div className="relative flex py-1 items-center">
              <div className="flex-grow border-t border-slate-200"></div>
              <span className="flex-shrink mx-3 text-slate-400 text-[10px] font-bold uppercase">অথবা</span>
              <div className="flex-grow border-t border-slate-200"></div>
            </div>

            <div className="space-y-1.5">
              <Label className="text-xs font-bold">২. ছবির ইন্টারনেট লিংক (URL)</Label>
              <Input
                placeholder="https://example.com/image.jpg"
                value={imageUrl}
                onChange={e => setImageUrl(e.target.value)}
                className="h-9 font-bold text-xs"
              />
            </div>
          </div>
          <DialogFooter className="gap-2 sm:gap-0">
            <Button variant="outline" size="sm" onClick={() => setImageDialogOpen(false)}>
              বাতিল
            </Button>
            <Button 
              size="sm" 
              onClick={handleInsertImageUrl} 
              disabled={!imageUrl.trim()} 
              className="bg-emerald-600 hover:bg-emerald-700 text-white font-bold"
            >
              ছবি পেস্ট করুন
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  );
}
