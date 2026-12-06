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
import { formatMathToHtml, repairCorruptedLatex } from '@/lib/math-formatter';
import { toBengaliNumber, cn } from '@/lib/utils';
import {
  solveAnswerSheetQuestions,
  solveAnswerSheetFromImages,
  solveAnswerSheetByChapter,
  AnswerSheetQuestionItem,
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
  rawDoc: any;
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

  // Split on numbered question headers like "১।", "1.", "প্রশ্ন ১:" at start of lines
  const chunks = cleaned
    .split(/\n(?=(?:প্রশ্ন\s*)?[০-৯0-9]{1,3}\s*[।.)])/)
    .map(c => c.trim())
    .filter(Boolean);

  if (chunks.length > 1) {
    return chunks.map((chunk, idx) => ({
      index: idx + 1,
      type: /\(ক\).*\(খ\)/.test(chunk) ? 'mcq' : /\n\s*ক[.)]/.test(chunk) ? 'creative' : 'other',
      text: chunk,
    }));
  }

  return [{ index: 1, type: 'other', text: cleaned }];
}

function formatSolutionToHtml(solutionText: string, headerMeta?: { subject: string; classLabel: string; topic?: string }): string {
  const repaired = repairCorruptedLatex(solutionText);
  const lines = repaired.split(/\r?\n/);

  const bodyHtml = lines
    .map(line => {
      const t = line.trim();
      if (!t) return '<div style="height: 6px;"></div>';
      const isQuestionHeader = /^(?:<strong>)?\s*(?:প্রশ্ন\s*)?[০-৯0-9]+\s*(?:নং প্রশ্নের উত্তর|[।.])/.test(t);
      const rendered = formatMathToHtml(t);
      if (isQuestionHeader) {
        return `<p style="margin: 12px 0 4px 0; font-weight: bold; color: #1e1b4b; border-bottom: 1px dashed #cbd5e1; padding-bottom: 2px;">${rendered}</p>`;
      }
      return `<p style="margin: 0 0 4px 0; line-height: 1.65;">${rendered}</p>`;
    })
    .join('\n');

  if (!headerMeta) return bodyHtml;

  return `<div class="answer-sheet-root">
  <h3 style="margin: 0 0 4px 0; font-weight: bold; text-align: center;">আদর্শ উত্তরপত্র ও বিস্তারিত সমাধান</h3>
  <p style="margin: 0 0 12px 0; text-align: center; font-weight: bold;">বিষয়: ${headerMeta.subject} (${headerMeta.classLabel})${headerMeta.topic ? ` — ${headerMeta.topic}` : ''}</p>
  <hr style="margin-bottom: 12px;" />
  ${bodyHtml}
</div>`;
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
  const [mcqStyle, setMcqStyle] = useState<McqAnswerStyle>('with_explanation');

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

  // Saved project files mode state
  const [savedFiles, setSavedFiles] = useState<SavedProjectFile[]>([]);
  const [loadingSavedFiles, setLoadingSavedFiles] = useState<boolean>(false);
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
  const [solutionText, setSolutionText] = useState<string>('');
  const [resultTitle, setResultTitle] = useState<string>('');
  const [isSavingDoc, setIsSavingDoc] = useState<boolean>(false);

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
    setStep('input');
  }, [open, selectedClass, selectedSubject, selectedChapter, selectedQuestions.length, chapterFilteredQuestions.length]);

  const availableSubjects = useMemo(() => {
    const clsMap = CHAPTERS_DATA[formClassId] || {};
    const list = Object.keys(clsMap);
    return list.length > 0 ? list : [formSubject || 'গণিত'];
  }, [formClassId, formSubject]);

  const availableChapters = useMemo(() => {
    const clsMap = CHAPTERS_DATA[formClassId] || {};
    return clsMap[formSubject] || [];
  }, [formClassId, formSubject]);

  // Keep subject & chapter valid when class switches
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

  // Load saved project files from Firestore when user opens "saved" tab
  useEffect(() => {
    if (!open || sourceMode !== 'saved' || !db || savedFiles.length > 0) return;

    let cancelled = false;
    const loadSaved = async () => {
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
              chapter: String(data.topic || ''),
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

        if (!cancelled) {
          setSavedFiles(list);
        }
      } catch (err) {
        console.error('Failed to load project files for Answer Sheet AI:', err);
        if (!cancelled) {
          toast({ variant: 'destructive', title: 'ফাইল লোড ব্যর্থ', description: 'প্রজেক্টের ফাইল তালিকা আনা যায়নি।' });
        }
      } finally {
        if (!cancelled) setLoadingSavedFiles(false);
      }
    };

    loadSaved();
    return () => {
      cancelled = true;
    };
  }, [open, sourceMode, db, userId, savedFiles.length, toast]);

  const filteredSavedFiles = useMemo(() => {
    const q = savedSearch.trim().toLowerCase();
    if (!q) return savedFiles;
    return savedFiles.filter(f =>
      `${f.title} ${f.subject} ${f.chapter} ${f.fileName || ''}`.toLowerCase().includes(q)
    );
  }, [savedFiles, savedSearch]);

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
        setSavedPdfEndPage(String(Math.min(count, 4)));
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
        setEndPage(String(Math.min(n, 4)));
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
  ): Promise<string> => {
    const BATCH_SIZE = 6;
    const totalBatches = Math.max(1, Math.ceil(items.length / BATCH_SIZE));
    const parts: string[] = [];

    for (let b = 0; b < totalBatches; b++) {
      const slice = items.slice(b * BATCH_SIZE, (b + 1) * BATCH_SIZE);
      setProgressText(
        `প্রশ্ন ব্যাচ ${toBengaliNumber(b + 1)} / ${toBengaliNumber(totalBatches)} (${toBengaliNumber(slice.length)}টি প্রশ্ন) সমাধান হচ্ছে...`
      );
      setProgressPercent(Math.min(92, Math.round(((b + 0.5) / totalBatches) * 90)));

      const res = await solveAnswerSheetQuestions({
        className: meta.className,
        subject: meta.subject,
        chapter: meta.chapter,
        mcqStyle,
        questions: slice,
      });

      if (!res.success || !res.solutionText) {
        throw new Error(res.error || 'সমাধান তৈরি ব্যর্থ হয়েছে।');
      }
      parts.push(res.solutionText);
    }

    return parts.join('\n\n');
  };

  const solveImagesInBatches = async (
    pageImages: string[],
    meta: { className: string; subject: string; chapter?: string },
    startNum: number
  ): Promise<string> => {
    const BATCH_PAGES = 2;
    const totalBatches = Math.max(1, Math.ceil(pageImages.length / BATCH_PAGES));
    const parts: string[] = [];

    for (let b = 0; b < totalBatches; b++) {
      const slice = pageImages.slice(b * BATCH_PAGES, (b + 1) * BATCH_PAGES);
      const fromP = startNum + b * BATCH_PAGES;
      const toP = fromP + slice.length - 1;
      const rangeLabel = fromP === toP ? `${toBengaliNumber(fromP)} নং পৃষ্ঠা` : `${toBengaliNumber(fromP)}–${toBengaliNumber(toP)} নং পৃষ্ঠা`;

      setProgressText(`স্ক্যান করা ফাইল (${rangeLabel}) পড়া ও সমাধান হচ্ছে...`);
      setProgressPercent(Math.min(92, Math.round(((b + 0.5) / totalBatches) * 90)));

      const res = await solveAnswerSheetFromImages({
        className: meta.className,
        subject: meta.subject,
        chapter: meta.chapter,
        mcqStyle,
        pageImages: slice,
        pageRangeLabel: rangeLabel,
      });

      if (!res.success || !res.solutionText) {
        throw new Error(res.error || 'ছবি/PDF থেকে সমাধান করা যায়নি।');
      }
      parts.push(res.solutionText);
    }

    return parts.join('\n\n');
  };

  const handleGenerateAnswerSheet = async () => {
    const activeClassLabel = CLASS_LABEL_MAP[formClassId] || `${toBengaliNumber(formClassId)} শ্রেণি`;
    setIsSolving(true);
    setProgressPercent(8);
    setProgressText('তথ্য প্রস্তুত করা হচ্ছে...');

    try {
      let generatedText = '';
      let computedTitle = '';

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
        const chap = selectedChapter !== 'all' ? selectedChapter : (selectedQuestions[0]?.chapter || '');
        computedTitle = `${subj}${chap ? ` — ${chap}` : ''} (${toBengaliNumber(items.length)}টি প্রশ্নের উত্তরপত্র)`;
        generatedText = await solveQuestionsInBatches(items, {
          className: CLASS_LABEL_MAP[selectedClass] || activeClassLabel,
          subject: subj,
          chapter: chap,
        });
      } else if (sourceMode === 'chapter') {
        if (!formSubject) throw new Error('বিষয় নির্বাচন করুন।');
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
          computedTitle = `${formSubject}${formChapter ? ` — ${formChapter}` : ''} (অধ্যায়ভিত্তিক উত্তরপত্র)`;
          generatedText = await solveQuestionsInBatches(items, {
            className: activeClassLabel,
            subject: formSubject,
            chapter: formChapter || 'সকল অধ্যায়',
          });
        } else {
          const targetChap = formChapter || 'সম্পূর্ণ বিষয়';
          computedTitle = `${formSubject} — ${targetChap} (উত্তরপত্র)`;
          setProgressText(`${formSubject} (${targetChap}) অধ্যায়ের সমাধান তৈরি হচ্ছে...`);
          setProgressPercent(45);
          const res = await solveAnswerSheetByChapter({
            className: activeClassLabel,
            subject: formSubject,
            chapter: targetChap,
            customInstruction: chapterCustomFocus,
            mcqStyle,
          });
          if (!res.success || !res.solutionText) {
            throw new Error(res.error || 'অধ্যায়ভিত্তিক উত্তরপত্র তৈরি হয়নি।');
          }
          generatedText = res.solutionText;
        }
      } else if (sourceMode === 'saved') {
        if (!selectedSavedFile) {
          throw new Error('প্রজেক্টের তালিকা থেকে একটি প্রশ্নপত্র বা ফাইল নির্বাচন করুন।');
        }
        const fClassLabel = CLASS_LABEL_MAP[selectedSavedFile.classId] || activeClassLabel;
        const fSubject = selectedSavedFile.subject || formSubject;
        const fChapter = selectedSavedFile.chapter || '';
        computedTitle = `${selectedSavedFile.title} (উত্তরপত্র)`;

        if (selectedSavedFile.source === 'pdf-sheets' && selectedSavedFile.pdfUrl) {
          const sPage = Math.max(1, parseInt(savedPdfStartPage, 10) || 1);
          const ePage = Math.max(sPage, parseInt(savedPdfEndPage, 10) || sPage);
          setProgressText('প্রজেক্টের PDF ফাইল রেন্ডার করা হচ্ছে...');
          const imgs = await renderPdfSourceToImages(selectedSavedFile.pdfUrl, sPage, ePage);
          if (imgs.length === 0) throw new Error('PDF পৃষ্ঠা পড়া যায়নি।');
          generatedText = await solveImagesInBatches(
            imgs,
            { className: fClassLabel, subject: fSubject, chapter: fChapter },
            sPage
          );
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
            items = splitPastedTextIntoItems(
              stripHtmlToReadableText(selectedSavedFile.rawDoc.documentContent || selectedSavedFile.rawDoc.content)
            );
          }

          if (items.length === 0) {
            throw new Error('নির্বাচিত প্রশ্নপত্রে সমাধান করার মতো কোনো প্রশ্ন পাওয়া যায়নি।');
          }

          generatedText = await solveQuestionsInBatches(items, {
            className: fClassLabel,
            subject: fSubject,
            chapter: fChapter,
          });
        } else {
          const readable = stripHtmlToReadableText(selectedSavedFile.rawDoc?.content || '');
          const items = splitPastedTextIntoItems(readable);
          if (items.length === 0) {
            throw new Error('এই ফাইলে কোনো লেখা বা প্রশ্ন পাওয়া যায়নি।');
          }
          generatedText = await solveQuestionsInBatches(items, {
            className: fClassLabel,
            subject: fSubject,
            chapter: fChapter,
          });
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
        computedTitle = `${formSubject}${formChapter ? ` — ${formChapter}` : ''} (স্ক্যান করা ফাইলের উত্তরপত্র)`;
        generatedText = await solveImagesInBatches(
          imgs,
          { className: activeClassLabel, subject: formSubject, chapter: formChapter },
          sPage
        );
      } else if (sourceMode === 'paste') {
        if (!pastedText.trim()) {
          throw new Error('সমাধান করার জন্য প্রশ্ন লিখুন বা পেস্ট করুন।');
        }
        const items = splitPastedTextIntoItems(pastedText);
        computedTitle = `${formSubject}${pasteTopic.trim() ? ` — ${pasteTopic.trim()}` : ''} (উত্তরপত্র)`;
        generatedText = await solveQuestionsInBatches(items, {
          className: activeClassLabel,
          subject: formSubject,
          chapter: pasteTopic.trim() || formChapter,
        });
      }

      setProgressPercent(100);
      setProgressText('সমাধান সম্পন্ন হয়েছে!');
      setSolutionText(generatedText);
      setResultTitle(computedTitle);
      setStep('result');
      toast({
        title: 'উত্তরপত্র তৈরি সম্পন্ন!',
        description: 'প্রশ্নগুলোর নিখুঁত সমাধান প্রস্তুত হয়েছে।',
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

  const renderedPreviewHtml = useMemo(() => {
    if (!solutionText) return '';
    return formatSolutionToHtml(solutionText);
  }, [solutionText]);

  const handleCopySolution = async () => {
    try {
      await navigator.clipboard.writeText(solutionText);
      toast({ title: 'কপি হয়েছে', description: 'সম্পূর্ণ উত্তরপত্র ক্লিপবোর্ডে কপি করা হয়েছে।' });
    } catch {
      toast({ variant: 'destructive', title: 'কপি ব্যর্থ হয়েছে' });
    }
  };

  const handleOpenInLectureEditor = () => {
    const clsLabel = CLASS_LABEL_MAP[formClassId] || `${toBengaliNumber(formClassId)} শ্রেণি`;
    const htmlContent = formatSolutionToHtml(solutionText, {
      subject: formSubject,
      classLabel: clsLabel,
      topic: resultTitle || formChapter,
    });

    const draftPayload = {
      classId: formClassId,
      subject: formSubject,
      topic: `${formChapter || resultTitle || formSubject} — উত্তরপত্র`,
      institution: institutionName || 'টপ গ্রেড টিউটোরিয়ালস',
      content: htmlContent,
      autoGenerateRules: false,
    };

    if (typeof window !== 'undefined') {
      sessionStorage.setItem('question_bank_lecture_sheet_draft', JSON.stringify(draftPayload));
    }

    onOpenChange(false);
    const params = new URLSearchParams({
      fromBank: 'true',
      classId: formClassId,
      subject: formSubject,
      topic: draftPayload.topic,
    });
    router.push(`/create-lecture-sheet?${params.toString()}`);
  };

  const handleSaveAnswerSheetToLibrary = async () => {
    if (!db || !userId) {
      toast({ variant: 'destructive', title: 'লগইন প্রয়োজন', description: 'লাইব্রেরিতে সংরক্ষণ করতে লগইন থাকতে হবে।' });
      return;
    }
    setIsSavingDoc(true);
    try {
      const clsLabel = CLASS_LABEL_MAP[formClassId] || `${toBengaliNumber(formClassId)} শ্রেণি`;
      const htmlContent = formatSolutionToHtml(solutionText, {
        subject: formSubject,
        classLabel: clsLabel,
        topic: resultTitle || formChapter,
      });

      await addDoc(collection(db, 'lecture-sheets'), {
        userId,
        classId: formClassId,
        subject: formSubject,
        topic: `${resultTitle || formChapter || formSubject} — উত্তরপত্র`,
        type: 'answer_sheet',
        institution: institutionName || 'টপ গ্রেড টিউটোরিয়ালস',
        content: htmlContent,
        createdAt: serverTimestamp(),
      });

      toast({ title: 'সংরক্ষিত হয়েছে!', description: 'উত্তরপত্রটি আমার প্রশ্নপত্র/লাইব্রেরিতে সেভ করা হয়েছে।' });
    } catch (err: any) {
      toast({ variant: 'destructive', title: 'সংরক্ষণ ব্যর্থ', description: err?.message || 'সেভ করা যায়নি।' });
    } finally {
      setIsSavingDoc(false);
    }
  };

  const sourceTabs: Array<{ id: InputSourceMode; label: string; icon: React.ReactNode }> = [
    { id: 'selected', label: `সিলেক্ট করা (${toBengaliNumber(selectedQuestions.length)})`, icon: <CheckSquare className="w-3.5 h-3.5" /> },
    { id: 'chapter', label: 'বিষয় ও অধ্যায়', icon: <BookOpen className="w-3.5 h-3.5" /> },
    { id: 'saved', label: 'প্রজেক্টের ফাইল', icon: <FolderOpen className="w-3.5 h-3.5" /> },
    { id: 'upload', label: 'স্ক্যান PDF / ছবি', icon: <FileUp className="w-3.5 h-3.5" /> },
    { id: 'paste', label: 'প্রশ্ন পেস্ট / লিখুন', icon: <ClipboardList className="w-3.5 h-3.5" /> },
  ];

  return (
    <Dialog open={open} onOpenChange={(v) => { if (!isSolving) onOpenChange(v); }}>
      <DialogContent className="max-w-4xl max-h-[92vh] overflow-y-auto font-kalpurush bg-white p-4 sm:p-6">
        <DialogHeader className="border-b pb-3">
          <DialogTitle className="text-base sm:text-lg font-black flex items-center gap-2 text-indigo-950">
            <Sparkles className="w-5 h-5 text-amber-500" />
            উত্তরপত্র AI — যেকোনো বিষয়ের নির্ভুল সমাধান তৈরি
          </DialogTitle>
          <p className="text-xs text-slate-600 font-bold">
            শুধুমাত্র প্রশ্নের নিখুঁত সমাধান — সিলেক্ট করা প্রশ্ন, অধ্যায়, প্রজেক্টের সংরক্ষিত প্রশ্নপত্র কিংবা স্ক্যান করা PDF/ছবি থেকে সম্পূর্ণ উত্তরপত্র।
          </p>
        </DialogHeader>

        {step === 'input' ? (
          <div className="space-y-4 py-2 text-xs">
            {/* Source Tabs */}
            <div className="grid grid-cols-2 sm:grid-cols-5 gap-1.5 bg-slate-100 p-1.5 rounded-xl border border-slate-200">
              {sourceTabs.map(tab => (
                <button
                  key={tab.id}
                  type="button"
                  onClick={() => setSourceMode(tab.id)}
                  className={cn(
                    'flex items-center justify-center gap-1.5 py-2 px-2 rounded-lg font-black text-[11px] transition-all',
                    sourceMode === tab.id
                      ? 'bg-indigo-600 text-white shadow-sm'
                      : 'text-slate-700 hover:bg-white'
                  )}
                >
                  {tab.icon}
                  <span className="truncate">{tab.label}</span>
                </button>
              ))}
            </div>

            {/* Common Class/Subject Selector (used for chapter, upload, paste) */}
            {(sourceMode === 'chapter' || sourceMode === 'upload' || sourceMode === 'paste') && (
              <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5 bg-slate-50 p-3 rounded-xl border border-slate-200">
                <div className="space-y-1">
                  <label className="font-bold text-slate-700">শ্রেণি</label>
                  <Select value={formClassId} onValueChange={setFormClassId}>
                    <SelectTrigger className="h-8 text-xs font-bold bg-white"><SelectValue /></SelectTrigger>
                    <SelectContent>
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
                    <SelectContent>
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
                    <SelectContent>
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

            {/* Mode 3: Saved Project Files */}
            {sourceMode === 'saved' && (
              <div className="p-3.5 rounded-xl bg-amber-50/60 border border-amber-200 space-y-3">
                <div className="flex items-center gap-2">
                  <div className="relative flex-1">
                    <Search className="w-3.5 h-3.5 text-slate-400 absolute left-2.5 top-2.5" />
                    <Input
                      value={savedSearch}
                      onChange={e => setSavedSearch(e.target.value)}
                      placeholder="প্রজেক্টের সংরক্ষিত প্রশ্নপত্র, PDF বা শিট খুঁজুন..."
                      className="h-8 pl-8 text-xs font-bold bg-white"
                    />
                  </div>
                </div>

                {loadingSavedFiles ? (
                  <div className="py-8 text-center text-slate-600 font-bold flex items-center justify-center gap-2">
                    <Loader2 className="w-4 h-4 animate-spin text-indigo-600" /> প্রজেক্টের ফাইল লোড হচ্ছে...
                  </div>
                ) : filteredSavedFiles.length === 0 ? (
                  <div className="py-8 text-center text-slate-500 font-bold">
                    কোনো সংরক্ষিত প্রশ্নপত্র বা PDF পাওয়া যায়নি।
                  </div>
                ) : (
                  <div className="max-h-52 overflow-y-auto space-y-1.5 bg-white p-2 rounded-lg border border-amber-100">
                    {filteredSavedFiles.map(file => {
                      const active = selectedSavedFile?.id === file.id && selectedSavedFile?.source === file.source;
                      return (
                        <button
                          key={`${file.source}-${file.id}`}
                          type="button"
                          onClick={() => handleSelectSavedFile(file)}
                          className={cn(
                            'w-full text-left p-2.5 rounded-lg border flex items-center justify-between gap-2 transition-all',
                            active
                              ? 'bg-indigo-50 border-indigo-500 ring-1 ring-indigo-300'
                              : 'border-slate-200 hover:bg-slate-50'
                          )}
                        >
                          <div className="min-w-0">
                            <div className="font-black text-slate-900 truncate">{file.title}</div>
                            <div className="text-[11px] text-slate-600 font-bold">
                              {CLASS_LABEL_MAP[file.classId] || ''} {file.subject ? `• ${file.subject}` : ''}
                              {file.questionCount ? ` • ${toBengaliNumber(file.questionCount)}টি প্রশ্ন` : ''}
                            </div>
                          </div>
                          <Badge
                            variant="outline"
                            className={cn(
                              'shrink-0 text-[10px] font-black',
                              file.source === 'questions'
                                ? 'border-indigo-300 text-indigo-700 bg-indigo-50'
                                : file.source === 'pdf-sheets'
                                ? 'border-rose-300 text-rose-700 bg-rose-50'
                                : 'border-emerald-300 text-emerald-700 bg-emerald-50'
                            )}
                          >
                            {file.source === 'questions' ? 'প্রশ্নপত্র' : file.source === 'pdf-sheets' ? 'PDF ফাইল' : 'শিট'}
                          </Badge>
                        </button>
                      );
                    })}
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
                  <label className="font-bold text-slate-700">শিরোনাম (ঐচ্ছিক)</label>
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
              <span className="font-black text-slate-800">MCQ উত্তরের ধরন:</span>
              <div className="flex items-center gap-2">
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
                  সঠিক উত্তর + সংক্ষিপ্ত ব্যাখ্যা
                </button>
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
                  শুধু উত্তরমালা (Answer Key)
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
                <span>{resultTitle || 'প্রস্তুতকৃত উত্তরপত্র'}</span>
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

            <div className="max-h-[55vh] overflow-y-auto p-4 sm:p-5 rounded-xl border border-slate-200 bg-white shadow-inner text-[13px] text-slate-900 math-rendered">
              <div dangerouslySetInnerHTML={{ __html: renderedPreviewHtml }} />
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
                <Copy className="w-3.5 h-3.5" /> কপি করুন
              </Button>
              <Button
                variant="outline"
                size="sm"
                onClick={handleSaveAnswerSheetToLibrary}
                disabled={isSavingDoc}
                className="font-bold gap-1.5 border-emerald-300 text-emerald-800 hover:bg-emerald-50"
              >
                {isSavingDoc ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Save className="w-3.5 h-3.5" />}
                লাইব্রেরিতে সংরক্ষণ
              </Button>
              <Button
                size="sm"
                onClick={handleOpenInLectureEditor}
                className="bg-indigo-600 hover:bg-indigo-700 text-white font-black px-5 gap-1.5"
              >
                <Printer className="w-4 h-4" /> এডিট ও প্রিন্ট ভিউয়ে খুলুন ↗
              </Button>
            </>
          )}
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
