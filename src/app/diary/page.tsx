
"use client";

import { useState, useMemo, useEffect, useRef } from 'react';
import Link from 'next/link';
import { useFirestore, useUser, useCollection, useStorage } from '@/firebase';
import { useAuth } from '@/hooks/useAuth';
import { PermissionNotice } from '@/components/PermissionNotice';
import { collection, query, where, addDoc, deleteDoc, doc, serverTimestamp, updateDoc, orderBy, setDoc } from 'firebase/firestore';
import { ref, uploadBytes, getDownloadURL } from 'firebase/storage';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Textarea } from '@/components/ui/textarea';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import { Popover, PopoverContent, PopoverTrigger } from '@/components/ui/popover';
import { Dialog, DialogContent, DialogHeader, DialogTitle } from '@/components/ui/dialog';
import { Checkbox } from '@/components/ui/checkbox';
import { 
  BookOpen, 
  Plus, 
  Trash2, 
  Edit, 
  Save, 
  Calendar, 
  Loader2, 
  ArrowLeft, 
  FileText, 
  Printer,
  ChevronRight,
  AlertTriangle,
  ExternalLink,
  MessageSquare,
  Phone,
  CalendarCheck,
  ChevronDown,
  X,
  Sparkles,
  Copy,
  Share2,
  Search,
  CheckCircle2,
  CalendarPlus,
  Upload
} from 'lucide-react';
import { CLASSES, getSubjectsForClass, getChaptersForSubject, HIGHER_SUBJECTS } from '@/lib/constants';
import { SSC_2027_BANGLA_1ST_CHAPTERS } from '@/lib/subject-chapters';
import { toast } from '@/hooks/use-toast';
import { format, addDays } from 'date-fns';
import { bn } from 'date-fns/locale';
import { cn } from '@/lib/utils';
import { Badge } from '@/components/ui/badge';
import { useAcademicYear } from '@/context/AcademicYearContext';
import { useSchoolInfo } from '@/context/SchoolInfoContext';
import { getFullRoutine, getDateRoutine, getStandaloneRoutine, ClassRoutine, DateRoutineRow, StandaloneClassRoutine } from '@/lib/routine-data';
import { normalizeSubjectName } from '@/lib/subjects';
import { DiaryWeeklyExamDialog } from '@/components/DiaryWeeklyExamDialog';
import { runUniversalAi } from '@/ai/flows/universal-ai-flow';
import { getBankQuestions, loadBankFromIndexedDbCacheAsync } from '@/lib/question-bank-storage';

type ChapterStatus = 'planned' | 'running' | 'completed';
type EntryType = 'class-record' | 'lesson-plan' | 'exam-suggestion';

type PlanRow = {
  id: string;
  existingId?: string;
  date: string;
  topic: string;
  notes: string;
  lessonTypes: string[];
  chapterStatus: ChapterStatus;
  coveredPortion: string;
};

const CHAPTER_STATUS_META: Record<ChapterStatus, { label: string; badgeClass: string }> = {
  planned: { label: '📝 পরিকল্পিত', badgeClass: 'bg-slate-100 text-slate-800 border-slate-300' },
  running: { label: '⏳ চলমান', badgeClass: 'bg-amber-100 text-amber-900 border-amber-400' },
  completed: { label: '✅ সম্পন্ন', badgeClass: 'bg-emerald-100 text-emerald-900 border-emerald-400' },
};

const ENTRY_TYPE_META: Record<EntryType, { label: string; shortLabel: string; badgeClass: string; icon: string }> = {
  'class-record': { label: '📘 দৈনিক ক্লাস রেকর্ড', shortLabel: 'ক্লাস রেকর্ড', badgeClass: 'bg-blue-100 text-blue-900 border-blue-400', icon: '📘' },
  'lesson-plan': { label: '📝 পাঠপরিকল্পনা (Lesson Plan)', shortLabel: 'পাঠপরিকল্পনা', badgeClass: 'bg-emerald-100 text-emerald-900 border-emerald-400', icon: '📝' },
  'exam-suggestion': { label: '🎯 পরীক্ষার সাজেশন (Suggestion)', shortLabel: 'সাজেশন', badgeClass: 'bg-purple-100 text-purple-900 border-purple-400', icon: '🎯' },
};

const isWeeklyExamDiaryEntry = (entry: any) =>
  String(entry?.coveredPortion || '').includes('সাপ্তাহিক পরীক্ষা') ||
  (Array.isArray(entry?.lessonTypes) && entry.lessonTypes.includes('সাপ্তাহিক পরীক্ষা')) ||
  String(entry?.notes || '').includes('সাপ্তাহিক পরীক্ষা');

const getLessonTypeOptions = (subject: string): string[] => {
  if (!subject) return [];
  const norm = normalizeSubjectName(subject);
  if (norm === 'ইংরেজি প্রথম') {
    return ['Passage (Seen/Unseen)', 'Lecture Sheet', 'MCQ & Short Q', 'সংক্ষিপ্ত প্রশ্ন', 'Summary / Flowchart', 'Writing (Paragraph/Letter)', 'Model Test', 'ক্লাস পরীক্ষা', 'সম্পূর্ণ অধ্যায় আলোচনা', 'Home Work'];
  }
  if (norm === 'ইংরেজি দ্বিতীয়' || norm === 'ইংরেজি') {
    return ['Grammar', 'Lecture Sheet', 'Cloze / Gap Filling', 'Paragraph', 'Letter / Application', 'Email / Dialogue', 'Composition / CV', 'সংক্ষিপ্ত প্রশ্ন', 'Model Test', 'ক্লাস পরীক্ষা', 'সম্পূর্ণ অধ্যায় আলোচনা'];
  }
  if (norm === 'বাংলা দ্বিতীয়') {
    return ['ব্যাকরণ', 'লেকচার শিট', 'বহুনির্বাচনী (MCQ)', 'সংক্ষিপ্ত প্রশ্ন', 'অনুচ্ছেদ / সারাংশ', 'পত্র / আবেদনপত্র', 'ভাবসম্প্রসারণ', 'রচনা / প্রতিবেদন', 'শ্রেণি পরীক্ষা', 'ক্লাস পরীক্ষা', 'সম্পূর্ণ অধ্যায় আলোচনা'];
  }
  return ['মূল পাঠ / বই', 'লেকচার শিট', 'সৃজনশীল (CQ)', 'বহুনির্বাচনী (MCQ)', 'সংক্ষিপ্ত প্রশ্ন', 'গাণিতিক সমস্যা / অনুশীলনী', 'শ্রেণি পরীক্ষা', 'ক্লাস পরীক্ষা', 'সম্পূর্ণ অধ্যায় আলোচনা', 'বাড়ির কাজ'];
};

// Strict normalized comparison helper so 'গণিত' and 'উচ্চতর গণিত' never cross-match
const routineCellMatchesSubject = (cell: string, targetSubject: string): { match: boolean; teacher: string } => {
  if (!cell || !targetSubject) return { match: false, teacher: '' };
  const parts = cell.trim().split(' - ');
  const teacher = parts.length > 1 ? parts.pop()?.trim() || '' : '';
  const subjPart = parts.join(' - ').trim();
  const targetNorm = normalizeSubjectName(targetSubject);
  const match = subjPart.split('/').some(sp => {
    const trimmed = sp.trim();
    if (!trimmed) return false;
    return normalizeSubjectName(trimmed) === targetNorm;
  });
  return { match, teacher };
};

const DAY_INDEX_MAP: Record<string, number> = {
  'রবিবার': 0, 'সোমবার': 1, 'মঙ্গলবার': 2, 'বুধবার': 3, 'বৃহস্পতিবার': 4, 'শুক্রবার': 5, 'শনিবার': 6
};

const MONTHS_BN = [
  { id: '01', name: 'জানুয়ারি' },
  { id: '02', name: 'ফেব্রুয়ারি' },
  { id: '03', name: 'মার্চ' },
  { id: '04', name: 'এপ্রিল' },
  { id: '05', name: 'মে' },
  { id: '06', name: 'জুন' },
  { id: '07', name: 'জুলাই' },
  { id: '08', name: 'আগস্ট' },
  { id: '09', name: 'সেপ্টেম্বর' },
  { id: '10', name: 'অক্টোবর' },
  { id: '11', name: 'নভেম্বর' },
  { id: '12', name: 'ডিসেম্বর' },
];

function toBengaliNumber(n: number | string | undefined | null): string {
  if (n === undefined || n === null || n === '') return '';
  const bengaliDigits = ['০', '১', '২', '৩', '৪', '৫', '৬', '৭', '৮', '৯'];
  return n.toString().replace(/\d/g, (digit) => bengaliDigits[parseInt(digit)]);
}

