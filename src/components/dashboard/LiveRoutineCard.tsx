'use client';

import React, { useEffect, useMemo, useState, useCallback } from 'react';
import Link from 'next/link';
import { addDays, format } from 'date-fns';
import { bn } from 'date-fns/locale';
import { CalendarClock, ArrowUpRight, Radio, BookOpen, Loader2 } from 'lucide-react';
import { Card, CardHeader, CardTitle, CardContent } from '@/components/ui/card';
import { Badge } from '@/components/ui/badge';
import { useFirestore } from '@/firebase';
import {
  ROUTINE_COLLECTION,
  ClassRoutine,
  DateRoutineRow,
  StandaloneClassRoutine,
  RoutineColumnConfig,
  DEFAULT_ROUTINE_COLUMNS,
} from '@/lib/routine-data';
import { collection, onSnapshot, query, where } from 'firebase/firestore';
import { cn } from '@/lib/utils';

interface LiveRoutineCardProps {
  selectedYear: string;
}

const WEEKDAY_BN: Record<number, string> = {
  0: 'রবিবার',
  1: 'সোমবার',
  2: 'মঙ্গলবার',
  3: 'বুধবার',
  4: 'বৃহস্পতিবার',
  5: 'শুক্রবার',
  6: 'শনিবার',
};

const CLASS_LABELS: Record<string, string> = {
  '6': '৬ষ্ঠ',
  '7': '৭ম',
  '8': '৮ম',
  '9': '৯ম',
  '10': '১০ম',
};

function toBengaliNumber(n: string | number): string {
  const digits = ['০', '১', '২', '৩', '৪', '৫', '৬', '৭', '৮', '৯'];
  return String(n).replace(/[0-9]/g, (w) => digits[parseInt(w, 10)]);
}

function parseCell(cell: string): { subject: string; teacher: string } {
  const raw = String(cell || '').trim();
  if (!raw || raw === '-' || raw === '—') return { subject: '', teacher: '' };
  const parts = raw.split(/\s*[-–—]\s*/);
  if (parts.length >= 2) {
    return { subject: parts[0].trim(), teacher: parts.slice(1).join(' - ').trim() };
  }
  return { subject: raw, teacher: '' };
}

const WEEKDAY_EN: Record<number, string> = {
  0: 'Sunday',
  1: 'Monday',
  2: 'Tuesday',
  3: 'Wednesday',
  4: 'Thursday',
  5: 'Friday',
  6: 'Saturday',
};

const CLS_LIST = ['6', '7', '8', '9', '10'];
const IGNORED_DOC_PREFIXES = ['columns_', 'date_', 'standalone_', 'limits_', 'settings_', 'days_'];

interface LiveRoutineCache {
  routineRecords: ClassRoutine[];
  dateRoutineRows: DateRoutineRow[];
  standaloneMap: Record<string, StandaloneClassRoutine>;
  columns: RoutineColumnConfig[];
}

function getCacheKey(year: string) {
  return `live_routine_cache_${year}`;
}

function readCachedRoutine(year: string): LiveRoutineCache | null {
  if (typeof window === 'undefined' || !year) return null;
  try {
    const raw = localStorage.getItem(getCacheKey(year));
    if (raw) {
      const parsed = JSON.parse(raw) as Partial<LiveRoutineCache>;
      if (parsed && typeof parsed === 'object') {
        return {
          routineRecords: Array.isArray(parsed.routineRecords) ? parsed.routineRecords : [],
          dateRoutineRows: Array.isArray(parsed.dateRoutineRows) ? parsed.dateRoutineRows : [],
          standaloneMap: parsed.standaloneMap && typeof parsed.standaloneMap === 'object' ? parsed.standaloneMap : {},
          columns: Array.isArray(parsed.columns) && parsed.columns.length > 0 ? parsed.columns : DEFAULT_ROUTINE_COLUMNS,
        };
      }
    }

    // Fallback to existing localStorage keys written by the /routines page
    let foundAny = false;
    let columns = DEFAULT_ROUTINE_COLUMNS;
    const rawCols = localStorage.getItem(`routine_columns_${year}`);
    if (rawCols) {
      const parsedCols = JSON.parse(rawCols);
      if (Array.isArray(parsedCols) && parsedCols.length > 0) {
        columns = parsedCols;
        foundAny = true;
      }
    }

    let dateRoutineRows: DateRoutineRow[] = [];
    const rawDate = localStorage.getItem(`date_routine_${year}`);
    if (rawDate) {
      const parsedDate = JSON.parse(rawDate);
      if (Array.isArray(parsedDate)) {
        dateRoutineRows = parsedDate;
        foundAny = true;
      }
    }

    const standaloneMap: Record<string, StandaloneClassRoutine> = {};
    for (const clsId of CLS_LIST) {
      const rawSt = localStorage.getItem(`standalone_routine_${year}_${clsId}`);
      if (rawSt) {
        const parsedSt = JSON.parse(rawSt);
        if (parsedSt && typeof parsedSt === 'object') {
          standaloneMap[clsId] = {
            className: clsId,
            academicYear: year,
            title: parsedSt.title || '',
            preferredFormat: parsedSt.preferredFormat || undefined,
            days: Array.isArray(parsedSt.days) && parsedSt.days.length > 0 ? parsedSt.days : undefined,
            columns: Array.isArray(parsedSt.columns) && parsedSt.columns.length > 0 ? parsedSt.columns : DEFAULT_ROUTINE_COLUMNS,
            dayData: parsedSt.dayData || {},
            dateRows: Array.isArray(parsedSt.dateRows) ? parsedSt.dateRows : [],
          };
          foundAny = true;
        }
      }
    }

    if (foundAny) {
      return { routineRecords: [], dateRoutineRows, standaloneMap, columns };
    }
  } catch {
    // ignore corrupt cache
  }
  return null;
}

