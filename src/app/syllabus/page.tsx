'use client';

import React, { useEffect, useMemo, useState } from 'react';
import Link from 'next/link';
import { useFirestore, useUser } from '@/firebase';
import { useAcademicYear } from '@/context/AcademicYearContext';
import { useSchoolInfo } from '@/context/SchoolInfoContext';
import { CLASSES, getChaptersForSubject, getSubjectsForClass } from '@/lib/constants';
import { fetchClassSubjectReferences } from '@/lib/book-reference';
import {
  getSyllabus,
  listSyllabiForClass,
  saveSyllabus,
  type Syllabus,
  type SyllabusMarksItem,
  type SyllabusMonthlyItem,
  type SyllabusTermSection,
  type SyllabusGazette,
  saveCentralGazette,
  listCentralGazettes,
  toggleCentralGazette,
  deleteCentralGazette,
} from '@/lib/syllabus-data';
import { generateNctbSyllabus } from '@/ai/flows/generate-syllabus-flow';
import { toBengaliNumber } from '@/lib/utils';
import { toast } from '@/hooks/use-toast';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { Input } from '@/components/ui/input';
import { Textarea } from '@/components/ui/textarea';
import { Badge } from '@/components/ui/badge';
import { Checkbox } from '@/components/ui/checkbox';
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@/components/ui/select';
import {
  ArrowLeft,
  BookOpen,
  CheckSquare,
  FileText,
  Loader2,
  Plus,
  Printer,
  Save,
  Sparkles,
  Trash2,
  Upload,
  Image as ImageIcon,
  X,
  Layers,
  Calendar,
} from 'lucide-react';

const EXAM_OPTIONS_BY_CLASS: Record<string, string[]> = {
  '6': ['সম্পূর্ণ বছরের সমন্বিত সিলেবাস (সকল পরীক্ষা)', '১ম সাময়িক পরীক্ষা', 'অর্ধ-বার্ষিক পরীক্ষা', '২য় সাময়িক পরীক্ষা', 'বার্ষিক পরীক্ষা'],
  '7': ['সম্পূর্ণ বছরের সমন্বিত সিলেবাস (সকল পরীক্ষা)', '১ম সাময়িক পরীক্ষা', 'অর্ধ-বার্ষিক পরীক্ষা', '২য় সাময়িক পরীক্ষা', 'বার্ষিক পরীক্ষা'],
  '8': ['সম্পূর্ণ বছরের সমন্বিত সিলেবাস (সকল পরীক্ষা)', '১ম সাময়িক পরীক্ষা', 'অর্ধ-বার্ষিক পরীক্ষা', '২য় সাময়িক পরীক্ষা', 'বার্ষিক পরীক্ষা'],
  '9': ['সম্পূর্ণ বছরের সমন্বিত সিলেবাস (সকল পরীক্ষা)', '১ম সাময়িক পরীক্ষা', 'অর্ধ-বার্ষিক পরীক্ষা', '২য় সাময়িক পরীক্ষা', 'বার্ষিক পরীক্ষা'],
  '10': [
    'সম্পূর্ণ বছরের সমন্বিত সিলেবাস (সকল পরীক্ষা)',
    'প্রাক-নির্বাচনী পরীক্ষা (Pre-Test)',
    'নির্বাচনী পরীক্ষা (Test Exam)',
    'পূর্ণাঙ্গ এসএসসি বোর্ড সিলেবাস',
    'অর্ধ-বার্ষিক পরীক্ষা',
  ],
};

