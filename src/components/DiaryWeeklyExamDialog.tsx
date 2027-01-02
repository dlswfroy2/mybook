'use client';

import React, { useMemo, useState, useEffect } from 'react';
import Link from 'next/link';
import { addDoc, collection, deleteDoc, doc, Firestore, getDocs, query, serverTimestamp, where } from 'firebase/firestore';
import { format } from 'date-fns';
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Badge } from '@/components/ui/badge';
import { Checkbox } from '@/components/ui/checkbox';
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@/components/ui/select';
import { CLASSES } from '@/lib/constants';
import { toBengaliNumber } from '@/lib/utils';
import { toast } from '@/hooks/use-toast';
import {
  CalendarCheck,
  Printer,
  Save,
  Sparkles,
  BookOpen,
  Loader2,
  CheckSquare,
  ChevronDown,
  Trash2,
  X,
} from 'lucide-react';

interface DiaryWeeklyExamDialogProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  diaryEntries: any[];
  db: Firestore | null | undefined;
  userId?: string | null;
  defaultClassId?: string;
  academicYear?: string;
}

interface SubjectProgressSummary {
  classId: string;
  subject: string;
  totalClasses: number;
  chapters: {
    name: string;
    count: number;
    status: string;
    portions: string[];
  }[];
}