function writeCachedRoutine(year: string, data: LiveRoutineCache) {
  if (typeof window === 'undefined' || !year) return;
  try {
    localStorage.setItem(getCacheKey(year), JSON.stringify(data));
  } catch {
    // ignore quota errors
  }
}

export function LiveRoutineCard({ selectedYear }: LiveRoutineCardProps) {
  const db = useFirestore();
  const [now, setNow] = useState<Date>(() => new Date());
  const [routineRecords, setRoutineRecords] = useState<ClassRoutine[]>([]);
  const [dateRoutineRows, setDateRoutineRows] = useState<DateRoutineRow[]>([]);
  const [standaloneMap, setStandaloneMap] = useState<Record<string, StandaloneClassRoutine>>({});
  const [columns, setColumns] = useState<RoutineColumnConfig[]>(DEFAULT_ROUTINE_COLUMNS);
  const [isLoading, setIsLoading] = useState<boolean>(true);
  const [selectedClass, setSelectedClass] = useState<string>('all');
  const [viewMode, setViewMode] = useState<'today' | 'week'>('today');

  useEffect(() => {
    const timer = setInterval(() => setNow(new Date()), 60000);
    return () => clearInterval(timer);
  }, []);

  useEffect(() => {
    if (!selectedYear) return;

    // Paint immediately from cache before network responds
    const cached = readCachedRoutine(selectedYear);
    if (cached) {
      setRoutineRecords(cached.routineRecords);
      setDateRoutineRows(cached.dateRoutineRows);
      setStandaloneMap(cached.standaloneMap);
      setColumns(cached.columns);
      setIsLoading(false);
    } else {
      setRoutineRecords([]);
      setDateRoutineRows([]);
      setStandaloneMap({});
      setColumns(DEFAULT_ROUTINE_COLUMNS);
      setIsLoading(true);
    }

    if (!db) {
      setIsLoading(false);
      return;
    }

    const q = query(
      collection(db, ROUTINE_COLLECTION),
      where('academicYear', '==', selectedYear)
    );

    const standalonePrefix = `standalone_${selectedYear}_`;
    const columnsDocId = `columns_${selectedYear}`;
    const dateDocId = `date_${selectedYear}`;

    // Single real-time listener parses main, date, columns, and standalone docs in memory (no extra getDoc/getDocs calls).
    const unsub = onSnapshot(
      q,
      (snapshot) => {
        const nextFull: ClassRoutine[] = [];
        let nextDateRows: DateRoutineRow[] = [];
        let nextColumns: RoutineColumnConfig[] = DEFAULT_ROUTINE_COLUMNS;
        const nextStandalone: Record<string, StandaloneClassRoutine> = {};

        for (const docSnap of snapshot.docs) {
          const id = docSnap.id;
          const data = docSnap.data();

          if (id === columnsDocId) {
            if (Array.isArray(data.columns) && data.columns.length > 0) {
              nextColumns = data.columns as RoutineColumnConfig[];
            }
          } else if (id === dateDocId) {
            if (Array.isArray(data.rows)) {
              nextDateRows = data.rows as DateRoutineRow[];
            }
          } else if (id.startsWith(standalonePrefix)) {
            const clsId = id.slice(standalonePrefix.length);
            if (CLS_LIST.includes(clsId)) {
              nextStandalone[clsId] = {
                className: clsId,
                academicYear: selectedYear,
                title: data.title || '',
                preferredFormat: data.preferredFormat || undefined,
                days:
                  Array.isArray(data.days) && data.days.length > 0
                    ? data.days
                    : Object.keys(data.dayData || {}).length > 0
                      ? Object.keys(data.dayData)
                      : undefined,
                columns:
                  Array.isArray(data.columns) && data.columns.length > 0
                    ? data.columns
                    : DEFAULT_ROUTINE_COLUMNS,
                dayData: data.dayData || {},
                dateRows: Array.isArray(data.dateRows) ? data.dateRows : [],
              };
            }
          } else if (
            !IGNORED_DOC_PREFIXES.some((prefix) => id.startsWith(prefix)) &&
            data.className &&
            data.day
          ) {
            nextFull.push({ id, ...data } as ClassRoutine);
          }
        }

        setRoutineRecords(nextFull);
        setDateRoutineRows(nextDateRows);
        setColumns(nextColumns);
        setStandaloneMap(nextStandalone);
        setIsLoading(false);

        writeCachedRoutine(selectedYear, {
          routineRecords: nextFull,
          dateRoutineRows: nextDateRows,
          standaloneMap: nextStandalone,
          columns: nextColumns,
        });
      },
      () => {
        setIsLoading(false);
      }
    );

    return () => {
      unsub();
    };
  }, [db, selectedYear]);

  const periodColumns = useMemo(
    () => columns.filter((c) => c.type === 'period'),
    [columns]
  );

  const getClassesForDate = useCallback((dateObj: Date) => {
    const dateStr = format(dateObj, 'yyyy-MM-dd');
    const dayBn = WEEKDAY_BN[dateObj.getDay()] || '';
    const dayEn = WEEKDAY_EN[dateObj.getDay()] || '';
    const items: {
      classId: string;
      classLabel: string;
      periods: { periodName: string; time?: string; subject: string; teacher: string }[];
      source: string;
    }[] = [];

    for (const clsId of CLS_LIST) {
      let rawPeriods: string[] = [];
      let colSource: RoutineColumnConfig[] = periodColumns;
      let source = '';

      const st = standaloneMap[clsId];
      if (st?.columns && st.columns.length > 0) {
        const stPeriodCols = st.columns.filter((c) => c.type === 'period');
        if (stPeriodCols.length > 0) colSource = stPeriodCols;
      }

      const stDateMatch = st?.dateRows?.find((r) => r.date === dateStr);
      const stDayPeriods = st?.dayData?.[dayBn] || (dayEn ? st?.dayData?.[dayEn] : undefined);
      if (stDateMatch && (stDateMatch.periods || []).some((p) => String(p || '').trim())) {
        rawPeriods = stDateMatch.periods;
        source = 'স্বতন্ত্র';
      } else if (stDayPeriods?.some((p) => String(p || '').trim())) {
        rawPeriods = stDayPeriods;
        source = 'স্বতন্ত্র';
      } else {
        const mainDateRow = dateRoutineRows.find((r) => r.date === dateStr);
        const mainDatePeriods = mainDateRow?.classes?.[clsId] || [];
        if (mainDatePeriods.some((p) => String(p || '').trim())) {
          rawPeriods = mainDatePeriods;
          source = 'তারিখ রুটিন';
        } else {
          const mainDayMatch = routineRecords.find(
            (r) => r.className === clsId && (r.day === dayBn || (dayEn && r.day === dayEn))
          );
          if (mainDayMatch && (mainDayMatch.periods || []).some((p) => String(p || '').trim())) {
            rawPeriods = mainDayMatch.periods;
            source = 'মেইন';
          }
        }
      }

      const parsedPeriods = rawPeriods
        .map((cell, idx) => {
          const { subject, teacher } = parseCell(cell);
          if (!subject) return null;
          const col = colSource[idx];
          return {
            periodName: col?.name || `${toBengaliNumber(idx + 1)}ম`,
            time: col?.time,
            subject,
            teacher,
          };
        })
        .filter((p): p is NonNullable<typeof p> => p !== null);

      if (parsedPeriods.length > 0) {
        items.push({
          classId: clsId,
          classLabel: CLASS_LABELS[clsId] || clsId,
          periods: parsedPeriods,
          source,
        });
      }
    }

    return items;
  }, [standaloneMap, dateRoutineRows, routineRecords, periodColumns]);

  const todayStr = format(now, 'yyyy-MM-dd');
  const todayDayBn = WEEKDAY_BN[now.getDay()] || '';
  const todayDateBn = format(now, 'dd MMMM', { locale: bn });

  const todaysClasses = useMemo(() => getClassesForDate(now), [getClassesForDate, now]);

  const weekDaysRoutine = useMemo(() => {
    return Array.from({ length: 7 }, (_, offset) => {
      const d = addDays(now, offset);
      const all = getClassesForDate(d);
      const filtered = selectedClass === 'all' ? all : all.filter((i) => i.classId === selectedClass);
      return {
        dateStr: format(d, 'yyyy-MM-dd'),
        dayBn: WEEKDAY_BN[d.getDay()] || '',
        dateBn: format(d, 'dd MMM', { locale: bn }),
        isToday: offset === 0,
        classes: filtered,
      };
    });
  }, [now, getClassesForDate, selectedClass]);

  const visibleTodayItems = useMemo(() => {
    if (selectedClass === 'all') return todaysClasses;
    return todaysClasses.filter((i) => i.classId === selectedClass);
  }, [todaysClasses, selectedClass]);

  const totalPeriodsCount = useMemo(() => {
    if (viewMode === 'today') {
      return visibleTodayItems.reduce((sum, c) => sum + c.periods.length, 0);
    }
    return weekDaysRoutine.reduce(
      (sum, day) => sum + day.classes.reduce((s2, c) => s2 + c.periods.length, 0),
      0
    );
  }, [viewMode, visibleTodayItems, weekDaysRoutine]);

  return (
    <Card className="relative overflow-hidden bg-gradient-to-br from-sky-50 via-cyan-50/70 to-indigo-100/80 border-2 border-black shadow-sm hover:shadow-lg transition-all duration-300 rounded-xl flex flex-col">
      <CardHeader className="pb-2 pt-3 px-3.5 space-y-1.5 relative z-10">
        <div className="flex items-center justify-between gap-1">
          <CardTitle className="text-sm font-black text-sky-950 flex items-center gap-1.5">
            <CalendarClock className="h-4 w-4 text-sky-700 shrink-0" />
            <span>লাইভ রুটিন</span>
          </CardTitle>
          <div className="flex items-center gap-1">
            <Badge className="bg-emerald-600 text-white text-[10px] font-black px-1.5 py-0 gap-1 animate-pulse">
              <Radio className="h-2.5 w-2.5" />
              লাইভ
            </Badge>
            <Link
              href="/routines"
              className="p-1 rounded-md bg-white/80 hover:bg-white text-sky-700 border border-sky-200 transition"
              title="পূর্ণ রুটিন দেখুন"
            >
              <ArrowUpRight className="h-3.5 w-3.5" />
            </Link>
          </div>
        </div>

        {/* Today / 1 Week Toggle */}
        <div className="flex items-center justify-between gap-1.5 text-[11px] font-bold text-sky-800">
          <div className="inline-flex rounded-md bg-white/80 p-0.5 border border-sky-200">
            <button
              type="button"
              onClick={() => setViewMode('today')}
              className={cn(
                'px-2 py-0.5 rounded text-[10px] font-black transition cursor-pointer',
                viewMode === 'today'
                  ? 'bg-sky-700 text-white shadow-2xs'
                  : 'text-sky-800 hover:bg-sky-50'
              )}
            >
              আজকে
            </button>
            <button
              type="button"
              onClick={() => setViewMode('week')}
              className={cn(
                'px-2 py-0.5 rounded text-[10px] font-black transition cursor-pointer',
                viewMode === 'week'
                  ? 'bg-sky-700 text-white shadow-2xs'
                  : 'text-sky-800 hover:bg-sky-50'
              )}
            >
              ১ সপ্তাহ
            </button>
          </div>
          <span className="bg-white/80 px-1.5 py-0.5 rounded border border-sky-200 text-sky-900 font-black text-[10px]">
            {isLoading ? '...' : `${toBengaliNumber(totalPeriodsCount)}টি ক্লাস`}
          </span>
        </div>

        <div className="flex items-center justify-between gap-1">
          <span className="text-[10px] font-bold text-sky-800 truncate">
            {viewMode === 'today' ? `${todayDayBn} • ${todayDateBn}` : `আগামী ৭ দিনের রুটিন`}
          </span>
        </div>

        {/* Class Filter Pills */}
        <div className="flex items-center gap-1 overflow-x-auto pb-0.5">
          <button
            type="button"
            onClick={() => setSelectedClass('all')}
            className={cn(
              'px-1.5 py-0.5 rounded text-[10px] font-black border shrink-0 transition cursor-pointer',
              selectedClass === 'all'
                ? 'bg-sky-700 text-white border-sky-800'
                : 'bg-white/80 text-sky-900 border-sky-200 hover:bg-white'
            )}
          >
            সব
          </button>
          {['6', '7', '8', '9', '10'].map((clsId) => (
            <button
              key={clsId}
              type="button"
              onClick={() => setSelectedClass(clsId)}
              className={cn(
                'px-1.5 py-0.5 rounded text-[10px] font-black border shrink-0 transition cursor-pointer',
                selectedClass === clsId
                  ? 'bg-sky-700 text-white border-sky-800'
                  : 'bg-white/80 text-sky-900 border-sky-200 hover:bg-white'
              )}
            >
              {CLASS_LABELS[clsId]}
            </button>
          ))}
        </div>
      </CardHeader>

      <CardContent className="px-3.5 pb-3 pt-0 flex-1 relative z-10">
        {isLoading ? (
          <div className="h-24 flex flex-col items-center justify-center text-center bg-white/60 rounded-lg border border-dashed border-sky-200 p-2 gap-1.5">
            <Loader2 className="h-5 w-5 text-sky-500 animate-spin" />
            <p className="text-[11px] font-bold text-sky-800">রুটিন লোড হচ্ছে...</p>
          </div>
        ) : viewMode === 'today' ? (
          visibleTodayItems.length === 0 ? (
            <div className="h-24 flex flex-col items-center justify-center text-center bg-white/60 rounded-lg border border-dashed border-sky-200 p-2">
              <BookOpen className="h-5 w-5 text-sky-400 mb-1" />
              <p className="text-[11px] font-bold text-sky-800">আজ কোনো ক্লাস সেট করা নেই</p>
              <Link href="/routines" className="text-[10px] font-black text-sky-600 underline mt-0.5">
                রুটিন সেট করুন
              </Link>
            </div>
          ) : (
            <div className="space-y-1.5 max-h-36 overflow-y-auto pr-0.5">
              {visibleTodayItems.map((cls) => (
                <div
                  key={cls.classId}
                  className="bg-white/85 rounded-lg border border-sky-200/80 px-2 py-1.5 space-y-1"
                >
                  <div className="flex items-center justify-between">
                    <span className="text-[11px] font-black text-sky-950">
                      {cls.classLabel} শ্রেণি
                    </span>
                    <span className="text-[9px] font-bold text-sky-600">{cls.source}</span>
                  </div>
                  <div className="flex flex-wrap gap-1">
                    {cls.periods.map((p, idx) => (
                      <span
                        key={idx}
                        className="inline-flex items-center gap-1 px-1.5 py-0.5 rounded bg-sky-100/80 text-sky-950 border border-sky-200 text-[10px] font-bold"
                        title={p.teacher ? `${p.periodName} পিরিয়ড • ${p.teacher}` : `${p.periodName} পিরিয়ড`}
                      >
                        <span className="font-black text-sky-700">{p.periodName}:</span>
                        <span>{p.subject}</span>
                      </span>
                    ))}
                  </div>
                </div>
              ))}
            </div>
          )
        ) : (
          <div className="space-y-1.5 max-h-44 overflow-y-auto pr-0.5">
            {weekDaysRoutine.map((day) => (
              <div
                key={day.dateStr}
                className={cn(
                  'rounded-lg border px-2 py-1.5 space-y-1',
                  day.isToday
                    ? 'bg-emerald-50/90 border-emerald-300'
                    : 'bg-white/85 border-sky-200/80'
                )}
              >
                <div className="flex items-center justify-between">
                  <span className="text-[10px] font-black text-sky-950">
                    {day.isToday ? 'আজ • ' : ''}{day.dayBn} ({day.dateBn})
                  </span>
                  <span className="text-[9px] font-bold text-sky-700">
                    {toBengaliNumber(day.classes.reduce((s, c) => s + c.periods.length, 0))}টি
                  </span>
                </div>
                {day.classes.length === 0 ? (
                  <p className="text-[10px] font-bold text-slate-400">ক্লাস নেই</p>
                ) : (
                  <div className="space-y-1">
                    {day.classes.map((cls) => (
                      <div key={cls.classId} className="flex flex-wrap items-center gap-1">
                        <span className="text-[10px] font-black text-indigo-800 shrink-0">
                          {cls.classLabel}:
                        </span>
                        {cls.periods.map((p, idx) => (
                          <span
                            key={idx}
                            className="inline-flex items-center gap-0.5 px-1 py-0 rounded bg-sky-100/80 text-sky-950 border border-sky-200 text-[9px] font-bold"
                          >
                            <span className="font-black text-sky-700">{p.periodName}:</span>
                            <span>{p.subject}</span>
                          </span>
                        ))}
                      </div>
                    ))}
                  </div>
                )}
              </div>
            ))}
          </div>
        )}
      </CardContent>
    </Card>
  );
}