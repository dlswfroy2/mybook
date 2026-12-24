'use client';

import React, { useMemo, useState, useEffect } from 'react';
import Link from 'next/link';
import { addDoc, collection, Firestore, serverTimestamp } from 'firebase/firestore';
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
  X,
} from 'lucide-react';

interface DiaryWeeklyExamDialogProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  diaryEntries: any[];
  db: Firestore | null | undefined;
  userId?: string | null;
  defaultClassId?: string;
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
}: DiaryWeeklyExamDialogProps) {
  const todayStr = format(new Date(), 'yyyy-MM-dd');
  const [selectedClass, setSelectedClass] = useState<string>(defaultClassId || 'all');
  const [startDate, setStartDate] = useState<string>('');
  const [endDate, setEndDate] = useState<string>(todayStr);
  const [recordScope, setRecordScope] = useState<'all' | 'class-record' | 'lesson-plan'>('class-record');

  const [examDate, setExamDate] = useState<string>(todayStr);
  const [examTitle, setExamTitle] = useState<string>('সাপ্তাহিক পরীক্ষা');
  const [examFormats, setExamFormats] = useState<string[]>(['সাপ্তাহিক পরীক্ষা', 'মিশ্র (MCQ + সৃজনশীল)']);
  const [formatDropdownOpen, setFormatDropdownOpen] = useState(false);
  const EXAM_FORMAT_OPTIONS = ['সাপ্তাহিক পরীক্ষা', 'ক্লাস পরীক্ষা', 'মিশ্র (MCQ + সৃজনশীল)', 'MCQ', 'সৃজনশীল (CQ)', 'সংক্ষিপ্ত প্রশ্ন'];
  const [selectedSubjects, setSelectedSubjects] = useState<Record<string, boolean>>({});
  const [savingExam, setSavingExam] = useState(false);

  useEffect(() => {
    if (open && defaultClassId) {
      setSelectedClass(defaultClassId);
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

    for (const entry of diaryEntries || []) {
      const entryDate = String(entry.date || '').trim();
      if (!entryDate) continue;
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

  // Auto-select all found subjects when summary changes
  useEffect(() => {
    const next: Record<string, boolean> = {};
    subjectSummaries.forEach((s) => {
      next[`${s.classId}::${s.subject}`] = true;
    });
    setSelectedSubjects(next);
  }, [subjectSummaries]);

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

      await Promise.all(
        checkedSummaries.map((s) => {
          const chaptersStr = s.chapters.map((c) => c.name).join(', ') || 'পঠিত অধ্যায়সমূহ';
          const detailsLines = s.chapters.map(
            (c) =>
              `• ${c.name} (${toBengaliNumber(c.count)}টি ক্লাস)${
                c.portions.length > 0 ? ` — অংশ: ${c.portions.join(', ')}` : ''
              }`
          );
          return addDoc(collection(db, 'diary'), {
            date: examDate,
            classId: s.classId,
            subject: s.subject,
            entryType: 'exam-suggestion',
            topic: chaptersStr,
            lessonTypes: Array.from(new Set(['সাপ্তাহিক পরীক্ষা', ...finalFormats])),
            chapterStatus: 'planned',
            coveredPortion: `${examTitle} (${formatLabel})`,
            notes: `${examTitle} — মোট ক্লাস: ${toBengaliNumber(s.totalClasses)}টি (${
              startDate ? `${startDate} থেকে ` : ''
            }${endDate} পর্যন্ত)\n${detailsLines.join('\n')}`,
            userId,
            createdAt: serverTimestamp(),
            updatedAt: serverTimestamp(),
          });
        })
      );

      toast({
        title: 'সাপ্তাহিক পরীক্ষা সংরক্ষিত হয়েছে ✓',
        description: `${toBengaliNumber(checkedSummaries.length)}টি বিষয়ের পরীক্ষার সিলেবাস ও তারিখ (${examDate}) ডায়েরিতে সেভ হয়েছে।`,
      });
      onOpenChange(false);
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
        const chHtml = s.chapters.length
          ? s.chapters
              .map(
                (c) =>
                  `<div>• <strong>${c.name}</strong> (${toBengaliNumber(c.count)}টি ক্লাস)${
                    c.portions.length > 0 ? ` — <em>${c.portions.join(', ')}</em>` : ''
                  }</div>`
              )
              .join('')
          : '<div>নির্ধারিত অধ্যায় উল্লেখ নেই</div>';
        return `
          <tr>
            <td style="text-align:center;font-weight:bold;">${toBengaliNumber(idx + 1)}</td>
            <td>${clsName} শ্রেণি</td>
            <td style="font-weight:bold;">${s.subject}</td>
            <td style="text-align:center;font-weight:bold;">${toBengaliNumber(s.totalClasses)}টি</td>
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
    body { font-family: 'Kalpurush', 'SolaimanLipi', sans-serif; padding: 24px; color: #111; }
    h1 { text-align: center; margin: 0 0 6px; font-size: 22px; }
    .meta { text-align: center; font-size: 13px; margin-bottom: 16px; color: #333; font-weight: bold; }
    table { width: 100%; border-collapse: collapse; font-size: 13px; }
    th, td { border: 1.5px solid #000; padding: 8px 10px; text-align: left; vertical-align: top; }
    th { background: #f1f5f9; font-weight: bold; }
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
        <th style="width:90px;">শ্রেণি</th>
        <th style="width:150px;">বিষয়</th>
        <th style="width:85px;text-align:center;">মোট ক্লাস</th>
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

        <div className="flex-1 min-h-0 overflow-y-auto p-5 space-y-5">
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
                      <th className="p-2.5 border-r border-slate-300 w-36">বিষয় ও শ্রেণি</th>
                      <th className="p-2.5 border-r border-slate-300 w-24 text-center">মোট ক্লাস</th>
                      <th className="p-2.5 border-r border-slate-300">পড়ানো অধ্যায় ও অংশসমূহ</th>
                      <th className="p-2.5 w-28 text-center">প্রশ্ন তৈরি</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-200 bg-white">
                    {subjectSummaries.map((s, idx) => {
                      const key = `${s.classId}::${s.subject}`;
                      const isChecked = Boolean(selectedSubjects[key]);
                      const clsLabel = CLASSES.find((c) => c.id === s.classId)?.label || s.classId;
                      const chapterParam = encodeURIComponent(s.chapters.map((c) => c.name).join(', '));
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
                          <td className="p-2.5 border-r border-slate-200 align-top">
                            <div className="font-black text-indigo-900">{s.subject}</div>
                            <div className="text-[10px] font-bold text-slate-500">{clsLabel} শ্রেণি</div>
                          </td>
                          <td className="p-2.5 border-r border-slate-200 text-center align-top">
                            <Badge className="bg-emerald-100 text-emerald-900 border border-emerald-400 font-black">
                              {toBengaliNumber(s.totalClasses)}টি
                            </Badge>
                          </td>
                          <td className="p-2.5 border-r border-slate-200 align-top space-y-1">
                            {s.chapters.length === 0 ? (
                              <span className="text-slate-400 italic">অধ্যায় উল্লেখ নেই</span>
                            ) : (
                              s.chapters.map((c) => (
                                <div key={c.name} className="flex flex-wrap items-center gap-1.5">
                                  <span className="font-bold text-slate-900">• {c.name}</span>
                                  <Badge variant="outline" className="text-[10px] font-black py-0 px-1.5">
                                    {toBengaliNumber(c.count)} বার
                                  </Badge>
                                  <Badge
                                    variant="outline"
                                    className={`text-[9px] font-bold py-0 px-1.5 ${
                                      c.status === 'completed'
                                        ? 'bg-emerald-50 text-emerald-800 border-emerald-300'
                                        : 'bg-amber-50 text-amber-800 border-amber-300'
                                    }`}
                                  >
                                    {c.status === 'completed' ? 'সমাপ্ত' : 'চলমান'}
                                  </Badge>
                                  {c.portions.length > 0 && (
                                    <span className="text-[10px] text-slate-500">
                                      ({c.portions.join(', ')})
                                    </span>
                                  )}
                                </div>
                              ))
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
            <h4 className="text-xs font-black text-purple-900 uppercase">
              🎯 সাপ্তাহিক পরীক্ষা নির্ধারণ (নির্বাচিত {toBengaliNumber(checkedSummaries.length)}টি বিষয়)
            </h4>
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
        </div>

        <div className="px-5 py-3 bg-slate-100 border-t-2 border-black flex flex-wrap items-center justify-between gap-2 shrink-0">
          <Button
            type="button"
            variant="outline"
            onClick={handlePrintSyllabus}
            disabled={checkedSummaries.length === 0}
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
            <Button
              type="button"
              onClick={handleSaveWeeklyExam}
              disabled={savingExam || checkedSummaries.length === 0}
              className="bg-purple-700 hover:bg-purple-800 text-white font-black text-xs gap-1.5"
            >
              {savingExam ? <Loader2 className="w-4 h-4 animate-spin" /> : <Save className="w-4 h-4" />}
              সাপ্তাহিক পরীক্ষা সেভ করুন
            </Button>
          </div>
        </div>
      </DialogContent>
    </Dialog>
  );
}