export default function SyllabusPage() {
  const db = useFirestore();
  const { user, loading: userLoading } = useUser();
  const { selectedYear, availableYears } = useAcademicYear();
  const { schoolInfo } = useSchoolInfo();

  const [sessionYear, setSessionYear] = useState<string>(selectedYear || '2026');
  const [classId, setClassId] = useState<string>('10');
  const [examName, setExamName] = useState<string>('নির্বাচনী পরীক্ষা (Test Exam)');
  const [subject, setSubject] = useState<string>('বাংলা প্রথম');
  const [customInstruction, setCustomInstruction] = useState<string>('');
  const getDefaultTimePeriod = (ex: string) => {
    if (/১ম সাময়িক/.test(ex)) return 'জানুয়ারি – মার্চ (১ম প্রান্তিক)';
    if (/অর্ধ-বার্ষিক/.test(ex)) return 'জানুয়ারি – জুন (প্রথমার্ধ)';
    if (/২য় সাময়িক/.test(ex)) return 'জুলাই – সেপ্টেম্বর';
    if (/প্রাক-নির্বাচনী|Pre-Test/i.test(ex)) return 'জানুয়ারি – আগস্ট';
    if (/নির্বাচনী|Test Exam/i.test(ex)) return 'জানুয়ারি – নভেম্বর';
    return 'জানুয়ারি – ডিসেম্বর (সম্পূর্ণ শিক্ষাবর্ষ)';
  };
  const [timePeriod, setTimePeriod] = useState<string>('জানুয়ারি – ডিসেম্বর (সম্পূর্ণ শিক্ষাবর্ষ)');

  const [selectedChapters, setSelectedChapters] = useState<string[]>([]);
  const [chapterTopics, setChapterTopics] = useState<Record<string, string[]>>({});
  const [chapterComments, setChapterComments] = useState<Record<string, string>>({});
  const [marksDistribution, setMarksDistribution] = useState<SyllabusMarksItem[]>([]);
  const [totalMarks, setTotalMarks] = useState<number>(100);
  const [questionStructureNote, setQuestionStructureNote] = useState<string>('');
  const [monthlyPlan, setMonthlyPlan] = useState<SyllabusMonthlyItem[]>([]);
  const [termBreakdown, setTermBreakdown] = useState<SyllabusTermSection[]>([
    { termName: '১ম সাময়িক পরীক্ষা', examStartDate: '', chapters: [], topics: '', marksNote: '' },
    { termName: '২য় সাময়িক / অর্ধ-বার্ষিক পরীক্ষা', examStartDate: '', chapters: [], topics: '', marksNote: '' },
    { termName: 'বার্ষিক / নির্বাচনী পরীক্ষা', examStartDate: '', chapters: [], topics: '', marksNote: '' },
  ]);
  const [aiSummary, setAiSummary] = useState<string>('');

  const [savedList, setSavedList] = useState<Syllabus[]>([]);
  const [loadingSaved, setLoadingSaved] = useState(false);
  const [generating, setGenerating] = useState(false);
  const [saving, setSaving] = useState(false);
  const [batchProgress, setBatchProgress] = useState<string>('');
  const [gazetteFileName, setGazetteFileName] = useState<string>('');
  const [gazetteDataUri, setGazetteDataUri] = useState<string>('');
  const [gazetteTitle, setGazetteTitle] = useState<string>('');
  const [gazetteLinkInput, setGazetteLinkInput] = useState<string>('');
  const [gazetteScopeYear, setGazetteScopeYear] = useState<string>('all');
  const [gazetteScopeClass, setGazetteScopeClass] = useState<string>('all');
  const [savingGazette, setSavingGazette] = useState<boolean>(false);
  const [centralGazettes, setCentralGazettes] = useState<SyllabusGazette[]>([]);
  const [customInstName, setCustomInstName] = useState<string>('');
  const [customInstAddress, setCustomInstAddress] = useState<string>('');
  const [customLogoUrl, setCustomLogoUrl] = useState<string>('');

  useEffect(() => {
    if (selectedYear) setSessionYear(selectedYear);
  }, [selectedYear]);

  useEffect(() => {
    if (!userLoading && !user) {
      window.location.href = '/auth';
    }
  }, [user, userLoading]);

  const examOptions = useMemo(
    () => EXAM_OPTIONS_BY_CLASS[classId] || EXAM_OPTIONS_BY_CLASS['9'],
    [classId]
  );

  const subjectsList = useMemo(() => getSubjectsForClass(classId), [classId]);
  const availableChapters = useMemo(
    () => (classId && subject ? getChaptersForSubject(classId, subject) : []),
    [classId, subject]
  );

  useEffect(() => {
    setTimePeriod(getDefaultTimePeriod(examName));
  }, [examName]);

  useEffect(() => {
    if (!examOptions.includes(examName)) {
      setExamName(examOptions[0]);
    }
  }, [examOptions, examName]);

  useEffect(() => {
    if (subjectsList.length > 0 && !subjectsList.includes(subject)) {
      setSubject(subjectsList[0]);
    }
  }, [subjectsList, subject]);

  const loadCurrentSyllabus = async () => {
    if (!db || !sessionYear || !classId || !examName || !subject) return;
    setLoadingSaved(true);
    try {
      const [existing, allForClass] = await Promise.all([
        getSyllabus(db, sessionYear, examName, classId, subject),
        listSyllabiForClass(db, sessionYear, classId, examName),
      ]);
      setSavedList(allForClass);
      if (existing) {
        setSelectedChapters(existing.chapters || []);
        setChapterTopics(existing.chapterTopics || {});
        setChapterComments(existing.chapterComments || {});
        setMarksDistribution(existing.marksDistribution || []);
        setTotalMarks(existing.totalMarks || 100);
        setQuestionStructureNote(existing.questionStructureNote || '');
        setMonthlyPlan(existing.monthlyPlan || []);
        setTermBreakdown(Array.isArray(existing.termBreakdown) && existing.termBreakdown.length > 0 ? existing.termBreakdown : [
          { termName: '১ম সাময়িক পরীক্ষা', examStartDate: '', chapters: [], topics: '', marksNote: '' },
          { termName: '২য় সাময়িক / অর্ধ-বার্ষিক পরীক্ষা', examStartDate: '', chapters: [], topics: '', marksNote: '' },
          { termName: 'বার্ষিক / নির্বাচনী পরীক্ষা', examStartDate: '', chapters: [], topics: '', marksNote: '' },
        ]);
        setAiSummary(existing.aiSummary || '');
      } else {
        setSelectedChapters([]);
        setChapterTopics({});
        setChapterComments({});
        setMarksDistribution([]);
        setTotalMarks(100);
        setQuestionStructureNote('');
        setMonthlyPlan([]);
        const isFullYear = /সম্পূর্ণ বছরের|পূর্ণাঙ্গ এসএসসি/.test(examName);
        setTermBreakdown(
          isFullYear
            ? [
                { termName: '১ম সাময়িক পরীক্ষা', examStartDate: '', chapters: [], topics: '', marksNote: '' },
                { termName: '২য় সাময়িক / অর্ধ-বার্ষিক পরীক্ষা', examStartDate: '', chapters: [], topics: '', marksNote: '' },
                { termName: 'বার্ষিক / নির্বাচনী পরীক্ষা', examStartDate: '', chapters: [], topics: '', marksNote: '' },
              ]
            : [{ termName: examName, examStartDate: '', chapters: [], topics: '', marksNote: '' }]
        );
        setAiSummary('');
      }
    } finally {
      setLoadingSaved(false);
    }
  };

  const reloadCentralGazettes = async () => {
    if (!db) return;
    const list = await listCentralGazettes(db, sessionYear, classId);
    setCentralGazettes(list);
  };

  useEffect(() => {
    reloadCentralGazettes();
  }, [db, sessionYear, classId]);

  useEffect(() => {
    loadCurrentSyllabus();
  }, [db, sessionYear, classId, examName, subject]);

  const handleGenerateAiSyllabus = async () => {
    if (!classId || !subject || !examName) {
      toast({ variant: 'destructive', title: 'শ্রেণি, পরীক্ষা ও বিষয় নির্বাচন করুন' });
      return;
    }

    setGenerating(true);
    try {
      const clsLabel =
        classId === '10'
          ? 'দশম / এসএসসি'
          : `${CLASSES.find((c) => c.id === classId)?.label || classId} শ্রেণি`;

      const refs = await fetchClassSubjectReferences(db, classId, subject);
      const activeCentral = centralGazettes.filter((g) => g.active && g.pdfUrl);
      const mergedUrls = [
        ...activeCentral.map((g) => g.pdfUrl),
        ...(gazetteDataUri ? [gazetteDataUri] : []),
        ...(refs.referencePdfUrls || []),
      ];
      const mergedTitles = [
        ...activeCentral.map((g) => `কেন্দ্রীয় প্রজ্ঞাপন: ${g.title || g.fileName}`),
        ...(gazetteFileName ? [`সরকারি গেজেট / সার্কুলার: ${gazetteFileName}`] : []),
        ...(refs.referenceTitles || []),
      ];
      const res = await generateNctbSyllabus({
        academicYear: sessionYear,
        classId,
        classLabel: clsLabel,
        subject,
        examName,
        availableChapters,
        selectedChapters: selectedChapters.length > 0 ? selectedChapters : undefined,
        timePeriod,
        referencePdfUrls: mergedUrls,
        referenceTitles: mergedTitles,
        customInstruction,
      });

      setSelectedChapters(res.chapters);
      setChapterTopics(res.chapterTopics);
      setChapterComments(res.chapterComments);
      setMarksDistribution(res.marksDistribution);
      setTotalMarks(res.totalMarks);
      setQuestionStructureNote(res.questionStructureNote);
      setMonthlyPlan(res.monthlyPlan);
      if (Array.isArray(res.termBreakdown) && res.termBreakdown.length > 0) setTermBreakdown(res.termBreakdown);
      setAiSummary(res.aiSummary);

      toast({
        title: 'NCTB সিলেবাস তৈরি সম্পন্ন! ✨',
        description: `${toBengaliNumber(res.chapters.length)}টি অধ্যায় ও প্রশ্নকাঠামো যুক্ত হয়েছে।`,
      });
    } catch (err: any) {
      console.error(err);
      toast({
        variant: 'destructive',
        title: 'AI সিলেবাস তৈরি ব্যর্থ হয়েছে',
        description: err?.message || 'আবার চেষ্টা করুন',
      });
    } finally {
      setGenerating(false);
    }
  };

  const handleGazetteUpload = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    if (file.size > 6 * 1024 * 1024) {
      toast({ variant: 'destructive', title: 'ফাইল বড়', description: 'অনুগ্রহ করে ৬ মেগাবাইটের কম আকারের PDF বা ছবি দিন।' });
      return;
    }
    const reader = new FileReader();
    reader.onload = () => {
      const result = String(reader.result || '');
      setGazetteDataUri(result);
      setGazetteFileName(file.name);
      toast({ title: 'গেজেট / সার্কুলার সংযুক্ত হয়েছে ✓', description: file.name });
    };
    reader.readAsDataURL(file);
    e.target.value = '';
  };

  const handleSaveCentralGazette = async () => {
    if (!db) return;
    const urlToSave = (gazetteLinkInput.trim() || gazetteDataUri).trim();
    if (!urlToSave) {
      toast({ variant: 'destructive', title: 'প্রজ্ঞাপন ফাইল বা লিংক দিন' });
      return;
    }
    if (urlToSave.startsWith('data:') && urlToSave.length > 900_000) {
      toast({
        variant: 'destructive',
        title: 'ফাইলটি বড় (কেন্দ্রীয় সেভের জন্য)',
        description: 'অনুগ্রহ করে ৭০০ KB-এর কম আকারের PDF দিন অথবা Google Drive/সরাসরি PDF লিংক পেস্ট করুন।',
      });
      return;
    }
    setSavingGazette(true);
    try {
      const title = (gazetteTitle.trim() || gazetteFileName || 'জাতীয় পাঠ্যক্রম প্রজ্ঞাপন').trim();
      await saveCentralGazette(db, {
        academicYear: gazetteScopeYear === 'current' ? sessionYear : 'all',
        classId: gazetteScopeClass === 'current' ? classId : gazetteScopeClass,
        title,
        fileName: gazetteFileName || title,
        pdfUrl: urlToSave,
        active: true,
        uploadedBy: user?.email || user?.uid || '',
      });
      setGazetteTitle('');
      setGazetteLinkInput('');
      setGazetteFileName('');
      setGazetteDataUri('');
      await reloadCentralGazettes();
      toast({ title: 'প্রজ্ঞাপন কেন্দ্রীয়ভাবে সেভ হয়েছে ✓', description: 'এখন থেকে সব সিলেবাস তৈরিতে এটি স্বয়ংক্রিয়ভাবে ব্যবহৃত হবে।' });
    } catch (err: any) {
      toast({ variant: 'destructive', title: 'সেভ করা যায়নি', description: err?.message });
    } finally {
      setSavingGazette(false);
    }
  };

  const handleLogoUpload = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    const reader = new FileReader();
    reader.onload = () => {
      setCustomLogoUrl(String(reader.result || ''));
      toast({ title: 'প্রিন্ট লোগো আপডেট হয়েছে ✓' });
    };
    reader.readAsDataURL(file);
    e.target.value = '';
  };

  const handleBatchGenerateAllSubjects = async () => {
    if (!db || !classId || !examName || subjectsList.length === 0) return;
    setGenerating(true);
    const clsLabel =
      classId === '10'
        ? 'দশম / এসএসসি'
        : `${CLASSES.find((c) => c.id === classId)?.label || classId} শ্রেণি`;
    let successCount = 0;
    try {
      for (let i = 0; i < subjectsList.length; i++) {
        const sub = subjectsList[i];
        setBatchProgress(`${toBengaliNumber(i + 1)}/${toBengaliNumber(subjectsList.length)}: ${sub}...`);
        try {
          const chaps = getChaptersForSubject(classId, sub);
          const refs = await fetchClassSubjectReferences(db, classId, sub);
          const activeCentral = centralGazettes.filter((g) => g.active && g.pdfUrl);
          const mergedUrls = [...activeCentral.map((g) => g.pdfUrl), ...(gazetteDataUri ? [gazetteDataUri] : []), ...(refs.referencePdfUrls || [])];
          const mergedTitles = [...activeCentral.map((g) => `কেন্দ্রীয় প্রজ্ঞাপন: ${g.title || g.fileName}`), ...(gazetteFileName ? [`গেজেট/সার্কুলার: ${gazetteFileName}`] : []), ...(refs.referenceTitles || [])];
          const res = await generateNctbSyllabus({
            academicYear: sessionYear,
            classId,
            classLabel: clsLabel,
            subject: sub,
            examName,
            availableChapters: chaps,
            referencePdfUrls: mergedUrls,
            referenceTitles: mergedTitles,
            customInstruction,
          });
          await saveSyllabus(db, {
            academicYear: sessionYear,
            examName,
            className: classId,
            subjectName: sub,
            chapters: res.chapters,
            chapterTopics: res.chapterTopics,
            chapterComments: res.chapterComments,
            marksDistribution: res.marksDistribution,
            totalMarks: res.totalMarks,
            questionStructureNote: res.questionStructureNote,
            monthlyPlan: res.monthlyPlan,
            termBreakdown: res.termBreakdown,
            aiSummary: res.aiSummary,
          });
          successCount += 1;
          if (sub === subject) {
            setSelectedChapters(res.chapters);
            setChapterTopics(res.chapterTopics);
            setChapterComments(res.chapterComments);
            setMarksDistribution(res.marksDistribution);
            setTotalMarks(res.totalMarks);
            setQuestionStructureNote(res.questionStructureNote);
            setMonthlyPlan(res.monthlyPlan);
            if (Array.isArray(res.termBreakdown) && res.termBreakdown.length > 0) setTermBreakdown(res.termBreakdown);
            setAiSummary(res.aiSummary);
          }
        } catch (err) {
          console.warn(`Batch syllabus failed for ${sub}:`, err);
        }
      }
      const allForClass = await listSyllabiForClass(db, sessionYear, classId, examName);
      setSavedList(allForClass);
      toast({
        title: `সব বিষয়ের সিলেবাস সম্পন্ন! (${toBengaliNumber(successCount)}/${toBengaliNumber(subjectsList.length)})`,
        description: `${clsLabel} — ${examName} এর সিলেবাস সংরক্ষিত হয়েছে।`,
      });
    } finally {
      setBatchProgress('');
      setGenerating(false);
    }
  };

  const handleSaveSyllabus = async () => {
    if (!db) return;
    if (selectedChapters.length === 0) {
      toast({ variant: 'destructive', title: 'কমপক্ষে একটি অধ্যায় নির্বাচন করুন' });
      return;
    }
    setSaving(true);
    try {
      await saveSyllabus(db, {
        academicYear: sessionYear,
        examName,
        className: classId,
        subjectName: subject,
        chapters: selectedChapters,
        chapterTopics,
        chapterComments,
        marksDistribution,
        totalMarks,
        questionStructureNote,
        monthlyPlan,
        termBreakdown,
        aiSummary,
      });
      toast({ title: 'সিলেবাস সংরক্ষিত হয়েছে ✓' });
      const allForClass = await listSyllabiForClass(db, sessionYear, classId, examName);
      setSavedList(allForClass);
    } catch (err: any) {
      toast({ variant: 'destructive', title: 'সেভ করতে সমস্যা হয়েছে', description: err?.message });
    } finally {
      setSaving(false);
    }
  };

  const yearOptions = useMemo(() => {
    const set = new Set<string>([...(availableYears || []), '2025', '2026', '2027', sessionYear]);
    return Array.from(set).filter(Boolean).sort((a, b) => b.localeCompare(a));
  }, [availableYears, sessionYear]);

  const classDisplay =
    classId === '10'
      ? 'দশম / এসএসসি'
      : `${CLASSES.find((c) => c.id === classId)?.label || classId} শ্রেণি`;

  return (
    <div className="max-w-7xl mx-auto p-3 sm:p-6 space-y-5 font-kalpurush pb-24">
      {/* Top Bar */}
      <div className="flex flex-wrap items-center justify-between gap-3 no-print">
        <div className="flex items-center gap-3">
          <Link href="/">
            <Button variant="outline" size="icon" className="border-2 border-black h-10 w-10">
              <ArrowLeft className="w-4 h-4" />
            </Button>
          </Link>
          <div>
            <h1 className="text-xl sm:text-2xl font-black text-indigo-950 flex items-center gap-2">
              <BookOpen className="w-6 h-6 text-indigo-600" />
              শিক্ষাবর্ষভিত্তিক NCTB ও এসএসসি সিলেবাস নির্মাতা (AI)
            </h1>
            <p className="text-xs font-bold text-slate-500">
              ৬ষ্ঠ–৯ম শ্রেণি ও এসএসসি পরীক্ষার সেশনভিত্তিক সিলেবাস, প্রশ্নকাঠামো ও মানবণ্টন
            </p>
          </div>
        </div>
        <div className="flex items-center gap-2">
          <Button
            type="button"
            variant="outline"
            onClick={() => window.print()}
            className="border-2 border-black font-black gap-1.5 h-10 bg-white"
          >
            <Printer className="w-4 h-4" /> প্রিন্ট করুন
          </Button>
          <Button
            type="button"
            onClick={handleSaveSyllabus}
            disabled={saving || selectedChapters.length === 0}
            className="bg-emerald-600 hover:bg-emerald-700 text-white border-2 border-black font-black gap-1.5 h-10"
          >
            {saving ? <Loader2 className="w-4 h-4 animate-spin" /> : <Save className="w-4 h-4" />}
            সংরক্ষণ করুন
          </Button>
        </div>
      </div>

      {/* Controls Card */}
      <Card className="border-2 border-black shadow-md no-print">
        <CardHeader className="py-3 px-4 bg-indigo-50 border-b-2 border-black">
          <CardTitle className="text-sm font-black text-indigo-950">
            সেশন, শ্রেণি, পরীক্ষা ও বিষয় নির্বাচন
          </CardTitle>
        </CardHeader>
        <CardContent className="p-4 space-y-4">
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
            <div className="space-y-1">
              <label className="text-[11px] font-black text-indigo-900 block">শিক্ষাবর্ষ (Session)</label>
              <Select value={sessionYear} onValueChange={setSessionYear}>
                <SelectTrigger className="h-10 border-2 border-black bg-white font-bold text-xs">
                  <SelectValue />
                </SelectTrigger>
                <SelectContent className="font-kalpurush border-2 border-black">
                  {yearOptions.map((y) => (
                    <SelectItem key={y} value={y} className="font-bold">
                      {toBengaliNumber(y)}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>

            <div className="space-y-1">
              <label className="text-[11px] font-black text-indigo-900 block">শ্রেণি (৬ষ্ঠ – এসএসসি)</label>
              <Select value={classId} onValueChange={setClassId}>
                <SelectTrigger className="h-10 border-2 border-black bg-white font-bold text-xs">
                  <SelectValue />
                </SelectTrigger>
                <SelectContent className="font-kalpurush border-2 border-black">
                  {CLASSES.map((c) => (
                    <SelectItem key={c.id} value={c.id} className="font-bold">
                      {c.id === '10' ? '১০ম শ্রেণি / এসএসসি (SSC)' : `${c.label} শ্রেণি`}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>

            <div className="space-y-1">
              <label className="text-[11px] font-black text-indigo-900 block">পরীক্ষার নাম</label>
              <Select value={examName} onValueChange={setExamName}>
                <SelectTrigger className="h-10 border-2 border-black bg-white font-bold text-xs">
                  <SelectValue />
                </SelectTrigger>
                <SelectContent className="font-kalpurush border-2 border-black">
                  {examOptions.map((ex) => (
                    <SelectItem key={ex} value={ex} className="font-bold text-xs">
                      {ex}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>

            <div className="space-y-1">
              <label className="text-[11px] font-black text-indigo-900 block">বিষয়</label>
              <Select value={subject} onValueChange={setSubject}>
                <SelectTrigger className="h-10 border-2 border-black bg-white font-bold text-xs">
                  <SelectValue />
                </SelectTrigger>
                <SelectContent className="font-kalpurush border-2 border-black max-h-64">
                  {subjectsList.map((s) => (
                    <SelectItem key={s} value={s} className="font-bold text-xs">
                      {s}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>
          </div>

          <div className="flex flex-col sm:flex-row gap-3 items-stretch sm:items-end">
            <div className="sm:w-64 space-y-1">
              <label className="text-[11px] font-black text-indigo-900 block">
                পরীক্ষার সময়সীমা (কোন মাস পর্যন্ত)
              </label>
              <Input
                value={timePeriod}
                onChange={(e) => setTimePeriod(e.target.value)}
                placeholder="যেমন: জানুয়ারি – জুন"
                className="h-10 border-2 border-black bg-white font-bold text-xs"
              />
            </div>
            <div className="flex-1 space-y-1">
              <label className="text-[11px] font-black text-slate-700 block">
                অতিরিক্ত নির্দেশনা (ঐচ্ছিক — যেমন: সংক্ষিপ্ত সিলেবাস, বা নির্দিষ্ট অধ্যায় সীমা)
              </label>
              <Input
                value={customInstruction}
                onChange={(e) => setCustomInstruction(e.target.value)}
                placeholder="যেমন: ২০২৬ সেশনের সংক্ষিপ্ত সিলেবাস ও নতুন মানবণ্টন অনুযায়ী তৈরি করুন..."
                className="h-10 border-2 border-black bg-white font-bold text-xs"
              />
            </div>
            <div className="flex flex-wrap gap-2 shrink-0">
              <Button
                type="button"
                onClick={handleGenerateAiSyllabus}
                disabled={generating}
                className="h-10 px-4 bg-purple-700 hover:bg-purple-800 text-white border-2 border-black font-black gap-2 text-xs"
              >
                {generating && !batchProgress ? <Loader2 className="w-4 h-4 animate-spin" /> : <Sparkles className="w-4 h-4" />}
                ✨ AI দিয়ে NCTB সিলেবাস তৈরি
              </Button>
              <Button
                type="button"
                onClick={handleBatchGenerateAllSubjects}
                disabled={generating}
                className="h-10 px-4 bg-indigo-700 hover:bg-indigo-800 text-white border-2 border-black font-black gap-2 text-xs"
                title="এই শ্রেণির সব বিষয়ের সিলেবাস একসাথে তৈরি ও সেভ করুন"
              >
                {batchProgress ? <Loader2 className="w-4 h-4 animate-spin" /> : <Layers className="w-4 h-4" />}
                {batchProgress ? batchProgress : `সব বিষয় একসাথে (${toBengaliNumber(subjectsList.length)})`}
              </Button>
            </div>
          </div>

          {/* Gazette PDF Upload + Print Brand (Name & Logo) Customization */}
          <div className="grid grid-cols-1 lg:grid-cols-2 gap-3 pt-2 border-t border-slate-200">
            {/* Central Gazette PDF Bank */}
            <div className="p-2.5 rounded-xl border border-indigo-200 bg-indigo-50/50 space-y-2">
              <div className="flex items-center justify-between gap-2">
                <label className="text-[11px] font-black text-indigo-950 flex items-center gap-1.5">
                  <Upload className="w-3.5 h-3.5 text-indigo-600" />
                  কেন্দ্রীয় প্রজ্ঞাপন / গেজেট PDF (সব সময় ব্যবহারের জন্য সেভ করুন)
                </label>
                {gazetteFileName && (
                  <button
                    type="button"
                    onClick={() => { setGazetteFileName(''); setGazetteDataUri(''); }}
                    className="text-[10px] font-black text-rose-600 hover:underline flex items-center gap-0.5"
                  >
                    <X className="w-3 h-3" /> সরান
                  </button>
                )}
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-1.5">
                <Input
                  value={gazetteTitle}
                  onChange={(e) => setGazetteTitle(e.target.value)}
                  placeholder="প্রজ্ঞাপনের নাম (যেমন: এসএসসি ২০২৬ প্রজ্ঞাপন)"
                  className="h-8 text-xs font-bold bg-white border-slate-300"
                />
                <Input
                  value={gazetteLinkInput}
                  onChange={(e) => setGazetteLinkInput(e.target.value)}
                  placeholder="অথবা PDF / Google Drive লিংক দিন..."
                  className="h-8 text-xs font-bold bg-white border-slate-300"
                />
              </div>

              <div className="flex flex-wrap items-center gap-1.5">
                <label className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg border-2 border-black bg-white hover:bg-slate-50 text-[11px] font-black cursor-pointer shrink-0">
                  <Upload className="w-3 h-3 text-indigo-700" />
                  {gazetteFileName ? gazetteFileName.slice(0, 18) : 'PDF/ছবি বাছাই'}
                  <input type="file" accept="application/pdf,image/*" onChange={handleGazetteUpload} className="hidden" />
                </label>

                <Select value={gazetteScopeYear} onValueChange={setGazetteScopeYear}>
                  <SelectTrigger className="h-7 w-28 text-[10px] font-bold bg-white border-slate-300 px-2">
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent className="font-kalpurush border-2 border-black">
                    <SelectItem value="all" className="text-xs font-bold">সকল শিক্ষাবর্ষ</SelectItem>
                    <SelectItem value="current" className="text-xs font-bold">শুধু {toBengaliNumber(sessionYear)}</SelectItem>
                  </SelectContent>
                </Select>

                <Select value={gazetteScopeClass} onValueChange={setGazetteScopeClass}>
                  <SelectTrigger className="h-7 w-28 text-[10px] font-bold bg-white border-slate-300 px-2">
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent className="font-kalpurush border-2 border-black">
                    <SelectItem value="all" className="text-xs font-bold">সকল শ্রেণি</SelectItem>
                    <SelectItem value="current" className="text-xs font-bold">শুধু এই শ্রেণি</SelectItem>
                    {CLASSES.map((c) => (
                      <SelectItem key={c.id} value={c.id} className="text-xs font-bold">
                        {c.label} শ্রেণি
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>

                <Button
                  type="button"
                  size="sm"
                  onClick={handleSaveCentralGazette}
                  disabled={savingGazette || (!gazetteDataUri && !gazetteLinkInput.trim())}
                  className="h-7 px-2.5 text-[11px] font-black bg-indigo-700 hover:bg-indigo-800 text-white ml-auto"
                >
                  {savingGazette ? <Loader2 className="w-3 h-3 animate-spin mr-1" /> : <Save className="w-3 h-3 mr-1" />}
                  কেন্দ্রীয় সেভ
                </Button>
              </div>

              {centralGazettes.length > 0 && (
                <div className="pt-1.5 border-t border-indigo-200 flex flex-wrap gap-1.5">
                  {centralGazettes.map((g) => (
                    <div
                      key={g.id}
                      className={`inline-flex items-center gap-1.5 px-2 py-0.5 rounded-md border text-[10px] font-bold ${
                        g.active ? 'bg-white border-emerald-400 text-emerald-900' : 'bg-slate-100 border-slate-300 text-slate-500'
                      }`}
                    >
                      <button
                        type="button"
                        onClick={async () => {
                          if (!db) return;
                          await toggleCentralGazette(db, g.id, !g.active);
                          reloadCentralGazettes();
                        }}
                        className="cursor-pointer font-black"
                        title={g.active ? 'নিষ্ক্রিয় করতে ক্লিক করুন' : 'সক্রিয় করতে ক্লিক করুন'}
                      >
                        {g.active ? '✓' : '○'} {g.title}
                      </button>
                      <button
                        type="button"
                        onClick={async () => {
                          if (!db) return;
                          await deleteCentralGazette(db, g.id);
                          reloadCentralGazettes();
                        }}
                        className="text-rose-500 hover:text-rose-700"
                        title="মুছে ফেলুন"
                      >
                        <Trash2 className="w-2.5 h-2.5" />
                      </button>
                    </div>
                  ))}
                </div>
              )}
            </div>

            {/* Print Name & Logo */}
            <div className="p-2.5 rounded-xl border border-emerald-200 bg-emerald-50/50 space-y-1.5">
              <label className="text-[11px] font-black text-emerald-950 flex items-center gap-1.5">
                <ImageIcon className="w-3.5 h-3.5 text-emerald-700" />
                প্রিন্টের নাম, ঠিকানা ও লোগো পরিবর্তন করুন
              </label>
              <div className="grid grid-cols-1 sm:grid-cols-3 gap-1.5">
                <Input
                  value={customInstName}
                  onChange={(e) => setCustomInstName(e.target.value)}
                  placeholder={schoolInfo?.name || 'প্রতিষ্ঠানের নাম...'}
                  className="h-8 text-xs font-bold bg-white border-slate-300"
                />
                <Input
                  value={customInstAddress}
                  onChange={(e) => setCustomInstAddress(e.target.value)}
                  placeholder={schoolInfo?.address || 'ঠিকানা / উপ-শিরোনাম...'}
                  className="h-8 text-xs font-bold bg-white border-slate-300"
                />
                <div className="flex items-center gap-1">
                  <label className="flex-1 inline-flex items-center justify-center gap-1 h-8 px-2 rounded-md border border-black bg-white hover:bg-slate-50 text-[11px] font-black cursor-pointer truncate">
                    <ImageIcon className="w-3 h-3 text-emerald-700 shrink-0" />
                    <span className="truncate">{customLogoUrl ? 'লোগো বদলান' : 'নতুন লোগো'}</span>
                    <input type="file" accept="image/*" onChange={handleLogoUpload} className="hidden" />
                  </label>
                  {customLogoUrl && (
                    <button
                      type="button"
                      onClick={() => setCustomLogoUrl('')}
                      className="h-8 px-2 rounded-md border border-rose-300 bg-white text-rose-600 text-[10px] font-black"
                      title="মূল লোগো ফিরিয়ে আনুন"
                    >
                      রিসেট
                    </button>
                  )}
                </div>
              </div>
            </div>
          </div>

          {/* Saved Subjects Strip for this Session + Class + Exam */}
          <div className="pt-2 border-t border-slate-200 flex flex-wrap items-center gap-1.5 text-xs">
            <span className="font-black text-slate-700 mr-1">
              সংরক্ষিত বিষয় ({toBengaliNumber(savedList.length)}):
            </span>
            {loadingSaved ? (
              <span className="text-slate-400 font-bold">লোড হচ্ছে...</span>
            ) : savedList.length === 0 ? (
              <span className="text-slate-400 font-bold">এই পরীক্ষায় এখনো কোনো বিষয় সংরক্ষিত নেই।</span>
            ) : (
              savedList.map((item) => (
                <button
                  key={item.id || item.subjectName}
                  type="button"
                  onClick={() => setSubject(item.subjectName)}
                  className={`px-2 py-0.5 rounded-lg border text-[11px] font-bold cursor-pointer ${
                    subject === item.subjectName
                      ? 'bg-indigo-600 text-white border-indigo-700'
                      : 'bg-emerald-50 text-emerald-900 border-emerald-300 hover:bg-emerald-100'
                  }`}
                >
                  ✓ {item.subjectName} ({toBengaliNumber(item.chapters?.length || 0)})
                </button>
              ))
            )}
          </div>
        </CardContent>
      </Card>

      {/* Editable Builder (No-Print) */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-4 no-print">
        {/* Chapter Checklist */}
        <Card className="border-2 border-black">
          <CardHeader className="py-2.5 px-4 bg-slate-100 border-b-2 border-black flex flex-row items-center justify-between">
            <CardTitle className="text-sm font-black flex items-center gap-1.5">
              <CheckSquare className="w-4 h-4 text-indigo-600" />
              নির্বাচিত অধ্যায়সমূহ ({toBengaliNumber(selectedChapters.length)})
            </CardTitle>
            {availableChapters.length > 0 && (
              <button
                type="button"
                onClick={() =>
                  setSelectedChapters(
                    selectedChapters.length === availableChapters.length ? [] : [...availableChapters]
                  )
                }
                className="text-xs font-black text-indigo-700 hover:underline"
              >
                {selectedChapters.length === availableChapters.length ? 'সব মুছুন' : 'সব অধ্যায় নিন'}
              </button>
            )}
          </CardHeader>
          <CardContent className="p-3 max-h-96 overflow-y-auto space-y-2">
            {(availableChapters.length > 0 ? availableChapters : selectedChapters).map((ch) => {
              const checked = selectedChapters.includes(ch);
              const topics = chapterTopics[ch] || [];
              return (
                <div
                  key={ch}
                  className={`p-2 rounded-lg border ${
                    checked ? 'bg-indigo-50/70 border-indigo-300' : 'bg-white border-slate-200'
                  } space-y-1`}
                >
                  <label className="flex items-center gap-2 cursor-pointer text-xs font-black text-slate-900">
                    <Checkbox
                      checked={checked}
                      onCheckedChange={(v) =>
                        setSelectedChapters((prev) =>
                          v ? (prev.includes(ch) ? prev : [...prev, ch]) : prev.filter((x) => x !== ch)
                        )
                      }
                    />
                    <span>{ch}</span>
                  </label>
                  {topics.length > 0 && (
                    <div className="pl-6 text-[11px] font-bold text-slate-600">
                      টপিক: {topics.join(' • ')}
                    </div>
                  )}
                  {checked && (
                    <Input
                      value={chapterComments[ch] || ''}
                      onChange={(e) =>
                        setChapterComments((prev) => ({ ...prev, [ch]: e.target.value }))
                      }
                      placeholder="অধ্যায়ভিত্তিক বিশেষ নির্দেশনা (ঐচ্ছিক)..."
                      className="h-7 text-[11px] font-bold bg-white border-slate-300 mt-1"
                    />
                  )}
                </div>
              );
            })}
          </CardContent>
        </Card>

        {/* Question Structure & Marks Distribution */}
        <Card className="border-2 border-black">
          <CardHeader className="py-2.5 px-4 bg-slate-100 border-b-2 border-black flex flex-row items-center justify-between">
            <CardTitle className="text-sm font-black flex items-center gap-1.5">
              <FileText className="w-4 h-4 text-purple-600" />
              NCTB প্রশ্নকাঠামো ও মানবণ্টন (মোট: {toBengaliNumber(totalMarks)} নম্বর)
            </CardTitle>
            <Button
              type="button"
              size="sm"
              variant="outline"
              onClick={() =>
                setMarksDistribution((prev) => [...prev, { label: '', marks: 0, details: '' }])
              }
              className="h-7 text-[11px] font-black border-black gap-1"
            >
              <Plus className="w-3 h-3" /> অংশ যোগ
            </Button>
          </CardHeader>
          <CardContent className="p-3 space-y-3">
            <div className="space-y-1">
              <label className="text-[11px] font-black text-slate-700 block">প্রশ্নকাঠামো নির্দেশনা ও সময়</label>
              <Textarea
                value={questionStructureNote}
                onChange={(e) => setQuestionStructureNote(e.target.value)}
                placeholder="যেমন: পূর্ণমান ১০০, সময় ৩ ঘণ্টা। সৃজনশীল ১১টি থেকে ৭টি (৭০ নম্বর) এবং বহুনির্বাচনি ৩০টি (৩০ নম্বর)..."
                className="min-h-[70px] text-xs font-bold border-2 border-slate-300"
              />
            </div>

            <div className="space-y-2 max-h-60 overflow-y-auto">
              {marksDistribution.map((m, idx) => (
                <div key={idx} className="grid grid-cols-12 gap-1.5 items-center bg-slate-50 p-2 rounded-lg border">
                  <Input
                    value={m.label}
                    onChange={(e) =>
                      setMarksDistribution((prev) =>
                        prev.map((x, i) => (i === idx ? { ...x, label: e.target.value } : x))
                      )
                    }
                    placeholder="অংশের নাম (CQ/MCQ)"
                    className="col-span-4 h-8 text-xs font-bold bg-white"
                  />
                  <Input
                    type="number"
                    value={m.marks}
                    onChange={(e) => {
                      const val = parseInt(e.target.value, 10) || 0;
                      setMarksDistribution((prev) => {
                        const next = prev.map((x, i) => (i === idx ? { ...x, marks: val } : x));
                        setTotalMarks(next.reduce((s, it) => s + (Number(it.marks) || 0), 0));
                        return next;
                      });
                    }}
                    className="col-span-2 h-8 text-xs font-black text-center bg-white"
                  />
                  <Input
                    value={m.details || ''}
                    onChange={(e) =>
                      setMarksDistribution((prev) =>
                        prev.map((x, i) => (i === idx ? { ...x, details: e.target.value } : x))
                      )
                    }
                    placeholder="বিস্তারিত (যেমন: ৭×১০=৭০)"
                    className="col-span-5 h-8 text-xs font-bold bg-white"
                  />
                  <button
                    type="button"
                    onClick={() =>
                      setMarksDistribution((prev) => prev.filter((_, i) => i !== idx))
                    }
                    className="col-span-1 text-rose-600 hover:bg-rose-50 p-1 rounded flex justify-center"
                  >
                    <Trash2 className="w-3.5 h-3.5" />
                  </button>
                </div>
              ))}
            </div>
          </CardContent>
        </Card>
      </div>

      {/* Term-wise Exam Breakdown & Start Date Editor (No-Print) */}
      <Card className="border-2 border-black no-print">
        <CardHeader className="py-2.5 px-4 bg-purple-50 border-b-2 border-black flex flex-row items-center justify-between">
          <CardTitle className="text-sm font-black text-purple-950 flex items-center gap-1.5">
            <Calendar className="w-4 h-4 text-purple-700" />
            পরীক্ষাভিত্তিক সিলেবাস বিভাজন (১ম সাময়িক / ২য় সাময়িক / বার্ষিক) ও পরীক্ষা শুরুর তারিখ
          </CardTitle>
          <Button
            type="button"
            size="sm"
            variant="outline"
            onClick={() =>
              setTermBreakdown((prev) => [
                ...prev,
                { termName: '', examStartDate: '', chapters: [], topics: '', marksNote: '' },
              ])
            }
            className="h-7 text-[11px] font-black border-black gap-1 bg-white"
          >
            <Plus className="w-3 h-3" /> পরীক্ষা যোগ করুন
          </Button>
        </CardHeader>
        <CardContent className="p-3 space-y-3">
          {termBreakdown.map((term, idx) => (
            <div key={idx} className="p-3 rounded-xl border-2 border-slate-300 bg-slate-50/60 space-y-2">
              <div className="grid grid-cols-1 sm:grid-cols-12 gap-2 items-end">
                <div className="sm:col-span-5 space-y-1">
                  <label className="text-[10px] font-black text-slate-600 block">পরীক্ষার নাম</label>
                  <Input
                    value={term.termName}
                    onChange={(e) =>
                      setTermBreakdown((prev) =>
                        prev.map((t, i) => (i === idx ? { ...t, termName: e.target.value } : t))
                      )
                    }
                    placeholder="যেমন: ১ম সাময়িক পরীক্ষা"
                    className="h-8 text-xs font-black bg-white border-slate-400"
                  />
                </div>
                <div className="sm:col-span-3 space-y-1">
                  <label className="text-[10px] font-black text-purple-800 block">পরীক্ষা শুরুর তারিখ</label>
                  <Input
                    type="date"
                    value={term.examStartDate || ''}
                    onChange={(e) =>
                      setTermBreakdown((prev) =>
                        prev.map((t, i) => (i === idx ? { ...t, examStartDate: e.target.value } : t))
                      )
                    }
                    className="h-8 text-xs font-bold bg-white border-purple-400"
                  />
                </div>
                <div className="sm:col-span-3 space-y-1">
                  <label className="text-[10px] font-black text-slate-600 block">মানবণ্টন / নোট</label>
                  <Input
                    value={term.marksNote || ''}
                    onChange={(e) =>
                      setTermBreakdown((prev) =>
                        prev.map((t, i) => (i === idx ? { ...t, marksNote: e.target.value } : t))
                      )
                    }
                    placeholder="যেমন: পূর্ণমান ১০০"
                    className="h-8 text-xs font-bold bg-white border-slate-300"
                  />
                </div>
                <div className="sm:col-span-1 flex justify-end">
                  <button
                    type="button"
                    onClick={() => setTermBreakdown((prev) => prev.filter((_, i) => i !== idx))}
                    className="p-1.5 text-rose-600 hover:bg-rose-50 rounded border border-rose-200"
                    title="মুছুন"
                  >
                    <Trash2 className="w-3.5 h-3.5" />
                  </button>
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                <div className="space-y-1">
                  <label className="text-[10px] font-black text-slate-600 block">অধ্যায়সমূহ (কমা বা নতুন লাইনে লিখুন)</label>
                  <Input
                    value={(term.chapters || []).join(', ')}
                    onChange={(e) => {
                      const arr = e.target.value.split(',').map((s) => s.trim()).filter(Boolean);
                      setTermBreakdown((prev) =>
                        prev.map((t, i) => (i === idx ? { ...t, chapters: arr } : t))
                      );
                    }}
                    placeholder="যেমন: ১ম অধ্যায়, ২য় অধ্যায়"
                    className="h-8 text-xs font-bold bg-white border-slate-300"
                  />
                </div>
                <div className="space-y-1">
                  <label className="text-[10px] font-black text-slate-600 block">পঠিতব্য মূল টপিক / অংশ</label>
                  <Input
                    value={term.topics || ''}
                    onChange={(e) =>
                      setTermBreakdown((prev) =>
                        prev.map((t, i) => (i === idx ? { ...t, topics: e.target.value } : t))
                      )
                    }
                    placeholder="যেমন: অনুশীলনী ১.১ থেকে ১.৪..."
                    className="h-8 text-xs font-bold bg-white border-slate-300"
                  />
                </div>
              </div>
            </div>
          ))}
        </CardContent>
      </Card>

      {/* Printable Official Syllabus Sheet */}
      <div className="print-area bg-white border-2 border-black rounded-xl p-6 print:border-0 print:p-0 space-y-4">
        <div className="flex items-center justify-center gap-3 border-b-2 border-black pb-3">
          <img
            src={customLogoUrl || schoolInfo?.logoUrl || '/icon.png'}
            alt="Logo"
            className="w-12 h-12 object-contain"
          />
          <div className="text-center">
            <h2 className="text-xl font-black text-black leading-tight">
              {customInstName.trim() || schoolInfo?.name || 'টপ গ্রেড টিউটোরিয়ালস'}
            </h2>
            {(customInstAddress.trim() || schoolInfo?.address) && (
              <p className="text-xs font-bold text-slate-700">{customInstAddress.trim() || schoolInfo?.address}</p>
            )}
            <div className="text-base font-black underline mt-0.5 text-black">
              শিক্ষাবর্ষ {toBengaliNumber(sessionYear)} — {examName} সিলেবাস ও প্রশ্নকাঠামো
            </div>
            <div className="text-xs font-black mt-0.5 text-black">
              শ্রেণি: {classDisplay} | বিষয়: {subject} | পূর্ণমান: {toBengaliNumber(totalMarks)}
            </div>
          </div>
        </div>

        {aiSummary && (
          <p className="text-xs font-bold text-slate-700 bg-slate-50 p-2.5 rounded border border-slate-300">
            {aiSummary}
          </p>
        )}

        {/* Chapters Table */}
        <div>
          <h3 className="text-sm font-black mb-1.5 text-black">১. অধ্যায় ও পাঠ্যসূচি:</h3>
          <table className="w-full border-collapse text-xs">
            <thead>
              <tr className="bg-slate-100">
                <th className="border border-black p-2 w-12 text-center">ক্রমিক</th>
                <th className="border border-black p-2 w-56">অধ্যায়ের নাম</th>
                <th className="border border-black p-2">অন্তর্ভুক্ত মূল টপিক ও নির্দেশনা</th>
              </tr>
            </thead>
            <tbody>
              {selectedChapters.length === 0 ? (
                <tr>
                  <td colSpan={3} className="border border-black p-4 text-center text-slate-500 font-bold">
                    এখনো কোনো অধ্যায় নির্বাচন করা হয়নি। উপরে "✨ AI দিয়ে NCTB সিলেবাস তৈরি করুন" বাটনে ক্লিক করুন।
                  </td>
                </tr>
              ) : (
                selectedChapters.map((ch, idx) => (
                  <tr key={ch}>
                    <td className="border border-black p-2 text-center font-black">{toBengaliNumber(idx + 1)}</td>
                    <td className="border border-black p-2 font-black">{ch}</td>
                    <td className="border border-black p-2 space-y-0.5">
                      {chapterTopics[ch]?.length > 0 && (
                        <div>• টপিক: {chapterTopics[ch].join(', ')}</div>
                      )}
                      {chapterComments[ch] && (
                        <div className="text-slate-700 italic">• নির্দেশনা: {chapterComments[ch]}</div>
                      )}
                    </td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>

        {/* Marks Distribution Table */}
        {marksDistribution.length > 0 && (
          <div>
            <h3 className="text-sm font-black mb-1.5 text-black">২. NCTB প্রশ্নকাঠামো ও মানবণ্টন:</h3>
            {questionStructureNote && (
              <p className="text-xs font-bold mb-2 text-black">{questionStructureNote}</p>
            )}
            <table className="w-full border-collapse text-xs">
              <thead>
                <tr className="bg-slate-100">
                  <th className="border border-black p-2 text-left">প্রশ্নের অংশ</th>
                  <th className="border border-black p-2 w-24 text-center">নম্বর</th>
                  <th className="border border-black p-2 text-left">বিস্তারিত কাঠামো</th>
                </tr>
              </thead>
              <tbody>
                {marksDistribution.map((m, i) => (
                  <tr key={i}>
                    <td className="border border-black p-2 font-black">{m.label}</td>
                    <td className="border border-black p-2 text-center font-black">{toBengaliNumber(m.marks)}</td>
                    <td className="border border-black p-2">{m.details}</td>
                  </tr>
                ))}
                <tr className="bg-slate-50 font-black">
                  <td className="border border-black p-2">মোট পূর্ণমান</td>
                  <td className="border border-black p-2 text-center">{toBengaliNumber(totalMarks)}</td>
                  <td className="border border-black p-2"></td>
                </tr>
              </tbody>
            </table>
          </div>
        )}

        {/* Term-wise Exam Breakdown Table */}
        {termBreakdown.some((t) => t.termName || (t.chapters && t.chapters.length > 0)) && (
          <div>
            <h3 className="text-sm font-black mb-1.5 text-black">পরীক্ষাভিত্তিক সিলেবাস বিভাজন ও শুরুর তারিখ:</h3>
            <table className="w-full border-collapse text-xs">
              <thead>
                <tr className="bg-slate-100">
                  <th className="border border-black p-2 w-40 text-left">পরীক্ষার নাম</th>
                  <th className="border border-black p-2 w-32 text-center">পরীক্ষা শুরুর তারিখ</th>
                  <th className="border border-black p-2 text-left">নির্ধারিত অধ্যায় ও পড়ার অংশ</th>
                  <th className="border border-black p-2 w-28 text-center">মানবণ্টন</th>
                </tr>
              </thead>
              <tbody>
                {termBreakdown
                  .filter((t) => t.termName || (t.chapters && t.chapters.length > 0))
                  .map((t, i) => (
                    <tr key={i}>
                      <td className="border border-black p-2 font-black">{t.termName}</td>
                      <td className="border border-black p-2 text-center font-bold">
                        {t.examStartDate ? toBengaliNumber(t.examStartDate) : 'নির্ধারিত হয়নি'}
                      </td>
                      <td className="border border-black p-2 space-y-0.5">
                        {t.chapters?.length > 0 && <div className="font-bold">{t.chapters.join(', ')}</div>}
                        {t.topics && <div className="text-[11px] text-slate-700">{t.topics}</div>}
                      </td>
                      <td className="border border-black p-2 text-center font-bold">{t.marksNote || ''}</td>
                    </tr>
                  ))}
              </tbody>
            </table>
          </div>
        )}

        {/* Monthly Plan Table */}
        {monthlyPlan.length > 0 && (
          <div>
            <h3 className="text-sm font-black mb-1.5 text-black">৩. মাসভিত্তিক পাঠ-বিভাজন:</h3>
            <table className="w-full border-collapse text-xs">
              <thead>
                <tr className="bg-slate-100">
                  <th className="border border-black p-2 w-40 text-left">মাস / সময়কাল</th>
                  <th className="border border-black p-2 text-left">নির্ধারিত অধ্যায়</th>
                  <th className="border border-black p-2 text-left">লক্ষ্য ও অনুশীলন</th>
                </tr>
              </thead>
              <tbody>
                {monthlyPlan.map((mp, i) => (
                  <tr key={i}>
                    <td className="border border-black p-2 font-black">{mp.month}</td>
                    <td className="border border-black p-2">{(mp.chapters || []).join(', ')}</td>
                    <td className="border border-black p-2">{mp.focus || ''}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>

      <style jsx global>{`
        @media print {
          @page { size: A4 portrait; margin: 10mm; }
          body * { visibility: hidden; background: white !important; }
          .print-area, .print-area * { visibility: visible; }
          .print-area { position: absolute; left: 0; top: 0; width: 100%; }
          .no-print { display: none !important; }
        }
      `}</style>
    </div>
  );
}