'use client';

import React, { useEffect, useMemo, useState } from 'react';
import Link from 'next/link';
import { format } from 'date-fns';
import { bn } from 'date-fns/locale';
import { CalendarClock, ArrowUpRight, Radio, BookOpen } from 'lucide-react';
import { Card, CardHeader, CardTitle, CardContent } from '@/components/ui/card';
import { Badge } from '@/components/ui/badge';
import { useFirestore } from '@/firebase';
import {
  getFullRoutine,
  getDateRoutine,
  getStandaloneRoutine,
  getRoutineColumns,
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

export function LiveRoutineCard({ selectedYear }: LiveRoutineCardProps) {
  const db = useFirestore();
  const [now, setNow] = useState<Date>(() => new Date());
  const [routineRecords, setRoutineRecords] = useState<ClassRoutine[]>([]);
  const [dateRoutineRows, setDateRoutineRows] = useState<DateRoutineRow[]>([]);
  const [standaloneMap, setStandaloneMap] = useState<Record<string, StandaloneClassRoutine>>({});
  const [columns, setColumns] = useState<RoutineColumnConfig[]>(DEFAULT_ROUTINE_COLUMNS);
  const [selectedClass, setSelectedClass] = useState<string>('all');

  useEffect(() => {
    const timer = setInterval(() => setNow(new Date()), 60000);
    return () => clearInterval(timer);
  }, []);

  useEffect(() => {
    if (!db || !selectedYear) return;
    let active = true;

    const loadAll = async () => {
      try {
        const clsList = ['6', '7', '8', '9', '10'];
        const [full, dateRows, cols, stEntries] = await Promise.all([
          getFullRoutine(db, selectedYear),
          getDateRoutine(db, selectedYear),
          getRoutineColumns(db, selectedYear),
          Promise.all(clsList.map((c) => getStandaloneRoutine(db, selectedYear, c).then((r) => [c, r] as const))),
        ]);
        if (!active) return;
        setRoutineRecords(full);
        setDateRoutineRows(dateRows);
        setColumns(cols.length > 0 ? cols : DEFAULT_ROUTINE_COLUMNS);
        const map: Record<string, StandaloneClassRoutine> = {};
        stEntries.forEach(([c, r]) => {
          map[c] = r;
        });
        setStandaloneMap(map);
      } catch {
        // ignore transient load errors
      }
    };

    loadAll();

    const q = query(collection(db, 'classRoutines'), where('academicYear', '==', selectedYear));
    const unsub = onSnapshot(
      q,
      () => {
        loadAll();
      },
      () => {}
    );

    return () => {
      active = false;
      unsub();
    };
  }, [db, selectedYear]);

  const todayStr = format(now, 'yyyy-MM-dd');
  const todayDayBn = WEEKDAY_BN[now.getDay()] || '';
  const todayDateBn = format(now, 'dd MMMM', { locale: bn });

  const periodColumns = useMemo(
    () => columns.filter((c) => c.type === 'period'),
    [columns]
  );

  const todaysClasses = useMemo(() => {
    const items: {
      classId: string;
      classLabel: string;
      periods: { periodName: string; time?: string; subject: string; teacher: string }[];
      source: string;
    }[] = [];

    const clsList = ['6', '7', '8', '9', '10'];

    for (const clsId of clsList) {
      let rawPeriods: string[] = [];
      let colSource: RoutineColumnConfig[] = periodColumns;
      let source = '';

      // 1. Standalone date-based routine for today
      const st = standaloneMap[clsId];
      if (st?.columns && st.columns.length > 0) {
        const stPeriodCols = st.columns.filter((c) => c.type === 'period');
        if (stPeriodCols.length > 0) colSource = stPeriodCols;
      }

      const stDateMatch = st?.dateRows?.find((r) => r.date === todayStr);
      if (stDateMatch && (stDateMatch.periods || []).some((p) => String(p || '').trim())) {
        rawPeriods = stDateMatch.periods;
        source = 'স্বতন্ত্র';
      } else if (st?.dayData?.[todayDayBn]?.some((p) => String(p || '').trim())) {
        // 2. Standalone day-based routine
        rawPeriods = st.dayData[todayDayBn];
        source = 'স্বতন্ত্র';
      } else {
        // 3. Main date-based routine
        const mainDateRow = dateRoutineRows.find((r) => r.date === todayStr);
        const mainDatePeriods = mainDateRow?.classes?.[clsId] || [];
        if (mainDatePeriods.some((p) => String(p || '').trim())) {
          rawPeriods = mainDatePeriods;
          source = 'তারিখ রুটিন';
        } else {
          // 4. Main day-based routine
          const mainDayMatch = routineRecords.find(
            (r) => r.className === clsId && r.day === todayDayBn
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
  }, [standaloneMap, dateRoutineRows, routineRecords, periodColumns, todayStr, todayDayBn]);

  const visibleItems = useMemo(() => {
    if (selectedClass === 'all') return todaysClasses;
    return todaysClasses.filter((i) => i.classId === selectedClass);
  }, [todaysClasses, selectedClass]);

  const totalPeriodsToday = useMemo(
    () => todaysClasses.reduce((sum, c) => sum + c.periods.length, 0),
    [todaysClasses]
  );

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

        <div className="flex items-center justify-between text-[11px] font-bold text-sky-800">
          <span>{todayDayBn} • {todayDateBn}</span>
          <span className="bg-white/80 px-1.5 py-0.5 rounded border border-sky-200 text-sky-900 font-black">
            {toBengaliNumber(totalPeriodsToday)}টি ক্লাস
          </span>
        </div>

        {todaysClasses.length > 1 && (
          <div className="flex items-center gap-1 overflow-x-auto pb-0.5">
            <button
              type="button"
              onClick={() => setSelectedClass('all')}
              className={cn(
                'px-1.5 py-0.5 rounded text-[10px] font-black border shrink-0 transition',
                selectedClass === 'all'
                  ? 'bg-sky-700 text-white border-sky-800'
                  : 'bg-white/80 text-sky-900 border-sky-200 hover:bg-white'
              )}
            >
              সব
            </button>
            {todaysClasses.map((c) => (
              <button
                key={c.classId}
                type="button"
                onClick={() => setSelectedClass(c.classId)}
                className={cn(
                  'px-1.5 py-0.5 rounded text-[10px] font-black border shrink-0 transition',
                  selectedClass === c.classId
                    ? 'bg-sky-700 text-white border-sky-800'
                    : 'bg-white/80 text-sky-900 border-sky-200 hover:bg-white'
                )}
              >
                {c.classLabel}
              </button>
            ))}
          </div>
        )}
      </CardHeader>

      <CardContent className="px-3.5 pb-3 pt-0 flex-1 relative z-10">
        {visibleItems.length === 0 ? (
          <div className="h-24 flex flex-col items-center justify-center text-center bg-white/60 rounded-lg border border-dashed border-sky-200 p-2">
            <BookOpen className="h-5 w-5 text-sky-400 mb-1" />
            <p className="text-[11px] font-bold text-sky-800">আজ কোনো ক্লাস সেট করা নেই</p>
            <Link href="/routines" className="text-[10px] font-black text-sky-600 underline mt-0.5">
              রুটিন সেট করুন
            </Link>
          </div>
        ) : (
          <div className="space-y-1.5 max-h-32 overflow-y-auto pr-0.5">
            {visibleItems.map((cls) => (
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
        )}
      </CardContent>
    </Card>
  );
}