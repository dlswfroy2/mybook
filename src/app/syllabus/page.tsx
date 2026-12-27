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
  deleteSyllabus,
} from '@/lib/syllabus-data';
import { generateNctbSyllabus } from '@/ai/flows/generate-syllabus-flow';
import { getDefaultHolidaysForYear, getSecondarySchoolExamSchedule } from '@/lib/holiday-data';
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
    '১ম সাময়িক পরীক্ষা',
    'অর্ধ-বার্ষিক পরীক্ষা',
    '২য় সাময়িক পরীক্ষা',
    'প্রাক-নির্বাচনী পরীক্ষা (Pre-Test)',
    'নির্বাচনী পরীক্ষা (Test Exam)',
    'বার্ষিক পরীক্ষা',
    'পূর্ণাঙ্গ এসএসসি বোর্ড সিলেবাস',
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
  const resolveTermDates = (termLabel: string, yr: string, clsId: string): { startDate: string; endDate: string } => {
    const yearNum = parseInt(yr, 10) || new Date().getFullYear();
    const schedule = getSecondarySchoolExamSchedule(yearNum);
    const half = schedule.find((e) => e.id.includes('halfyearly'));
    const testExam = schedule.find((e) => e.id.includes('pretest-test'));
    const annual = schedule.find((e) => e.id.includes('annual'));
    if (/প্রাক-নির্বাচনী|অর্ধ-বার্ষিক|অর্ধবার্ষিক|২য় সাময়িক/.test(termLabel)) {
      return { startDate: half?.startDate || '', endDate: half?.endDate || '' };
    }
    if (/নির্বাচনী/.test(termLabel) && !/বার্ষিক/.test(termLabel)) {
      const target = testExam || annual;
      return { startDate: target?.startDate || '', endDate: target?.endDate || '' };
    }
    if (/বার্ষিক/.test(termLabel)) {
      const target = clsId === '10' && testExam ? testExam : annual;
      return { startDate: target?.startDate || '', endDate: target?.endDate || '' };
    }
    if (/১ম সাময়িক/.test(termLabel)) {
      return { startDate: `${yearNum}-04-15`, endDate: `${yearNum}-04-28` };
    }
    return { startDate: '', endDate: '' };
  };

  const enrichTermDates = (terms: SyllabusTermSection[], yr: string, clsId: string): SyllabusTermSection[] =>
    terms.map((t) => {
      const def = resolveTermDates(t.termName, yr, clsId);
      return {
        ...t,
        examStartDate: t.examStartDate || def.startDate,
        examEndDate: t.examEndDate || def.endDate,
      };
    });

  const buildDefaultTermSections = (yr: string, clsId: string, exName: string): SyllabusTermSection[] => {
    const isFullYear = /সম্পূর্ণ বছরের|পূর্ণাঙ্গ এসএসসি/.test(exName);
    if (!isFullYear) {
      const d = resolveTermDates(exName, yr, clsId);
      return [{ termName: exName, examStartDate: d.startDate, examEndDate: d.endDate, chapters: [], topics: '', marksNote: '' }];
    }
    if (clsId === '10') {
      return enrichTermDates([
        { termName: '১ম সাময়িক পরীক্ষা', examStartDate: '', examEndDate: '', chapters: [], topics: '', marksNote: '' },
        { termName: 'প্রাক-নির্বাচনী পরীক্ষা (Pre-Test)', examStartDate: '', examEndDate: '', chapters: [], topics: '', marksNote: '' },
        { termName: 'নির্বাচনী পরীক্ষা (Test Exam)', examStartDate: '', examEndDate: '', chapters: [], topics: '', marksNote: '' },
      ], yr, clsId);
    }
    return enrichTermDates([
      { termName: '১ম সাময়িক পরীক্ষা', examStartDate: '', examEndDate: '', chapters: [], topics: '', marksNote: '' },
      { termName: '২য় সাময়িক / অর্ধ-বার্ষিক পরীক্ষা', examStartDate: '', examEndDate: '', chapters: [], topics: '', marksNote: '' },
      { termName: 'বার্ষিক পরীক্ষা', examStartDate: '', examEndDate: '', chapters: [], topics: '', marksNote: '' },
    ], yr, clsId);
  };

  const [termBreakdown, setTermBreakdown] = useState<SyllabusTermSection[]>(() =>
    buildDefaultTermSections(sessionYear, classId, examName)
  );
  const [aiSummary, setAiSummary] = useState<string>('');

  const [savedList, setSavedList] = useState<Syllabus[]>([]);
  const [allClassSyllabi, setAllClassSyllabi] = useState<Syllabus[]>([]);
  const [multiPlanQueue, setMultiPlanQueue] = useState<{ id: string; examName: string; subject: string; chapters: string[] }[]>([]);
  const [multiExams, setMultiExams] = useState<string[]>([]);
  const [multiSubjects, setMultiSubjects] = useState<string[]>([]);
  const [showMultiBatch, setShowMultiBatch] = useState<boolean>(false);
  const [showCombinedExams, setShowCombinedExams] = useState<boolean>(true);
  const [printScope, setPrintScope] = useState<'single' | 'all_subjects'>('single');
  const [loadedFromSaved, setLoadedFromSaved] = useState<boolean>(false);
  const [viewMode, setViewMode] = useState<'builder' | 'archive'>('builder');
  const [archiveClassFilter, setArchiveClassFilter] = useState<string>('all');
  const [archiveSubjectFilter, setArchiveSubjectFilter] = useState<string>('all');
  const [archiveSyllabi, setArchiveSyllabi] = useState<Syllabus[]>([]);
  const [loadingArchive, setLoadingArchive] = useState<boolean>(false);
  const [loadingSaved, setLoadingSaved] = useState(false);
  const [generating, setGenerating] = useState(false);
  const [saving, setSaving] = useState(false);
  const [batchProgress, setBatchProgress] = useState<string>('');
  const [gazetteFileName, setGazetteFileName] = useState<string>('');
  const [gazetteDataUri, setGazetteDataUri] = useState<string>('');
  const [gazetteTitle, setGazetteTitle] = useState<string>('');
  const [gazetteLinkInput, setGazetteLinkInput] = useState<string>('');
  const [gazetteScopeYear, setGazetteScopeYear] = useState<string>('all');
  const [gazetteScopeClasses, setGazetteScopeClasses] = useState<string[]>(['all']);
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

  const calendarContext = useMemo(() => {
    const yearNum = parseInt(sessionYear, 10) || new Date().getFullYear();
    const holidays = getDefaultHolidaysForYear(yearNum);
    const exams = getSecondarySchoolExamSchedule(yearNum);
    const monthNamesBn = [
      'জানুয়ারি', 'ফেব্রুয়ারি', 'মার্চ', 'এপ্রিল', 'মে', 'জুন',
      'জুলাই', 'আগস্ট', 'সেপ্টেম্বর', 'অক্টোবর', 'নভেম্বর', 'ডিসেম্বর',
    ];
    const holidaySet = new Set(holidays.map((h) => h.date));
    const monthLines = monthNamesBn.map((mName, mIdx) => {
      const daysInMonth = new Date(yearNum, mIdx + 1, 0).getDate();
      let workingDays = 0;
      const monthDescs = new Set<string>();
      for (let d = 1; d <= daysInMonth; d++) {
        const dt = new Date(Date.UTC(yearNum, mIdx, d, 12, 0, 0));
        const dow = dt.getUTCDay();
        const iso = dt.toISOString().split('T')[0];
        if (dow !== 5 && dow !== 6 && !holidaySet.has(iso)) {
          workingDays++;
        }
      }
      holidays
        .filter((h) => Number(h.date.slice(5, 7)) === mIdx + 1)
        .forEach((h) => monthDescs.add(h.description));
      const descText = monthDescs.size > 0 ? Array.from(monthDescs).slice(0, 2).join('; ') : 'বড় সরকারি ছুটি নেই';
      return `- ${mName}: আনুমানিক ${toBengaliNumber(workingDays)} কর্মদিবস (${descText})`;
    });
    const examLines = exams.map(
      (ex) => `- ${ex.title}: ${ex.startDate} থেকে ${ex.endDate} (${ex.classes})`
    );
    return `মাসভিত্তিক কর্মদিবস ও ছুটি:\n${monthLines.join('\n')}\nপরীক্ষার সময়সূচি:\n${examLines.join('\n')}`;
  }, [sessionYear]);

  const examOptions = useMemo(
    () => EXAM_OPTIONS_BY_CLASS[classId] || EXAM_OPTIONS_BY_CLASS['9'],
    [classId]
  );

  const subjectsList = useMemo(() => getSubjectsForClass(classId), [classId]);
  const availableChapters = useMemo(
    () => (classId && subject ? getChaptersForSubject(classId, subject) : []),
    [classId, subject]
  );

  // Map of chapter -> list of OTHER exams where this chapter is already assigned (saved or queued)
  const chapterPrevExamsMap = useMemo(() => {
    const map = new Map<string, string[]>();
    const addEntry = (ch: string, ex: string) => {
      if (!ch || !ex || ex === examName) return;
      const arr = map.get(ch) || [];
      if (!arr.includes(ex)) arr.push(ex);
      map.set(ch, arr);
    };
    allClassSyllabi.forEach((s) => {
      if (s.subjectName !== subject) return;
      (s.chapters || []).forEach((ch) => addEntry(ch, s.examName));
    });
    multiPlanQueue.forEach((q) => {
      if (q.subject !== subject) return;
      q.chapters.forEach((ch) => addEntry(ch, q.examName));
    });
    return map;
  }, [allClassSyllabi, multiPlanQueue, subject, examName]);

  // All saved syllabi for the same class + same subject across all exams (ordered by examOptions)
  const sequentialExamRank = (ex: string): number => {
    if (/১ম সাময়িক/.test(ex)) return 1;
    if (/অর্ধ-বার্ষিক|অর্ধবার্ষিক/.test(ex)) return 2;
    if (/২য় সাময়িক/.test(ex)) return 3;
    if (/প্রাক-নির্বাচনী|Pre-Test/i.test(ex)) return 4;
    if (/নির্বাচনী|Test Exam/i.test(ex)) return 5;
    if (/বার্ষিক/.test(ex)) return 6;
    if (/পূর্ণাঙ্গ এসএসসি/.test(ex)) return 7;
    if (/সম্পূর্ণ বছরের/.test(ex)) return 8;
    return 99;
  };

  const subjectAllExamSyllabi = useMemo(() => {
    const list = allClassSyllabi.filter((s) => s.subjectName === subject);
    return [...list].sort((a, b) => {
      return sequentialExamRank(a.examName) - sequentialExamRank(b.examName);
    });
  }, [allClassSyllabi, subject, examOptions]);



  const allClassSubjectsGrouped = useMemo(() => {
    const map = new Map<string, Syllabus[]>();
    allClassSyllabi.forEach((s) => {
      const arr = map.get(s.subjectName) || [];
      arr.push(s);
      map.set(s.subjectName, arr);
    });
    return Array.from(map.entries())
      .sort(([subA], [subB]) => {
        const ia = subjectsList.indexOf(subA);
        const ib = subjectsList.indexOf(subB);
        if (ia !== -1 && ib !== -1) return ia - ib;
        if (ia !== -1) return -1;
        if (ib !== -1) return 1;
        return subA.localeCompare(subB, 'bn');
      })
      .map(([subName, items]) => ({
        subjectName: subName,
        exams: [...items].sort((a, b) => sequentialExamRank(a.examName) - sequentialExamRank(b.examName)),
      }));
  }, [allClassSyllabi, subjectsList]);

  const cleanFocusText = (txt?: string) =>
    (txt || '').replace(/\(?\s*আনুমানিক\s*[০-৯0-9]+\s*কর্মদিবস\s*\)?/g, '').replace(/\s{2,}/g, ' ').trim();

  const combinedMonthlyPlan = useMemo(() => {
    if (!(showCombinedExams && subjectAllExamSyllabi.length > 1)) return monthlyPlan;
    const monthOrder = [
      'জানুয়ারি', 'ফেব্রুয়ারি', 'মার্চ', 'এপ্রিল', 'মে', 'জুন',
      'জুলাই', 'আগস্ট', 'সেপ্টেম্বর', 'অক্টোবর', 'নভেম্বর', 'ডিসেম্বর',
    ];
    const map = new Map<string, { month: string; chapters: string[]; focusParts: string[] }>();
    subjectAllExamSyllabi.forEach((exItem) => {
      (exItem.monthlyPlan || []).forEach((mp) => {
        const mKey = (mp.month || '').trim();
        if (!mKey) return;
        const entry = map.get(mKey) || { month: mKey, chapters: [], focusParts: [] };
        (mp.chapters || []).forEach((ch) => {
          if (!entry.chapters.includes(ch)) entry.chapters.push(ch);
        });
        const f = cleanFocusText(mp.focus);
        if (f && !entry.focusParts.includes(f)) entry.focusParts.push(f);
        map.set(mKey, entry);
      });
    });
    const list = Array.from(map.values()).map((e) => ({
      month: e.month,
      chapters: e.chapters,
      focus: e.focusParts.join(' • '),
    }));
    const rankMonth = (m: string) => {
      const idx = monthOrder.findIndex((name) => m.includes(name));
      return idx === -1 ? 99 : idx;
    };
    return list.sort((a, b) => rankMonth(a.month) - rankMonth(b.month));
  }, [showCombinedExams, subjectAllExamSyllabi, monthlyPlan]);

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
      const [existing, allForClass, allYearClass] = await Promise.all([
        getSyllabus(db, sessionYear, examName, classId, subject),
        listSyllabiForClass(db, sessionYear, classId, examName),
        listSyllabiForClass(db, sessionYear, classId),
      ]);
      setSavedList(allForClass);
      setAllClassSyllabi(allYearClass);
      const norm = (v: string) => (v || '').normalize('NFC').trim();
      const matchedExisting =
        existing ||
        allYearClass.find(
          (s) => norm(s.examName) === norm(examName) && norm(s.subjectName) === norm(subject)
        ) ||
        null;
      if (matchedExisting) {
        setLoadedFromSaved(true);
        const stripPrefix = (c: string) => norm(c).replace(/^(গদ্য|কবিতা|সহপাঠ)[:ঃ]\s*/, '');
        const avail = getChaptersForSubject(classId, subject);
        const mappedChapters = (matchedExisting.chapters || []).map((savedCh) => {
          if (avail.includes(savedCh)) return savedCh;
          const byStrip = avail.find((a) => stripPrefix(a) === stripPrefix(savedCh));
          return byStrip || savedCh;
        });
        setSelectedChapters(mappedChapters);
        setChapterTopics(matchedExisting.chapterTopics || {});
        setChapterComments(matchedExisting.chapterComments || {});
        setMarksDistribution(matchedExisting.marksDistribution || []);
        setTotalMarks(matchedExisting.totalMarks || 100);
        setQuestionStructureNote(matchedExisting.questionStructureNote || '');
        setMonthlyPlan(matchedExisting.monthlyPlan || []);
        const loadedTerms = Array.isArray(matchedExisting.termBreakdown) && matchedExisting.termBreakdown.length > 0
          ? enrichTermDates(matchedExisting.termBreakdown, sessionYear, classId)
          : buildDefaultTermSections(sessionYear, classId, examName);
        setTermBreakdown(loadedTerms);
        setAiSummary(matchedExisting.aiSummary || '');
      } else {
        setLoadedFromSaved(false);
        setSelectedChapters([]);
        setChapterTopics({});
        setChapterComments({});
        setMarksDistribution([]);
        setTotalMarks(100);
        setQuestionStructureNote('');
        setMonthlyPlan([]);
        setTermBreakdown(buildDefaultTermSections(sessionYear, classId, examName));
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

  const loadArchiveSyllabi = async () => {
    if (!db || !sessionYear) return;
    setLoadingArchive(true);
    try {
      const perClass = await Promise.all(
        CLASSES.map((c) => listSyllabiForClass(db, sessionYear, c.id))
      );
      setArchiveSyllabi(perClass.flat());
    } finally {
      setLoadingArchive(false);
    }
  };

  useEffect(() => {
    reloadCentralGazettes();
  }, [db, sessionYear, classId]);

  useEffect(() => {
    if (viewMode === 'archive') {
      loadArchiveSyllabi();
    }
  }, [viewMode, db, sessionYear]);

  const groupedArchive = useMemo(() => {
    const filtered = archiveSyllabi.filter((s) => {
      const clsOk = archiveClassFilter === 'all' || s.className === archiveClassFilter;
      const subOk = archiveSubjectFilter === 'all' || s.subjectName === archiveSubjectFilter;
      return clsOk && subOk;
    });
    const map = new Map<string, { className: string; subjectName: string; items: Syllabus[] }>();
    filtered.forEach((item) => {
      const key = `${item.className}__${item.subjectName}`;
      if (!map.has(key)) {
        map.set(key, { className: item.className, subjectName: item.subjectName, items: [] });
      }
      map.get(key)!.items.push(item);
    });
    return Array.from(map.values()).sort((a, b) => {
      const ca = parseInt(a.className, 10) || 0;
      const cb = parseInt(b.className, 10) || 0;
      if (ca !== cb) return ca - cb;
      return a.subjectName.localeCompare(b.subjectName, 'bn');
    });
  }, [archiveSyllabi, archiveClassFilter, archiveSubjectFilter]);

  const archiveAvailableSubjects = useMemo(() => {
    if (archiveClassFilter !== 'all') return getSubjectsForClass(archiveClassFilter);
    const set = new Set<string>();
    archiveSyllabi.forEach((s) => set.add(s.subjectName));
    return Array.from(set).sort((a, b) => a.localeCompare(b, 'bn'));
  }, [archiveClassFilter, archiveSyllabi]);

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
        calendarContext,
        customInstruction,
      });

      setSelectedChapters(res.chapters);
      setChapterTopics(res.chapterTopics);
      setChapterComments(res.chapterComments);
      setMarksDistribution(res.marksDistribution);
      setTotalMarks(res.totalMarks);
      setQuestionStructureNote(res.questionStructureNote);
      setMonthlyPlan(res.monthlyPlan);
      const enrichedTerms = Array.isArray(res.termBreakdown) && res.termBreakdown.length > 0
        ? enrichTermDates(res.termBreakdown, sessionYear, classId)
        : termBreakdown;
      if (Array.isArray(res.termBreakdown) && res.termBreakdown.length > 0) setTermBreakdown(enrichedTerms);
      setAiSummary(res.aiSummary);
      setPrintScope('single');

      if (db) {
        try {
          await saveSyllabus(db, {
            academicYear: sessionYear,
            examName,
            className: classId,
            subjectName: subject,
            chapters: res.chapters,
            chapterTopics: res.chapterTopics,
            chapterComments: res.chapterComments,
            marksDistribution: res.marksDistribution,
            totalMarks: res.totalMarks,
            questionStructureNote: res.questionStructureNote,
            monthlyPlan: res.monthlyPlan,
            termBreakdown: enrichedTerms,
            aiSummary: res.aiSummary,
          });
          const [allForClass, allYearClass] = await Promise.all([
            listSyllabiForClass(db, sessionYear, classId, examName),
            listSyllabiForClass(db, sessionYear, classId),
          ]);
          setSavedList(allForClass);
          setAllClassSyllabi(allYearClass);
          setLoadedFromSaved(true);
        } catch (saveErr) {
          console.warn('Auto-save after AI generation failed:', saveErr);
        }
      }

      toast({
        title: 'NCTB সিলেবাস তৈরি ও সংরক্ষণ সম্পন্ন! ✨',
        description: `${subject} (${toBengaliNumber(res.chapters.length)}টি অধ্যায়) যুক্ত হয়েছে।`,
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
    if (urlToSave.startsWith('data:') && urlToSave.length > 8_500_000) {
      toast({
        variant: 'destructive',
        title: 'ফাইলটি ৬ মেগাবাইটের বেশি',
        description: 'অনুগ্রহ করে ৬ মেগাবাইটের কম আকারের PDF দিন অথবা Google Drive/সরাসরি PDF লিংক পেস্ট করুন।',
      });
      return;
    }
    setSavingGazette(true);
    try {
      const title = (gazetteTitle.trim() || gazetteFileName || 'জাতীয় পাঠ্যক্রম প্রজ্ঞাপন').trim();
      await saveCentralGazette(db, {
        academicYear: gazetteScopeYear === 'current' ? sessionYear : 'all',
        classId: gazetteScopeClasses.includes('all') || gazetteScopeClasses.length === 0 ? 'all' : gazetteScopeClasses[0],
        classIds: gazetteScopeClasses.includes('all') ? [] : gazetteScopeClasses,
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
            termBreakdown: enrichTermDates(res.termBreakdown || [], sessionYear, classId),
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
            if (Array.isArray(res.termBreakdown) && res.termBreakdown.length > 0) setTermBreakdown(enrichTermDates(res.termBreakdown, sessionYear, classId));
            setAiSummary(res.aiSummary);
          }
        } catch (err) {
          console.warn(`Batch syllabus failed for ${sub}:`, err);
        }
      }
      const [allForClass, allYearClass] = await Promise.all([
        listSyllabiForClass(db, sessionYear, classId, examName),
        listSyllabiForClass(db, sessionYear, classId),
      ]);
      setSavedList(allForClass);
      setAllClassSyllabi(allYearClass);
      toast({
        title: `সব বিষয়ের সিলেবাস সম্পন্ন! (${toBengaliNumber(successCount)}/${toBengaliNumber(subjectsList.length)})`,
        description: `${clsLabel} — ${examName} এর সিলেবাস সংরক্ষিত হয়েছে।`,
      });
    } finally {
      setBatchProgress('');
      setGenerating(false);
    }
  };

  const handleAddCurrentToQueue = () => {
    if (selectedChapters.length === 0) {
      toast({ variant: 'destructive', title: 'কমপক্ষে একটি অধ্যায় সিলেক্ট করুন' });
      return;
    }
    setMultiPlanQueue((prev) => {
      const filtered = prev.filter((item) => !(item.examName === examName && item.subject === subject));
      return [
        ...filtered,
        { id: `${examName}__${subject}`, examName, subject, chapters: [...selectedChapters] },
      ];
    });
    toast({
      title: 'তালিকায় যুক্ত হয়েছে ✓',
      description: `${examName} • ${subject} (${toBengaliNumber(selectedChapters.length)}টি অধ্যায়)`,
    });
  };

  const handleRunMultiPlanBatch = async (customTasks?: { examName: string; subject: string; chapters: string[] }[]) => {
    if (!db || !classId) return;
    let tasks = customTasks || multiPlanQueue.map((q) => ({ examName: q.examName, subject: q.subject, chapters: q.chapters }));
    if (tasks.length === 0 && multiExams.length > 0 && multiSubjects.length > 0) {
      tasks = [];
      for (const ex of multiExams) {
        for (const sub of multiSubjects) {
          tasks.push({ examName: ex, subject: sub, chapters: getChaptersForSubject(classId, sub) });
        }
      }
    }
    if (tasks.length === 0) {
      toast({ variant: 'destructive', title: 'কোনো পরীক্ষা বা বিষয় নির্বাচিত নেই' });
      return;
    }
    setGenerating(true);
    const clsLabel =
      classId === '10'
        ? 'দশম / এসএসসি'
        : `${CLASSES.find((c) => c.id === classId)?.label || classId} শ্রেণি`;
    let successCount = 0;
    try {
      for (let i = 0; i < tasks.length; i++) {
        const task = tasks[i];
        setBatchProgress(`${toBengaliNumber(i + 1)}/${toBengaliNumber(tasks.length)}: ${task.examName} • ${task.subject}`);
        try {
          const chaps = task.chapters.length > 0 ? task.chapters : getChaptersForSubject(classId, task.subject);
          const refs = await fetchClassSubjectReferences(db, classId, task.subject);
          const activeCentral = centralGazettes.filter((g) => g.active && g.pdfUrl);
          const mergedUrls = [...activeCentral.map((g) => g.pdfUrl), ...(gazetteDataUri ? [gazetteDataUri] : []), ...(refs.referencePdfUrls || [])];
          const mergedTitles = [...activeCentral.map((g) => `কেন্দ্রীয় প্রজ্ঞাপন: ${g.title || g.fileName}`), ...(gazetteFileName ? [`গেজেট/সার্কুলার: ${gazetteFileName}`] : []), ...(refs.referenceTitles || [])];
          const res = await generateNctbSyllabus({
            academicYear: sessionYear,
            classId,
            classLabel: clsLabel,
            subject: task.subject,
            examName: task.examName,
            availableChapters: chaps,
            referencePdfUrls: mergedUrls,
            referenceTitles: mergedTitles,
            calendarContext,
            customInstruction: `নির্বাচিত অধ্যায়সমূহ: ${chaps.join(', ')}${customInstruction ? ' | ' + customInstruction : ''}`,
          });
          await saveSyllabus(db, {
            academicYear: sessionYear,
            examName: task.examName,
            className: classId,
            subjectName: task.subject,
            chapters: res.chapters,
            chapterTopics: res.chapterTopics,
            chapterComments: res.chapterComments,
            marksDistribution: res.marksDistribution,
            totalMarks: res.totalMarks,
            questionStructureNote: res.questionStructureNote,
            monthlyPlan: res.monthlyPlan,
            termBreakdown: enrichTermDates(res.termBreakdown || [], sessionYear, classId),
            aiSummary: res.aiSummary,
          });
          successCount += 1;
          if (task.examName === examName && task.subject === subject) {
            setSelectedChapters(res.chapters);
            setChapterTopics(res.chapterTopics);
            setChapterComments(res.chapterComments);
            setMarksDistribution(res.marksDistribution);
            setTotalMarks(res.totalMarks);
            setQuestionStructureNote(res.questionStructureNote);
            setMonthlyPlan(res.monthlyPlan);
            if (Array.isArray(res.termBreakdown) && res.termBreakdown.length > 0) setTermBreakdown(enrichTermDates(res.termBreakdown, sessionYear, classId));
            setAiSummary(res.aiSummary);
          }
        } catch (err) {
          console.warn(`Multi-plan failed for ${task.examName} - ${task.subject}:`, err);
        }
      }
      const [allForClass, allYearClass] = await Promise.all([
        listSyllabiForClass(db, sessionYear, classId, examName),
        listSyllabiForClass(db, sessionYear, classId),
      ]);
      setSavedList(allForClass);
      setAllClassSyllabi(allYearClass);
      if (!customTasks && multiPlanQueue.length > 0) setMultiPlanQueue([]);
      toast({
        title: `একাধিক পরীক্ষা ও বিষয়ের সিলেবাস সম্পন্ন! (${toBengaliNumber(successCount)}/${toBengaliNumber(tasks.length)})`,
        description: `${clsLabel} — সংরক্ষিত হয়েছে।`,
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
      <div className="flex flex-col lg:flex-row lg:items-center lg:justify-between gap-3 no-print">
        <div className="flex items-start sm:items-center gap-2.5 sm:gap-3 min-w-0">
          <Link href="/" className="shrink-0">
            <Button variant="outline" size="icon" className="border-2 border-black h-10 w-10 rounded-lg bg-white">
              <ArrowLeft className="w-4 h-4" />
            </Button>
          </Link>
          <div className="min-w-0">
            <h1 className="text-lg sm:text-2xl font-black text-indigo-950 flex items-start sm:items-center gap-2 leading-snug">
              <BookOpen className="w-5 h-5 sm:w-6 sm:h-6 text-indigo-600 shrink-0 mt-0.5 sm:mt-0" />
              <span>শিক্ষাবর্ষভিত্তিক NCTB ও এসএসসি সিলেবাস নির্মাতা (AI)</span>
            </h1>
            <p className="text-xs font-bold text-slate-500 mt-0.5">
              ৬ষ্ঠ–৯ম শ্রেণি ও এসএসসি পরীক্ষার সেশনভিত্তিক সিলেবাস, প্রশ্নকাঠামো ও মানবণ্টন
            </p>
          </div>
        </div>
        <div className="flex flex-col sm:flex-row sm:flex-wrap lg:flex-nowrap items-stretch sm:items-center gap-2 w-full lg:w-auto">
          <div className="grid grid-cols-2 sm:inline-flex w-full sm:w-auto rounded-lg border-2 border-black overflow-hidden bg-white shrink-0">
            <button
              type="button"
              onClick={() => setViewMode('builder')}
              className={`px-3 h-10 text-xs font-black whitespace-nowrap transition-colors ${viewMode === 'builder' ? 'bg-indigo-700 text-white' : 'bg-white text-slate-800 hover:bg-slate-100'}`}
            >
              সিলেবাস তৈরি (AI)
            </button>
            <button
              type="button"
              onClick={() => setViewMode('archive')}
              className={`px-3 h-10 text-xs font-black border-l-2 border-black whitespace-nowrap transition-colors ${viewMode === 'archive' ? 'bg-purple-700 text-white' : 'bg-white text-slate-800 hover:bg-slate-100'}`}
            >
              সংরক্ষিত সিলেবাস দেখুন
            </button>
          </div>
          <div className="grid grid-cols-2 sm:flex sm:flex-wrap lg:flex-nowrap items-center gap-2 w-full sm:w-auto">
            {allClassSubjectsGrouped.length > 0 && (
              <Button
                type="button"
                variant="outline"
                onClick={() => setPrintScope((p) => (p === 'all_subjects' ? 'single' : 'all_subjects'))}
                className={`col-span-2 sm:col-span-1 w-full sm:w-auto rounded-lg border-2 border-black font-black gap-1.5 min-h-10 h-auto py-2 text-xs leading-tight text-center whitespace-normal sm:whitespace-nowrap ${printScope === 'all_subjects' ? 'bg-amber-300 text-black hover:bg-amber-400' : 'bg-white text-indigo-900 hover:bg-indigo-50'}`}
              >
                <Layers className="w-4 h-4 shrink-0" />
                {printScope === 'all_subjects'
                  ? 'একক বিষয় দেখুন'
                  : `শ্রেণির সব বিষয় একসাথে (${toBengaliNumber(allClassSubjectsGrouped.length)})`}
              </Button>
            )}
            <Button
              type="button"
              variant="outline"
              onClick={() => window.print()}
              className="w-full sm:w-auto rounded-lg border-2 border-black font-black gap-1.5 h-10 text-xs bg-white text-slate-900 hover:bg-slate-100 whitespace-nowrap"
            >
              <Printer className="w-4 h-4 shrink-0" /> প্রিন্ট করুন
            </Button>
            <Button
              type="button"
              onClick={handleSaveSyllabus}
              disabled={saving || selectedChapters.length === 0}
              className="w-full sm:w-auto rounded-lg bg-emerald-600 hover:bg-emerald-700 text-white border-2 border-black font-black gap-1.5 h-10 text-xs whitespace-nowrap"
            >
              {saving ? <Loader2 className="w-4 h-4 animate-spin shrink-0" /> : <Save className="w-4 h-4 shrink-0" />}
              সংরক্ষণ করুন
            </Button>
          </div>
        </div>
      </div>

      {/* Saved Syllabi Archive Viewer (Filter by Class & Subject, View & Print) */}
      {viewMode === 'archive' && (
        <Card className="border-2 border-black shadow-md no-print overflow-hidden">
          <CardHeader className="py-3 px-4 bg-purple-50 border-b-2 border-black space-y-3">
            <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-2">
              <CardTitle className="text-sm font-black text-purple-950 flex items-center gap-1.5">
                <FileText className="w-4 h-4 text-purple-700 shrink-0" />
                <span>সংরক্ষিত সিলেবাস তালিকা ({toBengaliNumber(groupedArchive.length)}টি বিষয়)</span>
              </CardTitle>
              {allClassSubjectsGrouped.length > 0 && (
                <Button
                  type="button"
                  size="sm"
                  onClick={() => {
                    setPrintScope('all_subjects');
                    setTimeout(() => window.print(), 200);
                  }}
                  className="w-full sm:w-auto min-h-9 h-auto py-1.5 px-3 rounded-lg bg-indigo-700 hover:bg-indigo-800 text-white border-2 border-black font-black text-xs gap-1.5 leading-tight text-center whitespace-normal sm:whitespace-nowrap"
                >
                  <Printer className="w-3.5 h-3.5 shrink-0" />
                  {classDisplay} — সব বিষয় একসাথে প্রিন্ট ({toBengaliNumber(allClassSubjectsGrouped.length)})
                </Button>
              )}
            </div>
            <div className="grid grid-cols-2 sm:flex sm:flex-wrap items-center gap-2">
              <Select value={sessionYear} onValueChange={setSessionYear}>
                <SelectTrigger className="h-9 w-full sm:w-28 rounded-lg border-2 border-black bg-white font-bold text-xs">
                  <SelectValue />
                </SelectTrigger>
                <SelectContent className="font-kalpurush border-2 border-black">
                  {yearOptions.map((y) => (
                    <SelectItem key={y} value={y} className="font-bold text-xs">
                      {toBengaliNumber(y)}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
              <Select value={archiveClassFilter} onValueChange={(v) => { setArchiveClassFilter(v); setArchiveSubjectFilter('all'); }}>
                <SelectTrigger className="h-9 w-full sm:w-40 rounded-lg border-2 border-black bg-white font-bold text-xs">
                  <SelectValue />
                </SelectTrigger>
                <SelectContent className="font-kalpurush border-2 border-black">
                  <SelectItem value="all" className="font-bold text-xs">সকল শ্রেণি</SelectItem>
                  {CLASSES.map((c) => (
                    <SelectItem key={c.id} value={c.id} className="font-bold text-xs">
                      {c.id === '10' ? '১০ম শ্রেণি / এসএসসি' : `${c.label} শ্রেণি`}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
              <Select value={archiveSubjectFilter} onValueChange={setArchiveSubjectFilter}>
                <SelectTrigger className="col-span-2 sm:col-span-1 h-9 w-full sm:w-48 rounded-lg border-2 border-black bg-white font-bold text-xs">
                  <SelectValue />
                </SelectTrigger>
                <SelectContent className="font-kalpurush border-2 border-black max-h-64">
                  <SelectItem value="all" className="font-bold text-xs">সকল বিষয়</SelectItem>
                  {archiveAvailableSubjects.map((sub) => (
                    <SelectItem key={sub} value={sub} className="font-bold text-xs">
                      {sub}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>
          </CardHeader>
          <CardContent className="p-4">
            {loadingArchive ? (
              <div className="py-8 text-center text-xs font-bold text-slate-500 flex items-center justify-center gap-2">
                <Loader2 className="w-4 h-4 animate-spin" /> সংরক্ষিত সিলেবাস লোড হচ্ছে...
              </div>
            ) : groupedArchive.length === 0 ? (
              <div className="py-8 text-center text-xs font-bold text-slate-500">
                নির্বাচিত শ্রেণি ও বিষয়ের কোনো সংরক্ষিত সিলেবাস পাওয়া যায়নি।
              </div>
            ) : (
              <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-3">
                {groupedArchive.map((grp) => {
                  const clsLabel = grp.className === '10'
                    ? '১০ম শ্রেণি / এসএসসি'
                    : `${CLASSES.find((c) => c.id === grp.className)?.label || grp.className} শ্রেণি`;
                  const isActive = classId === grp.className && subject === grp.subjectName;
                  return (
                    <div
                      key={`${grp.className}__${grp.subjectName}`}
                      className={`p-3 rounded-xl border-2 space-y-2.5 transition-colors ${
                        isActive ? 'border-purple-700 bg-purple-50/70' : 'border-slate-300 bg-white hover:border-indigo-400'
                      }`}
                    >
                      <div className="flex items-start justify-between gap-2">
                        <div className="min-w-0">
                          <div className="text-[11px] font-black text-indigo-700">{clsLabel}</div>
                          <div className="text-sm font-black text-slate-900 truncate">{grp.subjectName}</div>
                        </div>
                        <span className="shrink-0 px-2.5 py-0.5 rounded-full bg-emerald-100 border border-emerald-400 text-[10px] font-black text-emerald-900">
                          {toBengaliNumber(grp.items.length)}টি পরীক্ষা
                        </span>
                      </div>
                      <div className="flex flex-wrap gap-1.5">
                        {grp.items.map((it) => (
                          <span
                            key={it.id || it.examName}
                            className="inline-flex items-center gap-1 px-2 py-1 rounded-md bg-slate-100 border border-slate-300 text-[10px] font-bold text-slate-800"
                          >
                            <button
                              type="button"
                              onClick={() => {
                                setClassId(grp.className);
                                setSubject(grp.subjectName);
                                setExamName(it.examName);
                                setShowCombinedExams(false);
                                setPrintScope('single');
                              }}
                              className="hover:text-indigo-700"
                            >
                              {it.examName} ({toBengaliNumber(it.chapters?.length || 0)})
                            </button>
                            <button
                              type="button"
                              title="এই পরীক্ষার সিলেবাস মুছুন"
                              onClick={async (e) => {
                                e.stopPropagation();
                                if (!db || !it.id) return;
                                if (!window.confirm(`"${grp.subjectName} — ${it.examName}" সিলেবাসটি মুছে ফেলবেন?`)) return;
                                await deleteSyllabus(db, it.id);
                                toast({ title: 'সিলেবাস মুছে ফেলা হয়েছে ✓' });
                                await loadArchiveSyllabi();
                                await loadCurrentSyllabus();
                              }}
                              className="text-rose-600 hover:text-rose-800 font-black px-0.5 leading-none"
                            >
                              ×
                            </button>
                          </span>
                        ))}
                      </div>
                      <div className="flex items-center gap-1.5 pt-1">
                        <Button
                          type="button"
                          size="sm"
                          onClick={() => {
                            setClassId(grp.className);
                            setSubject(grp.subjectName);
                            setExamName(grp.items[0]?.examName || examName);
                            setShowCombinedExams(true);
                            setPrintScope('single');
                            setTimeout(() => {
                              document.querySelector('.print-area')?.scrollIntoView({ behavior: 'smooth', block: 'start' });
                            }, 80);
                          }}
                          className="flex-1 h-9 px-3 rounded-lg text-xs font-black bg-indigo-700 hover:bg-indigo-800 text-white border-2 border-black whitespace-nowrap"
                        >
                          দেখুন
                        </Button>
                        <Button
                          type="button"
                          size="sm"
                          variant="outline"
                          onClick={() => {
                            setClassId(grp.className);
                            setSubject(grp.subjectName);
                            setExamName(grp.items[0]?.examName || examName);
                            setShowCombinedExams(true);
                            setPrintScope('single');
                            setTimeout(() => window.print(), 250);
                          }}
                          className="h-9 px-3 rounded-lg text-xs font-black border-2 border-black bg-white text-slate-900 hover:bg-slate-100 gap-1 whitespace-nowrap"
                        >
                          <Printer className="w-3.5 h-3.5 shrink-0" /> প্রিন্ট
                        </Button>
                        <Button
                          type="button"
                          size="sm"
                          variant="outline"
                          onClick={() => {
                            setClassId(grp.className);
                            setSubject(grp.subjectName);
                            setExamName(grp.items[0]?.examName || examName);
                            setPrintScope('single');
                            setViewMode('builder');
                          }}
                          className="h-9 px-3 rounded-lg text-xs font-black border-2 border-black bg-white text-indigo-900 hover:bg-indigo-50 whitespace-nowrap"
                        >
                          এডিট
                        </Button>
                        <Button
                          type="button"
                          size="sm"
                          variant="outline"
                          title="এই বিষয়ের সব সিলেবাস মুছুন"
                          aria-label="এই বিষয়ের সব সিলেবাস মুছুন"
                          onClick={async () => {
                            if (!db) return;
                            if (!window.confirm(`"${clsLabel} — ${grp.subjectName}" এর সংরক্ষিত সব সিলেবাস (${grp.items.length}টি) মুছে ফেলবেন?`)) return;
                            await Promise.all(grp.items.filter((it) => it.id).map((it) => deleteSyllabus(db, it.id!)));
                            toast({ title: 'বিষয়ের সিলেবাস মুছে ফেলা হয়েছে ✓' });
                            await loadArchiveSyllabi();
                            await loadCurrentSyllabus();
                          }}
                          className="h-9 w-9 p-0 shrink-0 rounded-lg text-xs font-black border-2 border-rose-500 text-rose-600 hover:bg-rose-50 bg-white"
                        >
                          <Trash2 className="w-4 h-4" />
                        </Button>
                      </div>
                    </div>
                  );
                })}
              </div>
            )}
          </CardContent>
        </Card>
      )}

      {viewMode === 'builder' && (
      <>
      {/* Controls Card */}
      <Card className="border-2 border-black shadow-md no-print">
        <CardHeader className="py-3 px-4 bg-indigo-50 border-b-2 border-black">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <CardTitle className="text-sm font-black text-indigo-950">
              সেশন, শ্রেণি, পরীক্ষা ও বিষয় নির্বাচন
            </CardTitle>
            {loadedFromSaved && (
              <span className="px-2.5 py-0.5 rounded-full bg-emerald-100 border border-emerald-500 text-[11px] font-black text-emerald-900">
                ✓ পূর্বে সংরক্ষিত সিলেবাস লোড হয়েছে (এডিট ও প্রিন্ট করা যাবে)
              </span>
            )}
          </div>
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
              <Select value={subject} onValueChange={(v) => { setSubject(v); setPrintScope('single'); }}>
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
              <Button
                type="button"
                variant="outline"
                onClick={() => setShowMultiBatch((v) => !v)}
                className={`h-10 px-3 border-2 border-black font-black text-xs ${showMultiBatch ? 'bg-amber-100 text-amber-950' : 'bg-white'}`}
              >
                একাধিক পরীক্ষা ও বিষয় ({toBengaliNumber(multiPlanQueue.length)})
              </Button>
            </div>
          </div>

          {/* Multi-Exam & Multi-Subject Planner Panel */}
          {(showMultiBatch || multiPlanQueue.length > 0) && (
            <div className="p-3 rounded-xl border-2 border-indigo-300 bg-indigo-50/60 space-y-3">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div className="text-xs font-black text-indigo-950">
                  একাধিক পরীক্ষা ও একাধিক বিষয় একসাথে তৈরি করুন (অথবা নিচে অধ্যায় বেছে কিউতে যোগ করুন)
                </div>
                {multiPlanQueue.length > 0 && (
                  <Button
                    type="button"
                    size="sm"
                    disabled={generating}
                    onClick={() => handleRunMultiPlanBatch()}
                    className="h-8 bg-emerald-600 hover:bg-emerald-700 text-white border border-black font-black text-xs gap-1"
                  >
                    <Sparkles className="w-3.5 h-3.5" />
                    কিউয়ের সব সিলেবাস তৈরি ({toBengaliNumber(multiPlanQueue.length)})
                  </Button>
                )}
              </div>

              {multiPlanQueue.length > 0 && (
                <div className="flex flex-wrap gap-1.5">
                  {multiPlanQueue.map((q) => (
                    <span
                      key={q.id}
                      className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full bg-white border border-indigo-400 text-[11px] font-black text-indigo-950"
                    >
                      <span>{q.examName} • {q.subject} ({toBengaliNumber(q.chapters.length)}টি অধ্যায়)</span>
                      <button
                        type="button"
                        onClick={() => setMultiPlanQueue((prev) => prev.filter((item) => item.id !== q.id))}
                        className="text-rose-600 hover:text-rose-800"
                      >
                        ×
                      </button>
                    </span>
                  ))}
                </div>
              )}

              {showMultiBatch && (
                <div className="grid grid-cols-1 lg:grid-cols-2 gap-3 pt-2 border-t border-indigo-200">
                  <div className="space-y-1.5">
                    <div className="flex items-center justify-between">
                      <span className="text-[11px] font-black text-slate-800">১. পরীক্ষাসমূহ বাছাই করুন:</span>
                      <button
                        type="button"
                        onClick={() => setMultiExams(multiExams.length === examOptions.length ? [] : [...examOptions])}
                        className="text-[11px] font-black text-indigo-700 hover:underline"
                      >
                        {multiExams.length === examOptions.length ? 'সব মুছুন' : 'সব পরীক্ষা'}
                      </button>
                    </div>
                    <div className="flex flex-wrap gap-1.5">
                      {examOptions.map((ex) => {
                        const checked = multiExams.includes(ex);
                        return (
                          <label key={ex} className={`inline-flex items-center gap-1.5 px-2 py-1 rounded-md border text-[11px] font-bold cursor-pointer ${checked ? 'bg-indigo-600 text-white border-indigo-700' : 'bg-white border-slate-300'}`}>
                            <input
                              type="checkbox"
                              checked={checked}
                              onChange={(e) =>
                                setMultiExams((prev) =>
                                  e.target.checked ? [...prev, ex] : prev.filter((x) => x !== ex)
                                )
                              }
                              className="sr-only"
                            />
                            <span>{checked ? '✓ ' : ''}{ex}</span>
                          </label>
                        );
                      })}
                    </div>
                  </div>

                  <div className="space-y-1.5">
                    <div className="flex items-center justify-between">
                      <span className="text-[11px] font-black text-slate-800">২. বিষয়সমূহ বাছাই করুন ({toBengaliNumber(multiSubjects.length)}/{toBengaliNumber(subjectsList.length)}):</span>
                      <button
                        type="button"
                        onClick={() => setMultiSubjects(multiSubjects.length === subjectsList.length ? [] : [...subjectsList])}
                        className="text-[11px] font-black text-indigo-700 hover:underline"
                      >
                        {multiSubjects.length === subjectsList.length ? 'সব মুছুন' : 'সব বিষয়'}
                      </button>
                    </div>
                    <div className="flex flex-wrap gap-1.5 max-h-28 overflow-y-auto">
                      {subjectsList.map((sub) => {
                        const checked = multiSubjects.includes(sub);
                        return (
                          <label key={sub} className={`inline-flex items-center gap-1 px-2 py-1 rounded-md border text-[11px] font-bold cursor-pointer ${checked ? 'bg-purple-600 text-white border-purple-700' : 'bg-white border-slate-300'}`}>
                            <input
                              type="checkbox"
                              checked={checked}
                              onChange={(e) =>
                                setMultiSubjects((prev) =>
                                  e.target.checked ? [...prev, sub] : prev.filter((x) => x !== sub)
                                )
                              }
                              className="sr-only"
                            />
                            <span>{checked ? '✓ ' : ''}{sub}</span>
                          </label>
                        );
                      })}
                    </div>
                    <div className="pt-1 flex justify-end">
                      <Button
                        type="button"
                        size="sm"
                        disabled={generating || multiExams.length === 0 || multiSubjects.length === 0}
                        onClick={() => {
                          const tasks: { examName: string; subject: string; chapters: string[] }[] = [];
                          multiExams.forEach((ex) => {
                            multiSubjects.forEach((sub) => {
                              tasks.push({ examName: ex, subject: sub, chapters: getChaptersForSubject(classId, sub) });
                            });
                          });
                          handleRunMultiPlanBatch(tasks);
                        }}
                        className="h-8 bg-indigo-700 hover:bg-indigo-800 text-white border border-black font-black text-xs gap-1"
                      >
                        <Sparkles className="w-3.5 h-3.5" />
                        নির্বাচিত {toBengaliNumber(multiExams.length)} পরীক্ষা × {toBengaliNumber(multiSubjects.length)} বিষয় AI দিয়ে তৈরি
                      </Button>
                    </div>
                  </div>
                </div>
              )}
            </div>
          )}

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

                <div className="flex flex-wrap items-center gap-1 bg-white border border-slate-300 rounded px-1.5 py-0.5">
                  <button
                    type="button"
                    onClick={() => setGazetteScopeClasses(['all'])}
                    className={`px-1.5 py-0.5 rounded text-[10px] font-black ${gazetteScopeClasses.includes('all') ? 'bg-indigo-600 text-white' : 'text-slate-700 hover:bg-slate-100'}`}
                  >
                    সকল শ্রেণি
                  </button>
                  {CLASSES.map((c) => {
                    const active = !gazetteScopeClasses.includes('all') && gazetteScopeClasses.includes(c.id);
                    return (
                      <button
                        key={c.id}
                        type="button"
                        onClick={() => {
                          setGazetteScopeClasses((prev) => {
                            const base = prev.filter((x) => x !== 'all');
                            const next = base.includes(c.id) ? base.filter((x) => x !== c.id) : [...base, c.id];
                            return next.length === 0 ? ['all'] : next;
                          });
                        }}
                        className={`px-1.5 py-0.5 rounded text-[10px] font-black ${active ? 'bg-indigo-600 text-white' : 'text-slate-700 hover:bg-slate-100'}`}
                      >
                        {c.label}
                      </button>
                    );
                  })}
                </div>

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
                <div className="pt-1.5 border-t border-indigo-200 space-y-1">
                  <div className="text-[10px] font-black text-indigo-900">
                    টিক দেওয়া প্রজ্ঞাপন অনুযায়ী মানবণ্টন ও সিলেবাস তৈরি হবে ({toBengaliNumber(centralGazettes.filter((g) => g.active).length)}/{toBengaliNumber(centralGazettes.length)} সক্রিয়):
                  </div>
                  <div className="flex flex-wrap gap-1.5">
                    {centralGazettes.map((g) => (
                      <div
                        key={g.id}
                        className={`inline-flex items-center gap-1.5 px-2 py-1 rounded-md border text-[11px] font-bold ${
                          g.active ? 'bg-emerald-50 border-emerald-500 text-emerald-950' : 'bg-white border-slate-300 text-slate-500'
                        }`}
                      >
                        <label className="inline-flex items-center gap-1.5 cursor-pointer font-black select-none">
                          <Checkbox
                            checked={g.active}
                            onCheckedChange={async (checked) => {
                              if (!db) return;
                              await toggleCentralGazette(db, g.id, Boolean(checked));
                              reloadCentralGazettes();
                            }}
                          />
                          <span>{g.title}</span>
                        </label>
                        <button
                          type="button"
                          onClick={async () => {
                            if (!db) return;
                            await deleteCentralGazette(db, g.id);
                            reloadCentralGazettes();
                          }}
                          className="text-rose-500 hover:text-rose-700 ml-0.5"
                          title="মুছে ফেলুন"
                        >
                          <Trash2 className="w-3 h-3" />
                        </button>
                      </div>
                    ))}
                  </div>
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

          {/* All Exams for Selected Class + Subject in One Place */}
          <div className="pt-2 border-t border-slate-200 flex flex-wrap items-center justify-between gap-2 text-xs">
            <div className="flex flex-wrap items-center gap-1.5">
              <span className="font-black text-purple-900 mr-1">
                "{subject}" বিষয়ের সকল পরীক্ষার সিলেবাস ({toBengaliNumber(subjectAllExamSyllabi.length)}):
              </span>
              {subjectAllExamSyllabi.length === 0 ? (
                <span className="text-slate-400 font-bold">এই বিষয়ের কোনো পরীক্ষার সিলেবাস এখনো সংরক্ষিত হয়নি।</span>
              ) : (
                subjectAllExamSyllabi.map((item) => (
                  <button
                    key={item.id || item.examName}
                    type="button"
                    onClick={() => setExamName(item.examName)}
                    className={`px-2 py-0.5 rounded-lg border text-[11px] font-bold cursor-pointer ${
                      examName === item.examName
                        ? 'bg-purple-700 text-white border-purple-800'
                        : 'bg-purple-50 text-purple-900 border-purple-300 hover:bg-purple-100'
                    }`}
                  >
                    ✓ {item.examName} ({toBengaliNumber(item.chapters?.length || 0)} অধ্যায়)
                  </button>
                ))
              )}
            </div>
            {subjectAllExamSyllabi.length > 1 && (
              <div className="inline-flex rounded-lg border border-black overflow-hidden">
                <button
                  type="button"
                  onClick={() => setShowCombinedExams(true)}
                  className={`px-2.5 py-1 text-[11px] font-black ${showCombinedExams ? 'bg-indigo-700 text-white' : 'bg-white text-slate-700'}`}
                >
                  সব পরীক্ষা একসাথে ({toBengaliNumber(subjectAllExamSyllabi.length)})
                </button>
                <button
                  type="button"
                  onClick={() => setShowCombinedExams(false)}
                  className={`px-2.5 py-1 text-[11px] font-black border-l border-black ${!showCombinedExams ? 'bg-indigo-700 text-white' : 'bg-white text-slate-700'}`}
                >
                  শুধু বর্তমান পরীক্ষা
                </button>
              </div>
            )}
          </div>
        </CardContent>
      </Card>

      {/* Editable Builder (No-Print) */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-4 no-print">
        {/* Chapter Checklist */}
        <Card className="border-2 border-black">
          <CardHeader className="py-2.5 px-4 bg-slate-100 border-b-2 border-black flex flex-wrap items-center justify-between gap-2">
            <CardTitle className="text-sm font-black flex items-center gap-1.5">
              <CheckSquare className="w-4 h-4 text-indigo-600" />
              অধ্যায় তালিকা ও নির্বাচন ({toBengaliNumber(selectedChapters.length)}/{toBengaliNumber(availableChapters.length)})
            </CardTitle>
            <div className="flex flex-wrap items-center gap-2">
              {availableChapters.length > 0 && (
                <>
                  <button
                    type="button"
                    onClick={() => {
                      const remaining = availableChapters.filter((ch) => !chapterPrevExamsMap.has(ch));
                      setSelectedChapters(remaining);
                    }}
                    className="text-[11px] font-black text-emerald-700 hover:underline"
                    title="আগের পরীক্ষায় দেওয়া হয়নি এমন অধ্যায়গুলো সিলেক্ট করুন"
                  >
                    বাকি অধ্যায় নিন
                  </button>
                  <button
                    type="button"
                    onClick={() =>
                      setSelectedChapters(
                        selectedChapters.length === availableChapters.length ? [] : [...availableChapters]
                      )
                    }
                    className="text-[11px] font-black text-indigo-700 hover:underline"
                  >
                    {selectedChapters.length === availableChapters.length ? 'সব মুছুন' : 'সব অধ্যায় নিন'}
                  </button>
                </>
              )}
              <Button
                type="button"
                size="sm"
                onClick={handleAddCurrentToQueue}
                disabled={selectedChapters.length === 0}
                className="h-7 px-2 text-[11px] font-black bg-amber-500 hover:bg-amber-600 text-black border border-black"
              >
                + কিউতে যোগ
              </Button>
            </div>
          </CardHeader>
          <CardContent className="p-3 max-h-96 overflow-y-auto space-y-2">
            {(availableChapters.length > 0 ? availableChapters : selectedChapters).map((ch) => {
              const checked = selectedChapters.includes(ch);
              const topics = chapterTopics[ch] || [];
              const prevExams = chapterPrevExamsMap.get(ch) || [];
              return (
                <div
                  key={ch}
                  className={`p-2 rounded-lg border ${
                    checked
                      ? 'bg-indigo-50/70 border-indigo-300'
                      : prevExams.length > 0
                        ? 'bg-amber-50/50 border-amber-200'
                        : 'bg-white border-slate-200'
                  } space-y-1`}
                >
                  <label className="flex items-start gap-2 cursor-pointer text-xs font-black text-slate-900">
                    <Checkbox
                      checked={checked}
                      onCheckedChange={(v) =>
                        setSelectedChapters((prev) =>
                          v ? (prev.includes(ch) ? prev : [...prev, ch]) : prev.filter((x) => x !== ch)
                        )
                      }
                      className="mt-0.5"
                    />
                    <div className="flex-1 flex flex-wrap items-center gap-1.5">
                      {/^গদ্য[:ঃ]/.test(ch) && (
                        <span className="inline-flex items-center px-1.5 py-0.5 rounded bg-emerald-100 border border-emerald-400 text-[10px] font-black text-emerald-900">
                          গদ্য
                        </span>
                      )}
                      {/^কবিতা[:ঃ]/.test(ch) && (
                        <span className="inline-flex items-center px-1.5 py-0.5 rounded bg-purple-100 border border-purple-400 text-[10px] font-black text-purple-900">
                          কবিতা
                        </span>
                      )}
                      {/^সহপাঠ[:ঃ]/.test(ch) && (
                        <span className="inline-flex items-center px-1.5 py-0.5 rounded bg-sky-100 border border-sky-400 text-[10px] font-black text-sky-900">
                          সহপাঠ
                        </span>
                      )}
                      <span>{ch.replace(/^(গদ্য|কবিতা|সহপাঠ)[:ঃ]\s*/, '')}</span>
                      {prevExams.map((pe) => (
                        <span
                          key={pe}
                          className="inline-flex items-center px-1.5 py-0.5 rounded bg-amber-100 border border-amber-400 text-[10px] font-black text-amber-900"
                        >
                          ✓ {pe}-এ দেওয়া হয়েছে
                        </span>
                      ))}
                    </div>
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
            পরীক্ষাভিত্তিক সিলেবাস বিভাজন ও পরীক্ষার সম্ভাব্য তারিখ (শুরু ও শেষ)
          </CardTitle>
          <Button
            type="button"
            size="sm"
            variant="outline"
            onClick={() =>
              setTermBreakdown((prev) => [
                ...prev,
                { termName: '', examStartDate: '', examEndDate: '', chapters: [], topics: '', marksNote: '' },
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
                <div className="sm:col-span-4 grid grid-cols-2 gap-1.5">
                  <div className="space-y-1">
                    <label className="text-[10px] font-black text-purple-800 block">শুরুর সম্ভাব্য তারিখ</label>
                    <Input
                      type="date"
                      value={term.examStartDate || ''}
                      onChange={(e) =>
                        setTermBreakdown((prev) =>
                          prev.map((t, i) => (i === idx ? { ...t, examStartDate: e.target.value } : t))
                        )
                      }
                      className="h-8 text-[11px] font-bold bg-white border-purple-400 px-1.5"
                    />
                  </div>
                  <div className="space-y-1">
                    <label className="text-[10px] font-black text-purple-800 block">শেষের সম্ভাব্য তারিখ</label>
                    <Input
                      type="date"
                      value={term.examEndDate || ''}
                      onChange={(e) =>
                        setTermBreakdown((prev) =>
                          prev.map((t, i) => (i === idx ? { ...t, examEndDate: e.target.value } : t))
                        )
                      }
                      className="h-8 text-[11px] font-bold bg-white border-purple-400 px-1.5"
                    />
                  </div>
                </div>
                <div className="sm:col-span-2 space-y-1">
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

      </>
      )}

      {/* Printable Official Syllabus Sheet */}
      <div className="print-area bg-white border-2 border-black rounded-xl p-6 print:border-0 print:p-0 space-y-4">
        {printScope === 'all_subjects' && allClassSubjectsGrouped.length > 0 ? (
          <div className="space-y-6">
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
                  শিক্ষাবর্ষ {toBengaliNumber(sessionYear)} — {classDisplay} (সকল বিষয়ের পূর্ণাঙ্গ সিলেবাস)
                </div>
                <div className="text-xs font-black mt-0.5 text-black">
                  মোট সংরক্ষিত বিষয়: {toBengaliNumber(allClassSubjectsGrouped.length)}টি
                </div>
              </div>
            </div>

            {allClassSubjectsGrouped.map((grp, grpIdx) => {
              const primaryMarksItem = grp.exams.find((e) => (e.marksDistribution?.length ?? 0) > 0) || grp.exams[0];
              const subjMarks = primaryMarksItem?.totalMarks || 100;
              const subjDist = primaryMarksItem?.marksDistribution || [];
              return (
                <div key={grp.subjectName} className="space-y-2 border-b-2 border-dashed border-slate-400 pb-4 last:border-b-0 break-inside-avoid">
                  <div className="bg-slate-100 border border-black px-3 py-1.5 text-black flex flex-wrap items-center justify-between gap-2">
                    <h3 className="text-sm font-black">
                      {toBengaliNumber(grpIdx + 1)}. বিষয়: {grp.subjectName}
                    </h3>
                    <div className="text-[11px] font-bold">
                      পূর্ণমান: {toBengaliNumber(subjMarks)}
                      {subjDist.length > 0 && (
                        <span> ({subjDist.map((m) => `${m.label}: ${toBengaliNumber(m.marks)}`).join(' | ')})</span>
                      )}
                    </div>
                  </div>
                  <table className="w-full border-collapse text-xs">
                    <thead>
                      <tr className="bg-slate-50">
                        <th className="border border-black p-2 w-40 text-left">পরীক্ষার নাম</th>
                        <th className="border border-black p-2 w-36 text-center">সম্ভাব্য তারিখ (শুরু–শেষ)</th>
                        <th className="border border-black p-2 text-left">নির্ধারিত অধ্যায় ও টপিক</th>
                      </tr>
                    </thead>
                    <tbody>
                      {grp.exams.map((exItem) => {
                        const defDates = resolveTermDates(exItem.examName, sessionYear, classId);
                        const startDt = exItem.termBreakdown?.find((t) => t.examStartDate)?.examStartDate || defDates.startDate;
                        const endDt = exItem.termBreakdown?.find((t) => t.examEndDate)?.examEndDate || defDates.endDate;
                        return (
                          <tr key={exItem.id || exItem.examName}>
                            <td className="border border-black p-2 font-black align-top">{exItem.examName}</td>
                            <td className="border border-black p-2 text-center font-bold align-top">
                              {startDt ? (
                                <div>
                                  <div>{toBengaliNumber(startDt)}</div>
                                  {endDt && <div className="text-[10px] text-slate-600">থেকে {toBengaliNumber(endDt)}</div>}
                                </div>
                              ) : (
                                'নির্ধারিত হয়নি'
                              )}
                            </td>
                            <td className="border border-black p-2 align-top leading-relaxed">
                              {(exItem.chapters || []).map((ch, cIdx) => (
                                <span key={ch} className="inline">
                                  <span className="font-black">{toBengaliNumber(cIdx + 1)}. {ch}</span>
                                  {(exItem.chapterTopics?.[ch]?.length ?? 0) > 0 && (
                                    <span className="text-slate-700"> ({exItem.chapterTopics?.[ch]?.join(', ')})</span>
                                  )}
                                  {cIdx < (exItem.chapters?.length || 0) - 1 ? <span className="mx-1.5 text-slate-400">•</span> : null}
                                </span>
                              ))}
                            </td>
                          </tr>
                        );
                      })}
                    </tbody>
                  </table>

                  {/* Full Marks Distribution & Question Structure (Once per subject) */}
                  {(subjDist.length > 0 || primaryMarksItem?.questionStructureNote) && (
                    <div className="border border-black bg-slate-50/40 p-2 space-y-1.5">
                      <div className="flex flex-wrap items-center justify-between gap-2 text-xs font-black text-black">
                        <span>প্রশ্নকাঠামো ও মানবণ্টন ({grp.subjectName}):</span>
                        <span>মোট পূর্ণমান: {toBengaliNumber(subjMarks)}</span>
                      </div>
                      {primaryMarksItem?.questionStructureNote && (
                        <p className="text-[11px] font-bold text-slate-800 leading-snug">
                          {primaryMarksItem.questionStructureNote}
                        </p>
                      )}
                      {subjDist.length > 0 && (
                        <table className="w-full border-collapse text-[11px] bg-white">
                          <thead>
                            <tr className="bg-slate-100">
                              <th className="border border-black px-2 py-1 text-left">প্রশ্নের অংশ</th>
                              <th className="border border-black px-2 py-1 w-20 text-center">নম্বর</th>
                              <th className="border border-black px-2 py-1 text-left">বিস্তারিত কাঠামো</th>
                            </tr>
                          </thead>
                          <tbody>
                            {subjDist.map((m, mi) => (
                              <tr key={mi}>
                                <td className="border border-black px-2 py-1 font-black">{m.label}</td>
                                <td className="border border-black px-2 py-1 text-center font-black">{toBengaliNumber(m.marks)}</td>
                                <td className="border border-black px-2 py-1">{m.details || ''}</td>
                              </tr>
                            ))}
                          </tbody>
                        </table>
                      )}
                    </div>
                  )}
                </div>
              );
            })}
          </div>
        ) : (
          <>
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
              {showCombinedExams && subjectAllExamSyllabi.length > 1
                ? `শিক্ষাবর্ষ ${toBengaliNumber(sessionYear)} — ${subject} (সকল পরীক্ষার সমন্বিত সিলেবাস)`
                : `শিক্ষাবর্ষ ${toBengaliNumber(sessionYear)} — ${examName} সিলেবাস ও প্রশ্নকাঠামো`}
            </div>
            <div className="text-xs font-black mt-0.5 text-black">
              শ্রেণি: {classDisplay} | বিষয়: {subject} | পূর্ণমান: {toBengaliNumber(totalMarks)}
            </div>
          </div>
        </div>

        {/* Unified Summary of All Exams for the Same Class & Subject (even if created separately) */}
        {showCombinedExams && subjectAllExamSyllabi.length > 1 && (
          <div className="space-y-3">
            <div>
              <h3 className="text-sm font-black mb-1.5 text-black">
                সকল পরীক্ষার সমন্বিত সিলেবাস ({subject} — মোট {toBengaliNumber(subjectAllExamSyllabi.length)}টি পরীক্ষা):
              </h3>
              <table className="w-full border-collapse text-xs">
                <thead>
                  <tr className="bg-slate-100">
                    <th className="border border-black p-2 w-40 text-left">পরীক্ষার নাম</th>
                    <th className="border border-black p-2 w-36 text-center">সম্ভাব্য তারিখ (শুরু–শেষ)</th>
                    <th className="border border-black p-2 text-left">নির্ধারিত অধ্যায় ও টপিক</th>
                  </tr>
                </thead>
                <tbody>
                  {subjectAllExamSyllabi.map((exItem) => {
                    const defDates = resolveTermDates(exItem.examName, sessionYear, classId);
                    const startDt = exItem.termBreakdown?.find((t) => t.examStartDate)?.examStartDate || defDates.startDate;
                    const endDt = exItem.termBreakdown?.find((t) => t.examEndDate)?.examEndDate || defDates.endDate;
                    return (
                      <tr key={exItem.id || exItem.examName}>
                        <td className="border border-black p-2 font-black align-top">
                          {exItem.examName}
                        </td>
                        <td className="border border-black p-2 text-center font-bold align-top">
                          {startDt ? (
                            <div>
                              <div>{toBengaliNumber(startDt)}</div>
                              {endDt && <div className="text-[10px] text-slate-600">থেকে {toBengaliNumber(endDt)}</div>}
                            </div>
                          ) : (
                            'নির্ধারিত হয়নি'
                          )}
                        </td>
                        <td className="border border-black p-2 align-top leading-relaxed">
                          {(exItem.chapters || []).map((ch, idx) => (
                            <span key={ch} className="inline">
                              <span className="font-black">{toBengaliNumber(idx + 1)}. {ch}</span>
                              {(exItem.chapterTopics?.[ch]?.length ?? 0) > 0 && (
                                <span className="text-slate-700"> ({exItem.chapterTopics?.[ch]?.join(', ')})</span>
                              )}
                              {idx < (exItem.chapters?.length || 0) - 1 ? <span className="mx-1.5 text-slate-400">•</span> : null}
                            </span>
                          ))}
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          </div>
        )}

        {aiSummary && (
          <p className="text-xs font-bold text-slate-700 bg-slate-50 p-2.5 rounded border border-slate-300">
            {aiSummary}
          </p>
        )}



        {/* Marks Distribution Table */}
        {marksDistribution.length > 0 && (
          <div>
            <h3 className="text-sm font-black mb-1.5 text-black">১. NCTB প্রশ্নকাঠামো ও মানবণ্টন:</h3>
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

        {/* Term-wise Exam Breakdown Table (only when viewing single exam; combined view already shows all exams above) */}
        {!(showCombinedExams && subjectAllExamSyllabi.length > 1) && termBreakdown.some((t) => t.termName || (t.chapters && t.chapters.length > 0)) && (
          <div>
            <h3 className="text-sm font-black mb-1.5 text-black">পরীক্ষাভিত্তিক সিলেবাস বিভাজন ও শুরুর তারিখ:</h3>
            <table className="w-full border-collapse text-xs">
              <thead>
                <tr className="bg-slate-100">
                  <th className="border border-black p-2 w-40 text-left">পরীক্ষার নাম</th>
                  <th className="border border-black p-2 w-36 text-center">সম্ভাব্য তারিখ (শুরু–শেষ)</th>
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
                        {t.examStartDate ? (
                          <div>
                            <div>{toBengaliNumber(t.examStartDate)}</div>
                            {t.examEndDate && <div className="text-[10px] text-slate-600">থেকে {toBengaliNumber(t.examEndDate)}</div>}
                          </div>
                        ) : (
                          'নির্ধারিত হয়নি'
                        )}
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
        {combinedMonthlyPlan.length > 0 && (
          <div>
            <h3 className="text-sm font-black mb-1.5 text-black">২. মাসভিত্তিক পাঠ-বিভাজন:</h3>
            <table className="w-full border-collapse text-xs">
              <thead>
                <tr className="bg-slate-100">
                  <th className="border border-black p-2 w-40 text-left">মাস / সময়কাল</th>
                  <th className="border border-black p-2 text-left">নির্ধারিত অধ্যায়</th>
                  <th className="border border-black p-2 text-left">লক্ষ্য ও অনুশীলন</th>
                </tr>
              </thead>
              <tbody>
                {combinedMonthlyPlan.map((mp, i) => (
                  <tr key={i}>
                    <td className="border border-black p-2 font-black">{mp.month}</td>
                    <td className="border border-black p-2">{(mp.chapters || []).join(', ')}</td>
                    <td className="border border-black p-2">{cleanFocusText(mp.focus)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
          </>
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