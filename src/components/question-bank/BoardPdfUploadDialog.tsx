'use client';

import React, { useState, useEffect, useMemo, useRef } from 'react';
import {
  FileUp,
  Sparkles,
  Loader2,
  CheckCircle2,
  FileText,
  Trash2,
  ArrowLeft,
  Save,
  BookOpen,
  AlertCircle,
  CheckSquare,
  Square,
  Crop,
  ImageIcon,
} from 'lucide-react';
import { DiagramCropModal, cropImageByNormBox } from '@/components/question-bank/DiagramCropModal';
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogFooter } from '@/components/ui/dialog';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Textarea } from '@/components/ui/textarea';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import { Badge } from '@/components/ui/badge';
import { useToast } from '@/hooks/use-toast';
import { CHAPTERS_DATA } from '@/lib/subject-chapters';
import { addQuestionsToBankAsync, normalizeText } from '@/lib/question-bank-storage';
import { toBengaliNumber, cn } from '@/lib/utils';
import type { Firestore } from 'firebase/firestore';

const BOARDS_LIST = [
  'ঢাকা বোর্ড',
  'রাজশাহী বোর্ড',
  'দিনাজপুর বোর্ড',
  'কুমিল্লা বোর্ড',
  'চট্টগ্রাম বোর্ড',
  'সিলেট বোর্ড',
  'যশোর বোর্ড',
  'বরিশাল বোর্ড',
  'ময়মনসিংহ বোর্ড',
  'মাদ্রাসা শিক্ষা বোর্ড',
  'কারিগরি শিক্ষা বোর্ড',
  'সমন্বিত বোর্ড',
  'অন্যান্য',
];

const YEARS_LIST = [
  '২০২৬',
  '২০২৫',
  '২০২৪',
  '২০২৩',
  '২০২২',
  '২০২১',
  '২০২০',
  '২০১৯',
  '২০১৮',
  'অন্যান্য',
];

const CLASSES_LIST = [
  { id: '6', label: '৬ষ্ঠ শ্রেণি' },
  { id: '7', label: '৭ম শ্রেণি' },
  { id: '8', label: '৮ম শ্রেণি' },
  { id: '9', label: '৯ম শ্রেণি' },
  { id: '10', label: '১০ম শ্রেণি' },
];

export interface ReviewBoardQuestion {
  uid: string;
  selected: boolean;
  type: 'creative' | 'mcq' | 'short';
  chapter: string;
  content: string;
  options: string[];
  imageUrl?: string;
  sourcePageIndex?: number;
}

interface BoardPdfUploadDialogProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  initialClassId: string;
  initialSubject: string;
  db: Firestore | null;
  onSaved: (meta: { classId: string; subject: string; addedCount: number }) => void;
}