export default function TeacherDiaryPage() {
  const db = useFirestore();
  const storage = useStorage();
  const { user, loading: userLoading } = useUser();
  const { hasPermission } = useAuth();
  const canManageDiary = hasPermission('manage:diary');
  const canViewDiary = canManageDiary || hasPermission('view:diary');
  const { selectedYear: academicYear, availableYears } = useAcademicYear();
  const { schoolInfo } = useSchoolInfo();
  const [isAdding, setIsAdding] = useState(false);
  const [weeklyExamOpen, setWeeklyExamOpen] = useState(false);
  const [searchQuery, setSearchQuery] = useState('');
  const [aiGeneratingRowId, setAiGeneratingRowId] = useState<string | null>(null);
  const [editingId, setEditingId] = useState<string | null>(null);
  const [unlockedSavedRowIds, setUnlockedSavedRowIds] = useState<Set<string>>(() => new Set());
  
  const [selectedMonth, setSelectedMonth] = useState(format(new Date(), 'MM'));
  const [selectedYear, setSelectedYear] = useState(format(new Date(), 'yyyy'));
  const [filterClass, setFilterClass] = useState('all');
  const [filterSubject, setFilterSubject] = useState('all');
  const [filterEntryType, setFilterEntryType] = useState<'all' | EntryType>('all');

  const [routineRecords, setRoutineRecords] = useState<ClassRoutine[]>([]);
  const [dateRoutineRows, setDateRoutineRows] = useState<DateRoutineRow[]>([]);
  const [standaloneRoutine, setStandaloneRoutine] = useState<StandaloneClassRoutine | null>(null);
  const [allStandaloneRoutines, setAllStandaloneRoutines] = useState<Record<string, StandaloneClassRoutine>>({});
  const [routineSourceFilter, setRoutineSourceFilter] = useState<'main' | 'standalone' | 'both'>('both');
  const [routineMonthFilter, setRoutineMonthFilter] = useState<string>('all');
  const [routineYearFilter, setRoutineYearFilter] = useState<string>(() => academicYear || format(new Date(), 'yyyy'));
  const prevAcademicYearRef = useRef<string>(academicYear);
  const [chapterExamFilter, setChapterExamFilter] = useState<'all' | 'tested' | 'untested'>('all');
  const [classSubjectsPopupOpen, setClassSubjectsPopupOpen] = useState(false);
  const [routineDatesPopupOpen, setRoutineDatesPopupOpen] = useState(false);
  const [chapterProgressPopupOpen, setChapterProgressPopupOpen] = useState(false);
  const [importantChaptersPopupOpen, setImportantChaptersPopupOpen] = useState(false);
  const [importantChaptersLoading, setImportantChaptersLoading] = useState(false);
  const [importantChaptersSaving, setImportantChaptersSaving] = useState(false);
  const [importantChaptersCache, setImportantChaptersCache] = useState<Record<string, string>>({});
  const [savedImportantChapters, setSavedImportantChapters] = useState<
    Record<string, { key: string; classId: string; classLabel: string; subject: string; text: string; savedAt: string }>
  >({});
  const [importantChaptersViewKey, setImportantChaptersViewKey] = useState<string>('');
  const [showSavedImportantList, setShowSavedImportantList] = useState(false);
  const [syllabusFilesMap, setSyllabusFilesMap] = useState<
    Record<string, Array<{ id: string; name: string; mimeType: string; url: string; size?: number; savedAt: string }>>
  >({});
  const [syllabusUploading, setSyllabusUploading] = useState(false);
  const [useSsc2027BanglaSyllabus, setUseSsc2027BanglaSyllabus] = useState(true);

  const [formData, setFormData] = useState<{
    date: string;
    classId: string;
    subject: string;
    topic: string;
    notes: string;
    entryType: EntryType;
  }>({
    date: format(new Date(), 'yyyy-MM-dd'),
    classId: '',
    subject: '',
    topic: '',
    notes: '',
    entryType: 'class-record'
  });

  const [planRows, setPlanRows] = useState<PlanRow[]>([
    { id: 'row_1', date: format(new Date(), 'yyyy-MM-dd'), topic: '', notes: '', lessonTypes: [], chapterStatus: 'running', coveredPortion: '' }
  ]);
  const lastLoadedKeyRef = useRef<string>('');

  const [isSaving, setIsSaving] = useState(false);

  useEffect(() => {
    if (!userLoading && !user) window.location.href = '/auth';
  }, [user, userLoading]);

  useEffect(() => {
    if (academicYear && academicYear !== prevAcademicYearRef.current) {
      prevAcademicYearRef.current = academicYear;
      setSelectedYear(academicYear);
      setRoutineYearFilter(academicYear);
      setUnlockedSavedRowIds(new Set());
    }
  }, [academicYear]);

  const effectiveRoutineYear = isAdding && routineYearFilter !== 'all'
    ? routineYearFilter
    : (selectedYear || academicYear);

  useEffect(() => {
    const yr = effectiveRoutineYear;
    if (!db || !yr) return;
    const allCls = ['6', '7', '8', '9', '10'];
    Promise.all([
      getFullRoutine(db, yr),
      getDateRoutine(db, yr),
      Promise.all(allCls.map(c => getStandaloneRoutine(db, yr, c).then(res => [c, res] as const))),
    ]).then(([full, dateRows, stEntries]) => {
      setRoutineRecords(full);
      setDateRoutineRows(dateRows);
      const stMap: Record<string, StandaloneClassRoutine> = {};
      stEntries.forEach(([c, res]) => { stMap[c] = res; });
      setAllStandaloneRoutines(stMap);
    });
  }, [db, effectiveRoutineYear]);

  useEffect(() => {
    const yr = effectiveRoutineYear;
    if (!db || !yr || !formData.classId) {
      setStandaloneRoutine(null);
      return;
    }
    getStandaloneRoutine(db, yr, formData.classId).then(setStandaloneRoutine);
  }, [db, effectiveRoutineYear, formData.classId]);

  const diaryQuery = useMemo(() => {
    if (!db || !user) return null;
    return query(
      collection(db, 'diary'), 
      where('userId', '==', user.uid),
      orderBy('date', 'asc')
    );
  }, [db, user]);

  const { data: rawDiaryEntries, loading: diaryLoading, error: diaryError } = useCollection(diaryQuery);
  const diaryEntries = useMemo(
    () => (rawDiaryEntries || []).filter((e: any) => e.entryType !== 'important-chapters-analysis' && e.entryType !== 'important-chapters-syllabus'),
    [rawDiaryEntries]
  );

  const yearOptions = useMemo(() => {
    const set = new Set<string>([...(availableYears || []), format(new Date(), 'yyyy'), selectedYear]);
    (diaryEntries || []).forEach((e) => {
      const y = String(e.date || '').split('-')[0];
      if (/^\d{4}$/.test(y)) set.add(y);
    });
    return Array.from(set).filter(Boolean).sort((a, b) => b.localeCompare(a));
  }, [availableYears, diaryEntries, selectedYear]);

  const filteredEntries = useMemo(() => {
    if (!diaryEntries) return [];
    return diaryEntries.filter(entry => {
      const entryDate = new Date(entry.date);
      const m = format(entryDate, 'MM');
      const y = format(entryDate, 'yyyy');
      
      const matchMonth = m === selectedMonth && y === selectedYear;
      const matchClass = filterClass === 'all' || entry.classId === filterClass;
      const matchSubject = filterSubject === 'all' || entry.subject === filterSubject;
      const matchEntryType = filterEntryType === 'all' || (entry.entryType || 'class-record') === filterEntryType;
      
      const q = searchQuery.trim().toLowerCase();
      const matchSearch = !q || [entry.topic, entry.notes, entry.coveredPortion, entry.subject, ...(Array.isArray(entry.lessonTypes) ? entry.lessonTypes : [])]
        .some(val => String(val || '').toLowerCase().includes(q));
      return matchMonth && matchClass && matchSubject && matchEntryType && matchSearch;
    });
  }, [diaryEntries, selectedMonth, selectedYear, filterClass, filterSubject, filterEntryType, searchQuery]);

  const monthClassSubjectStatus = useMemo(() => {
    const getStatKey = (raw: string): string => {
      const s = raw.trim();
      const norm = normalizeSubjectName(s);
      if (norm === 'ধর্ম ও নৈতিক শিক্ষা') {
        if (s.includes('হিন্দু')) return 'হিন্দু ধর্ম ও নৈতিক শিক্ষা';
        if (s.includes('ইসলাম')) return 'ইসলাম ধর্ম ও নৈতিক শিক্ষা';
        if (s.includes('খ্রিষ্ট') || s.includes('খ্রিস্ট')) return 'খ্রিস্টধর্ম ও নৈতিক শিক্ষা';
        if (s.includes('বৌদ্ধ')) return 'বৌদ্ধধর্ম ও নৈতিক শিক্ষা';
      }
      return norm || s;
    };

    const plannedCounts: Record<string, number> = {};
    const weeklyExamCounts: Record<string, number> = {};
    const matchingMonthEntries = (diaryEntries || []).filter((entry) => {
      if (!entry.date) return false;
      if (entry.entryType === 'exam-suggestion') return false;
      const d = new Date(entry.date);
      if (isNaN(d.getTime())) return false;
      const m = format(d, 'MM');
      const y = format(d, 'yyyy');
      if (m !== selectedMonth || y !== selectedYear) return false;
      if (filterClass !== 'all' && entry.classId !== filterClass) return false;
      return true;
    });

    const entriesInMonthYear = matchingMonthEntries.filter((entry) => !isWeeklyExamDiaryEntry(entry));
    entriesInMonthYear.forEach((entry) => {
      const sub = String(entry.subject || '').trim();
      if (!sub) return;
      const key = getStatKey(sub);
      plannedCounts[key] = (plannedCounts[key] || 0) + 1;
    });

    matchingMonthEntries.filter((entry) => isWeeklyExamDiaryEntry(entry)).forEach((entry) => {
      const sub = String(entry.subject || '').trim();
      if (!sub) return;
      const key = getStatKey(sub);
      weeklyExamCounts[key] = (weeklyExamCounts[key] || 0) + 1;
    });

    const routineCounts: Record<string, number> = {};
    const routineSampleClass: Record<string, string> = {};
    const monthNum = parseInt(selectedMonth, 10);
    const yearNum = parseInt(selectedYear, 10);
    const daysInMonth = (!isNaN(monthNum) && !isNaN(yearNum)) ? new Date(yearNum, monthNum, 0).getDate() : 0;

    const weekdayCounts: Record<number, number> = {};
    for (let day = 1; day <= daysInMonth; day++) {
      const idx = new Date(yearNum, monthNum - 1, day).getDay();
      weekdayCounts[idx] = (weekdayCounts[idx] || 0) + 1;
    }

    const extractSubjectsFromCell = (cell: string): string[] => {
      if (!cell || !cell.trim()) return [];
      const parts = cell.trim().split(' - ');
      const subjPart = (parts.length > 1 ? parts.slice(0, -1).join(' - ') : parts[0]).trim();
      if (!subjPart) return [];
      return subjPart.split('/').map(s => getStatKey(s)).filter(Boolean);
    };

    const addRoutineCell = (cell: string, clsId: string, weight = 1) => {
      extractSubjectsFromCell(cell).forEach((sub) => {
        routineCounts[sub] = (routineCounts[sub] || 0) + weight;
        if (!routineSampleClass[sub]) routineSampleClass[sub] = clsId;
      });
    };

    const mainMonthDateRows = dateRoutineRows.filter((row) => {
      if (!row.date) return false;
      const dt = new Date(row.date.replace(/-/g, '/'));
      if (isNaN(dt.getTime())) return false;
      return format(dt, 'MM') === selectedMonth && format(dt, 'yyyy') === selectedYear;
    });

    // Track which classes have an active standalone routine so 'both' mode does not double-count main + standalone for the same class
    const standaloneActiveClasses = new Set<string>();
    if (routineSourceFilter === 'standalone' || routineSourceFilter === 'both') {
      Object.entries(allStandaloneRoutines).forEach(([clsId, st]) => {
        if (filterClass !== 'all' && clsId !== filterClass) return;
        const stMonthDateRows = (st?.dateRows || []).filter((row) => {
          if (!row.date) return false;
          const dt = new Date(row.date.replace(/-/g, '/'));
          if (isNaN(dt.getTime())) return false;
          return format(dt, 'MM') === selectedMonth && format(dt, 'yyyy') === selectedYear;
        });

        if (stMonthDateRows.length > 0 || st?.preferredFormat === 'date') {
          if (stMonthDateRows.length > 0) standaloneActiveClasses.add(clsId);
          stMonthDateRows.forEach((row) => {
            (row.periods || []).forEach((cell) => addRoutineCell(cell, clsId, 1));
          });
        } else if (st?.dayData && Object.values(st.dayData).some((arr) => (arr || []).some((c) => String(c || '').trim()))) {
          standaloneActiveClasses.add(clsId);
          Object.entries(st.dayData).forEach(([dayName, periods]) => {
            const dIdx = DAY_INDEX_MAP[dayName];
            const occ = dIdx !== undefined ? (weekdayCounts[dIdx] || 0) : 0;
            if (occ <= 0) return;
            (periods || []).forEach((cell) => addRoutineCell(cell, clsId, occ));
          });
        }
      });
    }

    if (routineSourceFilter === 'main' || routineSourceFilter === 'both') {
      const skipClassInBoth = (clsId: string) =>
        routineSourceFilter === 'both' && standaloneActiveClasses.has(clsId);

      if (mainMonthDateRows.length > 0) {
        mainMonthDateRows.forEach((row) => {
          Object.entries(row.classes || {}).forEach(([clsId, periods]) => {
            if (filterClass !== 'all' && clsId !== filterClass) return;
            if (skipClassInBoth(clsId)) return;
            (periods || []).forEach((cell) => addRoutineCell(cell, clsId, 1));
          });
        });
      } else {
        routineRecords
          .filter(r => (filterClass === 'all' || r.className === filterClass) && !skipClassInBoth(r.className))
          .forEach((r) => {
            const dIdx = DAY_INDEX_MAP[r.day];
            const occ = dIdx !== undefined ? (weekdayCounts[dIdx] || 0) : 0;
            if (occ <= 0) return;
            (r.periods || []).forEach((cell) => addRoutineCell(cell, r.className, occ));
          });
      }
    }

    const getRoutineCountForPlanned = (sub: string): number => {
      const key = getStatKey(sub);
      if (routineCounts[key] !== undefined) return routineCounts[key];
      const norm = normalizeSubjectName(sub);
      if (norm === 'ধর্ম ও নৈতিক শিক্ষা' && routineCounts['ধর্ম ও নৈতিক শিক্ষা'] !== undefined) {
        return routineCounts['ধর্ম ও নৈতিক শিক্ষা'];
      }
      return 0;
    };

    const plannedList = Object.entries(plannedCounts)
      .map(([subject, count]) => ({
        subject,
        count,
        routineCount: getRoutineCountForPlanned(subject),
        weeklyExamCount: weeklyExamCounts[getStatKey(subject)] || 0,
      }))
      .sort((a, b) => b.count - a.count || a.subject.localeCompare(b.subject));

    const plannedKeySet = new Set(Object.keys(plannedCounts).map(s => getStatKey(s)));
    const hasPlannedReligion = Array.from(plannedKeySet).some((k) => normalizeSubjectName(k) === 'ধর্ম ও নৈতিক শিক্ষা');
    const unplannedRoutineList = Object.entries(routineCounts)
      .filter(([sub]) => {
        const k = getStatKey(sub);
        if (plannedKeySet.has(k)) return false;
        if (k === 'ধর্ম ও নৈতিক শিক্ষা' && hasPlannedReligion) return false;
        return true;
      })
      .map(([subject, routineCount]) => ({
        subject,
        routineCount,
        classId: routineSampleClass[subject] || (filterClass !== 'all' ? filterClass : '10'),
      }))
      .sort((a, b) => b.routineCount - a.routineCount || a.subject.localeCompare(b.subject));

    const classSubjects = filterClass !== 'all' ? getSubjectsForClass(filterClass) : [];
    const extraUnplanned = classSubjects
      .filter(sub => !plannedKeySet.has(getStatKey(sub)) && !unplannedRoutineList.some(u => getStatKey(u.subject) === getStatKey(sub)))
      .map(sub => ({ subject: sub, routineCount: 0, classId: filterClass }));

    return {
      plannedList,
      unplannedList: [...unplannedRoutineList, ...extraUnplanned],
      totalEntries: entriesInMonthYear.length,
    };
  }, [diaryEntries, selectedMonth, selectedYear, filterClass, routineRecords, dateRoutineRows, allStandaloneRoutines, routineSourceFilter]);

  const formClassSubjectCounts = useMemo(() => {
    const counts: Record<string, number> = {};
    if (!formData.classId || !diaryEntries) return counts;
    diaryEntries.forEach((entry) => {
      if (entry.classId !== formData.classId) return;
      if (entry.entryType === 'exam-suggestion') return;
      if (isWeeklyExamDiaryEntry(entry)) return;
      if (routineMonthFilter !== 'all' || routineYearFilter !== 'all') {
        if (!entry.date) return;
        const dt = new Date(String(entry.date).replace(/-/g, '/'));
        if (isNaN(dt.getTime())) return;
        if (routineMonthFilter !== 'all' && format(dt, 'MM') !== routineMonthFilter) return;
        if (routineYearFilter !== 'all' && format(dt, 'yyyy') !== routineYearFilter) return;
      }
      const sub = String(entry.subject || '').trim();
      if (!sub) return;
      counts[sub] = (counts[sub] || 0) + 1;
    });
    return counts;
  }, [diaryEntries, formData.classId, routineMonthFilter, routineYearFilter]);

  const formClassWeeklyExamCounts = useMemo(() => {
    const counts: Record<string, number> = {};
    if (!formData.classId || !diaryEntries) return counts;
    diaryEntries.forEach((entry) => {
      if (entry.classId !== formData.classId) return;
      if (entry.entryType === 'exam-suggestion') return;
      if (!isWeeklyExamDiaryEntry(entry)) return;
      if (routineMonthFilter !== 'all' || routineYearFilter !== 'all') {
        if (!entry.date) return;
        const dt = new Date(String(entry.date).replace(/-/g, '/'));
        if (isNaN(dt.getTime())) return;
        if (routineMonthFilter !== 'all' && format(dt, 'MM') !== routineMonthFilter) return;
        if (routineYearFilter !== 'all' && format(dt, 'yyyy') !== routineYearFilter) return;
      }
      const sub = String(entry.subject || '').trim();
      if (!sub) return;
      counts[sub] = (counts[sub] || 0) + 1;
    });
    return counts;
  }, [diaryEntries, formData.classId, routineMonthFilter, routineYearFilter]);

  const subjectsList = useMemo(() => formData.classId ? getSubjectsForClass(formData.classId) : [], [formData.classId]);
  const isSscBangla1st = (formData.classId === '9' || formData.classId === '10') && formData.subject === 'বাংলা প্রথম';
  const chaptersList = useMemo(() => {
    if (!formData.classId || !formData.subject) return [];
    if (isSscBangla1st && useSsc2027BanglaSyllabus) {
      return SSC_2027_BANGLA_1ST_CHAPTERS;
    }
    return getChaptersForSubject(formData.classId, formData.subject);
  }, [formData.classId, formData.subject, isSscBangla1st, useSsc2027BanglaSyllabus]);
  const parseTopicToChapters = (topicStr: string | undefined | null, knownChapters: string[]): string[] => {
    const raw = String(topicStr || '').trim();
    if (!raw) return [];
    if (knownChapters.length === 0) {
      return Array.from(new Set(raw.split(/\s*\|\|\s*/).map(s => s.trim()).filter(Boolean)));
    }
    const found: { idx: number; ch: string }[] = [];
    let working = raw;
    const sorted = [...knownChapters].sort((a, b) => b.length - a.length);
    for (const ch of sorted) {
      const pos = working.indexOf(ch);
      if (pos !== -1) {
        found.push({ idx: raw.indexOf(ch), ch });
        working = working.slice(0, pos) + ' '.repeat(ch.length) + working.slice(pos + ch.length);
      }
    }
    found.sort((a, b) => a.idx - b.idx);
    const result = found.map(f => f.ch);
    const leftover = working
      .split(/\s*(?:\|\||,)\s*/)
      .map(s => s.trim())
      .filter(Boolean);
    for (const l of leftover) {
      if (!result.includes(l)) result.push(l);
    }
    return Array.from(new Set(result));
  };
  const lessonTypeOptions = useMemo(() => getLessonTypeOptions(formData.subject), [formData.subject]);

  const isSameDiarySubject = (a?: string, b?: string): boolean => {
    const sa = String(a || '').trim();
    const sb = String(b || '').trim();
    if (!sa || !sb) return false;
    if (sa === sb) return true;
    const na = normalizeSubjectName(sa);
    const nb = normalizeSubjectName(sb);
    if (na !== nb) return false;
    if (na === 'ধর্ম ও নৈতিক শিক্ষা') {
      const getReligionTag = (s: string) => {
        if (s.includes('হিন্দু')) return 'hindu';
        if (s.includes('ইসলাম')) return 'islam';
        if (s.includes('খ্রিষ্ট') || s.includes('খ্রিস্ট')) return 'christian';
        if (s.includes('বৌদ্ধ')) return 'buddhist';
        return 'general';
      };
      return getReligionTag(sa) === getReligionTag(sb);
    }
    return true;
  };

  const existingPlansForSubject = useMemo(() => {
    if (!diaryEntries || !formData.classId || !formData.subject) return [];
    return diaryEntries
      .filter((e) => {
        if (e.classId !== formData.classId) return false;
        if (!isSameDiarySubject(e.subject, formData.subject)) return false;
        if (e.entryType === 'exam-suggestion') return false;
        if (isWeeklyExamDiaryEntry(e)) return false;
        if (routineYearFilter !== 'all') {
          if (!e.date) return false;
          const dt = new Date(String(e.date).replace(/-/g, '/'));
          if (isNaN(dt.getTime()) || format(dt, 'yyyy') !== routineYearFilter) return false;
        }
        return true;
      })
      .sort((a, b) => (a.date || '').localeCompare(b.date || ''));
  }, [diaryEntries, formData.classId, formData.subject, routineYearFilter]);

  const chapterProgressMap = useMemo(() => {
    const map: Record<string, { status: 'pending' | ChapterStatus; coveredTypes: string[]; lastPortion: string; lastDate: string; dates: string[]; count: number }> = {};
    const addRecord = (topic: string, status: ChapterStatus, types: string[], portion: string, date: string, hasContent = true) => {
      if (!topic) return;
      if (!map[topic]) {
        map[topic] = { status: 'pending', coveredTypes: [], lastPortion: '', lastDate: '', dates: [], count: 0 };
      }
      const entry = map[topic];
      if (date && !entry.dates.includes(date)) {
        entry.dates.push(date);
      }
      if (hasContent) {
        entry.count += 1;
        if (status === 'completed') {
          entry.status = 'completed';
        } else if (entry.status !== 'completed') {
          entry.status = status || 'running';
        }
        types.forEach(t => {
          if (t && !entry.coveredTypes.includes(t)) entry.coveredTypes.push(t);
        });
        if (!entry.lastDate || date >= entry.lastDate) {
          entry.lastDate = date;
          if (portion) entry.lastPortion = portion;
        }
      }
    };

    const liveByExistingId = new Map<string, PlanRow>();
    planRows.forEach(r => {
      if (r.existingId) liveByExistingId.set(r.existingId, r);
    });

    existingPlansForSubject.forEach(p => {
      if (liveByExistingId.has(p.id)) return;
      const topics = parseTopicToChapters(p.topic, chaptersList);
      topics.forEach(t => {
        addRecord(t, (p.chapterStatus || 'running') as ChapterStatus, Array.isArray(p.lessonTypes) ? p.lessonTypes : [], p.coveredPortion || '', p.date || '', true);
      });
    });

    planRows.forEach(r => {
      if (!r.topic) return;
      const hasContent = Boolean(r.existingId || r.notes || r.coveredPortion || r.lessonTypes.length > 0 || r.topic);
      const topics = parseTopicToChapters(r.topic, chaptersList);
      topics.forEach(t => {
        addRecord(t, r.chapterStatus, r.lessonTypes, r.coveredPortion, r.date, hasContent);
      });
    });

    Object.values(map).forEach(entry => {
      entry.dates.sort((a, b) => a.localeCompare(b));
    });

    return map;
  }, [existingPlansForSubject, planRows, chaptersList]);

  const chapterExamCountMap = useMemo(() => {
    const map: Record<string, { count: number; lastDate: string }> = {};
    const isExamRecord = (entryType?: string, lessonTypes?: string[]) => {
      if (entryType === 'exam-suggestion') return true;
      if (!Array.isArray(lessonTypes)) return false;
      return lessonTypes.some((lt) => /পরীক্ষা|model test|class test|সাপ্তাহিক/i.test(String(lt)));
    };

    const addExam = (ch: string, date: string) => {
      if (!ch) return;
      if (!map[ch]) map[ch] = { count: 0, lastDate: '' };
      map[ch].count += 1;
      if (!map[ch].lastDate || date >= map[ch].lastDate) {
        map[ch].lastDate = date;
      }
    };

    const liveByExistingId = new Map<string, PlanRow>();
    planRows.forEach(r => {
      if (r.existingId) liveByExistingId.set(r.existingId, r);
    });

    existingPlansForSubject.forEach((p) => {
      if (liveByExistingId.has(p.id)) return;
      if (!isExamRecord(p.entryType, p.lessonTypes)) return;
      parseTopicToChapters(p.topic, chaptersList).forEach((ch) => addExam(ch, p.date || ''));
    });

    planRows.forEach((r) => {
      if (!isExamRecord(formData.entryType, r.lessonTypes)) return;
      parseTopicToChapters(r.topic, chaptersList).forEach((ch) => addExam(ch, r.date || ''));
    });

    return map;
  }, [existingPlansForSubject, planRows, chaptersList, formData.entryType]);

  useEffect(() => {
    if (!isAdding) {
      lastLoadedKeyRef.current = '';
      setUnlockedSavedRowIds(new Set());
      return;
    }
    if (editingId) return;
    if (!formData.classId || !formData.subject) return;
    const key = `${formData.classId}__${formData.subject}__${routineYearFilter}`;
    if (lastLoadedKeyRef.current === key) return;
    lastLoadedKeyRef.current = key;
    setUnlockedSavedRowIds(new Set());

    const defaultYear = routineYearFilter !== 'all' ? routineYearFilter : format(new Date(), 'yyyy');
    const defaultMonth = routineMonthFilter !== 'all' ? routineMonthFilter : format(new Date(), 'MM');
    const baseSavedRows: PlanRow[] = existingPlansForSubject.map(p => ({
      id: `saved_${p.id}`,
      existingId: p.id,
      date: p.date,
      topic: p.topic || '',
      notes: p.notes || '',
      lessonTypes: Array.isArray(p.lessonTypes) ? p.lessonTypes : [],
      chapterStatus: (p.chapterStatus || 'running') as ChapterStatus,
      coveredPortion: p.coveredPortion || '',
    }));

    const savedDates = new Set(baseSavedRows.map(r => r.date));
    const draftKey = `diary_draft_v1_${formData.classId}_${formData.subject}_${routineYearFilter}`;
    let unsavedDraftRows: PlanRow[] = [];
    try {
      const raw = localStorage.getItem(draftKey);
      if (raw) {
        const parsed = JSON.parse(raw);
        if (Array.isArray(parsed)) {
          unsavedDraftRows = parsed.filter((r: any) => {
            if (!r || r.existingId || isWeeklyExamDiaryEntry(r)) return false;
            if (!r.date || savedDates.has(r.date)) return false;
            if (routineYearFilter !== 'all') {
              const dt = new Date(String(r.date).replace(/-/g, '/'));
              if (isNaN(dt.getTime()) || format(dt, 'yyyy') !== routineYearFilter) return false;
            }
            return Boolean(r.topic || r.notes || r.coveredPortion || (Array.isArray(r.lessonTypes) && r.lessonTypes.length > 0));
          });
        }
      }
    } catch {}

    const combined = [...baseSavedRows, ...unsavedDraftRows].sort((a, b) => (a.date || '').localeCompare(b.date || ''));
    if (combined.length > 0) {
      setPlanRows(combined);
    } else {
      setPlanRows([{ id: 'row_1', date: `${defaultYear}-${defaultMonth}-01`, topic: '', notes: '', lessonTypes: [], chapterStatus: 'running', coveredPortion: '' }]);
    }
  }, [isAdding, editingId, formData.classId, formData.subject, routineYearFilter, routineMonthFilter, existingPlansForSubject]);

  useEffect(() => {
    if (!isAdding || editingId || !formData.classId || !formData.subject) return;
    const draftKey = `diary_draft_v1_${formData.classId}_${formData.subject}_${routineYearFilter}`;
    const unsavedRows = planRows.filter(r => {
      if (r.existingId) return false;
      if (routineYearFilter !== 'all' && r.date) {
        const dt = new Date(String(r.date).replace(/-/g, '/'));
        if (isNaN(dt.getTime()) || format(dt, 'yyyy') !== routineYearFilter) return false;
      }
      return Boolean(r.topic || r.notes || r.coveredPortion || r.lessonTypes.length > 0);
    });
    if (unsavedRows.length === 0) return;
    try {
      localStorage.setItem(draftKey, JSON.stringify(unsavedRows));
    } catch {}
  }, [isAdding, editingId, formData.classId, formData.subject, routineYearFilter, planRows]);

  const linkedRoutineSchedule = useMemo(() => {
    if (!formData.classId || !formData.subject) return { days: [] as { day: string; period: number; teacher: string; source: string }[], dates: [] as { date: string; period: number; teacher: string; source: string }[] };
    const cellMatchesSubject = (cell: string) => routineCellMatchesSubject(cell, formData.subject);

    const days: { day: string; period: number; teacher: string; source: string }[] = [];
    const dates: { date: string; period: number; teacher: string; source: string }[] = [];

    // 1. Main day-based routine
    if (routineSourceFilter === 'main' || routineSourceFilter === 'both') {
      routineRecords
        .filter(r => r.className === formData.classId)
        .forEach(r => {
          (r.periods || []).forEach((cell, idx) => {
            const { match, teacher } = cellMatchesSubject(cell);
            if (match) days.push({ day: r.day, period: idx + 1, teacher, source: 'মেইন রুটিন' });
          });
        });
    }

    // 2. Standalone day-based routine
    if ((routineSourceFilter === 'standalone' || routineSourceFilter === 'both') && standaloneRoutine?.dayData) {
      Object.entries(standaloneRoutine.dayData).forEach(([day, periods]) => {
        (periods || []).forEach((cell, idx) => {
          const { match, teacher } = cellMatchesSubject(cell);
          if (match) days.push({ day, period: idx + 1, teacher, source: standaloneRoutine.title || 'স্বতন্ত্র রুটিন' });
        });
      });
    }

    // 3. Main date-based routine
    if (routineSourceFilter === 'main' || routineSourceFilter === 'both') {
      dateRoutineRows.forEach(row => {
        const periods = row.classes?.[formData.classId] || [];
        periods.forEach((cell, idx) => {
          const { match, teacher } = cellMatchesSubject(cell);
          if (match && row.date) dates.push({ date: row.date, period: idx + 1, teacher, source: 'তারিখ রুটিন' });
        });
      });
    }

    // 4. Standalone date-based routine
    if ((routineSourceFilter === 'standalone' || routineSourceFilter === 'both') && standaloneRoutine?.dateRows) {
      standaloneRoutine.dateRows.forEach(row => {
        (row.periods || []).forEach((cell, idx) => {
          const { match, teacher } = cellMatchesSubject(cell);
          if (match && row.date) dates.push({ date: row.date, period: idx + 1, teacher, source: standaloneRoutine.title || 'স্বতন্ত্র তারিখ রুটিন' });
        });
      });
    }

    return { days, dates };
  }, [formData.classId, formData.subject, routineRecords, dateRoutineRows, standaloneRoutine, routineSourceFilter]);

  const selectedMonthRoutineDates = useMemo(() => {
    if (routineMonthFilter === 'all' || !formData.classId || !formData.subject) {
      return [] as { date: string; dayName: string; period: number; teacher: string; source: string }[];
    }

    const monthNum = parseInt(routineMonthFilter, 10);
    if (isNaN(monthNum) || monthNum < 1 || monthNum > 12) return [];

    const explicitYear = routineYearFilter !== 'all' ? parseInt(routineYearFilter, 10) : NaN;
    const matchingDateItem = linkedRoutineSchedule.dates.find((d) => {
      const dt = new Date(d.date.replace(/-/g, '/'));
      if (isNaN(dt.getTime()) || dt.getMonth() + 1 !== monthNum) return false;
      if (!isNaN(explicitYear) && dt.getFullYear() !== explicitYear) return false;
      return true;
    });
    const yearNum = !isNaN(explicitYear)
      ? explicitYear
      : matchingDateItem
        ? new Date(matchingDateItem.date.replace(/-/g, '/')).getFullYear()
        : parseInt(academicYear || selectedYear || format(new Date(), 'yyyy'), 10);

    const daysInMonth = new Date(yearNum, monthNum, 0).getDate();
    const results: { date: string; dayName: string; period: number; teacher: string; source: string }[] = [];
    const seen = new Set<string>();

    linkedRoutineSchedule.dates.forEach((item) => {
      const dt = new Date(item.date.replace(/-/g, '/'));
      if (isNaN(dt.getTime())) return;
      if (dt.getMonth() + 1 !== monthNum) return;
      if (!isNaN(explicitYear) && dt.getFullYear() !== explicitYear) return;
      const dateStr = format(dt, 'yyyy-MM-dd');
      const dayName = Object.keys(DAY_INDEX_MAP).find(k => DAY_INDEX_MAP[k] === dt.getDay()) || '';
      const key = `${dateStr}::${item.period}`;
      if (!seen.has(key)) {
        seen.add(key);
        results.push({ date: dateStr, dayName, period: item.period, teacher: item.teacher, source: item.source });
      }
    });

    for (let day = 1; day <= daysInMonth; day++) {
      const dt = new Date(yearNum, monthNum - 1, day);
      const dateStr = format(dt, 'yyyy-MM-dd');
      const dayIdx = dt.getDay();
      const dayName = Object.keys(DAY_INDEX_MAP).find(k => DAY_INDEX_MAP[k] === dayIdx) || '';

      linkedRoutineSchedule.days.forEach((dItem) => {
        if (DAY_INDEX_MAP[dItem.day] !== dayIdx) return;
        const key = `${dateStr}::${dItem.period}`;
        if (!seen.has(key)) {
          seen.add(key);
          results.push({ date: dateStr, dayName, period: dItem.period, teacher: dItem.teacher, source: dItem.source });
        }
      });
    }

    return results.sort((a, b) => a.date.localeCompare(b.date) || a.period - b.period);
  }, [routineMonthFilter, routineYearFilter, formData.classId, formData.subject, linkedRoutineSchedule, academicYear, selectedYear]);

  // Auto-populate planRows with all routine dates of the selected month
  useEffect(() => {
    if (!isAdding || editingId) return;
    if (routineMonthFilter === 'all') return;
    if (!formData.classId || !formData.subject) return;
    if (selectedMonthRoutineDates.length === 0) return;

    const uniqueDates = Array.from(new Set(selectedMonthRoutineDates.map((d) => d.date))).filter(Boolean);
    if (uniqueDates.length === 0) return;

    setPlanRows((prev) => {
      const next = prev.filter((r) => {
        if (routineYearFilter !== 'all' && r.date) {
          const dt = new Date(String(r.date).replace(/-/g, '/'));
          if (!isNaN(dt.getTime()) && format(dt, 'yyyy') !== routineYearFilter) return false;
        }
        return Boolean(r.existingId || r.topic || r.notes || r.lessonTypes.length > 0 || r.coveredPortion);
      });
      const existingDates = new Set(next.map((r) => r.date));
      let added = false;

      uniqueDates.forEach((dateStr, idx) => {
        if (existingDates.has(dateStr)) return;
        added = true;
        const saved = existingPlansForSubject.find((p: any) => p.date === dateStr);
        next.push({
          id: saved ? `saved_${saved.id}` : `row_${Date.now()}_${idx}_${Math.random().toString(36).slice(2, 5)}`,
          existingId: saved?.id,
          date: dateStr,
          topic: saved?.topic || '',
          notes: saved?.notes || '',
          lessonTypes: Array.isArray(saved?.lessonTypes) ? saved.lessonTypes : [],
          chapterStatus: (saved?.chapterStatus || 'running') as ChapterStatus,
          coveredPortion: saved?.coveredPortion || '',
        });
      });

      if (!added && next.length === prev.length) return prev;
      return next.sort((a, b) => a.date.localeCompare(b.date));
    });
  }, [isAdding, editingId, routineMonthFilter, routineYearFilter, formData.classId, formData.subject, selectedMonthRoutineDates, existingPlansForSubject]);

  const getNearestDateForDay = (dayName: string) => {
    const targetDayIdx = DAY_INDEX_MAP[dayName];
    if (targetDayIdx === undefined) return format(new Date(), 'yyyy-MM-dd');
    const today = new Date();
    const diff = (targetDayIdx - today.getDay() + 7) % 7;
    return format(addDays(today, diff), 'yyyy-MM-dd');
  };

  const getRoutineForDate = (dateStr: string) => {
    if (!dateStr || !formData.classId) return null;
    const d = new Date(dateStr.replace(/-/g, '/'));
    if (isNaN(d.getTime())) return null;
    const dayIdx = d.getDay();
    const dayName = Object.keys(DAY_INDEX_MAP).find(k => DAY_INDEX_MAP[k] === dayIdx) || '';
    const isWeekend = dayIdx === 5 || dayIdx === 6;

    const cellMatches = (cell: string) => routineCellMatchesSubject(cell, formData.subject).match;

    const dayPeriods: { period: number; cell: string; isSubjectMatch: boolean; source: string }[] = [];
    const matchedPeriods: { period: number; cell: string; source: string }[] = [];

    const collectPeriods = (periods: string[] | undefined, source: string) => {
      if (!periods) return;
      periods.forEach((cell, idx) => {
        if (!cell) return;
        const isMatch = cellMatches(cell);
        dayPeriods.push({ period: idx + 1, cell, isSubjectMatch: isMatch, source });
        if (isMatch) matchedPeriods.push({ period: idx + 1, cell, source });
      });
    };

    // Date-based main & standalone for this exact date
    if (routineSourceFilter === 'main' || routineSourceFilter === 'both') {
      const mainDateRow = dateRoutineRows.find(r => r.date === dateStr);
      collectPeriods(mainDateRow?.classes?.[formData.classId], 'তারিখ রুটিন');
    }
    if (routineSourceFilter === 'standalone' || routineSourceFilter === 'both') {
      const standaloneDateRow = standaloneRoutine?.dateRows?.find(r => r.date === dateStr);
      collectPeriods(standaloneDateRow?.periods, standaloneRoutine?.title || 'স্বতন্ত্র তারিখ');
    }

    // Day-based main & standalone for this weekday
    if (routineSourceFilter === 'main' || routineSourceFilter === 'both') {
      const mainDayRec = routineRecords.find(r => r.className === formData.classId && r.day === dayName);
      collectPeriods(mainDayRec?.periods, 'মেইন রুটিন');
    }
    if ((routineSourceFilter === 'standalone' || routineSourceFilter === 'both') && standaloneRoutine?.dayData?.[dayName]) {
      collectPeriods(standaloneRoutine.dayData[dayName], standaloneRoutine.title || 'স্বতন্ত্র রুটিন');
    }

    return {
      dayName,
      isWeekend,
      hasSubject: matchedPeriods.length > 0,
      matchedPeriods,
      dayPeriods
    };
  };

  const applyDateToPlanRow = (dateStr: string) => {
    const alreadyExistsInRows = planRows.some(r => r.date === dateStr);
    if (alreadyExistsInRows) {
      toast({ title: "তারিখটি রয়েছে", description: "এই তারিখের পরিকল্পনা ইতোমধ্যে নিচে দেখানো হয়েছে।" });
      return;
    }
    const saved = existingPlansForSubject.find(p => p.date === dateStr);
    setPlanRows(prev => {
      if (prev.some(r => r.date === dateStr)) return prev;
      const emptyIdx = prev.findIndex(r => !r.existingId && !r.topic && !r.notes && r.lessonTypes.length === 0 && !r.coveredPortion);
      if (emptyIdx !== -1) {
        return prev.map((r, i) =>
          i === emptyIdx
            ? {
                ...r,
                existingId: saved?.id,
                date: dateStr,
                topic: saved?.topic || '',
                notes: saved?.notes || '',
                lessonTypes: Array.isArray(saved?.lessonTypes) ? saved.lessonTypes : [],
                chapterStatus: (saved?.chapterStatus || 'running') as ChapterStatus,
                coveredPortion: saved?.coveredPortion || '',
              }
            : r
        );
      }
      return [
        ...prev,
        {
          id: saved ? `saved_${saved.id}` : `row_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
          existingId: saved?.id,
          date: dateStr,
          topic: saved?.topic || '',
          notes: saved?.notes || '',
          lessonTypes: Array.isArray(saved?.lessonTypes) ? saved.lessonTypes : [],
          chapterStatus: (saved?.chapterStatus || 'running') as ChapterStatus,
          coveredPortion: saved?.coveredPortion || '',
        },
      ];
    });
  };

  const applyAllDatesToPlanRows = (dateList: string[]) => {
    const uniqueDates = Array.from(new Set(dateList)).filter(Boolean);
    if (uniqueDates.length === 0) return;
    setPlanRows((prev) => {
      const next = prev.filter((r) => r.existingId || r.topic || r.notes || r.lessonTypes.length > 0 || r.coveredPortion);
      const existingDates = new Set(next.map((r) => r.date));
      uniqueDates.forEach((dateStr, idx) => {
        if (existingDates.has(dateStr)) return;
        const saved = existingPlansForSubject.find((p: any) => p.date === dateStr);
        next.push({
          id: saved ? `saved_${saved.id}` : `row_${Date.now()}_${idx}_${Math.random().toString(36).slice(2, 5)}`,
          existingId: saved?.id,
          date: dateStr,
          topic: saved?.topic || '',
          notes: saved?.notes || '',
          lessonTypes: Array.isArray(saved?.lessonTypes) ? saved.lessonTypes : [],
          chapterStatus: (saved?.chapterStatus || 'running') as ChapterStatus,
          coveredPortion: saved?.coveredPortion || '',
        });
      });
      return next.sort((a, b) => a.date.localeCompare(b.date));
    });
    toast({
      title: 'পরিকল্পনায় তারিখ যুক্ত হয়েছে',
      description: `মোট ${toBengaliNumber(uniqueDates.length)}টি তারিখ নিচের পরিকল্পনায় সেট করা হয়েছে।`,
    });
  };

  const IMPORTANT_CHAPTERS_STORAGE_KEY = 'diary_saved_important_chapters_v1';
  const SYLLABUS_FILES_STORAGE_KEY = 'diary_saved_syllabus_files_v1';

  const toImportantChaptersDocId = (key: string) => {
    let hash = 2166136261;
    for (let i = 0; i < key.length; i++) {
      hash ^= key.charCodeAt(i);
      hash = Math.imul(hash, 16777619);
    }
    return `imp_ch_${(hash >>> 0).toString(16)}`;
  };

  const toSyllabusDocId = (key: string) => {
    let hash = 2166136261;
    for (let i = 0; i < key.length; i++) {
      hash ^= key.charCodeAt(i);
      hash = Math.imul(hash, 16777619);
    }
    return `imp_syl_${(hash >>> 0).toString(16)}`;
  };

  useEffect(() => {
    // Load instantly from localStorage first for offline/instant access
    let localMap: Record<string, { key: string; classId: string; classLabel: string; subject: string; text: string; savedAt: string }> = {};
    try {
      const raw = localStorage.getItem(IMPORTANT_CHAPTERS_STORAGE_KEY);
      if (raw) {
        const parsed = JSON.parse(raw);
        if (parsed && typeof parsed === 'object') localMap = parsed;
      }
    } catch {}
    if (Object.keys(localMap).length > 0) {
      setSavedImportantChapters(localMap);
      setImportantChaptersCache(prev => {
        const next = { ...prev };
        Object.values(localMap).forEach(item => {
          if (item?.key && item?.text && !next[item.key]) next[item.key] = item.text;
        });
        return next;
      });
    }

    let localSylMap: Record<string, Array<{ id: string; name: string; mimeType: string; url: string; size?: number; savedAt: string }>> = {};
    try {
      const rawSyl = localStorage.getItem(SYLLABUS_FILES_STORAGE_KEY);
      if (rawSyl) {
        const parsedSyl = JSON.parse(rawSyl);
        if (parsedSyl && typeof parsedSyl === 'object') localSylMap = parsedSyl;
      }
    } catch {}
    if (Object.keys(localSylMap).length > 0) {
      setSyllabusFilesMap(localSylMap);
    }

    // Sync from already-authorized user diary collection (no extra Firestore rules needed!)
    if (Array.isArray(rawDiaryEntries) && rawDiaryEntries.length > 0) {
      const merged: Record<string, { key: string; classId: string; classLabel: string; subject: string; text: string; savedAt: string }> = { ...localMap };
      const mergedSyl: Record<string, Array<{ id: string; name: string; mimeType: string; url: string; size?: number; savedAt: string }>> = { ...localSylMap };
      let hasAnalysis = false;
      let hasSyl = false;

      rawDiaryEntries.forEach((data: any) => {
        if (data?.entryType === 'important-chapters-analysis') {
          const k = data?.key || (data?.classId && data?.subject ? `${data.classId}::${data.subject}` : '');
          if (!k || !data?.text) return;
          hasAnalysis = true;
          const remoteSavedAt = String(data.savedAt || '');
          const existingSavedAt = String(merged[k]?.savedAt || '');
          if (!merged[k] || remoteSavedAt >= existingSavedAt) {
            merged[k] = {
              key: k,
              classId: String(data.classId || ''),
              classLabel: String(data.classLabel || CLASSES.find(c => c.id === data.classId)?.label || data.classId || ''),
              subject: String(data.subject || ''),
              text: String(data.text || ''),
              savedAt: remoteSavedAt,
            };
          }
        } else if (data?.entryType === 'important-chapters-syllabus') {
          const k = data?.key || (data?.classId && data?.subject ? `${data.classId}::${data.subject}` : '');
          if (!k || !Array.isArray(data?.files)) return;
          hasSyl = true;
          mergedSyl[k] = data.files;
        }
      });

      if (hasAnalysis) {
        setSavedImportantChapters(merged);
        setImportantChaptersCache(prev => {
          const next = { ...prev };
          Object.values(merged).forEach(item => {
            if (item?.key && item?.text && !next[item.key]) next[item.key] = item.text;
          });
          return next;
        });
        try { localStorage.setItem(IMPORTANT_CHAPTERS_STORAGE_KEY, JSON.stringify(merged)); } catch {}
      }
      if (hasSyl) {
        setSyllabusFilesMap(mergedSyl);
        try { localStorage.setItem(SYLLABUS_FILES_STORAGE_KEY, JSON.stringify(mergedSyl)); } catch {}
      }
    }

    // Auto-sync any older local-only items up to Firestore diary so mobile & desktop stay 100% identical
    if (db && user && rawDiaryEntries !== undefined) {
      const remoteAnalysisKeys = new Set<string>();
      const remoteSylKeys = new Set<string>();
      (rawDiaryEntries || []).forEach((data: any) => {
        const k = data?.key || (data?.classId && data?.subject ? `${data.classId}::${data.subject}` : '');
        if (!k) return;
        if (data?.entryType === 'important-chapters-analysis') remoteAnalysisKeys.add(k);
        if (data?.entryType === 'important-chapters-syllabus') remoteSylKeys.add(k);
      });

      Object.values(localMap).forEach((item: any) => {
        if (!item?.key || !item?.text || remoteAnalysisKeys.has(item.key) || item.cloudSynced) return;
        setDoc(doc(db, 'diary', `${toImportantChaptersDocId(item.key)}_${user.uid}`), {
          key: item.key,
          classId: item.classId,
          classLabel: item.classLabel,
          subject: item.subject,
          text: item.text,
          savedAt: item.savedAt || new Date().toISOString(),
          entryType: 'important-chapters-analysis',
          date: '9999-12-31',
          totalGenerated: 0,
          userId: user.uid,
          updatedAt: serverTimestamp(),
        }).then(() => {
          try {
            const cur = JSON.parse(localStorage.getItem(IMPORTANT_CHAPTERS_STORAGE_KEY) || '{}');
            if (cur[item.key]) {
              cur[item.key].cloudSynced = true;
              localStorage.setItem(IMPORTANT_CHAPTERS_STORAGE_KEY, JSON.stringify(cur));
            }
          } catch {}
        }).catch(() => {});
      });

      Object.entries(localSylMap).forEach(([k, files]: [string, any]) => {
        if (!k || !Array.isArray(files) || files.length === 0 || remoteSylKeys.has(k)) return;
        const [cid, ...subParts] = k.split('::');
        const sub = subParts.join('::');
        if (!cid || !sub) return;
        setDoc(doc(db, 'diary', `${toSyllabusDocId(k)}_${user.uid}`), {
          key: k,
          classId: cid,
          subject: sub,
          files,
          entryType: 'important-chapters-syllabus',
          date: '9999-12-31',
          totalGenerated: 0,
          userId: user.uid,
          updatedAt: serverTimestamp(),
        }).catch(() => {});
      });
    }
  }, [rawDiaryEntries, db, user]);
  const handleSaveImportantChapters = async (classId: string, subject: string, text: string) => {
    if (!classId || !subject || !text.trim()) return;
    const key = `${classId}::${subject}`;
    const classLabel = CLASSES.find(c => c.id === classId)?.label || classId;
    const savedAt = new Date().toISOString();
    const record = { key, classId, classLabel, subject, text: text.trim(), savedAt };

    setImportantChaptersSaving(true);
    const nextMap = { ...savedImportantChapters, [key]: record };
    setSavedImportantChapters(nextMap);
    try {
      localStorage.setItem(IMPORTANT_CHAPTERS_STORAGE_KEY, JSON.stringify(nextMap));
    } catch {}

    let cloudSynced = false;
    let cloudErrorMsg = '';
    if (db && user) {
      try {
        await setDoc(doc(db, 'diary', `${toImportantChaptersDocId(key)}_${user.uid}`), {
          ...record,
          entryType: 'important-chapters-analysis',
          date: '9999-12-31',
          totalGenerated: 0,
          userId: user.uid,
          updatedAt: serverTimestamp(),
        });
        cloudSynced = true;
      } catch (err: any) {
        cloudErrorMsg = err?.message || 'Cloud save failed';
        console.error('Failed to save important chapters to Firestore:', err);
      }
    }

    setImportantChaptersSaving(false);
    if (!cloudSynced && db && user) {
      toast({
        variant: 'destructive',
        title: 'সার্ভারে সেভ হতে সমস্যা হয়েছে',
        description: `এই ডিভাইসে সেভ হয়েছে, কিন্তু ক্লাউডে সিঙ্ক হয়নি (${cloudErrorMsg})।`,
      });
      return;
    }
    toast({
      title: 'গুরুত্বপূর্ণ অধ্যায়ের তালিকা সেভ হয়েছে ✓',
      description: cloudSynced
        ? 'লোকাল ও ক্লাউডে সংরক্ষিত হয়েছে—লগআউট করে আবার লগইন করলেও ফিরে আসবে।'
        : 'এই ডিভাইসে সংরক্ষিত হয়েছে।',
    });
  };

  const handleDeleteSavedImportantChapters = async (key: string) => {
    if (!confirm('সেভ করা এই গুরুত্বপূর্ণ অধ্যায়ের তালিকাটি মুছে ফেলতে চান?')) return;
    const nextMap = { ...savedImportantChapters };
    delete nextMap[key];
    setSavedImportantChapters(nextMap);
    try {
      localStorage.setItem(IMPORTANT_CHAPTERS_STORAGE_KEY, JSON.stringify(nextMap));
    } catch {}
    if (db && user) {
      try {
        await deleteDoc(doc(db, 'diary', `${toImportantChaptersDocId(key)}_${user.uid}`));
      } catch {}
    }
    if (importantChaptersViewKey === key) {
      const fallbackKey = formData.classId && formData.subject ? `${formData.classId}::${formData.subject}` : '';
      setImportantChaptersViewKey(fallbackKey);
    }
    toast({ title: 'সেভ করা তালিকা মুছে ফেলা হয়েছে' });
  };

  const persistSyllabusFilesForKey = async (
    key: string,
    classId: string,
    subject: string,
    files: Array<{ id: string; name: string; mimeType: string; url: string; size?: number; savedAt: string }>
  ) => {
    const nextMap = { ...syllabusFilesMap, [key]: files };
    if (files.length === 0) delete nextMap[key];
    setSyllabusFilesMap(nextMap);
    try {
      localStorage.setItem(SYLLABUS_FILES_STORAGE_KEY, JSON.stringify(nextMap));
    } catch {}

    if (db && user) {
      try {
        if (files.length === 0) {
          await deleteDoc(doc(db, 'diary', `${toSyllabusDocId(key)}_${user.uid}`));
        } else {
          await setDoc(doc(db, 'diary', `${toSyllabusDocId(key)}_${user.uid}`), {
            key,
            classId,
            subject,
            files,
            entryType: 'important-chapters-syllabus',
            date: '9999-12-31',
            totalGenerated: 0,
            userId: user.uid,
            updatedAt: serverTimestamp(),
          });
        }
        return true;
      } catch (err) {
        console.error('Syllabus cloud save failed:', err);
        return false;
      }
    }
    return false;
  };

  const readFileAsCompressedDataUrl = (file: File): Promise<string> =>
    new Promise((resolve, reject) => {
      const reader = new FileReader();
      reader.onerror = () => reject(new Error('ফাইল পড়া যায়নি'));
      reader.onload = () => {
        const result = String(reader.result || '');
        if (!file.type.startsWith('image/')) {
          resolve(result);
          return;
        }
        const img = new Image();
        img.onload = () => {
          const maxDim = 1600;
          let { width, height } = img;
          if (width > maxDim || height > maxDim) {
            const ratio = Math.min(maxDim / width, maxDim / height);
            width = Math.round(width * ratio);
            height = Math.round(height * ratio);
          }
          const canvas = document.createElement('canvas');
          canvas.width = width;
          canvas.height = height;
          const ctx = canvas.getContext('2d');
          if (!ctx) {
            resolve(result);
            return;
          }
          ctx.fillStyle = '#ffffff';
          ctx.fillRect(0, 0, width, height);
          ctx.drawImage(img, 0, 0, width, height);
          resolve(canvas.toDataURL('image/jpeg', 0.85));
        };
        img.onerror = () => resolve(result);
        img.src = result;
      };
      reader.readAsDataURL(file);
    });

  const handleUploadSyllabusFiles = async (fileList: FileList | null, classId: string, subject: string) => {
    if (!fileList || fileList.length === 0 || !classId || !subject) return;
    const key = `${classId}::${subject}`;
    setSyllabusUploading(true);
    try {
      const added: Array<{ id: string; name: string; mimeType: string; url: string; size?: number; savedAt: string }> = [];
      for (const file of Array.from(fileList)) {
        const lower = file.name.toLowerCase();
        const isPdf = file.type === 'application/pdf' || lower.endsWith('.pdf');
        const isImg = file.type.startsWith('image/') || /\.(jpe?g|png|webp)$/i.test(lower);
        if (!isPdf && !isImg) {
          toast({ variant: 'destructive', title: 'অসমর্থিত ফাইল', description: `${file.name} — শুধু PDF, JPG বা PNG আপলোড করা যাবে।` });
          continue;
        }
        const mimeType = isPdf ? 'application/pdf' : (file.type === 'image/png' ? 'image/png' : 'image/jpeg');
        let finalUrl = await readFileAsCompressedDataUrl(file);
        if (finalUrl.length > 700000 && storage) {
          try {
            const safeName = file.name.replace(/[^a-zA-Z0-9._-]/g, '_');
            const stRef = ref(storage, `syllabus/${user?.uid || 'shared'}/${Date.now()}_${safeName}`);
            await uploadBytes(stRef, file, { contentType: mimeType });
            finalUrl = await getDownloadURL(stRef);
          } catch (stErr) {
            console.warn('Storage upload fallback:', stErr);
          }
        }
        if (finalUrl.length > 900000 && finalUrl.startsWith('data:')) {
          toast({ variant: 'destructive', title: 'ফাইলটি অনেক বড়', description: `${file.name} — অনুগ্রহ করে ১ মেগাবাইটের কম সাইজের PDF বা ছবি দিন।` });
          continue;
        }
        added.push({
          id: `syl_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
          name: file.name,
          mimeType,
          url: finalUrl,
          size: file.size,
          savedAt: new Date().toISOString(),
        });
      }
      if (added.length > 0) {
        const existing = syllabusFilesMap[key] || [];
        const updated = [...existing, ...added];
        const synced = await persistSyllabusFilesForKey(key, classId, subject, updated);
        toast({
          title: 'সিলেবাস ফাইল সেভ হয়েছে ✓',
          description: synced
            ? `${toBengaliNumber(added.length)}টি ফাইল ক্লাউডে সংরক্ষিত হয়েছে। এখন "পুনরায় বিশ্লেষণ" বাটনে ক্লিক করুন।`
            : `${toBengaliNumber(added.length)}টি ফাইল এই ডিভাইসে সংরক্ষিত হয়েছে।`,
        });
      }
    } finally {
      setSyllabusUploading(false);
    }
  };

  const handleDeleteSyllabusFile = async (classId: string, subject: string, fileId: string) => {
    const key = `${classId}::${subject}`;
    const existing = syllabusFilesMap[key] || [];
    const updated = existing.filter(f => f.id !== fileId);
    await persistSyllabusFilesForKey(key, classId, subject, updated);
    toast({ title: 'সিলেবাস ফাইল মুছে ফেলা হয়েছে' });
  };
  const escapePrintHtml = (s: string) =>
    String(s || '')
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;')
      .replace(/'/g, '&#39;');

  const handlePrintImportantChapters = (params: {
    classLabel: string;
    subject: string;
    text: string;
    savedAt?: string;
    veryImportant: string[];
    important: string[];
    rest: string[];
  }) => {
    const schoolName = schoolInfo?.name || 'টপ গ্রেড টিউটোরিয়ালস';
    const schoolAddr = schoolInfo?.address || '';
    const dateText = params.savedAt
      ? (() => {
          const dt = new Date(params.savedAt);
          return isNaN(dt.getTime()) ? '' : `সেভের তারিখ: ${toBengaliNumber(format(dt, 'dd/MM/yyyy'))}`;
        })()
      : `তারিখ: ${toBengaliNumber(format(new Date(), 'dd/MM/yyyy'))}`;

    const chipGroupHtml = (title: string, items: string[], prefix: string, cls: string) =>
      items.length > 0
        ? `<div class="tier-row"><span class="tier-title">${escapePrintHtml(title)}:</span> ${items
            .map(ch => `<span class="chip ${cls}">${prefix} ${escapePrintHtml(ch)}</span>`)
            .join(' ')}</div>`
        : '';

    const hasTiers = params.veryImportant.length > 0 || params.important.length > 0 || params.rest.length > 0;
    const priorityHtml = hasTiers
      ? `<div class="priority-box">
          <h3>🎯 অগ্রাধিকার ক্রম অনুযায়ী (${toBengaliNumber(params.veryImportant.length + params.important.length + params.rest.length)}টি অধ্যায়)</h3>
          ${chipGroupHtml('১. অতি গুরুত্বপূর্ণ', params.veryImportant, '★★★', 'chip-high')}
          ${chipGroupHtml('২. গুরুত্বপূর্ণ', params.important, '★★', 'chip-mid')}
          ${chipGroupHtml('৩. বাকিগুলো', params.rest, '•', 'chip-low')}
        </div>`
      : '';

    const stripConversationalFluff = (raw: string): string => {
      const cleaned = raw.replace(/\*\*/g, '').replace(/\r\n/g, '\n').trim();
      const paragraphs = cleaned.split(/\n{2,}/);
      const isIntroPara = (p: string) =>
        /^(?:আসসালামু|নমস্কার|হ্যালো|শুভেচ্ছা|প্রিয়|বাংলাদেশ\s+NCTB|এনসিটিবি|বোর্ড\s+পরীক্ষার)/i.test(p.trim()) &&
        /(?:অ্যাসিস্ট্যান্ট|বিশ্লেষণ\s+করে|তালিকা.*?(?:তৈরি করে দিলাম|নিচে দেওয়া হলো|সাজানো হলো|প্রস্তুত করা হলো)|নির্দেশিকা নিচে)/i.test(p) &&
        !/^(?:[১-৯0-9]+[.)]|★★★|★★|★)/.test(p.trim());
      const isOutroPara = (p: string) =>
        /(?:আশা করি|সহায়তা করবে|সহায়ক হবে|নির্দ্বিধায়|জানাতে পারেন|শুভকামনা|আরও কোনো বিষয়ে|প্রয়োজন হলে বলুন)/i.test(p) &&
        !/^(?:[১-৯0-9]+[.)]|★★★|★★|★|-|\*)/.test(p.trim());
      while (paragraphs.length > 1 && isIntroPara(paragraphs[0])) {
        paragraphs.shift();
      }
      while (paragraphs.length > 1 && isOutroPara(paragraphs[paragraphs.length - 1])) {
        paragraphs.pop();
      }
      return paragraphs.join('\n\n').trim();
    };
    const cleanBody = escapePrintHtml(stripConversationalFluff(params.text)).replace(/\n/g, '<br/>');
    const html = `<!DOCTYPE html>
<html lang="bn">
<head>
  <meta charset="utf-8" />
  <title>গুরুত্বপূর্ণ অধ্যায়ের তালিকা — ${escapePrintHtml(params.classLabel)} শ্রেণি (${escapePrintHtml(params.subject)})</title>
  <link rel="preconnect" href="https://fonts.googleapis.com" />
  <link href="https://fonts.googleapis.com/css2?family=Noto+Sans+Bengali:wght@400;600;700&display=swap" rel="stylesheet" />
  <style>
    @page { size: A4; margin: 14mm; }
    * { box-sizing: border-box; }
    body {
      font-family: 'Kalpurush', 'Noto Sans Bengali', 'SolaimanLipi', sans-serif;
      color: #000;
      background: #fff;
      margin: 0;
      padding: 8px;
      line-height: 1.55;
      font-size: 13px;
    }
    .header {
      text-align: center;
      border-bottom: 2px solid #000;
      padding-bottom: 8px;
      margin-bottom: 12px;
    }
    .school { font-size: 20px; font-weight: 700; margin: 0; }
    .addr { font-size: 11px; margin: 2px 0 4px; color: #222; }
    .title { font-size: 15px; font-weight: 700; margin: 6px 0 2px; }
    .meta { font-size: 11px; color: #333; }
    .priority-box {
      border: 1.5px solid #222;
      border-radius: 8px;
      padding: 10px 12px;
      margin-bottom: 12px;
      background: #fafafa;
      page-break-inside: avoid;
    }
    .priority-box h3 { margin: 0 0 8px; font-size: 13.5px; }
    .tier-row { margin-bottom: 6px; line-height: 1.8; }
    .tier-title { font-weight: 700; margin-right: 4px; }
    .chip {
      display: inline-block;
      border: 1px solid #333;
      border-radius: 4px;
      padding: 1px 6px;
      margin: 2px 2px 2px 0;
      font-size: 11.5px;
      font-weight: 600;
      background: #fff;
    }
    .chip-high { border-color: #9f1239; background: #fff1f2; }
    .chip-mid { border-color: #92400e; background: #fffbeb; }
    .body-box {
      border: 1px solid #444;
      border-radius: 8px;
      padding: 12px 14px;
      font-size: 12.5px;
      white-space: normal;
      word-break: break-word;
    }
    @media print {
      body { padding: 0; -webkit-print-color-adjust: exact; print-color-adjust: exact; }
    }
  </style>
</head>
<body>
  <div class="header">
    <p class="school">${escapePrintHtml(schoolName)}</p>
    ${schoolAddr ? `<p class="addr">${escapePrintHtml(schoolAddr)}</p>` : ''}
    <p class="title">গুরুত্বপূর্ণ অধ্যায়ের তালিকা — ${escapePrintHtml(params.classLabel)} শ্রেণি (${escapePrintHtml(params.subject)})</p>
    <p class="meta">${escapePrintHtml(dateText)}</p>
  </div>
  ${priorityHtml}
  <div class="body-box">${cleanBody}</div>
</body>
</html>`;

    const win = window.open('', '_blank', 'width=900,height=700');
    if (win) {
      win.document.open();
      win.document.write(html);
      win.document.close();
      win.focus();
      setTimeout(() => {
        try { win.print(); } catch {}
      }, 400);
      return;
    }

    // Fallback iframe for mobile browsers / WebViews that block window.open popups
    const iframe = document.createElement('iframe');
    iframe.style.position = 'fixed';
    iframe.style.right = '0';
    iframe.style.bottom = '0';
    iframe.style.width = '0';
    iframe.style.height = '0';
    iframe.style.border = '0';
    document.body.appendChild(iframe);
    const idoc = iframe.contentDocument || iframe.contentWindow?.document;
    if (idoc && iframe.contentWindow) {
      idoc.open();
      idoc.write(html);
      idoc.close();
      setTimeout(() => {
        try {
          iframe.contentWindow?.focus();
          iframe.contentWindow?.print();
        } catch {}
        setTimeout(() => iframe.remove(), 1500);
      }, 400);
    }
  };