export function DiaryWeeklyExamDialog({
  open,
  onOpenChange,
  diaryEntries,
  db,
  userId,
  defaultClassId = 'all',
  academicYear,
}: DiaryWeeklyExamDialogProps) {
  const todayStr = format(new Date(), 'yyyy-MM-dd');
  const formatDdMmYyyyBn = (dateStr: string) => {
    const clean = String(dateStr || '').trim();
    const parts = clean.split('-');
    if (parts.length === 3 && parts[0].length === 4) {
      return toBengaliNumber(`${parts[2]}-${parts[1]}-${parts[0]}`);
    }
    return toBengaliNumber(clean);
  };
  const [activeTab, setActiveTab] = useState<'taught' | 'exams'>('taught');
  const [selectedClass, setSelectedClass] = useState<string>(defaultClassId || 'all');
  const [examFilterClass, setExamFilterClass] = useState<string>(defaultClassId || 'all');
  const [examFilterStart, setExamFilterStart] = useState<string>('');
  const [examFilterEnd, setExamFilterEnd] = useState<string>('');
  const [startDate, setStartDate] = useState<string>('');
  const [endDate, setEndDate] = useState<string>(todayStr);
  const [recordScope, setRecordScope] = useState<'all' | 'class-record' | 'lesson-plan'>('class-record');

  const [examDate, setExamDate] = useState<string>(todayStr);
  const [examTitle, setExamTitle] = useState<string>('সাপ্তাহিক পরীক্ষা');
  const [examFormats, setExamFormats] = useState<string[]>(['সাপ্তাহিক পরীক্ষা', 'মিশ্র (MCQ + সৃজনশীল)']);
  const [formatDropdownOpen, setFormatDropdownOpen] = useState(false);
  const EXAM_FORMAT_OPTIONS = ['সাপ্তাহিক পরীক্ষা', 'ক্লাস পরীক্ষা', 'মিশ্র (MCQ + সৃজনশীল)', 'MCQ', 'সৃজনশীল (CQ)', 'সংক্ষিপ্ত প্রশ্ন'];
  const [selectedSubjects, setSelectedSubjects] = useState<Record<string, boolean>>({});
  const [selectedChaptersMap, setSelectedChaptersMap] = useState<Record<string, string[]>>({});
  const [savingExam, setSavingExam] = useState(false);

  useEffect(() => {
    if (open && defaultClassId) {
      setSelectedClass(defaultClassId);
      setExamFilterClass(defaultClassId);
    }
  }, [open, defaultClassId]);

  const subjectSummaries = useMemo<SubjectProgressSummary[]>(() => {
    const map = new Map<
      string,
      {
        classId: string;
        subject: string;
        totalClasses: number;
        chapterMap: Map<string, { count: number; status: string; portions: Set<string> }>;
      }
    >();

    const targetSession = String(academicYear || '').trim();
    for (const entry of diaryEntries || []) {
      const entryDate = String(entry.date || '').trim();
      if (!entryDate) continue;
      if (targetSession && !entryDate.startsWith(`${targetSession}-`)) continue;
      if (startDate && entryDate < startDate) continue;
      if (endDate && entryDate > endDate) continue;

      if (selectedClass !== 'all' && String(entry.classId) !== selectedClass) continue;

      const et = entry.entryType || 'class-record';
      if (recordScope === 'class-record' && et !== 'class-record') continue;
      if (recordScope === 'lesson-plan' && et !== 'lesson-plan') continue;
      if (recordScope === 'all' && et === 'exam-suggestion') continue;

      const cls = String(entry.classId || '');
      const sub = String(entry.subject || '').trim();
      if (!sub) continue;

      const key = `${cls}::${sub}`;
      if (!map.has(key)) {
        map.set(key, {
          classId: cls,
          subject: sub,
          totalClasses: 0,
          chapterMap: new Map(),
        });
      }

      const item = map.get(key)!;
      item.totalClasses += 1;

      const ch = String(entry.topic || '').trim();
      if (ch) {
        if (!item.chapterMap.has(ch)) {
          item.chapterMap.set(ch, {
            count: 0,
            status: entry.chapterStatus || 'running',
            portions: new Set(),
          });
        }
        const chEntry = item.chapterMap.get(ch)!;
        chEntry.count += 1;
        if (entry.chapterStatus === 'completed') chEntry.status = 'completed';
        if (entry.coveredPortion) chEntry.portions.add(String(entry.coveredPortion).trim());
      }
    }

    return Array.from(map.values())
      .map((s) => ({
        classId: s.classId,
        subject: s.subject,
        totalClasses: s.totalClasses,
        chapters: Array.from(s.chapterMap.entries()).map(([name, info]) => ({
          name,
          count: info.count,
          status: info.status,
          portions: Array.from(info.portions),
        })),
      }))
      .sort((a, b) => a.classId.localeCompare(b.classId) || a.subject.localeCompare(b.subject));
  }, [diaryEntries, selectedClass, startDate, endDate, recordScope]);

  const isExamInSelectedRange = (ex: any) => {
    const dt = String(ex?.date || '').trim();
    if (!dt) return false;
    const sStart = String(ex?.syllabusStartDate || '').trim();
    const sEnd = String(ex?.syllabusEndDate || '').trim();
    const effectiveEnd = examDate && (!endDate || examDate > endDate) ? examDate : endDate;

    const matchesSelectedExamDate = Boolean(examDate && dt === examDate);
    const examDateInRange = (!startDate || dt >= startDate) && (!effectiveEnd || dt <= effectiveEnd);
    const syllabusInRange =
      sStart && sEnd
        ? (!startDate || sEnd >= startDate) && (!endDate || sStart <= endDate)
        : sEnd
          ? (!startDate || sEnd >= startDate) && (!endDate || sEnd <= endDate)
          : false;

    return matchesSelectedExamDate || examDateInRange || syllabusInRange;
  };

  const savedExamInRangeSet = useMemo(() => {
    const set = new Set<string>();
    (diaryEntries || []).forEach((ex) => {
      const et = ex.entryType || '';
      const isExam =
        et === 'exam-suggestion' ||
        (Array.isArray(ex.lessonTypes) && ex.lessonTypes.includes('সাপ্তাহিক পরীক্ষা')) ||
        String(ex.coveredPortion || '').includes('সাপ্তাহিক পরীক্ষা');
      if (!isExam) return;
      const dt = String(ex.date || '').trim();
      if (!dt) return;
      if (academicYear && !dt.startsWith(`${academicYear}-`)) return;

      if (isExamInSelectedRange(ex)) {
        set.add(`${String(ex.classId || '').trim()}::${String(ex.subject || '').trim()}`);
      }
    });
    return set;
  }, [diaryEntries, academicYear, startDate, endDate, examDate]);

  // Auto-select ONLY subjects that already have a saved exam within the selected date range
  useEffect(() => {
    const next: Record<string, boolean> = {};
    subjectSummaries.forEach((s) => {
      const key = `${s.classId}::${s.subject}`;
      next[key] = savedExamInRangeSet.has(key);
    });
    setSelectedSubjects(next);
  }, [subjectSummaries, savedExamInRangeSet]);

  const savedWeeklyExams = useMemo(() => {
    const exams = (diaryEntries || []).filter((entry) => {
      const et = entry.entryType || '';
      const isExam =
        et === 'exam-suggestion' ||
        (Array.isArray(entry.lessonTypes) && entry.lessonTypes.includes('সাপ্তাহিক পরীক্ষা')) ||
        String(entry.coveredPortion || '').includes('সাপ্তাহিক পরীক্ষা');
      if (!isExam) return false;
      if (examFilterClass !== 'all' && String(entry.classId) !== examFilterClass) return false;

      const entryDate = String(entry.date || '').trim();
      if (!entryDate) return false;
      if (academicYear && !entryDate.startsWith(`${academicYear}-`)) return false;
      if (examFilterStart && entryDate < examFilterStart) return false;
      if (examFilterEnd && entryDate > examFilterEnd) return false;
      return true;
    });

    return exams.sort((a, b) => String(a.date || '').localeCompare(String(b.date || '')));
  }, [diaryEntries, examFilterClass, examFilterStart, examFilterEnd, academicYear]);

  const savedExamBySubjectMap = useMemo(() => {
    const map = new Map<string, any[]>();
    (diaryEntries || []).forEach((ex) => {
      const et = ex.entryType || '';
      const isExam =
        et === 'exam-suggestion' ||
        (Array.isArray(ex.lessonTypes) && ex.lessonTypes.includes('সাপ্তাহিক পরীক্ষা')) ||
        String(ex.coveredPortion || '').includes('সাপ্তাহিক পরীক্ষা');
      if (!isExam) return;
      const dt = String(ex.date || '').trim();
      if (!dt) return;
      if (academicYear && !dt.startsWith(`${academicYear}-`)) return;
      const key = `${ex.classId}::${String(ex.subject || '').trim()}`;
      const arr = map.get(key) || [];
      if (!arr.some((item) => String(item.date || '').trim() === dt)) {
        arr.push(ex);
      }
      map.set(key, arr);
    });
    map.forEach((arr, k) => {
      map.set(k, arr.sort((a, b) => String(a.date || '').localeCompare(String(b.date || ''))));
    });
    return map;
  }, [diaryEntries, academicYear]);

  const checkedSummaries = useMemo(
    () => subjectSummaries.filter((s) => selectedSubjects[`${s.classId}::${s.subject}`]),
    [subjectSummaries, selectedSubjects]
  );

  const handleToggleAll = (checked: boolean) => {
    const next: Record<string, boolean> = {};
    subjectSummaries.forEach((s) => {
      next[`${s.classId}::${s.subject}`] = checked;
    });
    setSelectedSubjects(next);
  };

  const getSelectedChaptersForSummary = (s: SubjectProgressSummary) => {
    const key = `${s.classId}::${s.subject}`;
    const selectedNames = selectedChaptersMap[key];
    if (!selectedNames) return s.chapters;
    const allowed = new Set(selectedNames);
    return s.chapters.filter((c) => allowed.has(c.name));
  };

  const handleSaveWeeklyExam = async () => {
    if (!db || !userId) {
      toast({ variant: 'destructive', title: 'লগইন প্রয়োজন' });
      return;
    }
    if (!examDate) {
      toast({ variant: 'destructive', title: 'পরীক্ষার তারিখ সেট করুন' });
      return;
    }
    if (checkedSummaries.length === 0) {
      toast({ variant: 'destructive', title: 'কমপক্ষে একটি বিষয় নির্বাচন করুন' });
      return;
    }

    setSavingExam(true);
    try {
      const finalFormats = examFormats.length > 0 ? examFormats : ['সাপ্তাহিক পরীক্ষা'];
      const formatLabel = finalFormats.join(', ');

      // Delete ALL existing weekly exam / exam-suggestion entries on the same examDate so re-saving replaces the previous ones cleanly
      const deleteIds = new Set<string>();
      const isWeeklyMatch = (data: any) => {
        if (!data) return false;
        const isWeekly =
          data.entryType === 'exam-suggestion' ||
          (Array.isArray(data.lessonTypes) && data.lessonTypes.includes('সাপ্তাহিক পরীক্ষা')) ||
          String(data.coveredPortion || '').includes('সাপ্তাহিক পরীক্ষা');
        if (!isWeekly) return false;
        if (selectedClass !== 'all' && String(data.classId) !== selectedClass) return false;
        return true;
      };

      (diaryEntries || []).forEach((e: any) => {
        if (String(e?.date || '').trim() === examDate && e?.id && isWeeklyMatch(e)) {
          deleteIds.add(e.id);
        }
      });

      try {
        const existingSnap = await getDocs(
          query(collection(db, 'diary'), where('userId', '==', userId), where('date', '==', examDate))
        );
        existingSnap.docs.forEach((d) => {
          if (isWeeklyMatch(d.data())) deleteIds.add(d.id);
        });
      } catch {}

      if (deleteIds.size > 0) {
        await Promise.all(Array.from(deleteIds).map((id) => deleteDoc(doc(db, 'diary', id))));
      }

      // Deduplicate checkedSummaries by classId::subject so only checked subjects are saved once
      const uniqueChecked = Array.from(
        new Map(checkedSummaries.map((s) => [`${s.classId}::${s.subject}`, s])).values()
      );

      await Promise.all(
        uniqueChecked.map((s) => {
          const chosenChs = getSelectedChaptersForSummary(s);
          const chaptersStr = chosenChs.map((c) => c.name).join(', ') || 'পঠিত অধ্যায়সমূহ';
          return addDoc(collection(db, 'diary'), {
            date: examDate,
            syllabusStartDate: startDate || '',
            syllabusEndDate: endDate || '',
            classId: s.classId,
            subject: s.subject,
            entryType: 'exam-suggestion',
            topic: chaptersStr,
            lessonTypes: Array.from(new Set(['সাপ্তাহিক পরীক্ষা', ...finalFormats])),
            chapterStatus: 'planned',
            coveredPortion: `${examTitle} (${formatLabel})`,
            notes: '',
            userId,
            createdAt: serverTimestamp(),
            updatedAt: serverTimestamp(),
          });
        })
      );

      toast({
        title: 'সাপ্তাহিক পরীক্ষা সংরক্ষিত হয়েছে ✓',
        description: `${toBengaliNumber(uniqueChecked.length)}টি বিষয়ের পরীক্ষার সিলেবাস ও তারিখ (${formatDdMmYyyyBn(examDate)}) ডায়েরিতে সেভ হয়েছে।`,
      });
    } catch (err: any) {
      console.error(err);
      toast({
        variant: 'destructive',
        title: 'সেভ করতে সমস্যা হয়েছে',
        description: err?.message || 'আবার চেষ্টা করুন',
      });
    } finally {
      setSavingExam(false);
    }
  };

  const handlePrintSyllabus = () => {
    if (activeTab === 'exams') {
      if (savedWeeklyExams.length === 0) {
        toast({ variant: 'destructive', title: 'প্রিন্টের জন্য কোনো সংরক্ষিত পরীক্ষা পাওয়া যায়নি' });
        return;
      }
      const clsLabel =
        examFilterClass === 'all'
          ? 'সকল শ্রেণি'
          : `${CLASSES.find((c) => c.id === examFilterClass)?.label || examFilterClass} শ্রেণি`;
      const rowsHtml = savedWeeklyExams
        .map((ex, idx) => {
          const clsName = CLASSES.find((c) => c.id === String(ex.classId))?.label || ex.classId;
          return `
            <tr>
              <td style="text-align:center;font-weight:bold;">${toBengaliNumber(idx + 1)}</td>
              <td style="text-align:center;font-weight:bold;">${formatDdMmYyyyBn(String(ex.date || ''))}</td>
              <td style="text-align:center;">${clsName} শ্রেণি</td>
              <td style="text-align:center;font-weight:bold;">${ex.subject || ''}</td>
              <td>
                <div><strong>${ex.topic || ''}</strong></div>
                ${ex.coveredPortion ? `<div style="font-size:12px;color:#333;margin-top:2px;">${ex.coveredPortion}</div>` : ''}
              </td>
            </tr>
          `;
        })
        .join('');

      const html = `<!DOCTYPE html>
<html lang="bn">
<head>
  <meta charset="utf-8" />
  <title>সংরক্ষিত সাপ্তাহিক পরীক্ষার সিলেবাস</title>
  <style>
    @page { size: A4; margin: 12mm; }
    body { font-family: 'Kalpurush', 'SolaimanLipi', sans-serif; padding: 12px; color: #111; }
    h1 { text-align: center; margin: 0 0 6px; font-size: 22px; }
    .meta { text-align: center; font-size: 13px; margin-bottom: 14px; color: #333; font-weight: bold; }
    table { width: 100%; border-collapse: collapse; font-size: 13px; }
    thead { display: table-header-group; }
    tr { page-break-inside: avoid; break-inside: avoid; }
    th, td { border: 1.5px solid #000; padding: 8px 10px; text-align: left; vertical-align: middle; }
    th { background: #f1f5f9; font-weight: bold; text-align: center; }
  </style>
</head>
<body>
  <h1>সংরক্ষিত সাপ্তাহিক পরীক্ষার সিলেবাস</h1>
  <div class="meta">
    শ্রেণি: ${clsLabel} | মোট বিষয়: ${toBengaliNumber(savedWeeklyExams.length)}টি${
      examFilterStart || examFilterEnd
        ? ` | তারিখ সীমা: ${examFilterStart ? toBengaliNumber(examFilterStart) : 'শুরু'} থেকে ${examFilterEnd ? toBengaliNumber(examFilterEnd) : 'শেষ'}`
        : ''
    }
  </div>
  <table>
    <thead>
      <tr>
        <th style="width:45px;text-align:center;">ক্রমিক</th>
        <th style="width:95px;text-align:center;">পরীক্ষার তারিখ</th>
        <th style="width:85px;text-align:center;">শ্রেণি</th>
        <th style="width:140px;text-align:center;">বিষয়</th>
        <th>নির্ধারিত অধ্যায় ও পরীক্ষার ধরন</th>
      </tr>
    </thead>
    <tbody>${rowsHtml}</tbody>
  </table>
  <script>window.onload = function(){ window.print(); };</script>
</body>
</html>`;

      const win = window.open('', '_blank', 'width=900,height=700');
      if (win) {
        win.document.open();
        win.document.write(html);
        win.document.close();
      }
      return;
    }

    if (checkedSummaries.length === 0) {
      toast({ variant: 'destructive', title: 'প্রিন্টের জন্য কমপক্ষে একটি বিষয় সিলেক্ট করুন' });
      return;
    }

    const clsLabel =
      selectedClass === 'all'
        ? 'সকল শ্রেণি'
        : `${CLASSES.find((c) => c.id === selectedClass)?.label || selectedClass} শ্রেণি`;

    const rowsHtml = checkedSummaries
      .map((s, idx) => {
        const clsName = CLASSES.find((c) => c.id === s.classId)?.label || s.classId;
        const chosenChs = getSelectedChaptersForSummary(s);
        const chHtml = chosenChs.length
          ? chosenChs.map((c) => `<div>• <strong>${c.name}</strong></div>`).join('')
          : '<div>নির্ধারিত অধ্যায় উল্লেখ নেই</div>';
        return `
          <tr>
            <td style="text-align:center;font-weight:bold;">${toBengaliNumber(idx + 1)}</td>
            <td style="text-align:center;">${clsName} শ্রেণি</td>
            <td style="text-align:center;font-weight:bold;">${s.subject}</td>
            <td>${chHtml}</td>
          </tr>
        `;
      })
      .join('');

    const html = `<!DOCTYPE html>
<html lang="bn">
<head>
  <meta charset="utf-8" />
  <title>${examTitle} - সিলেবাস</title>
  <style>
    @page { size: A4; margin: 12mm; }
    body { font-family: 'Kalpurush', 'SolaimanLipi', sans-serif; padding: 12px; color: #111; }
    h1 { text-align: center; margin: 0 0 6px; font-size: 22px; }
    .meta { text-align: center; font-size: 13px; margin-bottom: 14px; color: #333; font-weight: bold; }
    table { width: 100%; border-collapse: collapse; font-size: 13px; }
    thead { display: table-header-group; }
    tr { page-break-inside: avoid; break-inside: avoid; }
    th, td { border: 1.5px solid #000; padding: 8px 10px; text-align: left; vertical-align: middle; }
    th { background: #f1f5f9; font-weight: bold; text-align: center; }
  </style>
</head>
<body>
  <h1>${examTitle} — সিলেবাস ও পাঠ সারসংক্ষেপ</h1>
  <div class="meta">
    শ্রেণি: ${clsLabel} | পরীক্ষার তারিখ: ${toBengaliNumber(examDate)} | পাঠ্য সময়সীমা: ${
      startDate ? `${toBengaliNumber(startDate)} থেকে ` : 'শুরু থেকে '
    }${toBengaliNumber(endDate)} পর্যন্ত
  </div>
  <table>
    <thead>
      <tr>
        <th style="width:45px;text-align:center;">ক্রমিক</th>
        <th style="width:90px;text-align:center;">শ্রেণি</th>
        <th style="width:150px;text-align:center;">বিষয়</th>
        
        <th>পড়ানো অধ্যায় ও পরীক্ষার সিলেবাস</th>
      </tr>
    </thead>
    <tbody>${rowsHtml}</tbody>
  </table>
  <script>window.onload = function(){ window.print(); };</script>
</body>
</html>`;

    const win = window.open('', '_blank', 'width=900,height=700');
    if (win) {
      win.document.open();
      win.document.write(html);
      win.document.close();
    }
  };

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-w-4xl max-h-[90vh] flex flex-col font-kalpurush border-2 border-black p-0 overflow-hidden">
        <DialogHeader className="px-5 py-3.5 bg-indigo-900 text-white shrink-0">
          <DialogTitle className="text-base font-black flex items-center gap-2">
            <CalendarCheck className="w-5 h-5 text-amber-300" />
            তারিখভিত্তিক পাঠ সারসংক্ষেপ ও সাপ্তাহিক পরীক্ষা সেটআপ
          </DialogTitle>
        </DialogHeader>

        <div className="px-5 py-2.5 bg-slate-100 border-b-2 border-black flex flex-wrap items-center gap-2 shrink-0">
          <button
            type="button"
            onClick={() => setActiveTab('taught')}
            className={`px-3.5 py-1.5 rounded-lg text-xs font-black border-2 transition-colors flex items-center gap-1.5 ${
              activeTab === 'taught'
                ? 'bg-indigo-700 text-white border-black shadow-2xs'
                : 'bg-white text-slate-800 border-slate-300 hover:border-indigo-400'
            }`}
          >
            <BookOpen className="w-3.5 h-3.5" />
            পড়ানো বিষয় ও অধ্যায়ের তালিকা
          </button>
          <button
            type="button"
            onClick={() => setActiveTab('exams')}
            className={`px-3.5 py-1.5 rounded-lg text-xs font-black border-2 transition-colors flex items-center gap-1.5 ${
              activeTab === 'exams'
                ? 'bg-emerald-700 text-white border-black shadow-2xs'
                : 'bg-white text-slate-800 border-slate-300 hover:border-emerald-400'
            }`}
          >
            <CalendarCheck className="w-3.5 h-3.5" />
            সংরক্ষিত সাপ্তাহিক পরীক্ষা দেখুন ({toBengaliNumber(savedWeeklyExams.length)})
          </button>
        </div>

        <div className="flex-1 min-h-0 overflow-y-auto p-5 space-y-5">
          {activeTab === 'exams' ? (
            <div className="space-y-4">
              {/* Exam Date Range & Class Filters */}
              <div className="p-4 rounded-xl border-2 border-emerald-300 bg-emerald-50/70 grid grid-cols-1 sm:grid-cols-3 gap-3">
                <div className="space-y-1">
                  <label className="text-[11px] font-black text-emerald-950 block">শ্রেণি</label>
                  <Select value={examFilterClass} onValueChange={setExamFilterClass}>
                    <SelectTrigger className="h-9 bg-white border-2 border-black font-bold text-xs">
                      <SelectValue placeholder="সব শ্রেণি" />
                    </SelectTrigger>
                    <SelectContent className="font-kalpurush border-2 border-black">
                      <SelectItem value="all" className="font-bold text-xs">সব শ্রেণি</SelectItem>
                      {CLASSES.map((c) => (
                        <SelectItem key={c.id} value={c.id} className="font-bold text-xs">
                          {c.label} শ্রেণি
                        </SelectItem>
                      ))}
                    </SelectContent>
                  </Select>
                </div>
                <div className="space-y-1">
                  <label className="text-[11px] font-black text-emerald-950 block">পরীক্ষার শুরুর তারিখ</label>
                  <Input
                    type="date"
                    value={examFilterStart}
                    onChange={(e) => setExamFilterStart(e.target.value)}
                    className="h-9 bg-white border-2 border-black font-bold text-xs"
                  />
                </div>
                <div className="space-y-1">
                  <label className="text-[11px] font-black text-emerald-950 block">পরীক্ষার শেষ তারিখ</label>
                  <Input
                    type="date"
                    value={examFilterEnd}
                    onChange={(e) => setExamFilterEnd(e.target.value)}
                    className="h-9 bg-white border-2 border-black font-bold text-xs"
                  />
                </div>
              </div>

              <div className="flex flex-wrap items-center justify-between gap-2">
                <h3 className="text-sm font-black text-emerald-950 flex items-center gap-1.5">
                  <CalendarCheck className="w-4 h-4 text-emerald-700" />
                  সংরক্ষিত সাপ্তাহিক পরীক্ষার তালিকা
                  <Badge className="bg-emerald-700 text-white font-black text-[11px]">
                    মোট {toBengaliNumber(savedWeeklyExams.length)}টি
                  </Badge>
                </h3>
                {(examFilterStart || examFilterEnd || examFilterClass !== 'all') && (
                  <button
                    type="button"
                    onClick={() => {
                      setExamFilterStart('');
                      setExamFilterEnd('');
                      setExamFilterClass('all');
                    }}
                    className="text-xs font-black text-indigo-700 hover:underline"
                  >
                    সব পরীক্ষা দেখুন
                  </button>
                )}
              </div>

              {savedWeeklyExams.length === 0 ? (
                <div className="p-8 text-center rounded-xl border-2 border-dashed border-emerald-300 bg-emerald-50/40 text-xs font-bold text-slate-600">
                  নির্বাচিত তারিখ সীমার মধ্যে কোনো সংরক্ষিত সাপ্তাহিক পরীক্ষা পাওয়া যায়নি।
                </div>
              ) : (
                <div className="border-2 border-emerald-600 rounded-xl overflow-hidden bg-white">
                  <table className="w-full text-xs border-collapse">
                    <thead>
                      <tr className="bg-emerald-100 border-b-2 border-emerald-600 font-black text-emerald-950">
                        <th className="p-2.5 border-r border-emerald-300 w-24 text-center">পরীক্ষার তারিখ</th>
                        <th className="p-2.5 border-r border-emerald-300 w-36">বিষয় ও শ্রেণি</th>
                        <th className="p-2.5 border-r border-emerald-300">নির্ধারিত অধ্যায় ও ধরন</th>
                        <th className="p-2.5 w-32 text-center">অ্যাকশন</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-emerald-200">
                      {savedWeeklyExams.map((ex) => {
                        const clsLabel = CLASSES.find((c) => c.id === String(ex.classId))?.label || ex.classId;
                        const qUrl = `/create-question?classId=${encodeURIComponent(
                          String(ex.classId || '')
                        )}&subject=${encodeURIComponent(String(ex.subject || ''))}&chapter=${encodeURIComponent(
                          String(ex.topic || '')
                        )}`;
                        return (
                          <tr key={ex.id} className="bg-emerald-50/40">
                            <td className="p-2.5 border-r border-emerald-200 text-center font-black text-emerald-900 align-top">
                              {formatDdMmYyyyBn(String(ex.date || ''))}
                            </td>
                            <td className="p-2.5 border-r border-emerald-200 align-top">
                              <div className="font-black text-emerald-950">{ex.subject}</div>
                              <div className="text-[10px] font-bold text-slate-600">{clsLabel} শ্রেণি</div>
                            </td>
                            <td className="p-2.5 border-r border-emerald-200 space-y-1.5 align-top">
                              <div className="font-bold text-slate-900">{ex.topic}</div>
                              {Array.isArray(ex.lessonTypes) && ex.lessonTypes.length > 0 ? (
                                <div className="flex flex-wrap gap-1">
                                  {Array.from(new Set(ex.lessonTypes as string[])).map((lt, ltIdx) => (
                                    <span
                                      key={`${lt}-${ltIdx}`}
                                      className="inline-block px-1.5 py-0.5 rounded bg-emerald-100 border border-emerald-400 text-[10px] font-black text-emerald-900"
                                    >
                                      {lt}
                                    </span>
                                  ))}
                                </div>
                              ) : ex.coveredPortion ? (
                                <span className="inline-block px-1.5 py-0.5 rounded bg-emerald-100 border border-emerald-400 text-[10px] font-black text-emerald-900">
                                  {ex.coveredPortion}
                                </span>
                              ) : null}
                            </td>
                            <td className="p-2.5 text-center align-top">
                              <div className="flex items-center justify-center gap-1.5">
                                <Link href={qUrl} target="_blank">
                                  <Button
                                    type="button"
                                    size="sm"
                                    variant="outline"
                                    className="h-7 px-2 text-[10px] font-black border-emerald-500 text-emerald-800 hover:bg-emerald-100 gap-1"
                                  >
                                    <Sparkles className="w-3 h-3" /> প্রশ্ন
                                  </Button>
                                </Link>
                                <button
                                  type="button"
                                  title="এই পরীক্ষা মুছুন"
                                  onClick={async () => {
                                    if (!db || !ex.id) return;
                                    if (!window.confirm(`"${ex.subject} (${ex.date})" পরীক্ষাটি মুছে ফেলবেন?`)) return;
                                    await deleteDoc(doc(db, 'diary', ex.id));
                                    toast({ title: 'পরীক্ষা মুছে ফেলা হয়েছে ✓' });
                                  }}
                                  className="p-1.5 rounded border border-rose-300 text-rose-600 hover:bg-rose-50 bg-white"
                                >
                                  <Trash2 className="w-3.5 h-3.5" />
                                </button>
                              </div>
                            </td>
                          </tr>
                        );
                      })}
                    </tbody>
                  </table>
                </div>
              )}
            </div>
          ) : (
            <>
          {/* Step 1: Date & Class Filters */}
          <div className="p-4 rounded-xl border-2 border-indigo-200 bg-indigo-50/60 grid grid-cols-1 sm:grid-cols-4 gap-3">
            <div className="space-y-1">
              <label className="text-[11px] font-black text-indigo-900 block">শ্রেণি</label>
              <Select value={selectedClass} onValueChange={setSelectedClass}>
                <SelectTrigger className="h-9 bg-white border-2 border-black font-bold text-xs">
                  <SelectValue placeholder="সব শ্রেণি" />
                </SelectTrigger>
                <SelectContent className="font-kalpurush border-2 border-black">
                  <SelectItem value="all" className="font-bold text-xs">সব শ্রেণি</SelectItem>
                  {CLASSES.map((c) => (
                    <SelectItem key={c.id} value={c.id} className="font-bold text-xs">
                      {c.label} শ্রেণি
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>

            <div className="space-y-1">
              <label className="text-[11px] font-black text-indigo-900 block">শুরুর তারিখ (ঐচ্ছিক)</label>
              <Input
                type="date"
                value={startDate}
                onChange={(e) => setStartDate(e.target.value)}
                className="h-9 bg-white border-2 border-black font-bold text-xs"
              />
            </div>

            <div className="space-y-1">
              <label className="text-[11px] font-black text-indigo-900 block">কোন তারিখ পর্যন্ত?</label>
              <Input
                type="date"
                value={endDate}
                onChange={(e) => setEndDate(e.target.value)}
                className="h-9 bg-white border-2 border-black font-bold text-xs"
              />
            </div>

            <div className="space-y-1">
              <label className="text-[11px] font-black text-indigo-900 block">রেকর্ডের ধরন</label>
              <Select value={recordScope} onValueChange={(v: any) => setRecordScope(v)}>
                <SelectTrigger className="h-9 bg-white border-2 border-black font-bold text-xs">
                  <SelectValue />
                </SelectTrigger>
                <SelectContent className="font-kalpurush border-2 border-black">
                  <SelectItem value="class-record" className="font-bold text-xs">দৈনিক ক্লাস রেকর্ড</SelectItem>
                  <SelectItem value="lesson-plan" className="font-bold text-xs">পাঠপরিকল্পনা</SelectItem>
                  <SelectItem value="all" className="font-bold text-xs">ক্লাস ও পরিকল্পনা উভয়</SelectItem>
                </SelectContent>
              </Select>
            </div>
          </div>

          {/* Step 2: Summary Table */}
          <div className="space-y-2">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <h3 className="text-sm font-black text-slate-900 flex items-center gap-1.5">
                <BookOpen className="w-4 h-4 text-indigo-600" />
                নির্ধারিত তারিখ পর্যন্ত পড়ানো বিষয় ও অধ্যায়ের তালিকা
                <Badge className="bg-indigo-600 text-white font-black text-[11px]">
                  মোট {toBengaliNumber(subjectSummaries.length)}টি বিষয়
                </Badge>
              </h3>
              {subjectSummaries.length > 0 && (
                <div className="flex items-center gap-2 text-xs font-bold">
                  <button
                    type="button"
                    onClick={() => handleToggleAll(true)}
                    className="text-indigo-700 hover:underline flex items-center gap-1"
                  >
                    <CheckSquare className="w-3.5 h-3.5" /> সব সিলেক্ট
                  </button>
                  <span className="text-slate-300">|</span>
                  <button
                    type="button"
                    onClick={() => handleToggleAll(false)}
                    className="text-slate-600 hover:underline"
                  >
                    মুছুন
                  </button>
                </div>
              )}
            </div>

            {subjectSummaries.length === 0 ? (
              <div className="p-8 text-center rounded-xl border-2 border-dashed border-slate-300 bg-slate-50 text-xs font-bold text-slate-500">
                এই তারিখ সীমার মধ্যে কোনো ক্লাস বা অধ্যায়ের রেকর্ড পাওয়া যায়নি। তারিখ বা রেকর্ডের ধরন পরিবর্তন করে দেখুন।
              </div>
            ) : (
              <div className="border-2 border-black rounded-xl overflow-hidden">
                <table className="w-full text-xs border-collapse">
                  <thead>
                    <tr className="bg-slate-100 border-b-2 border-black font-black text-slate-800">
                      <th className="p-2.5 border-r border-slate-300 w-10 text-center">সিলেক্ট</th>
                      <th className="p-2.5 border-r border-slate-300 w-12 text-center">ক্রমিক</th>
                      <th className="p-2.5 border-r border-slate-300 w-44">বিষয় ও পরীক্ষার তারিখ</th>
                      <th className="p-2.5 border-r border-slate-300">অধ্যায়সমূহ (টিক দিন)</th>
                      <th className="p-2.5 w-28 text-center">প্রশ্ন তৈরি</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-200 bg-white">
                    {subjectSummaries.map((s, idx) => {
                      const key = `${s.classId}::${s.subject}`;
                      const isChecked = Boolean(selectedSubjects[key]);
                      const savedForSubject = savedExamBySubjectMap.get(key) || [];
                      const clsLabel = CLASSES.find((c) => c.id === s.classId)?.label || s.classId;
                      const activeChNames = selectedChaptersMap[key] ?? s.chapters.map((c) => c.name);
                      const chapterParam = encodeURIComponent(activeChNames.join(', '));
                      const qUrl = `/create-question?classId=${encodeURIComponent(
                        s.classId
                      )}&subject=${encodeURIComponent(s.subject)}&chapter=${chapterParam}`;

                      return (
                        <tr key={key} className={isChecked ? 'bg-indigo-50/30' : ''}>
                          <td className="p-2.5 border-r border-slate-200 text-center align-top">
                            <Checkbox
                              checked={isChecked}
                              onCheckedChange={(v) =>
                                setSelectedSubjects((prev) => ({ ...prev, [key]: Boolean(v) }))
                              }
                            />
                          </td>
                          <td className="p-2.5 border-r border-slate-200 text-center font-black align-top">
                            {toBengaliNumber(idx + 1)}
                          </td>
                          <td className="p-2.5 border-r border-slate-200 align-top space-y-1">
                            <div className="font-black text-indigo-900">{s.subject}</div>
                            {savedForSubject.length > 0 && (
                              <div className="flex flex-wrap gap-1 pt-0.5">
                                {savedForSubject.map((se, si) => (
                                  <span
                                    key={se.id || si}
                                    className={`inline-block px-1.5 py-0.5 rounded border text-[9.5px] font-black ${
                                      isExamInSelectedRange(se)
                                        ? 'bg-emerald-600 border-emerald-800 text-white'
                                        : 'bg-emerald-100 border-emerald-500 text-emerald-900'
                                    }`}
                                  >
                                    {isExamInSelectedRange(se) ? '✓ ' : ''}পরীক্ষা: {formatDdMmYyyyBn(String(se.date || ''))}
                                  </span>
                                ))}
                              </div>
                            )}
                          </td>
                          <td className="p-2.5 border-r border-slate-200 align-top space-y-1.5">
                            {s.chapters.length === 0 ? (
                              <span className="text-slate-400 italic">অধ্যায় উল্লেখ নেই</span>
                            ) : (
                              s.chapters.map((c) => {
                                const isChChecked = activeChNames.includes(c.name);
                                return (
                                  <label
                                    key={c.name}
                                    className="flex items-start gap-2 cursor-pointer select-none py-0.5"
                                  >
                                    <Checkbox
                                      checked={isChChecked}
                                      onCheckedChange={(checked) => {
                                        const current = selectedChaptersMap[key] ?? s.chapters.map((x) => x.name);
                                        const next = checked
                                          ? Array.from(new Set([...current, c.name]))
                                          : current.filter((x) => x !== c.name);
                                        setSelectedChaptersMap((prev) => ({ ...prev, [key]: next }));
                                      }}
                                      className="mt-0.5"
                                    />
                                    <span className="font-bold text-slate-900 leading-snug">{c.name}</span>
                                  </label>
                                );
                              })
                            )}
                          </td>
                          <td className="p-2.5 text-center align-top">
                            <Link href={qUrl} target="_blank">
                              <Button
                                type="button"
                                size="sm"
                                variant="outline"
                                className="h-7 text-[10px] font-black border-purple-400 text-purple-800 hover:bg-purple-50 gap-1"
                              >
                                <Sparkles className="w-3 h-3" /> প্রশ্ন তৈরি
                              </Button>
                            </Link>
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
            )}
          </div>

          {/* Step 3: Weekly Exam Setup */}
          <div className="p-4 rounded-xl border-2 border-purple-200 bg-purple-50/50 space-y-3">
            <div className="space-y-2">
              <h4 className="text-xs font-black text-purple-900 uppercase">
                🎯 সাপ্তাহিক পরীক্ষা নির্ধারণ (নির্বাচিত {toBengaliNumber(checkedSummaries.length)}টি বিষয়)
              </h4>
              {checkedSummaries.length === 0 ? (
                <div className="text-[11px] font-bold text-rose-600 bg-rose-50 border border-rose-200 rounded-lg px-2.5 py-1.5">
                  উপরের তালিকা থেকে কমপক্ষে একটি বিষয় সিলেক্ট করুন।
                </div>
              ) : (
                <div className="flex flex-wrap gap-1.5">
                  {checkedSummaries.map((cs, i) => {
                    const key = `${cs.classId}::${cs.subject}`;
                    const clsLabel = CLASSES.find((c) => c.id === cs.classId)?.label || cs.classId;
                    return (
                      <span
                        key={key}
                        className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full bg-white border border-purple-400 text-[11px] font-black text-purple-950 shadow-2xs"
                      >
                        <span>{toBengaliNumber(i + 1)}. {cs.subject}</span>
                        <span className="text-[10px] font-bold text-slate-500">({clsLabel})</span>
                        <button
                          type="button"
                          onClick={() =>
                            setSelectedSubjects((prev) => ({ ...prev, [key]: false }))
                          }
                          className="text-rose-600 hover:text-rose-800 ml-0.5"
                          title="বাদ দিন"
                        >
                          <X className="w-3 h-3" />
                        </button>
                      </span>
                    );
                  })}
                </div>
              )}
            </div>
            <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
              <div className="space-y-1">
                <label className="text-[11px] font-black text-slate-700 block">পরীক্ষার তারিখ</label>
                <Input
                  type="date"
                  value={examDate}
                  onChange={(e) => setExamDate(e.target.value)}
                  className="h-9 bg-white border-2 border-black font-bold text-xs"
                />
              </div>
              <div className="space-y-1">
                <label className="text-[11px] font-black text-slate-700 block">পরীক্ষার নাম / শিরোনাম</label>
                <Input
                  value={examTitle}
                  onChange={(e) => setExamTitle(e.target.value)}
                  placeholder="যেমন: সাপ্তাহিক পরীক্ষা - ১"
                  className="h-9 bg-white border-2 border-black font-bold text-xs"
                />
              </div>
              <div className="space-y-1">
                <label className="text-[11px] font-black text-slate-700 block">পরীক্ষা ও প্রশ্নের ধরন (একাধিক)</label>
                <div className="relative">
                  <Button
                    type="button"
                    variant="outline"
                    onClick={() => setFormatDropdownOpen((v) => !v)}
                    className="w-full justify-between h-9 bg-white border-2 border-black font-bold text-xs px-2.5"
                  >
                    <span className="truncate text-left">
                      {examFormats.length === 0
                        ? '-- ধরন সিলেক্ট করুন --'
                        : examFormats.length === 1
                          ? examFormats[0]
                          : `${toBengaliNumber(examFormats.length)}টি ধরন নির্বাচিত`}
                    </span>
                    <ChevronDown className={`w-3.5 h-3.5 shrink-0 opacity-60 ml-1 transition-transform ${formatDropdownOpen ? 'rotate-180' : ''}`} />
                  </Button>
                  {formatDropdownOpen && (
                    <div className="absolute bottom-full mb-1.5 right-0 w-64 p-2 rounded-xl border-2 border-black bg-white shadow-2xl font-kalpurush z-50">
                      <div className="flex items-center justify-between pb-1.5 mb-1.5 border-b border-slate-200 text-[11px] font-black text-purple-900">
                        <span>ধরন সিলেক্ট ({toBengaliNumber(examFormats.length)})</span>
                        <div className="flex items-center gap-2">
                          {examFormats.length > 0 && (
                            <button
                              type="button"
                              onClick={() => setExamFormats([])}
                              className="text-rose-600 hover:underline text-[10px]"
                            >
                              মুছুন
                            </button>
                          )}
                          <button
                            type="button"
                            onClick={() => setFormatDropdownOpen(false)}
                            className="text-indigo-700 hover:underline text-[10px]"
                          >
                            বন্ধ
                          </button>
                        </div>
                      </div>
                      <div className="space-y-1 max-h-56 overflow-y-auto">
                        {EXAM_FORMAT_OPTIONS.map((opt) => {
                          const checked = examFormats.includes(opt);
                          return (
                            <button
                              key={opt}
                              type="button"
                              onClick={() => {
                                setExamFormats((prev) =>
                                  prev.includes(opt) ? prev.filter((x) => x !== opt) : [...prev, opt]
                                );
                              }}
                              className={`w-full flex items-center gap-2 p-1.5 rounded-md cursor-pointer text-xs font-bold text-left select-none ${
                                checked ? 'bg-purple-50 text-purple-950' : 'hover:bg-slate-50 text-slate-800'
                              }`}
                            >
                              <span
                                className={`w-4 h-4 rounded border flex items-center justify-center text-[10px] font-black shrink-0 ${
                                  checked
                                    ? 'bg-purple-700 border-purple-700 text-white'
                                    : 'bg-white border-slate-400 text-transparent'
                                }`}
                              >
                                ✓
                              </span>
                              <span>{opt}</span>
                            </button>
                          );
                        })}
                      </div>
                    </div>
                  )}
                </div>
                {examFormats.length > 0 && (
                  <div className="flex flex-wrap gap-1 pt-1">
                    {examFormats.map((fmt) => (
                      <Badge
                        key={fmt}
                        className="bg-purple-700 hover:bg-purple-800 text-white font-bold text-[10px] px-1.5 py-0.5 gap-1"
                      >
                        <span>{fmt}</span>
                        <button
                          type="button"
                          onClick={() => setExamFormats((prev) => prev.filter((x) => x !== fmt))}
                          className="hover:text-amber-200"
                        >
                          <X className="w-2.5 h-2.5" />
                        </button>
                      </Badge>
                    ))}
                  </div>
                )}
              </div>
            </div>
          </div>
            </>
          )}
        </div>

        <div className="px-5 py-3 bg-slate-100 border-t-2 border-black flex flex-wrap items-center justify-between gap-2 shrink-0">
          <Button
            type="button"
            variant="outline"
            onClick={handlePrintSyllabus}
            disabled={activeTab === 'exams' ? savedWeeklyExams.length === 0 : checkedSummaries.length === 0}
            className="border-2 border-black font-black text-xs gap-1.5 bg-white"
          >
            <Printer className="w-4 h-4" /> সিলেবাস প্রিন্ট করুন
          </Button>
          <div className="flex items-center gap-2">
            <Button
              type="button"
              variant="outline"
              onClick={() => onOpenChange(false)}
              className="font-bold text-xs"
            >
              বন্ধ করুন
            </Button>
            {activeTab === 'taught' && (
            <Button
              type="button"
              onClick={handleSaveWeeklyExam}
              disabled={savingExam || checkedSummaries.length === 0}
              className="bg-purple-700 hover:bg-purple-800 text-white font-black text-xs gap-1.5"
            >
              {savingExam ? <Loader2 className="w-4 h-4 animate-spin" /> : <Save className="w-4 h-4" />}
              সাপ্তাহিক পরীক্ষা সেভ করুন
            </Button>
            )}
          </div>
        </div>
      </DialogContent>
    </Dialog>
  );
}