export function BoardPdfUploadDialog({
  open,
  onOpenChange,
  initialClassId,
  initialSubject,
  db,
  onSaved,
}: BoardPdfUploadDialogProps) {
  const { toast } = useToast();
  const fileInputRef = useRef<HTMLInputElement>(null);

  const [step, setStep] = useState<'upload' | 'review'>('upload');
  const [selectedFiles, setSelectedFiles] = useState<File[]>([]);
  const [uploadMode, setUploadMode] = useState<'none' | 'pdf' | 'images'>('none');
  const [totalPages, setTotalPages] = useState<number>(0);
  const [startPage, setStartPage] = useState<string>('1');
  const [endPage, setEndPage] = useState<string>('1');

  const [board, setBoard] = useState<string>('ঢাকা বোর্ড');
  const [customBoard, setCustomBoard] = useState<string>('');
  const [year, setYear] = useState<string>('২০২৪');
  const [customYear, setCustomYear] = useState<string>('');
  const [classId, setClassId] = useState<string>(initialClassId || '10');
  const [subject, setSubject] = useState<string>(initialSubject || 'গণিত');
  const [selectedChapter, setSelectedChapter] = useState<string>('auto');

  const [isParsing, setIsParsing] = useState(false);
  const [progressText, setProgressText] = useState('');
  const [progressPercent, setProgressPercent] = useState(0);

  const [reviewList, setReviewList] = useState<ReviewBoardQuestion[]>([]);
  const [renderedPageImages, setRenderedPageImages] = useState<string[]>([]);
  const [cropTarget, setCropTarget] = useState<{ uid: string; pageIndex: number } | null>(null);
  const [isSaving, setIsSaving] = useState(false);

  // Sync defaults when opened
  useEffect(() => {
    if (open) {
      setClassId(initialClassId || '10');
      setSubject(initialSubject || 'গণিত');
    }
  }, [open, initialClassId, initialSubject]);

  const availableSubjects = useMemo(() => {
    const map = CHAPTERS_DATA[classId] || {};
    const keys = Object.keys(map);
    if (!keys.includes('গণিত')) keys.unshift('গণিত');
    return keys;
  }, [classId]);

  useEffect(() => {
    if (availableSubjects.length > 0 && !availableSubjects.includes(subject)) {
      setSubject(availableSubjects[0]);
    }
  }, [availableSubjects, subject]);

  const availableChapters = useMemo(() => {
    const map = CHAPTERS_DATA[classId] || {};
    if (map[subject]) return map[subject];
    const nfc = subject.normalize('NFC');
    const foundKey = Object.keys(map).find(k => k.normalize('NFC') === nfc);
    return foundKey ? map[foundKey] : ['সাধারণ অধ্যায়'];
  }, [classId, subject]);

  useEffect(() => {
    if (selectedChapter !== 'auto' && !availableChapters.includes(selectedChapter)) {
      setSelectedChapter('auto');
    }
  }, [availableChapters, selectedChapter]);

  const resolvedBoard = board === 'অন্যান্য' ? (customBoard.trim() || 'বোর্ড পরীক্ষা') : board;
  const resolvedYear = year === 'অন্যান্য' ? customYear.trim() : year;

  const isPdfFile = (file: File) =>
    file.type === 'application/pdf' || file.name.toLowerCase().endsWith('.pdf');

  const isImageFile = (file: File) =>
    file.type === 'image/jpeg' ||
    file.type === 'image/jpg' ||
    file.type === 'image/png' ||
    /\.(jpe?g|png)$/i.test(file.name);

  const resetDialog = () => {
    setStep('upload');
    setSelectedFiles([]);
    setUploadMode('none');
    setTotalPages(0);
    setStartPage('1');
    setEndPage('1');
    setSelectedChapter('auto');
    setReviewList([]);
    setRenderedPageImages([]);
    setCropTarget(null);
    setProgressText('');
    setProgressPercent(0);
    setIsParsing(false);
    if (fileInputRef.current) fileInputRef.current.value = '';
  };

  const handleFileChange = async (fileList: FileList | null) => {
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
      setSelectedFiles([pdf]);
      setUploadMode('pdf');
      setTotalPages(0);

      try {
        const pdfjsLib = await import('pdfjs-dist');
        pdfjsLib.GlobalWorkerOptions.workerSrc = '/pdf.worker.min.mjs';
        const arrayBuf = await pdf.arrayBuffer();
        const pdfDoc = await pdfjsLib.getDocument({ data: arrayBuf }).promise;
        const pages = pdfDoc.numPages || 1;
        setTotalPages(pages);
        setStartPage('1');
        setEndPage(String(pages));
      } catch (err) {
        console.warn('Could not read page count via pdfjs-dist, fallback will be used:', err);
        setTotalPages(1);
        setStartPage('1');
        setEndPage('1');
      }
      return;
    }

    setSelectedFiles(images);
    setUploadMode('images');
    setTotalPages(images.length);
    setStartPage('1');
    setEndPage(String(images.length));
  };

  const normalizeImageFileToDataUri = async (file: File): Promise<string> => {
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
        resolve(canvas.toDataURL('image/jpeg', 0.9));
      };
      img.onerror = () => resolve(rawUri);
      img.src = rawUri;
    });
  };

  const renderPdfPagesToImages = async (file: File, fromPage: number, toPage: number): Promise<string[]> => {
    const pdfjsLib = await import('pdfjs-dist');
    pdfjsLib.GlobalWorkerOptions.workerSrc = '/pdf.worker.min.mjs';
    const arrayBuf = await file.arrayBuffer();
    const pdfDoc = await pdfjsLib.getDocument({ data: arrayBuf }).promise;

    const images: string[] = [];
    const safeFrom = Math.max(1, fromPage);
    const safeTo = Math.min(pdfDoc.numPages, toPage);

    for (let p = safeFrom; p <= safeTo; p++) {
      const page = await pdfDoc.getPage(p);
      const baseViewport = page.getViewport({ scale: 1 });
      const scale = Math.min(2.2, Math.max(1.6, 1700 / Math.max(1, baseViewport.width)));
      const viewport = page.getViewport({ scale });

      const canvas = document.createElement('canvas');
      canvas.width = Math.floor(viewport.width);
      canvas.height = Math.floor(viewport.height);
      const ctx = canvas.getContext('2d');
      if (!ctx) continue;

      ctx.fillStyle = '#ffffff';
      ctx.fillRect(0, 0, canvas.width, canvas.height);

      await page.render({ canvas, viewport } as any).promise;
      images.push(canvas.toDataURL('image/jpeg', 0.88));
    }
    return images;
  };

  const fileToBase64 = (file: File): Promise<string> =>
    new Promise((resolve, reject) => {
      const reader = new FileReader();
      reader.onload = () => resolve(String(reader.result || ''));
      reader.onerror = () => reject(new Error('ফাইল পড়া যায়নি'));
      reader.readAsDataURL(file);
    });

  const handleAnalyzePdf = async () => {
    if (selectedFiles.length === 0) {
      toast({ variant: 'destructive', title: 'প্রথমে একটি বোর্ড প্রশ্ন PDF অথবা JPG/PNG ছবি সিলেক্ট করুন' });
      return;
    }

    setIsParsing(true);
    setProgressPercent(5);
    setProgressText(uploadMode === 'images' ? 'ছবি প্রস্তুত করা হচ্ছে...' : 'PDF ফাইল প্রস্তুত করা হচ্ছে...');

    try {
      const sPage = Math.max(1, parseInt(startPage, 10) || 1);
      const ePage = Math.max(sPage, Math.min(totalPages || sPage, parseInt(endPage, 10) || totalPages || sPage));
      const fixedChap = selectedChapter !== 'auto' ? selectedChapter : undefined;

      let pageImages: string[] = [];
      if (uploadMode === 'images') {
        const slicedFiles = selectedFiles.slice(sPage - 1, ePage);
        setProgressText(`ছবি (${toBengaliNumber(slicedFiles.length)}টি) প্রস্তুত করা হচ্ছে...`);
        pageImages = await Promise.all(slicedFiles.map(normalizeImageFileToDataUri));
      } else {
        try {
          setProgressText(`পৃষ্ঠা ${toBengaliNumber(sPage)} থেকে ${toBengaliNumber(ePage)} ইমেজে রূপান্তর হচ্ছে...`);
          pageImages = await renderPdfPagesToImages(selectedFiles[0], sPage, ePage);
        } catch (renderErr) {
          console.warn('PDF canvas rendering fallback:', renderErr);
        }
      }

      const collected: ReviewBoardQuestion[] = [];
      const seenKeys = new Set<string>();
      let effectiveSubject = subject;
      setRenderedPageImages(pageImages);

      const pushExtracted = async (items: any[], batchImages: string[], batchOffset: number, activeSubj: string) => {
        const clsMap = CHAPTERS_DATA[classId] || {};
        const validChaps = clsMap[activeSubj] || availableChapters;

        for (const item of items) {
          if (!item || !item.content) continue;
          const key = `${item.type}|${normalizeText(item.content).slice(0, 60)}`;
          if (seenKeys.has(key)) continue;
          seenKeys.add(key);

          const matchedChap = fixedChap
            ? fixedChap
            : validChaps.includes(item.chapter)
              ? item.chapter
              : validChaps[0] || item.chapter || 'সাধারণ অধ্যায়';

          let croppedImageUrl: string | undefined;
          let sourcePageIndex = batchOffset;

          if (item.diagramBox && batchImages.length > 0) {
            const localIdx = Number(item.diagramBox.pageIndex ?? 0);
            if (localIdx >= 0 && localIdx < batchImages.length) {
              sourcePageIndex = batchOffset + localIdx;
              try {
                croppedImageUrl = await cropImageByNormBox(batchImages[localIdx], item.diagramBox);
              } catch (cropErr) {
                console.warn('Auto-crop warning:', cropErr);
              }
            }
          }

          collected.push({
            uid: `p_${Date.now()}_${Math.random().toString(36).slice(2, 8)}`,
            selected: true,
            type: item.type === 'mcq' ? 'mcq' : item.type === 'short' ? 'short' : 'creative',
            chapter: matchedChap,
            content: String(item.content).trim(),
            options: Array.isArray(item.options) ? item.options.map(String) : [],
            ...(croppedImageUrl ? { imageUrl: croppedImageUrl } : {}),
            sourcePageIndex,
          });
        }
      };

      if (pageImages.length > 0) {
        const BATCH_SIZE = 1;
        const totalBatches = Math.ceil(pageImages.length / BATCH_SIZE);

        for (let i = 0; i < pageImages.length; i += BATCH_SIZE) {
          const batchIndex = Math.floor(i / BATCH_SIZE) + 1;
          const batch = pageImages.slice(i, i + BATCH_SIZE);
          const pFrom = sPage + i;
          const pTo = Math.min(ePage, sPage + i + batch.length - 1);

          setProgressText(
            `AI প্রশ্ন, অধ্যায় ও চিত্র বিশ্লেষণ করছে (${uploadMode === 'images' ? 'ছবি' : 'পৃষ্ঠা'} ${toBengaliNumber(pFrom)}${pTo > pFrom ? `–${toBengaliNumber(pTo)}` : ''})...`
          );
          setProgressPercent(Math.min(95, Math.round((batchIndex / totalBatches) * 85) + 10));

          const res = await fetch('/api/question-bank/parse-board-pdf', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({
              mediaDataUris: batch,
              board: resolvedBoard,
              year: resolvedYear,
              classId,
              subject: effectiveSubject,
              chapters: availableChapters,
              ...(fixedChap ? { fixedChapter: fixedChap } : {}),
            }),
          });
          const data = await res.json();
          if (!res.ok || !data?.success) {
            throw new Error(data?.error || 'ফাইল বিশ্লেষণ ব্যর্থ হয়েছে');
          }
          if (!fixedChap && data?.detectedSubject && data.detectedSubject !== effectiveSubject) {
            effectiveSubject = data.detectedSubject;
            setSubject(data.detectedSubject);
          }
          if (Array.isArray(data.questions)) {
            await pushExtracted(data.questions, batch, i, effectiveSubject);
          }
        }
      } else {
        // Fallback: send raw PDF if file size is reasonable (<= 10MB)
        const primaryPdf = selectedFiles[0];
        if (primaryPdf.size > 10 * 1024 * 1024) {
          throw new Error('ফাইলটি ১০ MB-এর বেশি এবং পৃষ্ঠা রেন্ডার করা যায়নি। অনুগ্রহ করে ছোট PDF ব্যবহার করুন।');
        }
        setProgressText('সরাসরি PDF বিশ্লেষণ করা হচ্ছে...');
        setProgressPercent(55);
        const pdfUri = await fileToBase64(primaryPdf);
        const res = await fetch('/api/question-bank/parse-board-pdf', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            mediaDataUris: [pdfUri],
            board: resolvedBoard,
            year: resolvedYear,
            classId,
            subject: effectiveSubject,
            chapters: availableChapters,
            ...(fixedChap ? { fixedChapter: fixedChap } : {}),
          }),
        });
        const data = await res.json();
        if (!res.ok || !data?.success) {
          throw new Error(data?.error || 'PDF বিশ্লেষণ ব্যর্থ হয়েছে');
        }
        if (!fixedChap && data?.detectedSubject && data.detectedSubject !== effectiveSubject) {
          effectiveSubject = data.detectedSubject;
          setSubject(data.detectedSubject);
        }
        if (Array.isArray(data.questions)) {
          await pushExtracted(data.questions, [], 0, effectiveSubject);
        }
      }

      if (collected.length === 0) {
        toast({
          variant: 'destructive',
          title: 'কোনো প্রশ্ন পাওয়া যায়নি',
          description: 'আপলোড করা পৃষ্ঠাগুলোতে কোনো সৃজনশীল, বহুনির্বাচনী বা সংক্ষিপ্ত প্রশ্ন শনাক্ত হয়নি।',
        });
        return;
      }

      setProgressPercent(100);
      setReviewList(collected);
      setStep('review');
      toast({
        title: `সফলভাবে ${toBengaliNumber(collected.length)}টি প্রশ্ন আলাদা করা হয়েছে!`,
        description: 'নিচে যাচাই ও প্রয়োজনীয় সংশোধন করে প্রশ্ন ব্যাংকে সংরক্ষণ করুন।',
      });
    } catch (err: any) {
      console.warn('Board PDF parse error:', err);
      toast({
        variant: 'destructive',
        title: 'PDF বিশ্লেষণে সমস্যা হয়েছে',
        description: err?.message || 'আবার চেষ্টা করুন।',
      });
    } finally {
      setIsParsing(false);
    }
  };

  const selectedCount = useMemo(() => reviewList.filter(q => q.selected).length, [reviewList]);
  const summaryCounts = useMemo(() => {
    const selected = reviewList.filter(q => q.selected);
    return {
      creative: selected.filter(q => q.type === 'creative').length,
      mcq: selected.filter(q => q.type === 'mcq').length,
      short: selected.filter(q => q.type === 'short').length,
    };
  }, [reviewList]);

  const handleToggleAll = () => {
    const allSelected = reviewList.every(q => q.selected);
    setReviewList(prev => prev.map(q => ({ ...q, selected: !allSelected })));
  };

  const updateItem = (uid: string, patch: Partial<ReviewBoardQuestion>) => {
    setReviewList(prev => prev.map(q => (q.uid === uid ? { ...q, ...patch } : q)));
  };

  const removeItem = (uid: string) => {
    setReviewList(prev => prev.filter(q => q.uid !== uid));
  };

  const handleSaveToBank = async () => {
    const toSave = reviewList.filter(q => q.selected && q.content.trim());
    if (toSave.length === 0) {
      toast({ variant: 'destructive', title: 'সংরক্ষণের জন্য অন্তত একটি প্রশ্ন টিক দিন' });
      return;
    }

    setIsSaving(true);
    try {
      const payload = toSave.map(q => ({
        classId,
        subject,
        chapter: q.chapter || availableChapters[0] || 'সাধারণ অধ্যায়',
        type: q.type,
        content: q.content.trim(),
        options: q.type === 'mcq' ? q.options.filter(Boolean) : undefined,
        ...(q.imageUrl ? { imageUrl: q.imageUrl } : {}),
        source: 'board-pdf',
        board: resolvedBoard,
        year: resolvedYear,
      }));

      const res = await addQuestionsToBankAsync(payload, db);
      toast({
        title: res.synced
          ? `মূল সার্ভারে ${toBengaliNumber(res.addedCount)}টি বোর্ড প্রশ্ন সংরক্ষিত! ☁️`
          : `লোকালে ${toBengaliNumber(res.addedCount)}টি বোর্ড প্রশ্ন সেভ হয়েছে`,
        description: selectedChapter !== 'auto'
          ? `${resolvedBoard}${resolvedYear ? ` - ${resolvedYear}` : ''} (${subject}) → "${selectedChapter}" অধ্যায়ে যুক্ত হয়েছে।`
          : `${resolvedBoard}${resolvedYear ? ` - ${resolvedYear}` : ''} (${subject}) স্বয়ংক্রিয়ভাবে নিজ নিজ অধ্যায়ে যুক্ত হয়েছে।`,
      });
      onSaved({ classId, subject, addedCount: res.addedCount });
      resetDialog();
      onOpenChange(false);
    } finally {
      setIsSaving(false);
    }
  };

  return (
    <Dialog
      open={open}
      onOpenChange={(nextOpen) => {
        if (!nextOpen && !isParsing && !isSaving) {
          resetDialog();
        }
        onOpenChange(nextOpen);
      }}
    >
      <DialogContent className="max-w-4xl font-kalpurush bg-white border-2 border-indigo-200 max-h-[90vh] flex flex-col p-0 overflow-hidden">
        <DialogHeader className="px-6 py-4 bg-gradient-to-r from-indigo-50 to-purple-50 border-b border-indigo-100 shrink-0">
          <DialogTitle className="text-lg font-black flex items-center gap-2 text-indigo-950">
            <FileUp className="w-5 h-5 text-indigo-600" />
            বোর্ড প্রশ্ন PDF / ছবি (JPG, PNG) আপলোড
          </DialogTitle>
          <p className="text-xs font-bold text-slate-600">
            অপ্রয়োজনীয় হেডার/নির্দেশনা বাদ দিয়ে সৃজনশীল, বহুনির্বাচনী ও সংক্ষিপ্ত প্রশ্ন আলাদা করে সঠিক অধ্যায়ে সেভ করুন
          </p>
        </DialogHeader>

        {step === 'upload' ? (
          <div className="p-6 space-y-5 overflow-y-auto flex-1">
            {/* Step 1: PDF / JPG / PNG Drop / File Picker */}
            <div
              onClick={() => !isParsing && fileInputRef.current?.click()}
              className={cn(
                'border-2 border-dashed rounded-2xl p-6 text-center cursor-pointer transition-all',
                selectedFiles.length > 0
                  ? 'border-emerald-400 bg-emerald-50/50'
                  : 'border-indigo-300 bg-indigo-50/30 hover:bg-indigo-50/70'
              )}
            >
              <input
                ref={fileInputRef}
                type="file"
                multiple
                accept="application/pdf,.pdf,image/jpeg,image/png,.jpg,.jpeg,.png"
                className="hidden"
                onChange={(e) => handleFileChange(e.target.files)}
              />
              <div className="flex flex-col items-center gap-2">
                <div className={cn('p-3 rounded-full', selectedFiles.length > 0 ? 'bg-emerald-100 text-emerald-700' : 'bg-indigo-100 text-indigo-700')}>
                  {selectedFiles.length > 0 ? <CheckCircle2 className="w-7 h-7" /> : <FileUp className="w-7 h-7" />}
                </div>
                {selectedFiles.length > 0 ? (
                  <>
                    <p className="text-sm font-black text-emerald-900">
                      {selectedFiles.length === 1
                        ? selectedFiles[0].name
                        : `${toBengaliNumber(selectedFiles.length)}টি ছবি নির্বাচিত (${selectedFiles.map(f => f.name).slice(0, 2).join(', ')}${selectedFiles.length > 2 ? '...' : ''})`}
                    </p>
                    <p className="text-xs font-bold text-emerald-700">
                      মোট সাইজ: {(selectedFiles.reduce((sum, f) => sum + f.size, 0) / (1024 * 1024)).toFixed(2)} MB
                      {totalPages > 0 ? ` • মোট ${uploadMode === 'images' ? 'ছবি' : 'পৃষ্ঠা'}: ${toBengaliNumber(totalPages)}টি` : ''}
                    </p>
                    <span className="text-[11px] font-bold text-indigo-600 underline">অন্য PDF বা ছবি বদলাতে ক্লিক করুন</span>
                  </>
                ) : (
                  <>
                    <p className="text-sm font-black text-indigo-950">বোর্ড প্রশ্নের PDF অথবা JPG / PNG ছবি নির্বাচন করুন</p>
                    <p className="text-xs font-bold text-slate-500">
                      যেকোনো বোর্ডের PDF ফাইল অথবা এক বা একাধিক JPG/PNG ছবি আপলোড সাপোর্ট করে
                    </p>
                  </>
                )}
              </div>
            </div>

            {/* Metadata Controls */}
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3 bg-slate-50 p-4 rounded-2xl border border-slate-200">
              <div className="space-y-1.5">
                <label className="text-xs font-black text-slate-700">শিক্ষা বোর্ড</label>
                <Select value={board} onValueChange={setBoard} disabled={isParsing}>
                  <SelectTrigger className="bg-white h-9 font-bold text-xs">
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    {BOARDS_LIST.map(b => (
                      <SelectItem key={b} value={b} className="font-bold text-xs">{b}</SelectItem>
                    ))}
                  </SelectContent>
                </Select>
                {board === 'অন্যান্য' && (
                  <Input
                    value={customBoard}
                    onChange={e => setCustomBoard(e.target.value)}
                    placeholder="বোর্ডের নাম লিখুন..."
                    className="h-8 text-xs font-bold bg-white mt-1"
                  />
                )}
              </div>

              <div className="space-y-1.5">
                <label className="text-xs font-black text-slate-700">পরীক্ষার সাল</label>
                <Select value={year} onValueChange={setYear} disabled={isParsing}>
                  <SelectTrigger className="bg-white h-9 font-bold text-xs">
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    {YEARS_LIST.map(y => (
                      <SelectItem key={y} value={y} className="font-bold text-xs">{y}</SelectItem>
                    ))}
                  </SelectContent>
                </Select>
                {year === 'অন্যান্য' && (
                  <Input
                    value={customYear}
                    onChange={e => setCustomYear(e.target.value)}
                    placeholder="সাল (যেমন: ২০১৭)"
                    className="h-8 text-xs font-bold bg-white mt-1"
                  />
                )}
              </div>

              <div className="space-y-1.5">
                <label className="text-xs font-black text-slate-700">শ্রেণি</label>
                <Select value={classId} onValueChange={setClassId} disabled={isParsing}>
                  <SelectTrigger className="bg-white h-9 font-bold text-xs">
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    {CLASSES_LIST.map(c => (
                      <SelectItem key={c.id} value={c.id} className="font-bold text-xs">{c.label}</SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </div>

              <div className="space-y-1.5">
                <label className="text-xs font-black text-slate-700">বিষয়</label>
                <Select value={subject} onValueChange={setSubject} disabled={isParsing}>
                  <SelectTrigger className="bg-white h-9 font-bold text-xs">
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    {availableSubjects.map(s => (
                      <SelectItem key={s} value={s} className="font-bold text-xs">{s}</SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </div>

              {/* Optional Specific Chapter Selection */}
              <div className="space-y-1.5 sm:col-span-2 lg:col-span-4">
                <label className="text-xs font-black text-slate-700 flex items-center justify-between gap-2">
                  <span>নির্দিষ্ট অধ্যায় নির্বাচন (ঐচ্ছিক)</span>
                  <span className="text-[11px] font-bold text-slate-500">
                    {selectedChapter === 'auto'
                      ? 'সিলেক্ট না থাকলে প্রশ্নগুলো স্বয়ংক্রিয়ভাবে নিজ নিজ অধ্যায়ে যুক্ত হবে'
                      : 'সব প্রশ্ন নির্বাচিত এই অধ্যায়ে যুক্ত হবে'}
                  </span>
                </label>
                <Select value={selectedChapter} onValueChange={setSelectedChapter} disabled={isParsing}>
                  <SelectTrigger className="bg-white h-9 font-bold text-xs">
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    <SelectItem value="auto" className="font-bold text-xs text-indigo-700">
                      ★ স্বয়ংক্রিয় অধ্যায় (সিলেক্ট না থাকলে আগের নিয়মেই যুক্ত হবে)
                    </SelectItem>
                    {availableChapters.map(ch => (
                      <SelectItem key={ch} value={ch} className="font-bold text-xs">{ch}</SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </div>
            </div>

            {/* Optional Page Range for large PDFs */}
            {totalPages > 1 && (
              <div className="flex flex-wrap items-center justify-between gap-3 bg-indigo-50/50 border border-indigo-200 rounded-xl px-4 py-3">
                <div className="flex items-center gap-2">
                  <FileText className="w-4 h-4 text-indigo-600" />
                  <span className="text-xs font-black text-indigo-950">
                    পৃষ্ঠা রেঞ্জ (মোট {toBengaliNumber(totalPages)} পৃষ্ঠা):
                  </span>
                </div>
                <div className="flex items-center gap-2 text-xs font-bold">
                  <span>শুরু:</span>
                  <Input
                    type="number"
                    min={1}
                    max={totalPages}
                    value={startPage}
                    onChange={e => setStartPage(e.target.value)}
                    disabled={isParsing}
                    className="w-16 h-8 text-center bg-white font-black"
                  />
                  <span>শেষ:</span>
                  <Input
                    type="number"
                    min={1}
                    max={totalPages}
                    value={endPage}
                    onChange={e => setEndPage(e.target.value)}
                    disabled={isParsing}
                    className="w-16 h-8 text-center bg-white font-black"
                  />
                </div>
              </div>
            )}

            {/* Progress indicator */}
            {isParsing && (
              <div className="p-4 rounded-xl bg-indigo-50 border border-indigo-200 space-y-2">
                <div className="flex items-center justify-between text-xs font-black text-indigo-900">
                  <span className="flex items-center gap-2">
                    <Loader2 className="w-4 h-4 animate-spin text-indigo-600" />
                    {progressText}
                  </span>
                  <span>{toBengaliNumber(progressPercent)}%</span>
                </div>
                <div className="w-full h-2 bg-white rounded-full overflow-hidden border border-indigo-200">
                  <div
                    className="h-full bg-indigo-600 transition-all duration-300"
                    style={{ width: `${progressPercent}%` }}
                  />
                </div>
              </div>
            )}

            <div className="p-3 rounded-xl bg-amber-50 border border-amber-200 flex items-start gap-2 text-xs font-bold text-amber-900">
              <Sparkles className="w-4 h-4 text-amber-600 shrink-0 mt-0.5" />
              <span>
                সিস্টেম স্বয়ংক্রিয়ভাবে অপ্রয়োজনীয় শিরোনাম ও নির্দেশনা মুছে দিয়ে প্রশ্নগুলোকে সৃজনশীল, বহুনির্বাচনী ও সংক্ষিপ্ত আকারে সাজাবে এবং প্রতিটি প্রশ্নকে <strong>{subject}</strong> বিষয়ের সঠিক অধ্যায়ে বসাবে।
              </span>
            </div>
          </div>
        ) : (
          /* Step 2: Review & Edit Extracted Questions */
          <div className="flex-1 flex flex-col overflow-hidden">
            <div className="px-6 py-3 bg-slate-50 border-b border-slate-200 flex flex-wrap items-center justify-between gap-2 shrink-0">
              <div className="flex flex-wrap items-center gap-2">
                <Badge className="bg-indigo-600 text-white font-black text-xs">
                  {resolvedBoard}{resolvedYear ? ` - ${resolvedYear}` : ''}
                </Badge>
                <Badge variant="outline" className="font-black text-xs bg-white">
                  {CLASSES_LIST.find(c => c.id === classId)?.label} • {subject}
                </Badge>
                <span className="text-xs font-black text-slate-700">
                  নির্বাচিত: {toBengaliNumber(selectedCount)}/{toBengaliNumber(reviewList.length)}টি
                  (সৃ: {toBengaliNumber(summaryCounts.creative)}, বহু: {toBengaliNumber(summaryCounts.mcq)}, সং: {toBengaliNumber(summaryCounts.short)})
                </span>
              </div>
              <div className="flex items-center gap-2">
                <Button type="button" variant="outline" size="sm" onClick={handleToggleAll} className="h-7 text-xs font-bold">
                  {reviewList.every(q => q.selected) ? 'সব আনটিক করুন' : 'সব টিক দিন'}
                </Button>
                <Button type="button" variant="ghost" size="sm" onClick={() => setStep('upload')} className="h-7 text-xs font-bold gap-1">
                  <ArrowLeft className="w-3.5 h-3.5" /> পেছনে যান
                </Button>
              </div>
            </div>

            <div className="flex-1 overflow-y-auto p-4 sm:p-6 space-y-4">
              {reviewList.length === 0 ? (
                <div className="text-center py-12 text-slate-500 font-bold text-sm">
                  কোনো প্রশ্ন অবশিষ্ট নেই। পেছনে গিয়ে আবার PDF বিশ্লেষণ করুন।
                </div>
              ) : (
                reviewList.map((item, idx) => (
                  <div
                    key={item.uid}
                    className={cn(
                      'p-4 rounded-2xl border-2 transition-all space-y-3',
                      item.selected ? 'border-indigo-200 bg-white shadow-xs' : 'border-slate-200 bg-slate-50 opacity-60'
                    )}
                  >
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <div className="flex flex-wrap items-center gap-2">
                        <button
                          type="button"
                          onClick={() => updateItem(item.uid, { selected: !item.selected })}
                          className="text-indigo-700 cursor-pointer flex items-center gap-1.5 font-black text-xs"
                        >
                          {item.selected ? <CheckSquare className="w-4 h-4" /> : <Square className="w-4 h-4 text-slate-400" />}
                          <span>প্রশ্ন {toBengaliNumber(idx + 1)}</span>
                        </button>

                        <Select
                          value={item.type}
                          onValueChange={(v: 'creative' | 'mcq' | 'short') => updateItem(item.uid, { type: v })}
                        >
                          <SelectTrigger className="h-7 w-[135px] text-xs font-black bg-slate-50">
                            <SelectValue />
                          </SelectTrigger>
                          <SelectContent>
                            <SelectItem value="creative" className="text-xs font-bold">সৃজনশীল (CQ)</SelectItem>
                            <SelectItem value="mcq" className="text-xs font-bold">বহুনির্বাচনী (MCQ)</SelectItem>
                            <SelectItem value="short" className="text-xs font-bold">সংক্ষিপ্ত প্রশ্ন</SelectItem>
                          </SelectContent>
                        </Select>

                        <div className="flex items-center gap-1">
                          <BookOpen className="w-3.5 h-3.5 text-emerald-600 shrink-0" />
                          <Select
                            value={availableChapters.includes(item.chapter) ? item.chapter : availableChapters[0]}
                            onValueChange={(v) => updateItem(item.uid, { chapter: v })}
                          >
                            <SelectTrigger className="h-7 min-w-[200px] max-w-[300px] text-xs font-bold bg-emerald-50/70 border-emerald-200 text-emerald-950">
                              <SelectValue />
                            </SelectTrigger>
                            <SelectContent>
                              {availableChapters.map(ch => (
                                <SelectItem key={ch} value={ch} className="text-xs font-bold">{ch}</SelectItem>
                              ))}
                            </SelectContent>
                          </Select>
                        </div>
                      </div>

                      <div className="flex items-center gap-2">
                        <Badge variant="outline" className="text-[10px] font-black bg-amber-50 text-amber-900 border-amber-300">
                          📌 {resolvedBoard}{resolvedYear ? ` - ${resolvedYear}` : ''}
                        </Badge>
                        <button
                          type="button"
                          onClick={() => removeItem(item.uid)}
                          className="text-rose-500 hover:text-rose-700 p-1 rounded hover:bg-rose-50 cursor-pointer"
                          title="তালিকা থেকে বাদ দিন"
                        >
                          <Trash2 className="w-4 h-4" />
                        </button>
                      </div>
                    </div>

                    <Textarea
                      value={item.content}
                      onChange={e => updateItem(item.uid, { content: e.target.value })}
                      rows={item.type === 'creative' ? 5 : 2}
                      className="text-xs font-bold leading-relaxed bg-slate-50/60"
                    />

                    {/* Cropped Diagram Preview & Manual Crop Trigger */}
                    <div className="flex flex-wrap items-center gap-3 pt-1">
                      {item.imageUrl ? (
                        <div className="flex flex-wrap items-center gap-3 p-2 rounded-xl border border-indigo-200 bg-indigo-50/40">
                          <img
                            src={item.imageUrl}
                            alt="প্রশ্নের চিত্র"
                            className="max-h-32 max-w-[240px] object-contain rounded border border-slate-300 bg-white p-1"
                          />
                          <div className="flex flex-col gap-1.5">
                            <span className="text-[10px] font-black text-emerald-700 flex items-center gap-1">
                              <ImageIcon className="w-3 h-3" /> চিত্র সংযুক্ত (হুবহু ক্রপ)
                            </span>
                            <div className="flex items-center gap-1.5">
                              {renderedPageImages.length > 0 && (
                                <Button
                                  type="button"
                                  variant="outline"
                                  size="sm"
                                  onClick={() => setCropTarget({ uid: item.uid, pageIndex: item.sourcePageIndex || 0 })}
                                  className="h-7 text-[11px] font-bold gap-1 bg-white"
                                >
                                  <Crop className="w-3 h-3" /> পুনরায় ক্রপ
                                </Button>
                              )}
                              <Button
                                type="button"
                                variant="ghost"
                                size="sm"
                                onClick={() => updateItem(item.uid, { imageUrl: undefined })}
                                className="h-7 text-[11px] font-bold text-rose-600 hover:bg-rose-50"
                              >
                                চিত্র মুছুন
                              </Button>
                            </div>
                          </div>
                        </div>
                      ) : (
                        renderedPageImages.length > 0 && (
                          <Button
                            type="button"
                            variant="outline"
                            size="sm"
                            onClick={() => setCropTarget({ uid: item.uid, pageIndex: item.sourcePageIndex || 0 })}
                            className="h-7 text-[11px] font-bold text-indigo-700 border-indigo-200 hover:bg-indigo-50 gap-1"
                          >
                            <Crop className="w-3 h-3" /> PDF থেকে চিত্র ক্রপ করুন
                          </Button>
                        )
                      )}
                    </div>

                    {item.type === 'mcq' && (
                      <div className="grid grid-cols-1 sm:grid-cols-2 gap-2 pt-1">
                        {['ক', 'খ', 'গ', 'ঘ'].map((letter, optIdx) => (
                          <div key={letter} className="flex items-center gap-1.5">
                            <span className="text-xs font-black text-indigo-700 w-6 shrink-0">({letter})</span>
                            <Input
                              value={item.options[optIdx] || ''}
                              onChange={e => {
                                const nextOpts = [...(item.options || [])];
                                while (nextOpts.length < 4) nextOpts.push('');
                                nextOpts[optIdx] = e.target.value;
                                updateItem(item.uid, { options: nextOpts });
                              }}
                              placeholder={`অপশন ${letter}`}
                              className="h-8 text-xs font-bold"
                            />
                          </div>
                        ))}
                      </div>
                    )}
                  </div>
                ))
              )}
            </div>
          </div>
        )}

        <DialogFooter className="px-6 py-4 bg-slate-50 border-t border-slate-200 gap-2 shrink-0">
          {step === 'upload' ? (
            <>
              <Button type="button" variant="outline" onClick={() => onOpenChange(false)} disabled={isParsing} className="font-bold text-xs">
                বাতিল
              </Button>
              <Button
                type="button"
                onClick={handleAnalyzePdf}
                disabled={selectedFiles.length === 0 || isParsing}
                className="bg-indigo-600 hover:bg-indigo-700 text-white font-black text-xs px-5 gap-1.5"
              >
                {isParsing ? <Loader2 className="w-4 h-4 animate-spin" /> : <Sparkles className="w-4 h-4" />}
                {isParsing ? 'বিশ্লেষণ হচ্ছে...' : 'ফাইল যাচাই ও প্রশ্ন আলাদা করুন'}
              </Button>
            </>
          ) : (
            <>
              <Button type="button" variant="outline" onClick={() => setStep('upload')} disabled={isSaving} className="font-bold text-xs">
                নতুন ফাইল
              </Button>
              <Button
                type="button"
                onClick={handleSaveToBank}
                disabled={selectedCount === 0 || isSaving}
                className="bg-emerald-600 hover:bg-emerald-700 text-white font-black text-xs px-5 gap-1.5"
              >
                {isSaving ? <Loader2 className="w-4 h-4 animate-spin" /> : <Save className="w-4 h-4" />}
                প্রশ্ন ব্যাংকে সংরক্ষণ করুন ({toBengaliNumber(selectedCount)}টি)
              </Button>
            </>
          )}
        </DialogFooter>
      </DialogContent>
      <DiagramCropModal
        open={Boolean(cropTarget)}
        onOpenChange={(isOpen) => {
          if (!isOpen) setCropTarget(null);
        }}
        pages={renderedPageImages}
        initialPageIdx={cropTarget?.pageIndex || 0}
        onCropped={(croppedUrl, usedPageIdx) => {
          if (cropTarget) {
            updateItem(cropTarget.uid, { imageUrl: croppedUrl, sourcePageIndex: usedPageIdx });
          }
          setCropTarget(null);
        }}
      />
    </Dialog>
  );
}