const fetchImportantChaptersAi = async (forceRefresh = false, overrideClassId?: string, overrideSubject?: string) => {
    const targetClassId = overrideClassId || formData.classId;
    const targetSubject = overrideSubject || formData.subject;
    if (!targetClassId || !targetSubject) return;
    const cacheKey = `${targetClassId}::${targetSubject}`;
    setImportantChaptersViewKey(cacheKey);
    setImportantChaptersPopupOpen(true);
    if (!forceRefresh && (importantChaptersCache[cacheKey] || savedImportantChapters[cacheKey]?.text)) {
      if (!importantChaptersCache[cacheKey] && savedImportantChapters[cacheKey]?.text) {
        setImportantChaptersCache(prev => ({ ...prev, [cacheKey]: savedImportantChapters[cacheKey].text }));
      }
      return;
    }

    setImportantChaptersLoading(true);
    try {
      const classLabel = CLASSES.find(c => c.id === targetClassId)?.label || targetClassId;
      const targetChapters = targetClassId === formData.classId && targetSubject === formData.subject
        ? chaptersList
        : ((targetClassId === '9' || targetClassId === '10') && targetSubject === 'বাংলা প্রথম' && useSsc2027BanglaSyllabus
            ? SSC_2027_BANGLA_1ST_CHAPTERS
            : getChaptersForSubject(targetClassId, targetSubject));
      const chapText = targetChapters.length > 0 ? `\nপাঠ্যবইয়ের অধ্যায় তালিকা: ${targetChapters.join(', ')}` : '';

      // Gather saved board questions from Question Bank for deeper board-trend analysis
      let boardQuestionHints = '';
      try {
        const allBank = await loadBankFromIndexedDbCacheAsync().catch(() => getBankQuestions());
        const normSub = targetSubject.trim().toLowerCase();
        const matchingBoardQs = (allBank || []).filter(q => {
          if (!q || !q.content) return false;
          const qCls = String(q.classId || '').trim();
          const qSub = String(q.subject || '').trim().toLowerCase();
          if (qCls && qCls !== String(targetClassId).trim()) return false;
          if (qSub && !qSub.includes(normSub) && !normSub.includes(qSub)) return false;
          return Boolean(q.board || q.year || q.chapter);
        });
        const chapterFreq: Record<string, number> = {};
        matchingBoardQs.forEach(q => {
          if (q.chapter) chapterFreq[q.chapter] = (chapterFreq[q.chapter] || 0) + 1;
        });
        const topFreq = Object.entries(chapterFreq)
          .sort((a, b) => b[1] - a[1])
          .slice(0, 10)
          .map(([ch, c]) => `${ch} (${c}টি বোর্ড/ব্যাংক প্রশ্ন)`);
        if (topFreq.length > 0) {
          boardQuestionHints = `\nপ্রশ্ন ব্যাংকে সংরক্ষিত বিভিন্ন বোর্ডে আসা প্রশ্নের অধ্যায়ভিত্তিক প্রবণতা: ${topFreq.join(', ')}`;
        }
      } catch {}

      const attachedSyllabus = (syllabusFilesMap[cacheKey] || [])
        .filter(f => Boolean(f.url && f.mimeType))
        .slice(0, 4)
        .map(f => ({ name: f.name, dataUrl: f.url, mimeType: f.mimeType }));
      const syllabusDirective = attachedSyllabus.length > 0
        ? `\n[সংযুক্ত সিলেবাস ফাইল (${attachedSyllabus.map(a => a.name).join(', ')})]: সংযুক্ত PDF/ছবির সিলেবাসটি সম্পূর্ণ পড়ে শুধু সেই সিলেবাসের অন্তর্ভুক্ত অধ্যায়গুলোকেই বিবেচনায় নিয়ে বোর্ড পরীক্ষার প্রশ্ন বিশ্লেষণ করো।`
        : '';

      const res = await runUniversalAi({
        query: `বাংলাদেশ NCTB ও বিভিন্ন শিক্ষা বোর্ডের (ঢাকা, রাজশাহী, কুমিল্লা, যশোর, চট্টগ্রাম, বরিশাল, সিলেট, দিনাজপুর, ময়মনসিংহ) বিগত বছরের প্রশ্ন বিশ্লেষণের ভিত্তিতে ${classLabel} শ্রেণির "${targetSubject}" বিষয়ের সবচেয়ে গুরুত্বপূর্ণ অধ্যায়গুলোর তালিকা তৈরি করে দাও।${chapText}${boardQuestionHints}${syllabusDirective}\n\nনির্দেশনা:\n১. গুরুত্ব অনুযায়ী অধ্যায়গুলোকে (★★★ অতি গুরুত্বপূর্ণ / বোর্ডে কমন, ★★ গুরুত্বপূর্ণ, ★ সহায়ক) ভাগ করে ক্রমানুসারে সাজাও।\n২. প্রতিটি গুরুত্বপূর্ণ অধ্যায়ের পাশে কোন কোন বোর্ডে বা কী ধরনের সৃজনশীল (CQ) ও বহুনির্বাচনি (MCQ) প্রশ্ন বেশি আসে তা সংক্ষেপে ১-২ লাইনে লেখো।\n৩. সহজ, পরিষ্কার বাংলায় পয়েন্ট আকারে দাও।`,
        academicYear: routineYearFilter !== 'all' ? routineYearFilter : (academicYear || '2026'),
        institutionName: schoolInfo?.name || 'টপ গ্রেড টিউটোরিয়ালস',
        attachments: attachedSyllabus.length > 0 ? attachedSyllabus : undefined,
      });
      const replyText = (res?.response || '').trim();
      if (replyText) {
        setImportantChaptersCache(prev => ({ ...prev, [cacheKey]: replyText }));
      } else {
        toast({ variant: 'destructive', title: 'তথ্য পাওয়া যায়নি', description: 'AI থেকে উত্তর পাওয়া যায়নি। আবার চেষ্টা করুন।' });
      }
    } catch {
      toast({ variant: 'destructive', title: 'ত্রুটি', description: 'গুরুত্বপূর্ণ অধ্যায় বিশ্লেষণে সমস্যা হয়েছে।' });
    } finally {
      setImportantChaptersLoading(false);
    }
  };

const extractImportantChaptersFromAiText = (aiText: string, targetChapters?: string[]): {
    veryImportant: string[];
    important: string[];
    rest: string[];
    orderedAll: string[];
  } => {
    const activeChapters = targetChapters ?? chaptersList;
    if (!aiText || activeChapters.length === 0) {
      return { veryImportant: [], important: [], rest: [], orderedAll: [] };
    }

    const genericPrefixes = new Set(['গদ্য', 'কবিতা', 'সহপাঠ', 'উপন্যাস', 'নাটক', 'grammar', 'composition', 'reading', 'writing']);
    const findChaptersInSegment = (seg: string): string[] => {
      if (!seg) return [];
      const found: Array<{ ch: string; idx: number }> = [];
      activeChapters.forEach(ch => {
        const idxFull = seg.indexOf(ch);
        if (idxFull >= 0) {
          found.push({ ch, idx: idxFull });
          return;
        }
        const colonIdx = ch.indexOf(':');
        if (colonIdx > 0) {
          const titlePart = ch.slice(colonIdx + 1).trim();
          if (titlePart.length >= 3) {
            const idxTitle = seg.indexOf(titlePart);
            if (idxTitle >= 0) {
              found.push({ ch, idx: idxTitle });
              return;
            }
          }
          const prefix = ch.slice(0, colonIdx).trim();
          if (prefix.length >= 4 && !genericPrefixes.has(prefix.toLowerCase())) {
            const idxPrefix = seg.indexOf(prefix);
            if (idxPrefix >= 0) found.push({ ch, idx: idxPrefix });
          }
        }
      });
      return found.sort((a, b) => a.idx - b.idx).map(item => item.ch);
    };

    const idxVery = aiText.search(/(?:★★★|অতি\s*গুরুত্বপূর্ণ)/);
    const idxImp = aiText.search(/(?:(?<!★)★★(?!★)|(?<!অতি\s)গুরুত্বপূর্ণ\s*অধ্যায়\s*\(★★|\*\*গুরুত্বপূর্ণ\s*\(★★)/);
    const idxHelper = aiText.search(/(?:(?<!★)★(?!★)|সহায়ক\s*অধ্যায়)/);

    const cutPoints = [
      idxVery >= 0 ? { tier: 'very' as const, idx: idxVery } : null,
      idxImp >= 0 ? { tier: 'imp' as const, idx: idxImp } : null,
      idxHelper >= 0 ? { tier: 'helper' as const, idx: idxHelper } : null,
    ]
      .filter((x): x is { tier: 'very' | 'imp' | 'helper'; idx: number } => Boolean(x))
      .sort((a, b) => a.idx - b.idx);

    const used = new Set<string>();
    const veryImportant: string[] = [];
    const important: string[] = [];
    const helperList: string[] = [];

    if (cutPoints.length > 0) {
      cutPoints.forEach((pt, i) => {
        const nextIdx = i + 1 < cutPoints.length ? cutPoints[i + 1].idx : aiText.length;
        const segment = aiText.slice(pt.idx, nextIdx);
        const matches = findChaptersInSegment(segment);
        matches.forEach(ch => {
          if (used.has(ch)) return;
          used.add(ch);
          if (pt.tier === 'very') veryImportant.push(ch);
          else if (pt.tier === 'imp') important.push(ch);
          else helperList.push(ch);
        });
      });
    } else {
      findChaptersInSegment(aiText).forEach(ch => {
        if (!used.has(ch)) {
          used.add(ch);
          veryImportant.push(ch);
        }
      });
    }

    const remainingTextbook = activeChapters.filter(ch => !used.has(ch));
    const rest = [...helperList, ...remainingTextbook];
    const orderedAll = [...veryImportant, ...important, ...rest];
    return { veryImportant, important, rest, orderedAll };
  };

  const applyImportantChaptersToPlan = (chosenChapters: string[]) => {
    if (chosenChapters.length === 0) {
      toast({ variant: 'destructive', title: 'অধ্যায় পাওয়া যায়নি', description: 'অন্তত একটি গুরুত্বপূর্ণ অধ্যায় নির্বাচন করুন।' });
      return;
    }
    if (visiblePlanRows.length === 0) {
      toast({ variant: 'destructive', title: 'কোনো ক্লাস সারি নেই', description: 'আগে রুটিন অনুযায়ী মাস ও সাল নির্বাচন করে তারিখগুলো আনুন।' });
      return;
    }
    const editableRows = visiblePlanRows.filter((r) => {
      const hasSaved = existingPlansForSubject.some(p => p.id === r.existingId || p.date === r.date);
      return !hasSaved || Boolean(editingId) || unlockedSavedRowIds.has(r.id);
    });
    if (editableRows.length === 0) {
      toast({ variant: 'destructive', title: 'সম্পাদনাযোগ্য সারি নেই', description: 'সংরক্ষিত পরিকল্পনাগুলো শুধু দেখার জন্য লক করা আছে। পরিবর্তন করতে আগে "এডিট" বাটনে ক্লিক করুন।' });
      return;
    }
    const targetIds = new Map<string, string>();
    const totalRows = editableRows.length;
    const totalCh = chosenChapters.length;
    editableRows.forEach((r, idx) => {
      const chIdx = totalRows >= totalCh
        ? Math.min(totalCh - 1, Math.floor((idx * totalCh) / totalRows))
        : idx % totalCh;
      targetIds.set(r.id, chosenChapters[chIdx]);
    });

    setPlanRows(prev => prev.map(r => {
      const assignedCh = targetIds.get(r.id);
      if (!assignedCh) return r;
      return {
        ...r,
        topic: assignedCh,
        lessonTypes: r.lessonTypes && r.lessonTypes.length > 0 ? r.lessonTypes : ['সম্পূর্ণ অধ্যায় আলোচনা'],
      };
    }));
    setImportantChaptersPopupOpen(false);
    toast({
      title: 'অটো পরিকল্পনা সেট হয়েছে ✓',
      description: `${toBengaliNumber(totalRows)}টি ক্লাসে ${toBengaliNumber(Math.min(totalRows, totalCh))}টি গুরুত্বপূর্ণ অধ্যায় বণ্টন করা হয়েছে।`,
    });
  };

  const savedChapterPriorityMap = useMemo(() => {
    const map: Record<string, 'very' | 'imp'> = {};
    if (!formData.classId || !formData.subject) return map;
    const key = `${formData.classId}::${formData.subject}`;
    const savedText = savedImportantChapters[key]?.text || importantChaptersCache[key] || '';
    if (!savedText || chaptersList.length === 0) return map;
    const parsed = extractImportantChaptersFromAiText(savedText, chaptersList);
    parsed.veryImportant.forEach(ch => { map[ch] = 'very'; });
    parsed.important.forEach(ch => { if (!map[ch]) map[ch] = 'imp'; });
    return map;
  }, [formData.classId, formData.subject, savedImportantChapters, importantChaptersCache, chaptersList]);

  const visiblePlanRows = useMemo(() => {
    const monthRoutineDateSet = routineMonthFilter !== 'all'
      ? new Set(selectedMonthRoutineDates.map(d => d.date))
      : null;

    return planRows.filter((row) => {
      if (!row.date) return false;
      const dt = new Date(row.date.replace(/-/g, '/'));
      if (isNaN(dt.getTime())) return false;
      if (routineMonthFilter !== 'all' && format(dt, 'MM') !== routineMonthFilter) return false;
      if (routineYearFilter !== 'all' && format(dt, 'yyyy') !== routineYearFilter) return false;
      if (formData.classId && formData.subject) {
        if (monthRoutineDateSet) {
          return monthRoutineDateSet.has(row.date);
        }
        const rInfo = getRoutineForDate(row.date);
        return Boolean(rInfo && rInfo.matchedPeriods.length > 0);
      }
      return true;
    });
  }, [planRows, routineMonthFilter, routineYearFilter, selectedMonthRoutineDates, formData.classId, formData.subject, routineSourceFilter, routineRecords, dateRoutineRows, standaloneRoutine]);

  const monthlyChapterCounts = useMemo(() => {
    const counts: Record<string, number> = {};
    visiblePlanRows.forEach((row) => {
      const chs = parseTopicToChapters(row.topic, chaptersList);
      chs.forEach((ch) => {
        counts[ch] = (counts[ch] || 0) + 1;
      });
    });
    return counts;
  }, [visiblePlanRows]);

  const allPossibleSubjects = useMemo(() => {
    if (filterClass === 'all') return HIGHER_SUBJECTS;
    return getSubjectsForClass(filterClass);
  }, [filterClass]);

  const handleAiSuggestRow = async (row: PlanRow) => {
    if (!formData.classId || !formData.subject) return;
    setAiGeneratingRowId(row.id);
    try {
      const clsLabel = CLASSES.find(c => c.id === formData.classId)?.label || formData.classId;
      const typesText = row.lessonTypes?.length ? row.lessonTypes.join(', ') : 'মূল পাঠ ও অনুশীলন';
      const prompt = `শ্রেণি: ${clsLabel} শ্রেণি, বিষয়: ${formData.subject}, অধ্যায়: ${row.topic || 'নির্ধারিত অধ্যায়'}, পাঠের ধরন: ${typesText}${row.coveredPortion ? `, অংশ: ${row.coveredPortion}` : ''}।\nএই ক্লাসের জন্য বাংলায় সংক্ষিপ্ত ৩-৪ লাইনের (১) শ্রেণিতে করণীয়/আলোচ্য বিষয় এবং (২) শিক্ষার্থীদের জন্য বাড়ির কাজ তৈরি করে দিন। অতিরিক্ত ভূমিকা ছাড়া সরাসরি পয়েন্ট আকারে লিখুন।`;
      const res = await runUniversalAi({
        query: prompt,
        academicYear: academicYear || selectedYear,
        institutionName: schoolInfo?.name || 'টপ গ্রেড টিউটোরিয়ালস',
        currentPage: '/diary',
      });
      if (res?.response) {
        setPlanRows(prev => prev.map(r => r.id === row.id ? { ...r, notes: res.response.trim() } : r));
        toast({ title: 'AI পাঠপরিকল্পনা তৈরি হয়েছে ✨' });
      }
    } catch (err: any) {
      toast({ variant: 'destructive', title: 'AI ব্যর্থ হয়েছে', description: err?.message || 'আবার চেষ্টা করুন' });
    } finally {
      setAiGeneratingRowId(null);
    }
  };

  const handleToggleEntryStatus = async (entry: any) => {
    if (!db) return;
    const nextStatus: ChapterStatus = entry.chapterStatus === 'completed' ? 'running' : 'completed';
    try {
      await updateDoc(doc(db, 'diary', entry.id), {
        chapterStatus: nextStatus,
        updatedAt: serverTimestamp(),
      });
      toast({ title: nextStatus === 'completed' ? 'অধ্যায় সম্পন্ন মার্ক করা হয়েছে ✓' : 'চলমান হিসেবে চিহ্নিত করা হয়েছে' });
    } catch {
      toast({ variant: 'destructive', title: 'আপডেট করা যায়নি' });
    }
  };

  const handleCarryForwardEntry = async (entry: any) => {
    if (!db || !user) return;
    try {
      const base = new Date(String(entry.date || '').replace(/-/g, '/'));
      const nextDate = isNaN(base.getTime()) ? format(addDays(new Date(), 1), 'yyyy-MM-dd') : format(addDays(base, 1), 'yyyy-MM-dd');
      await addDoc(collection(db, 'diary'), {
        date: nextDate,
        classId: entry.classId,
        subject: entry.subject,
        entryType: entry.entryType || 'class-record',
        topic: entry.topic || '',
        lessonTypes: Array.isArray(entry.lessonTypes) ? entry.lessonTypes : [],
        chapterStatus: 'running',
        coveredPortion: entry.coveredPortion || '',
        notes: entry.notes || '',
        userId: user.uid,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
      toast({ title: 'পরের দিনে স্থানান্তরিত ✓', description: `${nextDate} তারিখে নতুন এন্ট্রি তৈরি হয়েছে।` });
    } catch {
      toast({ variant: 'destructive', title: 'পিছিয়ে দেওয়া যায়নি' });
    }
  };

  const handleShareWhatsAppSummary = async (entriesToShare: any[]) => {
    if (!entriesToShare || entriesToShare.length === 0) {
      toast({ variant: 'destructive', title: 'শেয়ার করার মতো কোনো রেকর্ড নেই' });
      return;
    }
    const inst = schoolInfo?.name || 'টপ গ্রেড টিউটোরিয়ালস';
    const monthName = MONTHS_BN.find(m => m.id === selectedMonth)?.name || '';
    const lines = entriesToShare.slice(0, 15).map((e, i) => {
      const cls = CLASSES.find(c => c.id === e.classId)?.label || e.classId;
      return `${toBengaliNumber(i + 1)}. [${e.date}] ${cls} শ্রেণি - ${e.subject}\n   অধ্যায়: ${e.topic}${e.coveredPortion ? ` (${e.coveredPortion})` : ''}${e.notes ? `\n   বিস্তারিত: ${e.notes}` : ''}`;
    });
    const text = `📚 *${inst} — ডায়েরি সারসংক্ষেপ (${monthName} ${toBengaliNumber(selectedYear)})*\n\n${lines.join('\n\n')}`;
    try {
      await navigator.clipboard.writeText(text);
    } catch {}
    window.open(`https://wa.me/?text=${encodeURIComponent(text)}`, '_blank', 'noopener,noreferrer');
    toast({ title: 'WhatsApp শেয়ার প্রস্তুত ✓', description: 'বার্তাটি ক্লিপবোর্ডেও কপি করা হয়েছে।' });
  };

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!db || !user) return;
    if (!formData.classId || !formData.subject) {
      toast({ variant: "destructive", title: "তথ্য অসম্পূর্ণ", description: "শ্রেণি ও বিষয় নিশ্চিত করুন।" });
      return;
    }

    const validRows = visiblePlanRows.filter(r => r.date);
    if (validRows.length === 0) {
      toast({ variant: "destructive", title: "তারিখ নেই", description: "কমপক্ষে একটি তারিখ নিশ্চিত করুন।" });
      return;
    }

    const uniqueDates = new Set(validRows.map(r => r.date));
    if (uniqueDates.size !== validRows.length) {
      toast({
        variant: "destructive",
        title: "ডুপ্লিকেট তারিখ",
        description: "একই তারিখ একাধিকবার রয়েছে। অনুগ্রহ করে ডুপ্লিকেট তারিখ পরিবর্তন বা মুছে ফেলুন।",
      });
      return;
    }

    setIsSaving(true);
    try {
      if (editingId) {
        const row = validRows[0];
        await updateDoc(doc(db, 'diary', editingId), {
          classId: formData.classId,
          subject: formData.subject,
          entryType: formData.entryType || 'class-record',
          date: row.date,
          topic: row.topic,
          notes: row.notes,
          lessonTypes: row.lessonTypes,
          chapterStatus: row.chapterStatus,
          coveredPortion: row.coveredPortion,
          userId: user.uid,
          updatedAt: serverTimestamp(),
        });
        toast({ title: "সফল", description: "ডায়েরি আপডেট করা হয়েছে।" });
      } else {
        let addedCount = 0;
        let updatedCount = 0;
        const ops: Promise<any>[] = [];

        for (const row of validRows) {
          const existingEntry = row.existingId
            ? diaryEntries?.find(e => e.id === row.existingId)
            : diaryEntries?.find(e => e.classId === formData.classId && e.subject === formData.subject && e.date === row.date && !isWeeklyExamDiaryEntry(e));

          if (existingEntry) {
            if (!unlockedSavedRowIds.has(row.id)) continue;
            const prevTypes = Array.isArray(existingEntry.lessonTypes) ? existingEntry.lessonTypes : [];
            const typesChanged = JSON.stringify(prevTypes) !== JSON.stringify(row.lessonTypes);
            const typeChanged = (existingEntry.entryType || 'class-record') !== (formData.entryType || 'class-record');
            const hasChanged =
              (existingEntry.date || '') !== row.date ||
              (existingEntry.topic || '') !== row.topic ||
              (existingEntry.notes || '') !== row.notes ||
              (existingEntry.chapterStatus || 'running') !== row.chapterStatus ||
              (existingEntry.coveredPortion || '') !== row.coveredPortion ||
              typesChanged ||
              typeChanged;
            if (hasChanged) {
              updatedCount++;
              ops.push(
                updateDoc(doc(db, 'diary', existingEntry.id), {
                  classId: formData.classId,
                  subject: formData.subject,
                  entryType: formData.entryType || existingEntry.entryType || 'class-record',
                  date: row.date,
                  topic: row.topic,
                  notes: row.notes,
                  lessonTypes: row.lessonTypes,
                  chapterStatus: row.chapterStatus,
                  coveredPortion: row.coveredPortion,
                  userId: user.uid,
                  updatedAt: serverTimestamp(),
                })
              );
            }
          } else if (row.topic || row.notes || row.coveredPortion || row.lessonTypes.length > 0 || validRows.length === 1) {
            addedCount++;
            ops.push(
              addDoc(collection(db, 'diary'), {
                classId: formData.classId,
                subject: formData.subject,
                entryType: formData.entryType || 'class-record',
                date: row.date,
                topic: row.topic,
                notes: row.notes,
                lessonTypes: row.lessonTypes,
                chapterStatus: row.chapterStatus,
                coveredPortion: row.coveredPortion,
                userId: user.uid,
                createdAt: serverTimestamp(),
                updatedAt: serverTimestamp(),
              })
            );
          }
        }

        if (ops.length === 0) {
          toast({ title: "তথ্য অপরিবর্তিত", description: "নতুন বা পরিবর্তিত কোনো পরিকল্পনা পাওয়া যায়নি।" });
          setIsSaving(false);
          return;
        }

        await Promise.all(ops);
        const parts: string[] = [];
        if (addedCount > 0) parts.push(`${toBengaliNumber(addedCount)}টি নতুন`);
        if (updatedCount > 0) parts.push(`${toBengaliNumber(updatedCount)}টি আপডেট`);
        toast({ title: "সফল", description: `ডায়েরি/পরিকল্পনা সংরক্ষণ করা হয়েছে (${parts.join(', ')})।` });
      }
      lastLoadedKeyRef.current = '';
      setUnlockedSavedRowIds(new Set());
      const wasEditing = Boolean(editingId);
      setFormData({
        date: format(new Date(), 'yyyy-MM-dd'),
        classId: wasEditing ? '' : formData.classId,
        subject: '',
        topic: '',
        notes: '',
        entryType: wasEditing ? 'class-record' : formData.entryType,
      });
      setPlanRows([{ id: 'row_1', date: format(new Date(), 'yyyy-MM-dd'), topic: '', notes: '', lessonTypes: [], chapterStatus: 'running', coveredPortion: '' }]);
      if (formData.classId && formData.subject) { try { localStorage.removeItem(`diary_draft_v1_${formData.classId}_${formData.subject}_${routineYearFilter}`); } catch {} }
      if (wasEditing) {
        setIsAdding(false);
      } else if (typeof window !== 'undefined') {
        window.scrollTo({ top: 0, behavior: 'smooth' });
      }
      setEditingId(null);
    } catch (error) {
      toast({ variant: "destructive", title: "ত্রুটি", description: "সেভ করা সম্ভব হয়নি।" });
    } finally {
      setIsSaving(false);
    }
  };

  const handleEdit = (entry: any) => {
    const entryYear = String(entry.date || '').split('-')[0];
    if (/^\d{4}$/.test(entryYear)) {
      setRoutineYearFilter(entryYear);
    }
    setUnlockedSavedRowIds(new Set());
    setFormData({
      date: entry.date,
      classId: entry.classId || '',
      subject: entry.subject || '',
      topic: entry.topic || '',
      notes: entry.notes || '',
      entryType: (entry.entryType as EntryType) || 'class-record'
    });
    setPlanRows([{
      id: entry.id,
      existingId: entry.id,
      date: entry.date,
      topic: entry.topic || '',
      notes: entry.notes || '',
      lessonTypes: Array.isArray(entry.lessonTypes) ? entry.lessonTypes : [],
      chapterStatus: (entry.chapterStatus || 'running') as ChapterStatus,
      coveredPortion: entry.coveredPortion || '',
    }]);
    setEditingId(entry.id);
    setIsAdding(true);
  };

  const handleDelete = async (id: string) => {
    if (!db || !confirm("আপনি কি নিশ্চিত?")) return;
    try {
      await deleteDoc(doc(db, 'diary', id));
      toast({ title: "সফল", description: "ডায়েরি মুছে ফেলা হয়েছে।" });
    } catch (e) {
      toast({ variant: "destructive", title: "ত্রুটি", description: "মুছে ফেলা সম্ভব হয়নি।" });
    }
  };

  if (userLoading || diaryLoading) {
    return (
      <div className="flex flex-col items-center justify-center p-20 min-h-[50vh]">
        <Loader2 className="w-10 h-10 animate-spin text-primary" />
        <p className="mt-4 text-muted-foreground font-bold font-kalpurush">ডায়েরি লোড হচ্ছে...</p>
      </div>
    );
  }

  if (!canViewDiary) {
    return <PermissionNotice title="টিচার্স ডায়েরি দেখার অনুমতি নেই" />;
  }

  return (
    <div className="max-w-6xl mx-auto space-y-6 animate-fade-in pb-24 lg:pb-10 font-kalpurush">
      <header className="flex items-center justify-between border-b pb-6 no-print">
        <div className="flex items-center gap-4">
          <div className="w-12 h-12 rounded-xl bg-indigo-600 text-white flex items-center justify-center shadow-lg">
            <BookOpen className="w-7 h-7" />
          </div>
          <div>
            <h2 className="text-2xl font-black text-foreground">ডিজিটাল টিচার্স ডায়েরি</h2>
            <p className="text-xs text-muted-foreground font-bold">আপনার প্রতিদিনের ক্লাস রেকর্ড সংরক্ষণ করুন</p>
          </div>
        </div>
        {canManageDiary && (
        <Button 
          onClick={() => {
            setIsAdding(!isAdding);
            setEditingId(null);
            setUnlockedSavedRowIds(new Set());
            if (!isAdding) {
              lastLoadedKeyRef.current = '';
              const initYr = academicYear || selectedYear || format(new Date(), 'yyyy');
              setRoutineYearFilter(initYr);
              setFormData({ date: format(new Date(), 'yyyy-MM-dd'), classId: '', subject: '', topic: '', notes: '', entryType: 'class-record' });
              setPlanRows([{ id: 'row_1', date: format(new Date(), 'yyyy-MM-dd'), topic: '', notes: '', lessonTypes: [], chapterStatus: 'running', coveredPortion: '' }]);
            }
          }}
          className={cn("gap-2 font-bold", isAdding ? "bg-muted text-muted-foreground" : "bg-indigo-600 hover:bg-indigo-700")}
        >
          {isAdding ? <ArrowLeft className="w-4 h-4" /> : <Plus className="w-4 h-4" />}
          {isAdding ? "ফিরে যান" : "নতুন রেকর্ড"}
        </Button>
        )}
      </header>

      {isAdding ? (
        <Card className="shadow-2xl border-2 border-black overflow-hidden animate-in fade-in slide-in-from-bottom-4 duration-300 no-print">
          <CardHeader className="bg-indigo-600 text-white py-4 border-b-2 border-black">
            <CardTitle className="text-lg font-black flex items-center gap-2">
              <FileText className="w-5 h-5" /> {editingId ? "ডায়েরি আপডেট করুন" : formData.entryType === 'exam-suggestion' ? "নতুন পরীক্ষার সাজেশন তৈরি করুন" : formData.entryType === 'lesson-plan' ? "নতুন পাঠপরিকল্পনা (Lesson Plan) এন্ট্রি" : "নতুন ডায়েরি এন্ট্রি"}
            </CardTitle>
          </CardHeader>
          <CardContent className="p-0">
            <form onSubmit={handleSave}>
              <div className="grid grid-cols-1 sm:grid-cols-2 md:grid-cols-6 border-b-2 border-black">
                <div className="p-4 border-r-0 md:border-r-2 border-b-2 md:border-b-0 border-black bg-slate-50">
                  <label className="block text-xs font-black text-indigo-700 uppercase mb-2 tracking-wider">শ্রেণির ড্রপডাউন</label>
                  <Select onValueChange={v => setFormData(p => ({...p, classId: v}))} value={formData.classId}>
                    <SelectTrigger className="font-bold h-12 border-2 border-black bg-white ring-offset-0 focus:ring-0">
                      <SelectValue placeholder="শ্রেণি নির্বাচন করুন" />
                    </SelectTrigger>
                    <SelectContent className="border-2 border-black font-kalpurush">
                      {CLASSES.map(c => <SelectItem key={c.id} value={c.id} className="font-bold">{c.label} শ্রেণি</SelectItem>)}
                    </SelectContent>
                  </Select>
                </div>
                <div className="p-4 border-r-0 md:border-r-2 border-b-2 md:border-b-0 border-black bg-slate-50">
                  <label className="block text-xs font-black text-indigo-700 uppercase mb-2 tracking-wider">বিষয়ের ড্রপ ডাউন</label>
                  <Select onValueChange={v => setFormData(p => ({...p, subject: v}))} value={formData.subject} disabled={!formData.classId}>
                    <SelectTrigger className="font-bold h-12 border-2 border-black bg-white ring-offset-0 focus:ring-0">
                      <SelectValue placeholder="বিষয় নির্বাচন করুন" />
                    </SelectTrigger>
                    <SelectContent className="border-2 border-black font-kalpurush">
                      {subjectsList.map(s => <SelectItem key={s} value={s} className="font-bold">{s}</SelectItem>)}
                    </SelectContent>
                  </Select>
                </div>
                <div className="p-4 border-r-0 md:border-r-2 border-b-2 md:border-b-0 border-black bg-indigo-50/60">
                  <label className="block text-xs font-black text-indigo-700 uppercase mb-2 tracking-wider">ডায়েরির ধরন / ব্যবহার</label>
                  <Select value={formData.entryType} onValueChange={(v: EntryType) => setFormData(p => ({ ...p, entryType: v }))}>
                    <SelectTrigger className="font-bold h-12 border-2 border-black bg-white ring-offset-0 focus:ring-0">
                      <SelectValue />
                    </SelectTrigger>
                    <SelectContent className="border-2 border-black font-kalpurush">
                      <SelectItem value="class-record" className="font-bold text-blue-800">📘 দৈনিক ক্লাস রেকর্ড</SelectItem>
                      <SelectItem value="lesson-plan" className="font-bold text-emerald-800">📝 পাঠপরিকল্পনা (Lesson Plan)</SelectItem>
                      <SelectItem value="exam-suggestion" className="font-bold text-purple-800">🎯 পরীক্ষার সাজেশন (Suggestion)</SelectItem>
                    </SelectContent>
                  </Select>
                </div>
                <div className="p-4 border-r-0 md:border-r-2 border-b-2 md:border-b-0 border-black bg-slate-50">
                  <label className="block text-xs font-black text-indigo-700 uppercase mb-2 tracking-wider">রুটিনের ধরন</label>
                  <Select value={routineSourceFilter} onValueChange={(v: 'main' | 'standalone' | 'both') => setRoutineSourceFilter(v)}>
                    <SelectTrigger className="font-bold h-12 border-2 border-black bg-white ring-offset-0 focus:ring-0">
                      <SelectValue />
                    </SelectTrigger>
                    <SelectContent className="border-2 border-black font-kalpurush">
                      <SelectItem value="main" className="font-bold">🔗 মেইন রুটিন</SelectItem>
                      <SelectItem value="standalone" className="font-bold text-indigo-700">📌 স্বতন্ত্র রুটিন</SelectItem>
                      <SelectItem value="both" className="font-bold text-emerald-700">📋 উভয় রুটিন (সব)</SelectItem>
                    </SelectContent>
                  </Select>
                </div>
                <div className="p-4 border-r-0 md:border-r-2 border-b-2 md:border-b-0 border-black bg-slate-50">
                  <label className="block text-xs font-black text-indigo-700 uppercase mb-2 tracking-wider">সাল</label>
                  <Select value={routineYearFilter} onValueChange={setRoutineYearFilter}>
                    <SelectTrigger className="font-bold h-12 border-2 border-black bg-white ring-offset-0 focus:ring-0">
                      <SelectValue placeholder="সব সাল" />
                    </SelectTrigger>
                    <SelectContent className="border-2 border-black font-kalpurush">
                      <SelectItem value="all" className="font-bold">সব সাল</SelectItem>
                      {['2024', '2025', '2026', '2027', '2028', '2029', '2030'].map(yr => (
                        <SelectItem key={yr} value={yr} className="font-bold">{toBengaliNumber(yr)}</SelectItem>
                      ))}
                    </SelectContent>
                  </Select>
                </div>
                <div className="p-4 bg-slate-50">
                  <label className="block text-xs font-black text-indigo-700 uppercase mb-2 tracking-wider">মাস</label>
                  <Select value={routineMonthFilter} onValueChange={setRoutineMonthFilter}>
                    <SelectTrigger className="font-bold h-12 border-2 border-black bg-white ring-offset-0 focus:ring-0">
                      <SelectValue placeholder="সব মাস" />
                    </SelectTrigger>
                    <SelectContent className="border-2 border-black font-kalpurush">
                      <SelectItem value="all" className="font-bold">সব মাস</SelectItem>
                      {MONTHS_BN.map(m => (
                        <SelectItem key={m.id} value={m.id} className="font-bold">{m.name}</SelectItem>
                      ))}
                    </SelectContent>
                  </Select>
                </div>
              </div>

              {formData.classId && (
                <div className="p-3 sm:px-4 bg-slate-50 border-b-2 border-black grid grid-cols-1 sm:flex sm:flex-wrap sm:items-center gap-2 sm:gap-2.5 w-full min-w-0 overflow-hidden">
                  {subjectsList.length > 0 && (() => {
                    const plannedCount = subjectsList.filter(s => (formClassSubjectCounts[s] || 0) > 0).length;
                    return (
                      <Button
                        type="button"
                        variant="outline"
                        onClick={() => setClassSubjectsPopupOpen(true)}
                        className="w-full sm:w-auto min-h-10 h-auto sm:h-9 py-2 sm:py-0 px-3 rounded-xl sm:rounded-lg border-2 border-emerald-600 bg-emerald-50 hover:bg-emerald-100 text-emerald-950 font-black text-xs gap-2 sm:gap-1.5 shadow-2xs whitespace-normal text-left justify-between sm:justify-center max-w-full"
                      >
                        <span className="flex items-center gap-1.5 min-w-0 flex-1 sm:flex-initial">
                          <CheckCircle2 className="w-4 h-4 text-emerald-700 shrink-0" />
                          <span className="leading-snug break-words">
                            {CLASSES.find(c => c.id === formData.classId)?.label} শ্রেণির বিষয়ের অবস্থা ({routineMonthFilter === 'all' ? 'সকল মাস' : (MONTHS_BN.find(m => m.id === routineMonthFilter)?.name || '')}{routineYearFilter === 'all' ? ' • সব সাল' : ` ${toBengaliNumber(routineYearFilter)}`})
                          </span>
                        </span>
                        <Badge className="bg-emerald-700 text-white text-[10px] font-black shrink-0 whitespace-nowrap">
                          {toBengaliNumber(plannedCount)}/{toBengaliNumber(subjectsList.length)}
                        </Badge>
                      </Button>
                    );
                  })()}

                  {formData.subject && (
                    <Button
                      type="button"
                      variant="outline"
                      onClick={() => setRoutineDatesPopupOpen(true)}
                      className="w-full sm:w-auto min-h-10 h-auto sm:h-9 py-2 sm:py-0 px-3 rounded-xl sm:rounded-lg border-2 border-indigo-600 bg-indigo-50 hover:bg-indigo-100 text-indigo-950 font-black text-xs gap-2 sm:gap-1.5 shadow-2xs whitespace-normal text-left justify-between sm:justify-center max-w-full"
                    >
                      <span className="flex items-center gap-1.5 min-w-0 flex-1 sm:flex-initial">
                        <Calendar className="w-4 h-4 text-indigo-700 shrink-0" />
                        <span className="leading-snug break-words">রুটিন অনুযায়ী বার ও তারিখ</span>
                      </span>
                      {routineMonthFilter !== 'all' && (
                        <Badge className="bg-indigo-700 text-white text-[10px] font-black shrink-0 whitespace-nowrap">
                          {toBengaliNumber(selectedMonthRoutineDates.length)}টি
                        </Badge>
                      )}
                    </Button>
                  )}

                  {formData.subject && chaptersList.length > 0 && (() => {
                    const completedCount = chaptersList.filter(ch => chapterProgressMap[ch]?.status === 'completed').length;
                    const testedCount = chaptersList.filter(ch => (chapterExamCountMap[ch]?.count || 0) > 0).length;
                    return (
                      <Button
                        type="button"
                        variant="outline"
                        onClick={() => setChapterProgressPopupOpen(true)}
                        className="w-full sm:w-auto min-h-10 h-auto sm:h-9 py-2 sm:py-0 px-3 rounded-xl sm:rounded-lg border-2 border-purple-600 bg-purple-50 hover:bg-purple-100 text-purple-950 font-black text-xs gap-2 sm:gap-1.5 shadow-2xs whitespace-normal text-left justify-between sm:justify-center max-w-full"
                      >
                        <span className="flex items-center gap-1.5 min-w-0 flex-1 sm:flex-initial">
                          <BookOpen className="w-4 h-4 text-purple-700 shrink-0" />
                          <span className="leading-snug break-words">অধ্যায়ভিত্তিক পাঠ ও পরীক্ষার অগ্রগতি ({formData.subject})</span>
                        </span>
                        <Badge className="bg-purple-700 text-white text-[10px] font-black shrink-0 whitespace-nowrap">
                          {toBengaliNumber(completedCount)}/{toBengaliNumber(chaptersList.length)} • পরীক্ষা {toBengaliNumber(testedCount)}
                        </Badge>
                      </Button>
                    );
                  })()}

                  {formData.subject && (
                    <Button
                      type="button"
                      variant="outline"
                      onClick={() => fetchImportantChaptersAi(false)}
                      className="w-full sm:w-auto min-h-10 h-auto sm:h-9 py-2 sm:py-0 px-3 rounded-xl sm:rounded-lg border-2 border-amber-500 bg-amber-50 hover:bg-amber-100 text-amber-950 font-black text-xs gap-2 sm:gap-1.5 shadow-2xs whitespace-normal text-left justify-start sm:justify-center max-w-full"
                    >
                      <Sparkles className="w-4 h-4 text-amber-600 shrink-0" />
                      <span className="leading-snug break-words">গুরুত্বপূর্ণ অধ্যায় (AI)</span>
                      {savedImportantChapters[`${formData.classId}::${formData.subject}`] && (
                        <Badge className="bg-emerald-600 text-white text-[10px] font-black shrink-0 whitespace-nowrap">
                          ✓ সেভ
                        </Badge>
                      )}
                    </Button>
                  )}

{isSscBangla1st && (
                    <button
                      type="button"
                      onClick={() => setUseSsc2027BanglaSyllabus(prev => !prev)}
                      className={cn(
                        'w-full sm:w-auto min-h-10 h-auto sm:h-9 py-2 sm:py-0 px-3 rounded-xl sm:rounded-lg border-2 font-black text-xs flex items-center gap-1.5 shadow-2xs transition-colors',
                        useSsc2027BanglaSyllabus
                          ? 'border-indigo-600 bg-indigo-600 text-white hover:bg-indigo-700'
                          : 'border-slate-300 bg-white text-slate-700 hover:bg-slate-50'
                      )}
                      title="২০২৭ সালের এসএসসি সংক্ষিপ্ত পাঠ্যসূচি (৩২টি অধ্যায়) বনাম সম্পূর্ণ বই (৬১টি)"
                    >
                      <span>{useSsc2027BanglaSyllabus ? '✓ ২০২৭ এসএসসি সিলেবাস (৩২টি)' : 'সম্পূর্ণ বই (৬১টি)'}</span>
                    </button>
                  )}

                  {Object.keys(savedImportantChapters).length > 0 && (() => {
                    const savedList = Object.values(savedImportantChapters).sort((a, b) => (b.savedAt || '').localeCompare(a.savedAt || ''));
                    return (
                      <Button
                        type="button"
                        variant="outline"
                        onClick={() => {
                          const curKey = formData.classId && formData.subject ? `${formData.classId}::${formData.subject}` : '';
                          const targetKey = (curKey && savedImportantChapters[curKey]) ? curKey : (savedList[0]?.key || curKey);
                          if (targetKey) {
                            setImportantChaptersViewKey(targetKey);
                            const rec = savedImportantChapters[targetKey];
                            if (rec?.text && !importantChaptersCache[targetKey]) {
                              setImportantChaptersCache(prev => ({ ...prev, [targetKey]: rec.text }));
                            }
                          }
                          setShowSavedImportantList(true);
                          setImportantChaptersPopupOpen(true);
                        }}
                        className="w-full sm:w-auto min-h-10 h-auto sm:h-9 py-2 sm:py-0 px-3 rounded-xl sm:rounded-lg border-2 border-emerald-600 bg-emerald-50 hover:bg-emerald-100 text-emerald-950 font-black text-xs gap-2 sm:gap-1.5 shadow-2xs whitespace-normal text-left justify-start sm:justify-center max-w-full"
                      >
                        <FileText className="w-4 h-4 text-emerald-700 shrink-0" />
                        <span className="leading-snug break-words">সেভকৃত গুরুত্বপূর্ণ অধ্যায়</span>
                        <Badge className="bg-emerald-700 text-white text-[10px] font-black shrink-0 whitespace-nowrap">
                          {toBengaliNumber(savedList.length)}টি
                        </Badge>
                      </Button>
                    );
                  })()}
                </div>
              )}

              {/* Popup 1: Class Subject Status */}
              <Dialog open={classSubjectsPopupOpen} onOpenChange={setClassSubjectsPopupOpen}>
                <DialogContent className="max-w-3xl max-h-[78vh] overflow-y-auto font-kalpurush border-2 border-black z-[160]">
                  <DialogHeader className="border-b pb-2">
                    <DialogTitle className="text-base font-black text-slate-900">
                      {CLASSES.find(c => c.id === formData.classId)?.label} শ্রেণির বিষয়ের অবস্থা ({routineMonthFilter === 'all' ? 'সকল মাস' : (MONTHS_BN.find(m => m.id === routineMonthFilter)?.name || '')}{routineYearFilter === 'all' ? ' • সব সাল' : ` ${toBengaliNumber(routineYearFilter)}`})
                    </DialogTitle>
                  </DialogHeader>
                  {formData.classId && subjectsList.length > 0 && (() => {
                    const plannedSubs = subjectsList.filter(s => (formClassSubjectCounts[s] || 0) > 0);
                    const unplannedSubs = subjectsList.filter(s => (formClassSubjectCounts[s] || 0) === 0);
                    return (
                      <div className="space-y-3 pt-1">
                        <div className="flex flex-wrap items-center gap-2 text-[11px] font-black">
                          <span className="inline-flex items-center justify-center h-7 px-2.5 rounded-lg bg-emerald-600 text-white border-2 border-emerald-800">
                            তৈরি হয়েছে: {toBengaliNumber(plannedSubs.length)}/{toBengaliNumber(subjectsList.length)}টি
                          </span>
                          {unplannedSubs.length > 0 && (
                            <span className="inline-flex items-center justify-center h-7 px-2.5 rounded-lg bg-white text-rose-700 border-2 border-rose-400">
                              বাকি: {toBengaliNumber(unplannedSubs.length)}টি
                            </span>
                          )}
                        </div>
                        {plannedSubs.length > 0 && (
                          <div className="space-y-2">
                            <div className="text-xs font-black text-emerald-900">পরিকল্পনা সম্পন্ন ({toBengaliNumber(plannedSubs.length)}টি)</div>
                            <div className="grid grid-cols-2 sm:flex sm:flex-wrap gap-2">
                              {plannedSubs.map((sub) => {
                                const cnt = formClassSubjectCounts[sub] || 0;
                                const examCnt = formClassWeeklyExamCounts[sub] || 0;
                                const isActive = formData.subject === sub;
                                return (
                                  <button
                                    key={sub}
                                    type="button"
                                    onClick={() => { setFormData(prev => ({ ...prev, subject: sub })); setClassSubjectsPopupOpen(false); }}
                                    className={cn(
                                      "flex flex-col justify-between items-start gap-1.5 p-2.5 rounded-xl border-2 text-left transition-all cursor-pointer sm:flex-row sm:items-center sm:px-2.5 sm:py-1.5 sm:rounded-lg",
                                      isActive ? "bg-indigo-600 text-white border-indigo-900 shadow-sm" : "bg-emerald-50 text-emerald-950 border-emerald-400 hover:bg-emerald-100"
                                    )}
                                  >
                                    <span className="flex items-center gap-1.5 text-xs font-bold">
                                      <CheckCircle2 className={cn("w-3.5 h-3.5 shrink-0", isActive ? "text-white" : "text-emerald-600")} />
                                      <span>{sub}</span>
                                    </span>
                                    <span className="flex items-center gap-1 shrink-0">
                                      <span className={cn("text-[10px] font-black px-1.5 py-0.5 rounded-md", isActive ? "bg-white/20 text-white" : "bg-white text-emerald-900 border border-emerald-300")}>{toBengaliNumber(cnt)}টি</span>
                                      {examCnt > 0 && (
                                        <span className={cn("px-1.5 py-0.5 rounded-md text-[10px] font-black border", isActive ? "bg-purple-500/40 text-white border-white/40" : "bg-purple-100 text-purple-800 border-purple-300")}>পরীক্ষা {toBengaliNumber(examCnt)}</span>
                                      )}
                                    </span>
                                  </button>
                                );
                              })}
                            </div>
                          </div>
                        )}
                        {unplannedSubs.length > 0 && (
                          <div className={cn("space-y-2", plannedSubs.length > 0 && "pt-3 border-t border-dashed border-slate-300")}>
                            <div className="text-xs font-black text-slate-600">বাকি বিষয় ({toBengaliNumber(unplannedSubs.length)}টি) — সিলেক্ট করে তৈরি করুন</div>
                            <div className="grid grid-cols-2 sm:flex sm:flex-wrap gap-2">
                              {unplannedSubs.map((sub) => {
                                const examCnt = formClassWeeklyExamCounts[sub] || 0;
                                const isActive = formData.subject === sub;
                                return (
                                  <button
                                    key={sub}
                                    type="button"
                                    onClick={() => { setFormData(prev => ({ ...prev, subject: sub })); setClassSubjectsPopupOpen(false); }}
                                    className={cn(
                                      "flex flex-col justify-between items-start gap-1.5 p-2.5 rounded-xl border-2 text-left transition-all cursor-pointer sm:flex-row sm:items-center sm:px-2.5 sm:py-1.5 sm:rounded-lg",
                                      isActive ? "bg-indigo-600 text-white border-indigo-900 shadow-sm border-solid" : "bg-white text-slate-700 border-dashed border-slate-300 hover:border-slate-400 hover:bg-slate-100"
                                    )}
                                  >
                                    <span className="flex items-center gap-1.5 text-xs font-bold">
                                      <span className={cn("w-2.5 h-2.5 rounded-full border-2 shrink-0", isActive ? "border-white bg-white/30" : "border-slate-400")} aria-hidden="true" />
                                      <span>{sub}</span>
                                    </span>
                                    <span className="flex items-center gap-1 shrink-0">
                                      <span className={cn("text-[10px] font-black px-1.5 py-0.5 rounded-md", isActive ? "bg-white/20 text-white" : "bg-slate-100 text-slate-600 border border-slate-200")}>তৈরি হয়নি</span>
                                      {examCnt > 0 && (
                                        <span className={cn("px-1.5 py-0.5 rounded-md text-[10px] font-black border", isActive ? "bg-purple-500/40 text-white border-white/40" : "bg-purple-100 text-purple-800 border-purple-300")}>পরীক্ষা {toBengaliNumber(examCnt)}</span>
                                      )}
                                    </span>
                                  </button>
                                );
                              })}
                            </div>
                          </div>
                        )}
                      </div>
                    );
                  })()}
                </DialogContent>
              </Dialog>

              {/* Popup 2: Routine Dates */}
              <Dialog open={routineDatesPopupOpen} onOpenChange={setRoutineDatesPopupOpen}>
                <DialogContent className="max-w-3xl max-h-[78vh] overflow-y-auto font-kalpurush border-2 border-black z-[160]">
                  <DialogHeader className="border-b pb-2">
                    <DialogTitle className="text-base font-black text-indigo-900 flex items-center justify-between gap-2 flex-wrap pr-6">
                      <span className="flex items-center gap-2">
                        <Calendar className="w-4 h-4 text-indigo-600" />
                        রুটিন অনুযায়ী নির্ধারিত বার ও তারিখ (ক্লিক করলে তারিখ অটো সেট হবে)
                      </span>
                      {routineMonthFilter !== 'all' && selectedMonthRoutineDates.length > 0 && (
                        <Button
                          type="button"
                          size="sm"
                          onClick={() => { applyAllDatesToPlanRows(selectedMonthRoutineDates.map(d => d.date)); setRoutineDatesPopupOpen(false); }}
                          className="h-8 rounded-lg border-2 border-indigo-900 text-xs font-black bg-indigo-600 hover:bg-indigo-700 text-white px-3"
                        >
                          + সবগুলো পরিকল্পনায় যোগ করুন ({toBengaliNumber(selectedMonthRoutineDates.length)})
                        </Button>
                      )}
                    </DialogTitle>
                  </DialogHeader>
                  <div className="pt-2">
                    {routineMonthFilter !== 'all' ? (
                      selectedMonthRoutineDates.length === 0 ? (
                        <p className="text-xs font-bold text-slate-500 italic">নির্বাচিত মাসে রুটিন অনুযায়ী এই বিষয়ের কোনো ক্লাস পাওয়া যায়নি।</p>
                      ) : (
                        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-2">
                          {selectedMonthRoutineDates.map((item, idx) => {
                            const dObj = new Date(item.date.replace(/-/g, '/'));
                            const monthName = !isNaN(dObj.getTime()) ? (MONTHS_BN.find(m => m.id === format(dObj, 'MM'))?.name || '') : '';
                            const dateLabel = isNaN(dObj.getTime()) ? item.date : `${toBengaliNumber(format(dObj, 'dd'))} ${monthName} ${toBengaliNumber(format(dObj, 'yyyy'))}`;
                            return (
                              <button
                                key={`month-date-${idx}`}
                                type="button"
                                onClick={() => { applyDateToPlanRow(item.date); setRoutineDatesPopupOpen(false); }}
                                className="w-full flex flex-col justify-between gap-1 px-2.5 py-2 rounded-lg bg-emerald-50 border-2 border-emerald-400 hover:bg-emerald-100 text-left text-[11px] font-black text-emerald-900 transition-all cursor-pointer"
                              >
                                <div className="truncate w-full">📆 {dateLabel}</div>
                                <div className="flex items-center justify-between gap-1 w-full">
                                  <span className="text-[10px] font-bold text-slate-700 truncate">{item.dayName} • {toBengaliNumber(item.period)}ম পিরিয়ড</span>
                                  <Badge variant="outline" className="text-[9px] py-0 px-1 border-emerald-300 bg-white text-emerald-700 shrink-0">{item.source}</Badge>
                                </div>
                              </button>
                            );
                          })}
                        </div>
                      )
                    ) : linkedRoutineSchedule.days.length === 0 && linkedRoutineSchedule.dates.length === 0 ? (
                      <p className="text-xs font-bold text-slate-500 italic">এই শ্রেণি ও বিষয়ের জন্য রুটিনে এখনো কোনো নির্ধারিত দিন বা তারিখ পাওয়া যায়নি।</p>
                    ) : (
                      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-2">
                        {linkedRoutineSchedule.days.map((item, idx) => (
                          <button
                            key={`day-${idx}`}
                            type="button"
                            onClick={() => { applyDateToPlanRow(getNearestDateForDay(item.day)); setRoutineDatesPopupOpen(false); }}
                            className="w-full flex flex-col justify-between gap-1 px-2.5 py-2 rounded-lg bg-white border-2 border-indigo-300 hover:border-indigo-600 hover:bg-indigo-100/60 text-left text-[11px] font-black text-indigo-900 transition-all cursor-pointer"
                          >
                            <div className="truncate w-full">📅 {item.day}</div>
                            <div className="flex items-center justify-between gap-1 w-full">
                              <span className="text-[10px] font-bold text-slate-600 truncate">{toBengaliNumber(item.period)}ম পিরিয়ড{item.teacher ? ` • ${item.teacher}` : ''}</span>
                              <Badge variant="outline" className="text-[9px] py-0 px-1 border-indigo-200 bg-indigo-50 text-indigo-700 shrink-0">{item.source}</Badge>
                            </div>
                          </button>
                        ))}
                        {linkedRoutineSchedule.dates.map((item, idx) => {
                          const dObj = new Date(item.date.replace(/-/g, '/'));
                          const monthName = !isNaN(dObj.getTime()) ? (MONTHS_BN.find(m => m.id === format(dObj, 'MM'))?.name || '') : '';
                          const dateLabel = isNaN(dObj.getTime()) ? item.date : `${toBengaliNumber(format(dObj, 'dd'))} ${monthName} ${toBengaliNumber(format(dObj, 'yyyy'))}`;
                          const dayName = !isNaN(dObj.getTime()) ? (Object.keys(DAY_INDEX_MAP).find(k => DAY_INDEX_MAP[k] === dObj.getDay()) || '') : '';
                          return (
                            <button
                              key={`date-${idx}`}
                              type="button"
                              onClick={() => { applyDateToPlanRow(item.date); setRoutineDatesPopupOpen(false); }}
                              className="w-full flex flex-col justify-between gap-1 px-2.5 py-2 rounded-lg bg-emerald-50 border-2 border-emerald-400 hover:bg-emerald-100 text-left text-[11px] font-black text-emerald-900 transition-all cursor-pointer"
                            >
                              <div className="truncate w-full">📆 {dateLabel}</div>
                              <div className="flex items-center justify-between gap-1 w-full">
                                <span className="text-[10px] font-bold text-slate-700 truncate">{dayName ? `${dayName} • ` : ''}{toBengaliNumber(item.period)}ম পিরিয়ড</span>
                                <Badge variant="outline" className="text-[9px] py-0 px-1 border-emerald-300 bg-white text-emerald-700 shrink-0">{item.source}</Badge>
                              </div>
                            </button>
                          );
                        })}
                      </div>
                    )}
                  </div>
                </DialogContent>
              </Dialog>

{/* Popup 4: AI Important Chapters */}
              <Dialog open={importantChaptersPopupOpen} onOpenChange={setImportantChaptersPopupOpen}>
                <DialogContent className="max-w-2xl max-h-[82vh] overflow-y-auto font-kalpurush border-2 border-black z-[160]">
                  {(() => {
                    const currentFormKey = formData.classId && formData.subject ? `${formData.classId}::${formData.subject}` : '';
                    const activeKey = importantChaptersViewKey || currentFormKey;
                    const savedEntries = Object.values(savedImportantChapters).sort((a, b) =>
                      (b.savedAt || '').localeCompare(a.savedAt || '')
                    );
                    const savedRecord = activeKey ? savedImportantChapters[activeKey] : undefined;
                    const activeClassId = savedRecord?.classId || activeKey.split('::')[0] || formData.classId;
                    const activeSubject = savedRecord?.subject || activeKey.split('::').slice(1).join('::') || formData.subject;
                    const activeClassLabel =
                      savedRecord?.classLabel ||
                      CLASSES.find(c => c.id === activeClassId)?.label ||
                      activeClassId;
                    const aiRaw = importantChaptersCache[activeKey] || savedRecord?.text || '';
                    const isCurrentFormMatch = Boolean(activeKey && activeKey === currentFormKey);
                    const activeChaptersList = isCurrentFormMatch
                      ? chaptersList
                      : activeClassId && activeSubject
                        ? ((activeClassId === '9' || activeClassId === '10') && activeSubject === 'বাংলা প্রথম' && useSsc2027BanglaSyllabus
                            ? SSC_2027_BANGLA_1ST_CHAPTERS
                            : getChaptersForSubject(activeClassId, activeSubject))
                        : [];
                    const parsed = aiRaw
                      ? extractImportantChaptersFromAiText(aiRaw, activeChaptersList)
                      : { veryImportant: [], important: [], rest: [], orderedAll: [] };
                    const isAlreadySavedSameText = Boolean(savedRecord && savedRecord.text.trim() === aiRaw.trim());
                    const cleanDisplay = aiRaw.replace(/\*\*/g, '');

                    return (
                      <>
                        <DialogHeader className="border-b pb-2.5 space-y-2">
                          <DialogTitle className="text-base font-black text-amber-950 flex items-center gap-2 pr-8 leading-snug">
                            <Sparkles className="w-4 h-4 text-amber-600 shrink-0" />
                            <span>গুরুত্বপূর্ণ অধ্যায়ের তালিকা — {activeClassLabel} শ্রেণি ({activeSubject})</span>
                          </DialogTitle>
                          <div className="flex flex-wrap items-center gap-1.5 pt-0.5">
                            <Button
                              type="button"
                              size="sm"
                              variant="outline"
                              disabled={importantChaptersLoading || !activeClassId || !activeSubject}
                              onClick={() => fetchImportantChaptersAi(true, activeClassId, activeSubject)}
                              className="h-7 px-2.5 text-[11px] font-black border-amber-400 bg-amber-50 hover:bg-amber-100 text-amber-900"
                            >
                              {importantChaptersLoading ? 'বিশ্লেষণ চলছে...' : '🔄 পুনরায় বিশ্লেষণ'}
                            </Button>
                            {aiRaw && !importantChaptersLoading && (
                              <>
                                <Button
                                  type="button"
                                  size="sm"
                                  disabled={importantChaptersSaving || isAlreadySavedSameText}
                                  onClick={() => handleSaveImportantChapters(activeClassId, activeSubject, aiRaw)}
                                  className={cn(
                                    'h-7 px-2.5 text-[11px] font-black gap-1',
                                    isAlreadySavedSameText
                                      ? 'bg-emerald-100 text-emerald-900 border border-emerald-400 hover:bg-emerald-100'
                                      : 'bg-emerald-600 hover:bg-emerald-700 text-white'
                                  )}
                                >
                                  {isAlreadySavedSameText ? (
                                    <>
                                      <CheckCircle2 className="w-3.5 h-3.5" />
                                      সেভ করা আছে
                                    </>
                                  ) : (
                                    <>
                                      <Save className="w-3.5 h-3.5" />
                                      {importantChaptersSaving ? 'সেভ হচ্ছে...' : 'সেভ করুন'}
                                    </>
                                  )}
                                </Button>
                                <Button
                                  type="button"
                                  size="sm"
                                  variant="outline"
                                  onClick={() =>
                                    handlePrintImportantChapters({
                                      classLabel: activeClassLabel,
                                      subject: activeSubject,
                                      text: aiRaw,
                                      savedAt: savedRecord?.savedAt,
                                      veryImportant: parsed.veryImportant,
                                      important: parsed.important,
                                      rest: parsed.rest,
                                    })
                                  }
                                  className="h-7 px-2.5 text-[11px] font-black border-blue-500 bg-blue-50 hover:bg-blue-100 text-blue-900 gap-1"
                                >
                                  <Printer className="w-3.5 h-3.5" />
                                  প্রিন্ট করুন
                                </Button>
                              </>
                            )}
                            {savedEntries.length > 0 && (
                              <Button
                                type="button"
                                size="sm"
                                variant="outline"
                                onClick={() => setShowSavedImportantList(prev => !prev)}
                                className={cn(
                                  'h-7 px-2.5 text-[11px] font-black gap-1 border-slate-300',
                                  showSavedImportantList ? 'bg-slate-800 text-white hover:bg-slate-700' : 'bg-white text-slate-800 hover:bg-slate-50'
                                )}
                              >
                                <FileText className="w-3.5 h-3.5" />
                                সেভ তালিকা ({toBengaliNumber(savedEntries.length)})
                              </Button>
                            )}
                          </div>
                          {savedRecord?.savedAt && (() => {
                            const dt = new Date(savedRecord.savedAt);
                            if (isNaN(dt.getTime())) return null;
                            return (
                              <p className="text-[10.5px] font-bold text-emerald-800">
                                সেভ করা হয়েছে: {toBengaliNumber(format(dt, 'dd/MM/yyyy'))}
                              </p>
                            );
                          })()}
                        </DialogHeader>

                        {/* Syllabus File Upload & Saved Files Section (PDF, JPG, PNG) */}
                        {activeClassId && activeSubject && (() => {
                          const currentSylFiles = syllabusFilesMap[activeKey] || [];
                          return (
                            <div className="mt-2 p-2.5 rounded-xl bg-indigo-50/70 border border-indigo-200 space-y-2">
                              <div className="flex flex-wrap items-center justify-between gap-2">
                                <span className="text-[11px] font-black text-indigo-950 flex items-center gap-1.5">
                                  <Upload className="w-3.5 h-3.5 text-indigo-600" />
                                  সিলেবাস আপলোড (PDF / JPG / PNG) ও সংরক্ষণ:
                                </span>
                                <div className="flex flex-wrap items-center gap-1.5">
                                  <label className={cn(
                                    'inline-flex items-center gap-1 h-7 px-2.5 rounded-md border text-[11px] font-black cursor-pointer transition-colors',
                                    syllabusUploading
                                      ? 'bg-slate-200 text-slate-500 border-slate-300 pointer-events-none'
                                      : 'bg-indigo-600 hover:bg-indigo-700 text-white border-indigo-800'
                                  )}>
                                    {syllabusUploading ? <Loader2 className="w-3 h-3 animate-spin" /> : <Upload className="w-3 h-3" />}
                                    <span>{syllabusUploading ? 'আপলোড হচ্ছে...' : 'ফাইল আপলোড ও সেভ'}</span>
                                    <input
                                      type="file"
                                      accept=".pdf,image/jpeg,image/png,image/jpg,application/pdf"
                                      multiple
                                      className="hidden"
                                      onChange={(e) => {
                                        handleUploadSyllabusFiles(e.target.files, activeClassId, activeSubject);
                                        e.target.value = '';
                                      }}
                                    />
                                  </label>
                                  {currentSylFiles.length > 0 && (
                                    <Button
                                      type="button"
                                      size="sm"
                                      disabled={importantChaptersLoading}
                                      onClick={() => fetchImportantChaptersAi(true, activeClassId, activeSubject)}
                                      className="h-7 px-2.5 text-[11px] font-black bg-amber-500 hover:bg-amber-600 text-white gap-1"
                                    >
                                      <Sparkles className="w-3 h-3" />
                                      সিলেবাস ও বোর্ড প্রশ্ন বিশ্লেষণ
                                    </Button>
                                  )}
                                </div>
                              </div>
                              {currentSylFiles.length > 0 ? (
                                <div className="flex flex-wrap gap-1.5">
                                  {currentSylFiles.map(f => (
                                    <div key={f.id} className="inline-flex items-center gap-1.5 px-2 py-1 rounded-lg bg-white border border-indigo-300 text-[11px] font-bold text-indigo-950">
                                      <FileText className="w-3 h-3 text-indigo-600 shrink-0" />
                                      <a
                                        href={f.url}
                                        target="_blank"
                                        rel="noopener noreferrer"
                                        download={f.name}
                                        className="max-w-[160px] truncate hover:underline text-indigo-800"
                                        title={f.name}
                                      >
                                        {f.name}
                                      </a>
                                      <span className="text-[9px] px-1 py-0 rounded bg-emerald-100 text-emerald-800 font-black">সেভ</span>
                                      <button
                                        type="button"
                                        onClick={() => handleDeleteSyllabusFile(activeClassId, activeSubject, f.id)}
                                        className="text-rose-600 hover:bg-rose-50 rounded p-0.5"
                                        title="ফাইল মুছুন"
                                      >
                                        <Trash2 className="w-3 h-3" />
                                      </button>
                                    </div>
                                  ))}
                                </div>
                              ) : (
                                <p className="text-[10.5px] font-bold text-indigo-800">
                                  সিলেবাসের PDF বা ছবি (JPG/PNG) আপলোড করলে তা সেভ থাকবে এবং AI সেই সিলেবাস ও বিভিন্ন বোর্ডের প্রশ্ন বিশ্লেষণ করে গুরুত্বপূর্ণ অধ্যায় বের করে দিবে।
                                </p>
                              )}
                            </div>
                          );
                        })()}

                        {showSavedImportantList && savedEntries.length > 0 && (
                          <div className="mt-2 p-2.5 rounded-xl bg-slate-50 border border-slate-300 space-y-1.5">
                            <p className="text-[11px] font-black text-slate-800">সংরক্ষিত গুরুত্বপূর্ণ অধ্যায়ের তালিকা:</p>
                            <div className="flex flex-wrap gap-1.5 max-h-36 overflow-y-auto">
                              {savedEntries.map(item => (
                                <div
                                  key={item.key}
                                  className={cn(
                                    'inline-flex items-center gap-1 rounded-lg border px-2 py-1 text-[11px] font-bold',
                                    item.key === activeKey
                                      ? 'bg-emerald-600 text-white border-emerald-700'
                                      : 'bg-white text-slate-800 border-slate-300 hover:bg-slate-100'
                                  )}
                                >
                                  <button
                                    type="button"
                                    onClick={() => {
                                      setImportantChaptersViewKey(item.key);
                                      if (!importantChaptersCache[item.key]) {
                                        setImportantChaptersCache(prev => ({ ...prev, [item.key]: item.text }));
                                      }
                                    }}
                                    className="text-left"
                                  >
                                    {item.classLabel} • {item.subject}
                                  </button>
                                  <button
                                    type="button"
                                    onClick={() => handleDeleteSavedImportantChapters(item.key)}
                                    title="মুছুন"
                                    className={cn(
                                      'ml-0.5 rounded p-0.5 hover:bg-black/10',
                                      item.key === activeKey ? 'text-white' : 'text-rose-600'
                                    )}
                                  >
                                    <Trash2 className="w-3 h-3" />
                                  </button>
                                </div>
                              ))}
                            </div>
                          </div>
                        )}

                        <div className="pt-2">
                          {importantChaptersLoading ? (
                            <div className="py-10 flex flex-col items-center justify-center gap-3 text-amber-900">
                              <Loader2 className="w-8 h-8 animate-spin text-amber-600" />
                              <p className="text-xs font-black">AI বোর্ড প্রশ্ন বিশ্লেষণ করে গুরুত্বপূর্ণ অধ্যায়গুলোর তালিকা তৈরি করছে...</p>
                            </div>
                          ) : aiRaw ? (
                            <div className="space-y-3">
                              {parsed.orderedAll.length > 0 && (
                                <div className="p-3 rounded-xl bg-indigo-50 border-2 border-indigo-300 space-y-2.5">
                                  <div className="flex flex-wrap items-center justify-between gap-2">
                                    <span className="text-xs font-black text-indigo-950">
                                      🎯 অগ্রাধিকার ক্রম অনুযায়ী ({toBengaliNumber(parsed.orderedAll.length)}টি অধ্যায়)
                                    </span>
                                    {isCurrentFormMatch && (
                                      <Button
                                        type="button"
                                        size="sm"
                                        onClick={() => applyImportantChaptersToPlan(parsed.orderedAll)}
                                        className="h-8 px-3 rounded-lg bg-indigo-600 hover:bg-indigo-700 text-white font-black text-xs border-2 border-indigo-900 shadow-xs gap-1.5"
                                      >
                                        <Sparkles className="w-3.5 h-3.5" />
                                        এগুলো দিয়ে অটো পরিকল্পনা সেট করুন
                                      </Button>
                                    )}
                                  </div>
                                  <div className="space-y-1.5 text-[11px] max-h-48 overflow-y-auto pr-1">
                                    {parsed.veryImportant.length > 0 && (
                                      <div className="flex flex-wrap items-center gap-1">
                                        <span className="font-black text-rose-800 mr-1">১. অতি গুরুত্বপূর্ণ:</span>
                                        {parsed.veryImportant.map(ch => (
                                          <span key={ch} className="px-2 py-0.5 rounded-md bg-rose-50 border border-rose-300 font-bold text-rose-900">★★★ {ch}</span>
                                        ))}
                                      </div>
                                    )}
                                    {parsed.important.length > 0 && (
                                      <div className="flex flex-wrap items-center gap-1">
                                        <span className="font-black text-amber-800 mr-1">২. গুরুত্বপূর্ণ:</span>
                                        {parsed.important.map(ch => (
                                          <span key={ch} className="px-2 py-0.5 rounded-md bg-amber-50 border border-amber-300 font-bold text-amber-900">★★ {ch}</span>
                                        ))}
                                      </div>
                                    )}
                                    {parsed.rest.length > 0 && (
                                      <div className="flex flex-wrap items-center gap-1">
                                        <span className="font-black text-slate-700 mr-1">৩. বাকিগুলো:</span>
                                        {parsed.rest.map(ch => (
                                          <span key={ch} className="px-2 py-0.5 rounded-md bg-white border border-slate-300 font-bold text-slate-800">• {ch}</span>
                                        ))}
                                      </div>
                                    )}
                                  </div>
                                </div>
                              )}
                              <div className="p-3.5 rounded-xl bg-amber-50/50 border border-amber-200 text-xs sm:text-[13px] font-medium text-slate-900 leading-relaxed whitespace-pre-wrap">
                                {cleanDisplay}
                              </div>
                            </div>
                          ) : (
                            <p className="text-xs font-bold text-slate-500 text-center py-6">তালিকা লোড করতে "পুনরায় বিশ্লেষণ" বাটনে ক্লিক করুন।</p>
                          )}
                        </div>
                      </>
                    );
                  })()}
                </DialogContent>
              </Dialog>

              {/* Popup 3: Chapter Lesson & Exam Progress */}
              <Dialog open={chapterProgressPopupOpen} onOpenChange={setChapterProgressPopupOpen}>
                <DialogContent className="max-w-3xl max-h-[78vh] overflow-y-auto font-kalpurush border-2 border-black z-[160]">
                  <DialogHeader className="border-b pb-2">
                    <DialogTitle className="text-base font-black text-slate-900 flex items-center gap-2">
                      <BookOpen className="w-4 h-4 text-indigo-600" />
                      অধ্যায়ভিত্তিক পাঠ ও পরীক্ষার অগ্রগতি ({formData.subject})
                    </DialogTitle>
                  </DialogHeader>
                  {formData.classId && formData.subject && chaptersList.length > 0 && (() => {
                    const completedCount = chaptersList.filter(ch => chapterProgressMap[ch]?.status === 'completed').length;
                    const runningCount = chaptersList.filter(ch => chapterProgressMap[ch]?.status === 'running' || chapterProgressMap[ch]?.status === 'planned').length;
                    const pendingCount = chaptersList.length - completedCount - runningCount;
                    const testedCount = chaptersList.filter(ch => (chapterExamCountMap[ch]?.count || 0) > 0).length;
                    const untestedCount = chaptersList.length - testedCount;
                    const filteredChapters = chaptersList.filter((ch) => {
                      const ec = chapterExamCountMap[ch]?.count || 0;
                      if (chapterExamFilter === 'tested') return ec > 0;
                      if (chapterExamFilter === 'untested') return ec === 0;
                      return true;
                    });
                    const compPct = Math.round((completedCount / chaptersList.length) * 100);
                    const testPct = Math.round((testedCount / chaptersList.length) * 100);
                    return (
                      <div className="space-y-3 pt-1">
                        <div className="flex flex-wrap items-center gap-1.5 text-[11px] font-black">
                          <Badge className="bg-emerald-100 hover:bg-emerald-100 text-emerald-900 border border-emerald-400">✅ সম্পন্ন: {toBengaliNumber(completedCount)}</Badge>
                          <Badge className="bg-amber-100 hover:bg-amber-100 text-amber-900 border border-amber-400">⏳ চলমান: {toBengaliNumber(runningCount)}</Badge>
                          <Badge variant="outline" className="bg-white text-slate-700 border-slate-300">○ বাকি: {toBengaliNumber(pendingCount)}</Badge>
                          <button
                            type="button"
                            onClick={() => setChapterExamFilter(prev => prev === 'tested' ? 'all' : 'tested')}
                            className={cn("px-2 py-0.5 rounded-full border transition-all cursor-pointer", chapterExamFilter === 'tested' ? "bg-purple-700 text-white border-purple-800" : "bg-purple-100 text-purple-900 border-purple-400 hover:bg-purple-200")}
                          >
                            🎯 পরীক্ষা হয়েছে: {toBengaliNumber(testedCount)}টি
                          </button>
                          <button
                            type="button"
                            onClick={() => setChapterExamFilter(prev => prev === 'untested' ? 'all' : 'untested')}
                            className={cn("px-2 py-0.5 rounded-full border transition-all cursor-pointer", chapterExamFilter === 'untested' ? "bg-rose-700 text-white border-rose-800" : "bg-rose-100 text-rose-900 border-rose-400 hover:bg-rose-200")}
                          >
                            ❗ পরীক্ষা বাকি: {toBengaliNumber(untestedCount)}টি
                          </button>
                        </div>
                        <div className="grid grid-cols-1 sm:grid-cols-2 gap-2 text-[10px] font-black">
                          <div className="bg-slate-50 p-2 rounded-lg border border-emerald-200 space-y-1">
                            <div className="flex justify-between text-emerald-900">
                              <span>সিলেবাস সম্পন্ন</span>
                              <span>{toBengaliNumber(compPct)}% ({toBengaliNumber(completedCount)}/{toBengaliNumber(chaptersList.length)})</span>
                            </div>
                            <div className="h-2 w-full bg-emerald-100 rounded-full overflow-hidden">
                              <div className="h-full bg-emerald-600 transition-all" style={{ width: `${compPct}%` }} />
                            </div>
                          </div>
                          <div className="bg-slate-50 p-2 rounded-lg border border-purple-200 space-y-1">
                            <div className="flex justify-between text-purple-900">
                              <span>অধ্যায় পরীক্ষা সম্পন্ন</span>
                              <span>{toBengaliNumber(testPct)}% ({toBengaliNumber(testedCount)}/{toBengaliNumber(chaptersList.length)})</span>
                            </div>
                            <div className="h-2 w-full bg-purple-100 rounded-full overflow-hidden">
                              <div className="h-full bg-purple-600 transition-all" style={{ width: `${testPct}%` }} />
                            </div>
                          </div>
                        </div>
                        <div className="flex flex-wrap gap-1.5 max-h-64 overflow-y-auto pr-1">
                          {filteredChapters.map(ch => {
                            const info = chapterProgressMap[ch];
                            const status = info?.status || 'pending';
                            const examInfo = chapterExamCountMap[ch];
                            const examCount = examInfo?.count || 0;
                            return (
                              <span
                                key={ch}
                                title={[info?.lastPortion ? `সর্বশেষ অংশ: ${info.lastPortion}` : '', examCount > 0 ? `পরীক্ষা: ${toBengaliNumber(examCount)} বার (সর্বশেষ: ${examInfo.lastDate})` : 'এখনো কোনো পরীক্ষা দেওয়া হয়নি'].filter(Boolean).join(' | ')}
                                className={cn("inline-flex items-center gap-1 px-2 py-1 rounded-lg border text-[11px] font-bold", status === 'completed' ? "bg-emerald-50 text-emerald-900 border-emerald-400" : status === 'running' || status === 'planned' ? "bg-amber-50 text-amber-900 border-amber-400" : "bg-white text-slate-500 border-slate-200")}
                              >
                                <span>{status === 'completed' ? '✅' : status === 'running' || status === 'planned' ? '⏳' : '○'}</span>
                                {savedChapterPriorityMap[ch] === 'very' && (
                                  <span className="px-1 py-0 rounded bg-rose-100 text-rose-800 border border-rose-300 text-[9.5px] font-black">★★★</span>
                                )}
                                {savedChapterPriorityMap[ch] === 'imp' && (
                                  <span className="px-1 py-0 rounded bg-amber-100 text-amber-800 border border-amber-300 text-[9.5px] font-black">★★</span>
                                )}
                                <span>{ch}</span>
                                {examCount > 0 ? (
                                  <span className="ml-0.5 px-1.5 py-0 rounded bg-purple-600 text-white text-[9.5px] font-black">পরীক্ষা: {toBengaliNumber(examCount)} বার</span>
                                ) : (
                                  <span className="ml-0.5 px-1.5 py-0 rounded bg-rose-100 text-rose-800 border border-rose-300 text-[9.5px] font-bold">পরীক্ষা হয়নি</span>
                                )}
                              </span>
                            );
                          })}
                        </div>
                      </div>
                    );
                  })()}
                </DialogContent>
              </Dialog>
              {(!formData.classId || !formData.subject) ? (
                <div className="p-8 text-center bg-slate-50 space-y-2 border-b-2 border-black">
                  <div className="w-12 h-12 rounded-full bg-indigo-100 text-indigo-700 flex items-center justify-center mx-auto">
                    <BookOpen className="w-6 h-6" />
                  </div>
                  <p className="text-sm font-black text-slate-800">
                    পাঠ পরিকল্পনার টেবিল দেখতে উপরে প্রথমে শ্রেণি ও বিষয় নির্বাচন করুন
                  </p>
                  <p className="text-xs font-bold text-slate-500">
                    শ্রেণি, বিষয় এবং রুটিনের ধরন সিলেক্ট করলে প্রতিদিনের পাঠ পরিকল্পনার ৫টি কলামের টেবিল এখানে প্রদর্শিত হবে।
                  </p>
                </div>
              ) : (
                <>
                <div className="p-3 lg:px-4 lg:py-2 bg-indigo-50/80 border-b-2 border-black flex flex-col lg:flex-row lg:flex-wrap lg:items-center lg:justify-between gap-2 text-xs font-black text-indigo-950">
                  <span className="flex items-center gap-1.5 leading-snug lg:leading-normal">
                    📚 {formData.subject} — {routineMonthFilter === 'all' ? 'সকল মাস' : (MONTHS_BN.find(m => m.id === routineMonthFilter)?.name || '')}{routineYearFilter === 'all' ? ' • সব সাল' : ` ${toBengaliNumber(routineYearFilter)}`}
                  </span>
                  <div className="flex flex-wrap items-center gap-2">
                    <Badge className="bg-indigo-600 hover:bg-indigo-600 text-white font-black text-xs px-2.5 py-0.5 rounded-md lg:rounded-full whitespace-nowrap lg:whitespace-normal">
                      মোট ক্লাস: {toBengaliNumber(visiblePlanRows.filter(r => !isWeeklyExamDiaryEntry(r)).length)}টি
                    </Badge>
                    {routineMonthFilter !== 'all' && selectedMonthRoutineDates.length > 0 && (
                      <Badge variant="outline" className="bg-white border border-emerald-500 text-emerald-800 font-black text-xs px-2.5 py-0.5 rounded-md lg:rounded-full whitespace-nowrap lg:whitespace-normal">
                        রুটিন অনুযায়ী: {toBengaliNumber(selectedMonthRoutineDates.length)}টি ক্লাস
                      </Badge>
                    )}
                  </div>
                  {Object.keys(monthlyChapterCounts).length > 0 && (
                    <div className="w-full flex flex-wrap items-center gap-1.5 pt-2 lg:pt-1.5 border-t border-indigo-200">
                      <span className="text-[11px] font-black text-indigo-800">অধ্যায়ভিত্তিক ক্লাস:</span>
                      {Object.entries(monthlyChapterCounts).map(([ch, cnt]) => (
                        <Badge
                          key={ch}
                          variant="outline"
                          className="bg-white border-indigo-200 lg:border-indigo-300 text-indigo-900 font-bold text-[10px] px-2 py-0.5 rounded-md lg:rounded-full"
                        >
                          {savedChapterPriorityMap[ch] === 'very' && (
                            <span className="inline-block mr-1 px-1 py-0 rounded bg-rose-100 text-rose-800 border border-rose-300 text-[9.5px] font-black">★★★</span>
                          )}
                          {savedChapterPriorityMap[ch] === 'imp' && (
                            <span className="inline-block mr-1 px-1 py-0 rounded bg-amber-100 text-amber-800 border border-amber-300 text-[9.5px] font-black">★★</span>
                          )}
                          {ch}: <span className="font-black text-indigo-700 ml-1">{toBengaliNumber(cnt)} বার</span>
                        </Badge>
                      ))}
                    </div>
                  )}
                </div>
                <div className="lg:overflow-x-auto border-b-2 border-black bg-slate-100/80 lg:bg-white">
                  <table className="block lg:table w-full text-left border-collapse lg:min-w-[900px]">
                    <thead className="hidden lg:table-header-group">
                      <tr className="bg-slate-100 border-b-2 border-black text-xs font-black text-slate-800">
                        <th className="p-3 border-r-2 border-black w-14 text-center">ক্রমিক</th>
                        <th className="p-3 border-r-2 border-black w-[20%] min-w-[180px]">
                          {formData.entryType === 'exam-suggestion' ? '১ম কলাম: তারিখ / প্রস্তুতি' : formData.entryType === 'lesson-plan' ? '১ম কলাম: পরিকল্পিত তারিখ/বার' : '১ম কলাম: তারিখ বা বার'}
                        </th>
                        <th className="p-3 border-r-2 border-black w-[25%] min-w-[210px]">২য় কলাম: অধ্যায়ের ড্রপডাউন বাটন</th>
                        <th className="p-3 border-r-2 border-black w-[22%] min-w-[190px]">৩য় কলাম: আজকের পাঠের ধরন ড্রপ বাটন</th>
                        <th className="p-3 w-[26%] min-w-[220px]">
                          {formData.entryType === 'exam-suggestion' ? '৪র্থ কলাম: সাজেশন প্রশ্ন / দিকনির্দেশনা' : formData.entryType === 'lesson-plan' ? '৪র্থ কলাম: পাঠপরিকল্পনা ও বাড়ির কাজ' : '৪র্থ কলাম: বিস্তারিত রেকর্ড / বাড়ির কাজ'}
                        </th>
                      </tr>
                    </thead>
                    <tbody className="block lg:table-row-group p-3 lg:p-0 space-y-3.5 lg:space-y-0 divide-y-0 lg:divide-y-2 lg:divide-black bg-transparent lg:bg-white">
                      {visiblePlanRows.length === 0 ? (
                        <tr className="block lg:table-row bg-white lg:bg-transparent rounded-2xl lg:rounded-none border border-dashed border-slate-300 lg:border-0">
                          <td colSpan={5} className="block lg:table-cell p-6 text-center text-xs font-bold text-slate-500 bg-slate-50/40 rounded-2xl lg:rounded-none">
                            এই মাসে এখনো কোনো পরিকল্পনা তৈরি করা হয়নি। উপরের <span className="text-indigo-700 font-black">"+ সবগুলো পরিকল্পনায় যোগ করুন"</span> বা নিচের <span className="text-indigo-700 font-black">"আরও একটি তারিখ / পরিকল্পনা যোগ করুন"</span> বাটনে ক্লিক করে নতুন পরিকল্পনা তৈরি করুন।
                          </td>
                        </tr>
                      ) : visiblePlanRows.map((row, rowIdx) => {
                        const dateRoutineInfo = getRoutineForDate(row.date);
                        const savedMatch = existingPlansForSubject.find(p => p.id === row.existingId || p.date === row.date);
                        const isSavedUnlocked = Boolean(savedMatch) && (Boolean(editingId) || unlockedSavedRowIds.has(row.id));
                        const isSavedLocked = Boolean(savedMatch) && !isSavedUnlocked;
                        const isDuplicateDate = Boolean(row.date && visiblePlanRows.filter(r => r.date === row.date).length > 1);
                        const isWeeklyExamPlanRow = isWeeklyExamDiaryEntry(row);

                        return (
                          <tr
                            key={row.id}
                            className={cn(
                              "block lg:table-row rounded-2xl lg:rounded-none border lg:border-0 overflow-hidden shadow-sm lg:shadow-none transition-colors",
                              isWeeklyExamPlanRow
                                ? "border-red-300 bg-red-50/90 lg:bg-red-100/80 hover:bg-red-100"
                                : "border-slate-300 bg-white lg:bg-transparent hover:bg-slate-50/60"
                            )}
                          >
                            <td className="hidden lg:table-cell p-3 align-top border-r-2 border-black bg-indigo-50/40 text-center font-black text-sm text-indigo-900">
                              {toBengaliNumber(rowIdx + 1)}
                            </td>
                            {/* ১ম কলাম: তারিখ বা বার */}
                            <td
                              className={cn(
                                "block lg:table-cell p-3.5 lg:p-3 align-top border-b lg:border-b-0 lg:border-r-2 lg:border-black space-y-2.5 lg:space-y-2",
                                isWeeklyExamPlanRow
                                  ? "border-red-200 bg-red-100/70 lg:bg-slate-50/50"
                                  : "border-slate-200 bg-indigo-50/60 lg:bg-slate-50/50"
                              )}
                            >
                              <div className="flex items-center justify-between gap-2 lg:gap-1 flex-wrap">
                                <span className="inline-flex items-center gap-2 lg:gap-0 text-xs lg:text-[11px] font-black text-indigo-900 lg:text-indigo-700 lg:uppercase">
                                  <span className="inline-flex lg:hidden items-center justify-center w-6 h-6 rounded-lg bg-indigo-600 text-white text-[11px] font-black shadow-sm">
                                    {toBengaliNumber(rowIdx + 1)}
                                  </span>
                                  <span>
                                    <span className="hidden lg:inline">{toBengaliNumber(rowIdx + 1)}. </span>তারিখ
                                  </span>
                                </span>
                                <div className="flex flex-wrap items-center gap-1.5 lg:gap-1">
                                  {savedMatch && (
                                    <Badge className="bg-emerald-100 hover:bg-emerald-100 text-emerald-900 border border-emerald-400 text-[10px] font-black px-2 py-0.5 lg:px-1.5 lg:py-0 rounded-full whitespace-nowrap lg:whitespace-normal">
                                      {isSavedLocked ? '✓ সংরক্ষিত (শুধু দেখা)' : '✎ এডিট মোড'}
                                    </Badge>
                                  )}
                                  {savedMatch && !editingId && canManageDiary && (
                                    isSavedLocked ? (
                                      <button
                                        type="button"
                                        onClick={() => {
                                          setUnlockedSavedRowIds(prev => {
                                            const next = new Set(prev);
                                            next.add(row.id);
                                            return next;
                                          });
                                        }}
                                        className="h-6 text-[10px] font-black text-indigo-700 bg-white hover:bg-indigo-50 px-2 rounded-full border border-indigo-400 inline-flex items-center gap-1 cursor-pointer"
                                        title="এই সংরক্ষিত পরিকল্পনা এডিট করুন"
                                      >
                                        <Edit className="w-2.5 h-2.5" /> এডিট
                                      </button>
                                    ) : (
                                      <button
                                        type="button"
                                        onClick={() => {
                                          setPlanRows(prev => prev.map(r => r.id === row.id ? {
                                            ...r,
                                            existingId: savedMatch.id,
                                            date: savedMatch.date,
                                            topic: savedMatch.topic || '',
                                            notes: savedMatch.notes || '',
                                            lessonTypes: Array.isArray(savedMatch.lessonTypes) ? savedMatch.lessonTypes : [],
                                            chapterStatus: (savedMatch.chapterStatus || 'running') as ChapterStatus,
                                            coveredPortion: savedMatch.coveredPortion || '',
                                          } : r));
                                          setUnlockedSavedRowIds(prev => {
                                            const next = new Set(prev);
                                            next.delete(row.id);
                                            return next;
                                          });
                                        }}
                                        className="h-6 text-[10px] font-black text-slate-700 bg-white hover:bg-slate-100 px-2 rounded-full border border-slate-400 inline-flex items-center gap-1 cursor-pointer"
                                        title="পরিবর্তন বাতিল করে আবার লক করুন"
                                      >
                                        <X className="w-2.5 h-2.5" /> বাতিল
                                      </button>
                                    )
                                  )}
                                  {isWeeklyExamPlanRow && (
                                    <Badge variant="destructive" className="text-[10px] font-black px-2 py-0.5 lg:px-1.5 lg:py-0 rounded-full whitespace-nowrap lg:whitespace-normal">
                                      সাপ্তাহিক পরীক্ষা
                                    </Badge>
                                  )}
                                  {isDuplicateDate && (
                                    <Badge variant="destructive" className="text-[10px] font-black px-2 py-0.5 lg:px-1.5 lg:py-0 rounded-full whitespace-nowrap lg:whitespace-normal">
                                      ⚠️ ডুপ্লিকেট
                                    </Badge>
                                  )}
                                </div>
                              </div>
                              <Input 
                                type="date" 
                                value={row.date}
                                disabled={isSavedLocked}
                                onChange={e => {
                                  if (isSavedLocked) return;
                                  const newDate = e.target.value;
                                  setPlanRows(prev => prev.map(r => {
                                    if (r.id !== row.id) return r;
                                    if (editingId) return { ...r, date: newDate };
                                    const matched = existingPlansForSubject.find(p => p.date === newDate);
                                    const usedElsewhere = prev.some(other => other.id !== row.id && other.date === newDate);
                                    if (matched && !usedElsewhere) {
                                      return {
                                        ...r,
                                        existingId: matched.id,
                                        date: newDate,
                                        topic: matched.topic || '',
                                        notes: matched.notes || '',
                                        lessonTypes: Array.isArray(matched.lessonTypes) ? matched.lessonTypes : [],
                                        chapterStatus: (matched.chapterStatus || 'running') as ChapterStatus,
                                        coveredPortion: matched.coveredPortion || '',
                                      };
                                    }
                                    return {
                                      ...r,
                                      existingId: r.existingId && r.date === newDate ? r.existingId : undefined,
                                      date: newDate,
                                    };
                                  }));
                                }} 
                                className={cn(
                                  "w-full min-w-0 font-bold h-10 lg:h-9 rounded-xl lg:rounded-md border border-slate-300 focus-visible:border-indigo-500 focus-visible:ring-2 focus-visible:ring-indigo-100 lg:border-2 lg:border-black bg-white lg:ring-offset-0 lg:focus-visible:ring-0 text-sm lg:text-xs",
                                  isSavedLocked && "opacity-100 bg-slate-100 text-slate-800 cursor-default"
                                )}
                              />

                              {dateRoutineInfo && (
                                <div className="flex flex-wrap items-center gap-1.5 lg:gap-1 lg:pt-0.5">
                                  <Badge variant="outline" className="font-bold lg:font-black text-[11px] lg:text-[10px] bg-white border border-slate-300 text-slate-700 lg:text-foreground px-2.5 py-0.5 rounded-full whitespace-nowrap lg:whitespace-normal">
                                    বার: {dateRoutineInfo.dayName}
                                  </Badge>
                                  {formData.subject && (
                                    dateRoutineInfo.hasSubject ? (
                                      <Badge className="bg-emerald-600 hover:bg-emerald-600 text-white font-bold lg:font-black text-[11px] lg:text-[9px] px-2.5 lg:px-1.5 py-0.5 rounded-full whitespace-nowrap lg:whitespace-normal">
                                        ✓ রুটিনে আছে ({dateRoutineInfo.matchedPeriods.map(m => `${toBengaliNumber(m.period)}ম`).join(', ')})
                                      </Badge>
                                    ) : dateRoutineInfo.isWeekend ? (
                                      <Badge variant="secondary" className="font-bold text-[11px] lg:text-[9px] px-2.5 lg:px-1 py-0.5 lg:py-0 rounded-full whitespace-nowrap lg:whitespace-normal">
                                        সাপ্তাহিক ছুটি
                                      </Badge>
                                    ) : (
                                      <Badge variant="outline" className="bg-amber-50 text-amber-800 border-amber-300 font-bold text-[11px] lg:text-[9px] px-2.5 lg:px-1 py-0.5 lg:py-0 rounded-full whitespace-nowrap lg:whitespace-normal">
                                        ⚠️ রুটিনে নেই
                                      </Badge>
                                    )
                                  )}
                                </div>
                              )}
                            </td>

                            {/* ২য় কলাম: অধ্যায়ের ড্রপডাউন বাটন ও অবস্থা */}
                            <td className="block lg:table-cell p-3.5 lg:p-3 align-top border-b border-slate-200 lg:border-b-0 lg:border-r-2 lg:border-black space-y-2.5 lg:space-y-2">
                              <div className="space-y-1.5 lg:space-y-1">
                                {(() => {
                                  const selectedChaps = parseTopicToChapters(row.topic, chaptersList);
                                  return (
                                    <>
                                      <div className="flex items-center justify-between gap-2 lg:gap-1 flex-wrap">
                                        <label className="text-[11px] lg:text-[10px] font-black text-slate-600 lg:text-slate-500 lg:uppercase">অধ্যায় নির্বাচন (একাধিক):</label>
                                        {selectedChaps.length === 1 && monthlyChapterCounts[selectedChaps[0]] > 0 && (
                                          <Badge className="bg-indigo-100 hover:bg-indigo-100 text-indigo-900 border border-indigo-300 text-[10px] lg:text-[9px] font-black px-2 lg:px-1.5 py-0.5 lg:py-0 rounded-full whitespace-nowrap lg:whitespace-normal">
                                            {routineMonthFilter === 'all' ? 'মোট' : 'এই মাসে'}: {toBengaliNumber(monthlyChapterCounts[selectedChaps[0]])} বার
                                          </Badge>
                                        )}
                                      </div>
                                      {chaptersList.length > 0 ? (
                                        <Popover>
                                          <PopoverTrigger asChild>
                                            <Button
                                              type="button"
                                              variant="outline"
                                              disabled={isSavedLocked}
                                              className={cn(
                                                "w-full justify-between font-bold h-10 lg:h-9 rounded-xl lg:rounded-md border border-slate-300 hover:border-indigo-400 hover:bg-slate-50 lg:border-2 lg:border-black lg:hover:border-black lg:hover:bg-accent bg-white text-xs px-3 lg:px-2.5",
                                                isSavedLocked && "opacity-100 bg-slate-100 text-slate-800 cursor-default"
                                              )}
                                            >
                                              <span className="truncate text-left">
                                                {selectedChaps.length === 0
                                                  ? 'অধ্যায় সিলেক্ট করুন (একাধিক)'
                                                  : selectedChaps.length === 1
                                                    ? selectedChaps[0]
                                                    : `${toBengaliNumber(selectedChaps.length)}টি অধ্যায় নির্বাচিত`}
                                              </span>
                                              <ChevronDown className="w-4 h-4 lg:w-3.5 lg:h-3.5 shrink-0 opacity-60 ml-1" />
                                            </Button>
                                          </PopoverTrigger>
                                          <PopoverContent className="w-72 max-w-[calc(100vw-2rem)] lg:max-w-none p-2 rounded-xl lg:rounded-md border border-slate-300 lg:border-2 lg:border-black shadow-lg lg:shadow-md font-kalpurush z-[160]" align="start">
                                            <div className="flex items-center justify-between pb-1.5 mb-1.5 border-b border-slate-200 text-[11px] font-black text-indigo-900">
                                              <span>অধ্যায় সিলেক্ট করুন ({toBengaliNumber(selectedChaps.length)})</span>
                                              {selectedChaps.length > 0 && (
                                                <button
                                                  type="button"
                                                  onClick={() => setPlanRows(prev => prev.map(r => r.id === row.id ? { ...r, topic: '' } : r))}
                                                  className="text-rose-600 hover:underline text-[10px]"
                                                >
                                                  মুছুন
                                                </button>
                                              )}
                                            </div>
                                            <div className="max-h-56 overflow-y-auto space-y-1 pr-1">
                                              {chaptersList.map(ch => {
                                                const isChecked = selectedChaps.includes(ch);
                                                const prog = chapterProgressMap[ch];
                                                const exCnt = chapterExamCountMap[ch]?.count || 0;
                                                const statusIcon = prog?.status === 'completed' ? ' [✅]' : prog && prog.count > 0 ? ' [⏳]' : '';
                                                const tag = statusIcon + (exCnt > 0 ? ` [পরীক্ষা: ${toBengaliNumber(exCnt)}]` : ' [পরীক্ষা বাকি]');
                                                const dateLabels = (prog?.dates || [])
                                                  .map(dStr => {
                                                    const dt = new Date(String(dStr).replace(/-/g, '/'));
                                                    if (isNaN(dt.getTime())) return dStr;
                                                    return toBengaliNumber(format(dt, routineYearFilter === 'all' ? 'dd/MM/yy' : 'dd/MM'));
                                                  })
                                                  .filter(Boolean);
                                                return (
                                                  <label
                                                    key={ch}
                                                    className={cn(
                                                      "flex items-start gap-2 p-2 lg:p-1.5 rounded-lg lg:rounded-md cursor-pointer text-xs font-bold transition-colors select-none",
                                                      isChecked ? "bg-indigo-50 text-indigo-950" : "hover:bg-slate-50 text-slate-800"
                                                    )}
                                                  >
                                                    <Checkbox
                                                      checked={isChecked}
                                                      onCheckedChange={(checked) => {
                                                        const nextList = checked
                                                          ? [...selectedChaps, ch]
                                                          : selectedChaps.filter(item => item !== ch);
                                                        const anyRunning = nextList.some(c => chapterProgressMap[c]?.status !== 'completed');
                                                        const allDone = nextList.length > 0 && !anyRunning;
                                                        setPlanRows(prev => prev.map(r => r.id === row.id ? {
                                                          ...r,
                                                          topic: nextList.join(', '),
                                                          chapterStatus: allDone ? 'completed' : 'running'
                                                        } : r));
                                                      }}
                                                      className="mt-0.5"
                                                    />
                                                    <div className="min-w-0 flex-1">
                                                      <span className="leading-snug block">
                                                        {savedChapterPriorityMap[ch] === 'very' && (
                                                          <span className="inline-block mr-1 px-1 py-0 rounded bg-rose-100 text-rose-800 border border-rose-300 text-[10px] font-black">★★★</span>
                                                        )}
                                                        {savedChapterPriorityMap[ch] === 'imp' && (
                                                          <span className="inline-block mr-1 px-1 py-0 rounded bg-amber-100 text-amber-800 border border-amber-300 text-[10px] font-black">★★</span>
                                                        )}
                                                        {ch}{tag}
                                                      </span>
                                                      {dateLabels.length > 0 && (
                                                        <span className="block text-[10px] font-bold text-indigo-700 mt-0.5 leading-snug break-words">
                                                          📅 তারিখ ({toBengaliNumber(dateLabels.length)}): {dateLabels.join(', ')}
                                                        </span>
                                                      )}
                                                    </div>
                                                  </label>
                                                );
                                              })}
                                            </div>
                                          </PopoverContent>
                                        </Popover>
                                      ) : (
                                        <Input 
                                          value={row.topic}
                                          disabled={isSavedLocked}
                                          readOnly={isSavedLocked}
                                          onChange={e => setPlanRows(prev => prev.map(r => r.id === row.id ? { ...r, topic: e.target.value } : r))} 
                                          placeholder="টপিক বা শিরোনাম..." 
                                          className={cn(
                                            "font-bold h-10 lg:h-9 rounded-xl lg:rounded-md border border-slate-300 focus-visible:border-indigo-500 lg:border-2 lg:border-black bg-white ring-offset-0 focus-visible:ring-2 focus-visible:ring-indigo-100 lg:focus-visible:ring-0 text-xs",
                                            isSavedLocked && "opacity-100 bg-slate-100 text-slate-800 cursor-default"
                                          )}
                                        />
                                      )}
                                      {selectedChaps.length > 0 && (
                                        <div className="flex flex-wrap gap-1.5 lg:gap-1 pt-0.5 lg:pt-1">
                                          {selectedChaps.map(ch => (
                                            <Badge
                                              key={ch}
                                              variant="outline"
                                              className="bg-indigo-50 border border-indigo-200 lg:border-indigo-300 text-indigo-950 font-bold text-[11px] lg:text-[10px] px-2.5 lg:px-1.5 py-1 lg:py-0.5 rounded-lg lg:rounded-full gap-1.5 lg:gap-1 max-w-full"
                                            >
                                              <span className="break-words lg:truncate lg:max-w-[160px] text-left lg:text-inherit">{ch}</span>
                                              {!isSavedLocked && (
                                                <button
                                                  type="button"
                                                  onClick={() => {
                                                    const nextList = selectedChaps.filter(item => item !== ch);
                                                    setPlanRows(prev => prev.map(r => r.id === row.id ? { ...r, topic: nextList.join(', ') } : r));
                                                  }}
                                                  className="text-indigo-500 lg:text-indigo-600 hover:text-rose-600 shrink-0"
                                                  title="সরান"
                                                >
                                                  <X className="w-3 h-3 lg:w-2.5 lg:h-2.5" />
                                                </button>
                                              )}
                                            </Badge>
                                          ))}
                                        </div>
                                      )}
                                    </>
                                  );
                                })()}
                              </div>
                              
                            </td>

                            {/* ৩য় কলাম: আজকের পাঠের ধরন ড্রপ বাটন (একাধিক নির্বাচন) */}
                            <td className="block lg:table-cell p-3.5 lg:p-3 align-top border-b border-slate-200 lg:border-b-0 lg:border-r-2 lg:border-black space-y-2">
                              <div className="space-y-1.5 lg:space-y-1">
                                <label className="text-[11px] lg:text-[10px] font-black text-slate-600 lg:text-slate-500 lg:uppercase block">পাঠের ধরন (একাধিক সিলেক্ট):</label>
                                <Popover>
                                  <PopoverTrigger asChild>
                                    <Button
                                      type="button"
                                      variant="outline"
                                      disabled={isSavedLocked}
                                      className={cn(
                                        "w-full justify-between font-bold h-10 lg:h-9 rounded-xl lg:rounded-md border border-slate-300 hover:border-indigo-400 hover:bg-slate-50 lg:border-2 lg:border-black lg:hover:border-black lg:hover:bg-accent bg-white text-xs px-3 lg:px-2.5",
                                        isSavedLocked && "opacity-100 bg-slate-100 text-slate-800 cursor-default"
                                      )}
                                    >
                                      <span className="truncate text-left">
                                        {(!row.lessonTypes || row.lessonTypes.length === 0)
                                          ? '-- ধরন সিলেক্ট করুন --'
                                          : row.lessonTypes.length === 1
                                            ? row.lessonTypes[0]
                                            : `${toBengaliNumber(row.lessonTypes.length)}টি ধরন নির্বাচিত`}
                                      </span>
                                      <ChevronDown className="w-4 h-4 lg:w-3.5 lg:h-3.5 shrink-0 opacity-60 ml-1" />
                                    </Button>
                                  </PopoverTrigger>
                                  <PopoverContent className="w-64 max-w-[calc(100vw-2rem)] lg:max-w-none p-2 rounded-xl lg:rounded-md border border-slate-300 lg:border-2 lg:border-black shadow-lg lg:shadow-md font-kalpurush z-[160]" align="start">
                                    <div className="flex items-center justify-between pb-1.5 mb-1.5 border-b border-slate-200 text-[11px] font-black text-indigo-900">
                                      <span>পাঠের ধরন ({toBengaliNumber((row.lessonTypes || []).length)})</span>
                                      {(row.lessonTypes || []).length > 0 && (
                                        <button
                                          type="button"
                                          onClick={() => setPlanRows(prev => prev.map(r => r.id === row.id ? { ...r, lessonTypes: [] } : r))}
                                          className="text-rose-600 hover:underline text-[10px]"
                                        >
                                          মুছুন
                                        </button>
                                      )}
                                    </div>
                                    <div className="max-h-60 overflow-y-auto space-y-1 pr-1">
                                      {lessonTypeOptions.map(opt => {
                                        const isChecked = (row.lessonTypes || []).includes(opt);
                                        return (
                                          <label
                                            key={opt}
                                            className={cn(
                                              "flex items-center gap-2 p-2 lg:p-1.5 rounded-lg lg:rounded-md cursor-pointer text-xs font-bold transition-colors select-none",
                                              isChecked ? "bg-indigo-50 text-indigo-950" : "hover:bg-slate-50 text-slate-800"
                                            )}
                                          >
                                            <Checkbox
                                              checked={isChecked}
                                              onCheckedChange={(checked) => {
                                                const cur = row.lessonTypes || [];
                                                const next = checked
                                                  ? (cur.includes(opt) ? cur : [...cur, opt])
                                                  : cur.filter(item => item !== opt);
                                                setPlanRows(prev => prev.map(r => r.id === row.id ? { ...r, lessonTypes: next } : r));
                                              }}
                                            />
                                            <span>{opt}</span>
                                          </label>
                                        );
                                      })}
                                    </div>
                                  </PopoverContent>
                                </Popover>
                              </div>
                              {row.lessonTypes && row.lessonTypes.length > 0 && (
                                <div className="flex flex-wrap gap-1.5 lg:gap-1 pt-0.5">
                                  {Array.from(new Set(row.lessonTypes)).map((lt, ltIdx) => (
                                    <Badge
                                      key={`${lt}-${ltIdx}`}
                                      className="bg-indigo-600 hover:bg-indigo-700 text-white font-bold lg:font-black text-[11px] lg:text-[10px] px-2.5 lg:px-2 py-1 lg:py-0.5 rounded-lg lg:rounded-full gap-1.5 lg:gap-1"
                                    >
                                      <span>✓ {lt}</span>
                                      {!isSavedLocked && (
                                        <button
                                          type="button"
                                          onClick={() => {
                                            const next = (row.lessonTypes || []).filter(item => item !== lt);
                                            setPlanRows(prev => prev.map(r => r.id === row.id ? { ...r, lessonTypes: next } : r));
                                          }}
                                          className="hover:text-amber-200"
                                          title="সরান"
                                        >
                                          <X className="w-3 h-3 lg:w-2.5 lg:h-2.5" />
                                        </button>
                                      )}
                                    </Badge>
                                  ))}
                                </div>
                              )}
                            </td>

                            {/* ৫ম কলাম: বিস্তারিত রেকর্ড / বাড়ির কাজ ও অ্যাকশন বাটন */}
                            <td className="block lg:table-cell p-3.5 lg:p-3 align-top space-y-2.5 lg:space-y-2 bg-slate-50/60 lg:bg-transparent">
                              <div className="flex flex-col lg:flex-row lg:flex-wrap lg:items-center lg:justify-between gap-2 lg:gap-1">
                                <label className="text-[11px] lg:text-[10px] font-black text-slate-600 lg:text-slate-500 lg:uppercase block">
                                  {formData.entryType === 'exam-suggestion' ? 'সাজেশন প্রশ্ন / বিশেষ দিকনির্দেশনা:' : formData.entryType === 'lesson-plan' ? 'পাঠপরিকল্পনা ও বাড়ির কাজ:' : 'ক্লাস রেকর্ড / বাড়ির কাজ:'}
                                </label>
                                <div className="flex flex-wrap items-center gap-1.5 lg:gap-1">
                                  {!isSavedLocked && rowIdx > 0 && (
                                    <button
                                      type="button"
                                      onClick={() => {
                                        const prevRow = visiblePlanRows[rowIdx - 1];
                                        if (!prevRow) return;
                                        setPlanRows(prev => prev.map(r => r.id === row.id ? {
                                          ...r,
                                          topic: prevRow.topic,
                                          lessonTypes: [...(prevRow.lessonTypes || [])],
                                          coveredPortion: prevRow.coveredPortion,
                                          notes: prevRow.notes,
                                        } : r));
                                        toast({ title: 'আগের সারির তথ্য কপি হয়েছে ✓' });
                                      }}
                                      className="h-8 lg:h-auto text-[11px] lg:text-[10px] font-black text-indigo-700 bg-white lg:bg-transparent hover:bg-indigo-50 px-2.5 py-1 lg:px-1.5 lg:py-0.5 rounded-lg lg:rounded border border-indigo-300 inline-flex lg:flex items-center gap-1 lg:gap-0.5"
                                      title="পূর্বের ক্লাসের তথ্য কপি করুন"
                                    >
                                      <Copy className="w-3 h-3 lg:w-2.5 lg:h-2.5" /> আগের মতোই
                                    </button>
                                  )}
                                  {!isSavedLocked && (
                                    <button
                                      type="button"
                                      onClick={() => handleAiSuggestRow(row)}
                                      disabled={aiGeneratingRowId === row.id}
                                      className="h-8 lg:h-auto text-[11px] lg:text-[10px] font-black text-purple-700 bg-white lg:bg-transparent hover:bg-purple-50 px-2.5 py-1 lg:px-1.5 lg:py-0.5 rounded-lg lg:rounded border border-purple-300 inline-flex lg:flex items-center gap-1 lg:gap-0.5"
                                      title="AI দিয়ে পাঠপরিকল্পনা ও বাড়ির কাজ সাজান"
                                    >
                                      {aiGeneratingRowId === row.id ? <Loader2 className="w-3 h-3 lg:w-2.5 lg:h-2.5 animate-spin" /> : <Sparkles className="w-3 h-3 lg:w-2.5 lg:h-2.5" />} AI সাজান
                                    </button>
                                  )}
                                  <Link
                                    href={`/create-question?classId=${encodeURIComponent(formData.classId)}&subject=${encodeURIComponent(formData.subject)}&chapter=${encodeURIComponent(row.topic || '')}`}
                                    target="_blank"
                                    className="h-8 lg:h-auto text-[11px] lg:text-[10px] font-black text-emerald-700 bg-white lg:bg-transparent hover:bg-emerald-50 px-2.5 py-1 lg:px-1.5 lg:py-0.5 rounded-lg lg:rounded border border-emerald-300 inline-flex lg:inline items-center"
                                    title="এই অধ্যায়ের প্রশ্ন তৈরি করুন"
                                  >
                                    প্রশ্ন
                                  </Link>
                                  <Link
                                    href={`/create-lecture-sheet?classId=${encodeURIComponent(formData.classId)}&subject=${encodeURIComponent(formData.subject)}&topic=${encodeURIComponent(row.topic || '')}`}
                                    target="_blank"
                                    className="h-8 lg:h-auto text-[11px] lg:text-[10px] font-black text-amber-700 bg-white lg:bg-transparent hover:bg-amber-50 px-2.5 py-1 lg:px-1.5 lg:py-0.5 rounded-lg lg:rounded border border-amber-300 inline-flex lg:inline items-center"
                                    title="এই অধ্যায়ের লেকচার শিট তৈরি করুন"
                                  >
                                    শিট
                                  </Link>
                                  {!editingId && planRows.length > 1 && !savedMatch && (
                                    <button
                                      type="button"
                                      onClick={() => setPlanRows(prev => prev.filter(r => r.id !== row.id))}
                                      className="h-8 lg:h-auto text-[11px] lg:text-[10px] font-black text-rose-600 bg-white lg:bg-transparent hover:text-rose-700 inline-flex lg:flex items-center gap-1 lg:gap-0.5 cursor-pointer hover:bg-rose-50 px-2.5 py-1 lg:px-1.5 lg:py-0.5 rounded-lg lg:rounded border border-rose-300 lg:border-rose-200"
                                      title="এই রো মুছুন"
                                    >
                                      <Trash2 className="w-3 h-3" /> মুছুন
                                    </button>
                                  )}
                                </div>
                              </div>
                              <Textarea 
                                value={row.notes}
                                readOnly={isSavedLocked}
                                disabled={isSavedLocked}
                                onChange={e => setPlanRows(prev => prev.map(r => r.id === row.id ? { ...r, notes: e.target.value } : r))} 
                                placeholder={
                                  isSavedLocked
                                    ? "কোনো বিবরণ সংরক্ষিত নেই।"
                                    : formData.entryType === 'exam-suggestion'
                                      ? "আসন্ন পরীক্ষার জন্য গুরুত্বপূর্ণ প্রশ্ন (CQ/MCQ), অধ্যায়ের মূল ফোকাস বা বিশেষ দিকনির্দেশনা লিখুন..."
                                      : formData.entryType === 'lesson-plan'
                                        ? "আগামী ক্লাসে যা পড়ানো হবে ও বাড়ির কাজ লিখুন..."
                                        : "ক্লাসের বিস্তারিত বিষয়বস্তু বা বাড়ির কাজ লিখুন..."
                                } 
                                className={cn(
                                  "min-h-[90px] lg:min-h-[85px] rounded-xl lg:rounded-md font-bold text-xs leading-relaxed border border-slate-300 focus-visible:border-indigo-500 focus-visible:ring-2 focus-visible:ring-indigo-100 lg:border-2 lg:border-black bg-white lg:ring-offset-0 lg:focus-visible:ring-0",
                                  isSavedLocked && "opacity-100 bg-slate-100 text-slate-800 cursor-default resize-none"
                                )}
                              />
                            </td>
                          </tr>
                        );
                      })}
                    </tbody>
                  </table>
                </div>
                </>
              )}

              {!editingId && formData.classId && formData.subject && (
                <div className="p-3 bg-indigo-50/40 lg:bg-indigo-50/50 border-t border-slate-200 lg:border-t-2 lg:border-black flex justify-center">
                  <Button
                    type="button"
                    variant="outline"
                    onClick={() => {
                      const usedDates = new Set(planRows.map(r => r.date));
                      let candidate = '';
                      if (routineMonthFilter !== 'all') {
                        const unusedRoutine = selectedMonthRoutineDates.find(item => !usedDates.has(item.date));
                        if (unusedRoutine) {
                          candidate = unusedRoutine.date;
                        } else {
                          const baseYear = parseInt(academicYear || selectedYear || format(new Date(), 'yyyy'), 10);
                          const monthNum = parseInt(routineMonthFilter, 10);
                          const daysInMonth = new Date(baseYear, monthNum, 0).getDate();
                          for (let day = 1; day <= daysInMonth; day++) {
                            const c = format(new Date(baseYear, monthNum - 1, day), 'yyyy-MM-dd');
                            if (!usedDates.has(c)) {
                              candidate = c;
                              break;
                            }
                          }
                          if (!candidate) candidate = `${baseYear}-${routineMonthFilter}-01`;
                        }
                      } else {
                        const lastDate = planRows[planRows.length - 1]?.date || format(new Date(), 'yyyy-MM-dd');
                        let d = new Date(lastDate.replace(/-/g, '/'));
                        if (isNaN(d.getTime())) d = new Date();
                        candidate = format(addDays(d, 1), 'yyyy-MM-dd');
                        let guard = 0;
                        while (usedDates.has(candidate) && guard < 365) {
                          d = addDays(d, 1);
                          candidate = format(addDays(d, 1), 'yyyy-MM-dd');
                          guard++;
                        }
                      }
                      const saved = existingPlansForSubject.find(p => p.date === candidate);
                      setPlanRows(prev => [
                        ...prev,
                        {
                          id: saved ? `saved_${saved.id}` : `row_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
                          existingId: saved?.id,
                          date: candidate,
                          topic: saved?.topic || '',
                          notes: saved?.notes || '',
                          lessonTypes: Array.isArray(saved?.lessonTypes) ? saved.lessonTypes : [],
                          chapterStatus: (saved?.chapterStatus || 'running') as ChapterStatus,
                          coveredPortion: saved?.coveredPortion || '',
                        },
                      ]);
                    }}
                    className="w-full lg:w-auto min-h-11 lg:min-h-0 h-auto lg:h-10 rounded-xl lg:rounded-md border-2 border-dashed border-indigo-400 lg:border-indigo-500 bg-white lg:bg-background text-indigo-700 hover:bg-indigo-50 lg:hover:bg-indigo-100 font-black gap-2 text-xs lg:text-sm"
                  >
                    <Plus className="w-4 h-4 stroke-[3] shrink-0 lg:shrink" /> আরও একটি তারিখ / পরিকল্পনা যোগ করুন
                  </Button>
                </div>
              )}

              <div className="p-3 lg:p-4 bg-slate-50 lg:bg-slate-100 border-t border-slate-200 lg:border-t-2 lg:border-black flex justify-end">
                <Button type="submit" disabled={isSaving} className="w-full lg:w-auto bg-indigo-600 hover:bg-indigo-700 h-12 px-8 lg:px-10 rounded-xl lg:rounded-md text-base lg:text-lg font-black shadow-md lg:shadow-lg border-2 border-indigo-800 lg:border-black text-white">
                  {isSaving ? <Loader2 className="w-5 h-5 animate-spin mr-2" /> : <Save className="w-5 h-5 mr-2" />}
                  সংরক্ষণ করুন
                </Button>
              </div>
            </form>
          </CardContent>
        </Card>
      ) : (
        <div className="space-y-6">
          <div className="bg-indigo-50 p-3 sm:p-4 rounded-2xl border-2 border-indigo-200 space-y-3 no-print">
            {/* Row 1: Responsive Filter Controls */}
            <div className="grid grid-cols-2 sm:grid-cols-4 lg:grid-cols-7 gap-2.5 items-end">
              <div className="space-y-1">
                <label className="text-[10px] font-black text-indigo-700 uppercase ml-1 block">মাস</label>
                <Select value={selectedMonth} onValueChange={setSelectedMonth}>
                  <SelectTrigger className="w-full font-bold border-2 border-black bg-white h-10 text-xs">
                    <SelectValue placeholder="মাস" />
                  </SelectTrigger>
                  <SelectContent className="font-kalpurush border-2 border-black">
                    {MONTHS_BN.map(m => <SelectItem key={m.id} value={m.id} className="font-bold">{m.name}</SelectItem>)}
                  </SelectContent>
                </Select>
              </div>
              <div className="space-y-1">
                <label className="text-[10px] font-black text-indigo-700 uppercase ml-1 block">বছর</label>
                <Select value={selectedYear} onValueChange={setSelectedYear}>
                  <SelectTrigger className="w-full font-bold border-2 border-black bg-white h-10 text-xs">
                    <SelectValue placeholder="বছর" />
                  </SelectTrigger>
                  <SelectContent className="font-kalpurush border-2 border-black">
                    {yearOptions.map(y => (
                      <SelectItem key={y} value={y} className="font-bold">
                        {toBengaliNumber(y)}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </div>
              <div className="space-y-1">
                <label className="text-[10px] font-black text-indigo-700 uppercase ml-1 block">শ্রেণি ফিল্টার</label>
                <Select value={filterClass} onValueChange={v => { setFilterClass(v); setFilterSubject('all'); }}>
                  <SelectTrigger className="w-full font-bold border-2 border-black bg-white h-10 text-xs">
                    <SelectValue placeholder="সব শ্রেণি" />
                  </SelectTrigger>
                  <SelectContent className="font-kalpurush border-2 border-black">
                    <SelectItem value="all" className="font-bold">সব শ্রেণি</SelectItem>
                    {CLASSES.map(c => <SelectItem key={c.id} value={c.id} className="font-bold">{c.label} শ্রেণি</SelectItem>)}
                  </SelectContent>
                </Select>
              </div>
              <div className="space-y-1">
                <label className="text-[10px] font-black text-indigo-700 uppercase ml-1 block">বিষয় ফিল্টার</label>
                <Select value={filterSubject} onValueChange={setFilterSubject}>
                  <SelectTrigger className="w-full font-bold border-2 border-black bg-white h-10 text-xs">
                    <SelectValue placeholder="সব বিষয়" />
                  </SelectTrigger>
                  <SelectContent className="font-kalpurush border-2 border-black">
                    <SelectItem value="all" className="font-bold">সব বিষয়</SelectItem>
                    {allPossibleSubjects.map(s => <SelectItem key={s} value={s} className="font-bold">{s}</SelectItem>)}
                  </SelectContent>
                </Select>
              </div>
              <div className="space-y-1">
                <label className="text-[10px] font-black text-indigo-700 uppercase ml-1 block">ধরনের ফিল্টার</label>
                <Select value={filterEntryType} onValueChange={(v: any) => setFilterEntryType(v)}>
                  <SelectTrigger className="w-full font-bold border-2 border-black bg-white h-10 text-xs">
                    <SelectValue placeholder="সব ধরন" />
                  </SelectTrigger>
                  <SelectContent className="font-kalpurush border-2 border-black">
                    <SelectItem value="all" className="font-bold">সব ধরন (সবগুলো)</SelectItem>
                    <SelectItem value="class-record" className="font-bold text-blue-800">📘 দৈনিক ক্লাস রেকর্ড</SelectItem>
                    <SelectItem value="lesson-plan" className="font-bold text-emerald-800">📝 পাঠপরিকল্পনা</SelectItem>
                    <SelectItem value="exam-suggestion" className="font-bold text-purple-800">🎯 পরীক্ষার সাজেশন</SelectItem>
                  </SelectContent>
                </Select>
              </div>
              <div className="space-y-1">
                <label className="text-[10px] font-black text-indigo-700 uppercase ml-1 block">রুটিন ফিল্টার</label>
                <Select value={routineSourceFilter} onValueChange={(v: any) => setRoutineSourceFilter(v)}>
                  <SelectTrigger className="w-full font-bold border-2 border-black bg-white h-10 text-xs">
                    <SelectValue placeholder="রুটিন" />
                  </SelectTrigger>
                  <SelectContent className="font-kalpurush border-2 border-black">
                    <SelectItem value="both" className="font-bold text-xs">📋 উভয় রুটিন (সব)</SelectItem>
                    <SelectItem value="main" className="font-bold text-xs">🔗 মেইন রুটিন</SelectItem>
                    <SelectItem value="standalone" className="font-bold text-xs text-indigo-700">📌 স্বতন্ত্র রুটিন</SelectItem>
                  </SelectContent>
                </Select>
              </div>
              <div className="space-y-1 col-span-2 sm:col-span-1">
                <label className="text-[10px] font-black text-indigo-700 uppercase ml-1 block">খুঁজুন (টপিক/অংশ)</label>
                <div className="relative">
                  <Search className="w-4 h-4 text-slate-400 absolute left-2.5 top-3" />
                  <Input
                    value={searchQuery}
                    onChange={e => setSearchQuery(e.target.value)}
                    placeholder="অধ্যায়, পৃষ্ঠা বা নোট..."
                    className="pl-8 font-bold border-2 border-black bg-white h-10 text-xs w-full"
                  />
                </div>
              </div>
            </div>

            {/* Row 2: Action Buttons (Responsive Grid on Mobile, Aligned Row on Desktop) */}
            <div className="grid grid-cols-1 sm:grid-cols-3 lg:flex lg:flex-wrap lg:justify-end gap-2 pt-2.5 border-t border-indigo-200/80">
              <Button
                type="button"
                variant="outline"
                onClick={() => handleShareWhatsAppSummary(filteredEntries)}
                className="w-full lg:w-auto gap-1.5 font-black border-2 border-emerald-600 text-emerald-800 hover:bg-emerald-50 h-10 px-4 shadow-xs bg-white text-xs"
              >
                <Share2 className="w-4 h-4" /> WhatsApp শেয়ার
              </Button>
              <Button
                type="button"
                onClick={() => setWeeklyExamOpen(true)}
                className="w-full lg:w-auto gap-1.5 font-black bg-purple-700 hover:bg-purple-800 text-white border-2 border-black transition-all h-10 px-4 shadow-xs text-xs"
              >
                <CalendarCheck className="w-4 h-4" /> সাপ্তাহিক পরীক্ষা ও সারসংক্ষেপ
              </Button>
              <Button 
                onClick={() => window.print()} 
                variant="outline"
                className="w-full lg:w-auto gap-1.5 font-black border-2 border-black hover:bg-black hover:text-white transition-all h-10 px-5 shadow-xs bg-white text-xs"
              >
                <Printer className="w-4 h-4" /> প্রিন্ট করুন
              </Button>
            </div>
          </div>

          <div className="p-3 sm:p-4 rounded-2xl border-2 border-emerald-300 bg-emerald-50/40 space-y-3 no-print">
            <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-2.5">
              <div className="flex items-start sm:items-center gap-2 text-xs sm:text-sm font-black text-emerald-950">
                <BookOpen className="w-4 h-4 text-emerald-700 shrink-0 mt-0.5 sm:mt-0" />
                <span className="leading-snug">
                  {MONTHS_BN.find(m => m.id === selectedMonth)?.name} {toBengaliNumber(selectedYear)} —{' '}
                  {filterClass === 'all'
                    ? 'সকল শ্রেণিতে সেট করা বিষয়সমূহ'
                    : `${CLASSES.find(c => c.id === filterClass)?.label} শ্রেণিতে সেট করা বিষয়সমূহ`}
                </span>
              </div>
              <div className="flex flex-col sm:flex-row sm:items-center gap-2 w-full sm:w-auto text-[11px] font-black">
                <Select value={routineSourceFilter} onValueChange={(v: any) => setRoutineSourceFilter(v)}>
                  <SelectTrigger className="h-9 sm:h-8 w-full sm:w-44 rounded-lg bg-white border-2 border-emerald-600 text-emerald-950 font-black text-xs px-2.5">
                    <SelectValue placeholder="রুটিনের ধরন" />
                  </SelectTrigger>
                  <SelectContent className="font-kalpurush border-2 border-black">
                    <SelectItem value="both" className="font-bold text-xs">📋 উভয় রুটিন (সব)</SelectItem>
                    <SelectItem value="main" className="font-bold text-xs">🔗 মেইন রুটিন</SelectItem>
                    <SelectItem value="standalone" className="font-bold text-xs text-indigo-700">📌 স্বতন্ত্র রুটিন</SelectItem>
                  </SelectContent>
                </Select>
                <div className={cn("grid gap-2 sm:flex sm:items-center sm:gap-1.5", monthClassSubjectStatus.unplannedList.length > 0 ? "grid-cols-2" : "grid-cols-1")}>
                  <Badge className="justify-center h-8 px-2.5 rounded-lg bg-emerald-600 hover:bg-emerald-600 text-white border-2 border-emerald-800 whitespace-nowrap">
                    পরিকল্পনা আছে: {toBengaliNumber(monthClassSubjectStatus.plannedList.length)}টি
                  </Badge>
                  {monthClassSubjectStatus.unplannedList.length > 0 && (
                    <Badge variant="outline" className="justify-center h-8 px-2.5 rounded-lg bg-white border-2 border-rose-400 text-rose-700 whitespace-nowrap">
                      বাকি: {toBengaliNumber(monthClassSubjectStatus.unplannedList.length)}টি
                    </Badge>
                  )}
                </div>
              </div>
            </div>

            {monthClassSubjectStatus.plannedList.length === 0 && monthClassSubjectStatus.unplannedList.length === 0 ? (
              <p className="text-xs font-bold text-slate-500">
                এই মাসে এখনো কোনো বিষয়ের পরিকল্পনা বা রুটিন পাওয়া যায়নি।
              </p>
            ) : (
              <div className="space-y-3">
                {monthClassSubjectStatus.plannedList.length > 0 && (
                  <div className="space-y-2">
                    <div className="flex items-center justify-between gap-2">
                      <span className="text-[11px] font-black text-emerald-900">
                        পরিকল্পনা সম্পন্ন ({toBengaliNumber(monthClassSubjectStatus.plannedList.length)}টি বিষয়)
                      </span>
                      {filterSubject !== 'all' && (
                        <button
                          type="button"
                          onClick={() => setFilterSubject('all')}
                          className="text-[11px] font-black text-indigo-700 hover:underline px-2 py-0.5 rounded-md bg-white border border-indigo-300"
                        >
                          সব বিষয় দেখুন
                        </button>
                      )}
                    </div>
                    <div className="grid grid-cols-2 sm:flex sm:flex-wrap gap-2">
                      {monthClassSubjectStatus.plannedList.map((item) => {
                        const active = filterSubject === item.subject;
                        const countText = item.routineCount > 0
                          ? `${toBengaliNumber(item.count)}/${toBengaliNumber(item.routineCount)}`
                          : `${toBengaliNumber(item.count)}টি`;
                        return (
                          <button
                            key={item.subject}
                            type="button"
                            onClick={() => setFilterSubject(active ? 'all' : item.subject)}
                            className={cn(
                              "flex flex-col justify-between items-start gap-1.5 min-h-[56px] p-2.5 rounded-xl border-2 text-left transition-all cursor-pointer sm:flex-row sm:items-center sm:min-h-0 sm:px-2.5 sm:py-1.5 sm:rounded-lg sm:gap-1.5",
                              active
                                ? "bg-indigo-600 text-white border-indigo-900 shadow-sm"
                                : "bg-white text-emerald-950 border-emerald-400 hover:bg-emerald-100/70"
                            )}
                            title={
                              item.routineCount > 0
                                ? `পরিকল্পনা: ${toBengaliNumber(item.count)}টি / রুটিনে আছে: ${toBengaliNumber(item.routineCount)} বার`
                                : 'ক্লিক করে শুধু এই বিষয়ের তালিকা দেখুন'
                            }
                          >
                            <span className="flex items-start sm:items-center gap-1.5 text-[11px] sm:text-xs font-bold leading-snug min-w-0">
                              <CheckCircle2 className={cn("w-3.5 h-3.5 shrink-0 mt-0.5 sm:mt-0", active ? "text-white" : "text-emerald-600")} />
                              <span className="break-words">{item.subject}</span>
                            </span>
                            <span className="flex flex-wrap items-center gap-1 shrink-0">
                              <span className={cn("text-[10px] font-black px-1.5 py-0.5 rounded-md leading-none tabular-nums", active ? "bg-white/20 text-white" : "bg-emerald-100 text-emerald-900 border border-emerald-300/70")}>
                                {countText}
                              </span>
                              {item.weeklyExamCount > 0 && (
                                <span className={cn("text-[10px] font-black px-1.5 py-0.5 rounded-md leading-none border", active ? "bg-purple-500/40 text-white border-white/40" : "bg-purple-100 text-purple-800 border-purple-300")}>
                                  পরীক্ষা {toBengaliNumber(item.weeklyExamCount)}
                                </span>
                              )}
                            </span>
                          </button>
                        );
                      })}
                    </div>
                  </div>
                )}

                {monthClassSubjectStatus.unplannedList.length > 0 && (
                  <div className={cn("space-y-2", monthClassSubjectStatus.plannedList.length > 0 && "pt-3 border-t border-dashed border-emerald-300")}>
                    <div className="text-[11px] font-black text-rose-700">
                      বাকি বিষয় ({toBengaliNumber(monthClassSubjectStatus.unplannedList.length)}টি) — ট্যাপ করে পরিকল্পনা তৈরি করুন
                    </div>
                    <div className="grid grid-cols-2 sm:flex sm:flex-wrap gap-2">
                      {monthClassSubjectStatus.unplannedList.map((u) => (
                        <button
                          key={u.subject}
                          type="button"
                          onClick={() => {
                            setFormData(prev => ({ ...prev, classId: u.classId, subject: u.subject }));
                            setRoutineMonthFilter(selectedMonth);
                            setIsAdding(true);
                            setEditingId(null);
                          }}
                          className="flex flex-col justify-between items-start gap-1.5 min-h-[56px] p-2.5 rounded-xl border-2 border-dashed border-rose-300 bg-white/90 hover:bg-rose-50 hover:border-rose-400 text-left text-rose-800 transition-all cursor-pointer sm:flex-row sm:items-center sm:min-h-0 sm:px-2.5 sm:py-1.5 sm:rounded-lg sm:gap-1.5"
                          title="পরিকল্পনা করা হয়নি — ক্লিক করে তৈরি করুন"
                        >
                          <span className="flex items-start sm:items-center gap-1.5 text-[11px] sm:text-xs font-bold leading-snug min-w-0">
                            <span className="w-2.5 h-2.5 rounded-full border-2 border-rose-400 shrink-0 mt-0.5 sm:mt-0" aria-hidden="true" />
                            <span className="break-words">{u.subject}</span>
                          </span>
                          <span className="inline-flex items-center gap-0.5 shrink-0 text-[10px] font-black px-1.5 py-0.5 rounded-md leading-none bg-rose-100 text-rose-800 border border-rose-200 tabular-nums">
                            {u.routineCount > 0 ? `০/${toBengaliNumber(u.routineCount)}` : (
                              <>
                                <span>নেই</span>
                                <span>•</span>
                                <Plus className="w-2.5 h-2.5" />
                                <span>তৈরি</span>
                              </>
                            )}
                          </span>
                        </button>
                      ))}
                    </div>
                  </div>
                )}
              </div>
            )}
          </div>

          <div className="print-area">

            {diaryError && (diaryError.code === 'failed-precondition' || diaryError.message.includes('index')) ? (
              <div className="text-center py-10 space-y-4 max-w-2xl mx-auto font-kalpurush border-2 border-dashed border-destructive rounded-2xl bg-destructive/5 p-6 no-print">
                <AlertTriangle className={cn("w-12 h-12 text-destructive mx-auto", diaryError.message.includes('building') ? "animate-pulse" : "animate-bounce")} />
                <div className="space-y-2">
                  <p className="text-destructive font-black text-lg">
                    {diaryError.message.includes('building') ? "ইনডেক্স তৈরির কাজ চলছে..." : "ডাটাবেস ইনডেক্স প্রয়োজন"}
                  </p>
                  <p className="text-sm text-muted-foreground font-bold leading-relaxed">
                    {diaryError.message.includes('building') 
                      ? "ফায়ারবেস বর্তমানে ইনডেক্সটি তৈরি করছে। এটি সম্পন্ন হতে ২-৫ মিনিট সময় লাগতে পারে। অনুগ্রহ করে কিছুক্ষণ পর পেজটি রিফ্রেশ করুন।" 
                      : "ডায়েরি রেকর্ডগুলো সঠিকভাবে দেখানোর জন্য ডাটাবেসে একটি ইনডেক্স তৈরি করতে হবে। নিচের লিঙ্কে ক্লিক করে \"Create Index\" বাটনে চাপ দিন:"}
                  </p>
                  {!diaryError.message.includes('building') && (
                    <>
                      <div className="p-3 bg-muted rounded-lg border text-[10px] break-all font-mono select-all text-left overflow-hidden">
                        https://console.firebase.google.com/v1/r/project/birganj-pouro-high-schoo-9d39d/firestore/indexes?create_composite=Clxwcm9qZWN0cy9iaXJnYW5qLXBvdXJvLWhpZ2gtc2Nob28tOWQzOWQvZGF0YWJhc2VzLyhkZWZhdWx0KS9jb2xsZWN0aW9uR3JvdXBzL2RpYXJ5L2luZGV4ZXMvXxABGgoKBnVzZXJJZBABGggKBGRhdGUQARoMCghfX25hbWVfXxAB
                      </div>
                      <a 
                        href="https://console.firebase.google.com/v1/r/project/birganj-pouro-high-schoo-9d39d/firestore/indexes?create_composite=Clxwcm9qZWN0cy9iaXJnYW5qLXBvdXJvLWhpZ2gtc2Nob28tOWQzOWQvZGF0YWJhc2VzLyhkZWZhdWx0KS9jb2xsZWN0aW9uR3JvdXBzL2RpYXJ5L2luZGV4ZXMvXxABGgoKBnVzZXJJZBABGggKBGRhdGUQARoMCghfX25hbWVfXxAB" 
                        target="_blank" 
                        rel="noopener noreferrer"
                        className="inline-flex items-center gap-2 bg-primary text-white px-6 py-2 rounded-lg font-bold hover:bg-primary/90 transition-all mt-2"
                      >
                        <ExternalLink className="w-4 h-4" /> ইনডেক্স তৈরি করুন
                      </a>
                    </>
                  )}
                </div>
              </div>
            ) : (
              <div
                className="w-full overflow-x-hidden sm:overflow-x-auto touch-auto border-2 border-black rounded-xl shadow-xl bg-white print:border-0 print:overflow-visible print:rounded-none print:shadow-none"
                style={{ touchAction: 'pan-y' }}
              >
                <table className="w-full table-fixed sm:table-auto min-w-0 sm:min-w-[680px] print:table-auto print:min-w-full border-collapse">
                  <thead>
                    <tr className="hidden print:table-row diary-print-brand-row">
                      <th colSpan={5} className="diary-print-brand-cell w-full">
                        <div className="flex items-center justify-center gap-3.5 w-full pb-2">
                          <img
                            src={schoolInfo?.logoUrl || '/icon.png'}
                            alt="Logo"
                            className="w-14 h-14 object-contain shrink-0"
                          />
                          <div className="text-center">
                            <div className="text-2xl font-black leading-tight text-black">
                              {schoolInfo?.name || 'টপ গ্রেড টিউটোরিয়ালস'}
                            </div>
                            {schoolInfo?.address && (
                              <div className="text-[10px] font-bold text-slate-700 leading-tight">
                                {schoolInfo.address}
                              </div>
                            )}
                            <div className="text-sm font-black underline leading-tight mt-0.5 text-black">
                              {filterEntryType === 'exam-suggestion'
                                ? 'বিষয়ভিত্তিক পরীক্ষার সাজেশন'
                                : filterEntryType === 'lesson-plan'
                                  ? 'শিক্ষকের বিষয়ভিত্তিক পাঠপরিকল্পনা (Lesson Plan)'
                                  : 'মাসিক টিচার্স ডায়েরি রেকর্ড'}
                            </div>
                            <div className="text-[10px] font-bold text-black leading-tight mt-0.5">
                              মাস: {MONTHS_BN.find(m => m.id === selectedMonth)?.name} | বছর: {toBengaliNumber(selectedYear)}
                              {filterClass !== 'all' && ` | শ্রেণি: ${CLASSES.find(c => c.id === filterClass)?.label} শ্রেণি`}
                              {filterSubject !== 'all' && ` | বিষয়: ${filterSubject}`}
                              {filterEntryType !== 'all' && ` | ধরন: ${ENTRY_TYPE_META[filterEntryType]?.shortLabel}`}
                            </div>
                          </div>
                        </div>
                      </th>
                    </tr>
                    <tr className="bg-indigo-600 text-white border-b-2 border-black">
                      <th className="px-0.5 py-1.5 sm:p-4 print:px-1 print:py-1 border-r sm:border-r-2 border-black text-[8.5px] sm:text-sm print:text-[10px] font-black text-center leading-tight w-[9%] sm:w-16 print:w-10">
                        <span className="sm:hidden">ক্রম</span>
                        <span className="hidden sm:inline">ক্রমিক</span>
                      </th>
                      <th className="px-0.5 py-1.5 sm:p-4 print:px-1.5 print:py-1 border-r sm:border-r-2 border-black text-[8.5px] sm:text-sm print:text-[10px] font-black text-center sm:text-left leading-tight break-words w-[16%] sm:w-28 print:w-16">তারিখ ও বার</th>
                      <th className="px-0.5 py-1.5 sm:p-4 print:px-1.5 print:py-1 border-r sm:border-r-2 border-black text-[8.5px] sm:text-sm print:text-[10px] font-black text-center sm:text-left leading-tight break-words w-[13%] sm:w-32 print:w-16">শ্রেণি</th>
                      <th className="px-0.5 py-1.5 sm:p-4 print:px-1.5 print:py-1 border-r sm:border-r-2 border-black text-[8.5px] sm:text-sm print:text-[10px] font-black leading-tight break-words w-[16%] sm:w-40 print:w-24">বিষয়</th>
                      <th className="px-1 py-1.5 sm:p-4 print:px-1.5 print:py-1 text-[8.5px] sm:text-sm print:text-[10px] font-black leading-tight break-words w-[34%] sm:w-auto">প্রতিদিনের ক্লাস রেকর্ড (টপিক ও বিস্তারিত)</th>
                      <th className="px-0.5 py-1.5 sm:p-4 border-l sm:border-l-2 border-black text-[8.5px] sm:text-sm font-black text-center sm:text-left leading-tight break-words w-[12%] sm:w-24 no-print">অ্যাকশন</th>
                    </tr>
                  </thead>
                  <tbody>
                    {filteredEntries.length === 0 ? (
                      <tr>
                        <td colSpan={6} className="p-8 sm:p-20 text-center text-muted-foreground font-bold italic text-xs sm:text-sm border-b-2 border-black">
                          এই মাসে কোনো ডায়েরি রেকর্ড পাওয়া যায়নি।
                        </td>
                      </tr>
                    ) : (
                      filteredEntries.map((entry, index) => {
                        const isWeeklyExamRow =
                          entry.entryType === 'exam-suggestion' ||
                          String(entry.coveredPortion || '').includes('সাপ্তাহিক পরীক্ষা') ||
                          (Array.isArray(entry.lessonTypes) && entry.lessonTypes.includes('সাপ্তাহিক পরীক্ষা')) ||
                          String(entry.notes || '').includes('সাপ্তাহিক পরীক্ষা');
                        return (
                        <tr
                          key={entry.id}
                          className={cn(
                            "border-b sm:border-b-2 border-black transition-colors print:break-inside-avoid",
                            isWeeklyExamRow
                              ? "bg-emerald-100/80 hover:bg-emerald-100 print:bg-emerald-50"
                              : index % 2 === 0
                                ? "bg-white hover:bg-slate-50"
                                : "bg-slate-50/50 hover:bg-slate-100/60"
                          )}
                        >
                          <td className="px-0.5 py-1.5 sm:p-4 print:px-1 print:py-1 border-r sm:border-r-2 border-black text-center font-black text-[10px] sm:text-sm print:text-[10px] align-top sm:align-middle">
                            {toBengaliNumber(index + 1)}
                          </td>
                          <td className="px-0.5 py-1.5 sm:p-4 print:px-1 print:py-1 border-r sm:border-r-2 border-black text-center align-top sm:align-middle break-words">
                            {(() => {
                              const d = new Date(String(entry.date || '').replace(/-/g, '/'));
                              const dayName = !isNaN(d.getTime())
                                ? (Object.keys(DAY_INDEX_MAP).find(k => DAY_INDEX_MAP[k] === d.getDay()) || '')
                                : '';
                              return (
                                <div className="flex flex-col items-center gap-0.5 sm:gap-1 print:gap-0">
                                  <span className="text-[9.5px] sm:text-xs print:text-[9.5px] font-black bg-indigo-100 text-indigo-800 px-1 py-0.5 sm:px-2 sm:py-1 print:px-0.5 print:py-0 rounded border border-indigo-200 print:border-0 print:bg-transparent whitespace-nowrap">
                                    {!isNaN(d.getTime()) ? toBengaliNumber(format(d, 'dd/MM')) : entry.date}
                                  </span>
                                  {dayName && (
                                    <span className="text-[8.5px] sm:text-[11px] print:text-[8.5px] font-bold text-slate-700 print:text-black leading-tight break-words">
                                      {dayName}
                                    </span>
                                  )}
                                </div>
                              );
                            })()}
                          </td>
                          <td className="px-0.5 py-1.5 sm:p-4 print:px-1 print:py-1 border-r sm:border-r-2 border-black text-center font-black text-[9.5px] sm:text-sm print:text-[10px] leading-tight align-top sm:align-middle break-words">
                            {CLASSES.find(c => c.id === entry.classId)?.label} শ্রেণি
                          </td>
                          <td className={cn("px-1 py-1.5 sm:p-4 print:px-1.5 print:py-1 border-r sm:border-r-2 border-black font-bold text-[9.5px] sm:text-sm print:text-[10px] leading-tight align-top sm:align-middle break-words", isWeeklyExamRow ? "text-emerald-900" : "text-indigo-700")}>
                            {entry.subject}
                          </td>
                          <td className="px-1.5 py-1.5 sm:p-4 print:px-1.5 print:py-1 align-top print:align-middle break-words">
                            <div className="space-y-1 sm:space-y-2 print:space-y-0.5 min-w-0">
                              <div className="flex flex-wrap items-center gap-1 sm:gap-2 print:gap-1">
                                <h4 className="font-black text-[10px] sm:text-base print:text-[10.5px] text-foreground leading-tight break-words">{entry.topic}</h4>
                              </div>
                              {!isWeeklyExamRow && entry.coveredPortion && (
                                <p className="text-[8.5px] sm:text-xs print:text-[9px] font-black inline-block px-1 py-0 sm:px-2 sm:py-0.5 print:px-1 print:py-0 rounded print:leading-tight border break-words max-w-full text-indigo-800 bg-indigo-50 border-indigo-200">
                                  পড়ানো অংশ: {entry.coveredPortion}
                                </p>
                              )}
                              {Array.isArray(entry.lessonTypes) && entry.lessonTypes.length > 0 && (
                                <div className="flex flex-wrap gap-0.5 sm:gap-1 print:gap-0.5">
                                  {Array.from(new Set(entry.lessonTypes as string[])).map((lt: string, ltIdx: number) => (
                                    <span key={`${lt}-${ltIdx}`} className={cn("text-[8px] sm:text-[10px] print:text-[8.5px] font-black px-1 py-0 sm:px-2 sm:py-0.5 print:px-1 print:py-0 rounded border leading-tight print:leading-tight break-words max-w-full", isWeeklyExamRow ? "bg-emerald-100 text-emerald-900 border-emerald-400" : "bg-slate-100 text-slate-800 border-slate-300")}>
                                      {lt}
                                    </span>
                                  ))}
                                </div>
                              )}
                              {!isWeeklyExamRow && entry.notes && (
                                <p className="text-[9px] sm:text-sm print:text-[9.5px] font-bold text-muted-foreground whitespace-pre-wrap break-words leading-snug sm:leading-relaxed print:leading-tight">{entry.notes}</p>
                              )}
                            </div>
                          </td>
                          <td className="px-0.5 py-1.5 sm:p-4 text-center align-top sm:align-middle no-print border-l sm:border-l-2 border-black">
                            <div className="flex flex-col sm:flex-row items-center justify-center gap-1 sm:gap-2">
                              {canManageDiary && (
                                <>
                                  <Button
                                    variant="ghost"
                                    size="icon"
                                    onClick={() => handleToggleEntryStatus(entry)}
                                    title={entry.chapterStatus === 'completed' ? 'চলমান হিসেবে চিহ্নিত করুন' : 'সম্পন্ন হিসেবে মার্ক করুন'}
                                    className={cn("h-6 w-6 sm:h-8 sm:w-8", entry.chapterStatus === 'completed' ? "text-emerald-600 bg-emerald-50" : "text-slate-500 hover:bg-emerald-50 hover:text-emerald-600")}
                                  >
                                    <CheckCircle2 className="w-3.5 h-3.5 sm:w-4 sm:h-4" />
                                  </Button>
                                  <Button variant="ghost" size="icon" onClick={() => handleEdit(entry)} title="এডিট করুন" className="h-6 w-6 sm:h-8 sm:w-8 text-indigo-600 hover:bg-indigo-100">
                                    <Edit className="w-3.5 h-3.5 sm:w-4 sm:h-4" />
                                  </Button>
                                  <Button variant="ghost" size="icon" onClick={() => handleDelete(entry.id)} className="h-6 w-6 sm:h-8 sm:w-8 text-destructive hover:bg-red-100">
                                    <Trash2 className="w-3.5 h-3.5 sm:w-4 sm:h-4" />
                                  </Button>
                                </>
                              )}
                            </div>
                          </td>
                        </tr>
                        );
                      })
                    )}
                  </tbody>
                </table>
              </div>
            )}
            
            <div className="hidden print:grid grid-cols-2 gap-12 mt-10 pt-4 px-4 text-xs font-bold text-black">
              <div className="text-center">
                <div className="border-t border-black pt-1 w-48 mx-auto">শিক্ষকের স্বাক্ষর ও তারিখ</div>
              </div>
              <div className="text-center">
                <div className="border-t border-black pt-1 w-56 mx-auto">প্রিন্সিপাল / পরিচালকের স্বাক্ষর</div>
              </div>
            </div>
            <div className="hidden print:flex justify-between mt-4 print:mt-2 px-4 print:px-1 italic text-sm print:text-[10px] font-bold opacity-60">
              <span>প্রিন্ট তারিখ: {format(new Date(), 'dd MMMM, yyyy', { locale: bn })}</span>
              <span>{schoolInfo?.name || 'টপ গ্রেড টিউটোরিয়ালস'} — ডিজিটাল টিচার্স ডায়েরি</span>
            </div>
          </div>
        </div>
      )}

      <DiaryWeeklyExamDialog
        open={weeklyExamOpen}
        onOpenChange={setWeeklyExamOpen}
        diaryEntries={diaryEntries || []}
        db={db}
        userId={user?.uid}
        defaultClassId={filterClass}
        academicYear={academicYear}
      />
      <style jsx global>{`
        @media print {
          @page { size: A4 portrait; margin: 7mm 8mm; }
          body * { visibility: hidden; background: white !important; }
          .print-area, .print-area * { visibility: visible; }
          .print-area { position: absolute; left: 0; top: 0; width: 100%; padding: 0 !important; }
          .no-print { display: none !important; }
          .print-area table { border: none !important; border-collapse: collapse !important; width: 100% !important; }
          .print-area tr { page-break-inside: avoid; break-inside: avoid; }
          .print-area th, .print-area td { border: 0.75pt solid black !important; color: black !important; }
          .print-area th { background-color: #f1f5f9 !important; color: black !important; }
          .print-area th.diary-print-brand-cell { background-color: #ffffff !important; border: none !important; border-bottom: 1.5pt solid black !important; padding: 4px 0 6px 0 !important; }
        }
      `}</style>
    </div>
  );
}
