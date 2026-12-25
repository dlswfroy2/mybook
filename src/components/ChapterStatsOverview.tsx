'use client';

import React, { useState } from 'react';
import { Firestore } from 'firebase/firestore';
import {
  Sparkles,
  FileText,
  Save,
  Database,
  BookOpen,
  RefreshCw,
  ListChecks,
  Loader2,
} from 'lucide-react';
import { useChapterStats } from '@/hooks/useChapterStats';
import { toBengaliNumber } from '@/lib/utils';
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog';
import { Button } from '@/components/ui/button';

interface ChapterStatsOverviewProps {
  db: Firestore | null | undefined;
  userId?: string | null;
  classId?: string | null;
  subject?: string | null;
  chapters?: string[] | string | null;
  compact?: boolean;
  className?: string;
}

export function ChapterStatsOverview({
  db,
  userId,
  classId,
  subject,
  chapters,
  compact = false,
  className = '',
}: ChapterStatsOverviewProps) {
  const {
    stats,
    loading,
    hasSelection,
    chapterList,
    refresh,
    details,
    detailsLoading,
    loadDetails,
  } = useChapterStats({ db, userId, classId, subject, chapters });

  const [detailsOpen, setDetailsOpen] = useState(false);
  const [collapsed, setCollapsed] = useState(false);

  if (!hasSelection) {
    return null;
  }

  const aiParts: string[] = [];
  if (stats.aiBreakdown.mcq > 0) aiParts.push(`MCQ ${toBengaliNumber(stats.aiBreakdown.mcq)}`);
  if (stats.aiBreakdown.cq > 0) aiParts.push(`সৃজনশীল ${toBengaliNumber(stats.aiBreakdown.cq)}`);
  if (stats.aiBreakdown.short > 0) aiParts.push(`সংক্ষিপ্ত ${toBengaliNumber(stats.aiBreakdown.short)}`);
  if (stats.aiBreakdown.lectureSheet > 0) aiParts.push(`শিট ${toBengaliNumber(stats.aiBreakdown.lectureSheet)}`);

  const bankParts: string[] = [];
  if (stats.questionBank.mcq > 0) bankParts.push(`MCQ ${toBengaliNumber(stats.questionBank.mcq)}`);
  if (stats.questionBank.cq > 0) bankParts.push(`CQ ${toBengaliNumber(stats.questionBank.cq)}`);
  if (stats.questionBank.short > 0) bankParts.push(`সংক্ষিপ্ত ${toBengaliNumber(stats.questionBank.short)}`);

  const handleOpenDetails = () => {
    setDetailsOpen(true);
    loadDetails();
  };

  return (
    <>
      <div
        className={`rounded-xl border border-indigo-200 bg-gradient-to-br from-indigo-50/80 via-white to-slate-50 ${
          compact ? 'p-2 space-y-1.5' : 'p-2.5 space-y-2'
        } ${className}`}
      >
        <div className="flex items-center justify-between gap-1">
          <span className="text-[11px] font-black text-indigo-900 flex items-center gap-1 truncate">
            <Sparkles className="w-3.5 h-3.5 text-indigo-600 shrink-0" />
            <span className="truncate">
              অধ্যায় সারসংক্ষেপ ({toBengaliNumber(chapterList.length)}টি)
            </span>
          </span>
          <div className="flex items-center gap-1 shrink-0">
            <button
              type="button"
              onClick={refresh}
              disabled={loading}
              className="p-1 rounded hover:bg-indigo-100 text-indigo-600 transition-colors"
              title="হিসাব রিফ্রেশ করুন"
            >
              <RefreshCw className={`w-3 h-3 ${loading ? 'animate-spin' : ''}`} />
            </button>
            <button
              type="button"
              onClick={handleOpenDetails}
              className="text-[10px] font-bold px-1.5 py-0.5 rounded bg-indigo-100 text-indigo-700 hover:bg-indigo-200 transition-colors flex items-center gap-0.5"
              title="এই অধ্যায়ের বিস্তারিত তালিকা দেখুন"
            >
              <ListChecks className="w-3 h-3" /> বিস্তারিত
            </button>
            <button
              type="button"
              onClick={() => setCollapsed(v => !v)}
              className="text-[10px] font-black text-indigo-700 hover:bg-indigo-100 px-1.5 py-0.5 rounded transition-colors"
              title={collapsed ? 'সারসংক্ষেপ দেখান' : 'সারসংক্ষেপ লুকান'}
            >
              {collapsed ? 'দেখান ▼' : 'লুকান ▲'}
            </button>
          </div>
        </div>

        {!collapsed && (
        <div className="grid grid-cols-2 gap-1.5 text-[10px]">
          <div className="rounded-lg bg-white border border-purple-100 px-2 py-1.5 col-span-2">
            <div className="flex items-center justify-between font-black text-purple-800">
              <span className="flex items-center gap-1">
                <Sparkles className="w-3 h-3 text-purple-600" /> AI দিয়ে তৈরি
              </span>
              <span>{toBengaliNumber(stats.aiGeneratedTotal)}টি</span>
            </div>
            {aiParts.length > 0 && (
              <div className="text-[9.5px] font-bold text-slate-600 mt-0.5 truncate">
                {aiParts.join(' • ')}
              </div>
            )}
          </div>

          <div className="rounded-lg bg-white border border-emerald-100 px-2 py-1.5">
            <div className="flex items-center justify-between font-black text-emerald-800">
              <span className="flex items-center gap-1">
                <Save className="w-3 h-3 text-emerald-600" /> সেভ প্রশ্ন
              </span>
              <span>{toBengaliNumber(stats.savedQuestionsCount)}টি</span>
            </div>
          </div>

          <div className="rounded-lg bg-white border border-rose-100 px-2 py-1.5">
            <div className="flex items-center justify-between font-black text-rose-800">
              <span className="flex items-center gap-1">
                <FileText className="w-3 h-3 text-rose-600" /> PDF সেভ
              </span>
              <span>{toBengaliNumber(stats.savedPdfCount)}টি</span>
            </div>
          </div>

          <div className="rounded-lg bg-white border border-amber-100 px-2 py-1.5">
            <div className="flex items-center justify-between font-black text-amber-800">
              <span className="flex items-center gap-1">
                <BookOpen className="w-3 h-3 text-amber-600" /> শিট তৈরি
              </span>
              <span>{toBengaliNumber(stats.lectureSheetCount)} বার</span>
            </div>
          </div>

          <div className="rounded-lg bg-white border border-blue-100 px-2 py-1.5">
            <div className="flex items-center justify-between font-black text-blue-800">
              <span className="flex items-center gap-1">
                <Database className="w-3 h-3 text-blue-600" /> প্রশ্ন ব্যাংক
              </span>
              <span>{toBengaliNumber(stats.questionBank.total)}টি</span>
            </div>
            {bankParts.length > 0 && (
              <div className="text-[9px] font-bold text-slate-500 mt-0.5 truncate">
                {bankParts.join(' • ')}
              </div>
            )}
          </div>
        </div>
        )}
      </div>

      <Dialog open={detailsOpen} onOpenChange={setDetailsOpen}>
        <DialogContent className="max-w-lg max-h-[80vh] flex flex-col font-kalpurush">
          <DialogHeader>
            <DialogTitle className="text-sm font-black text-indigo-900 flex items-center gap-2">
              <ListChecks className="w-4 h-4 text-indigo-600" />
              অধ্যায় হিস্ট্রি: {chapterList.join(', ')}
            </DialogTitle>
          </DialogHeader>

          <div className="flex-1 overflow-y-auto space-y-2 pr-1 text-xs">
            {detailsLoading ? (
              <div className="py-10 flex items-center justify-center gap-2 text-slate-500 font-bold">
                <Loader2 className="w-4 h-4 animate-spin text-indigo-600" /> তথ্য লোড হচ্ছে...
              </div>
            ) : details.length === 0 ? (
              <div className="py-10 text-center text-slate-500 font-bold">
                এই অধ্যায়ে এখনো কোনো সেভ করা বা AI হিস্ট্রি পাওয়া যায়নি।
              </div>
            ) : (
              details.map((item) => {
                const badge =
                  item.source === 'ai-log'
                    ? { label: 'AI তৈরি', cls: 'bg-purple-100 text-purple-800' }
                    : item.source === 'pdf'
                    ? { label: 'PDF', cls: 'bg-rose-100 text-rose-800' }
                    : item.source === 'lecture-sheet'
                    ? { label: 'লেকচার শিট', cls: 'bg-amber-100 text-amber-800' }
                    : { label: 'প্রশ্নপত্র', cls: 'bg-emerald-100 text-emerald-800' };

                const dateLabel = item.createdAtMs
                  ? new Date(item.createdAtMs).toLocaleDateString('bn-BD', {
                      day: 'numeric',
                      month: 'short',
                      year: 'numeric',
                    })
                  : '';

                return (
                  <div
                    key={item.id}
                    className="p-2.5 rounded-lg border border-slate-200 bg-slate-50/70 flex items-start justify-between gap-2"
                  >
                    <div className="min-w-0">
                      <div className="font-bold text-slate-900 truncate">{item.title}</div>
                      {item.subtitle && (
                        <div className="text-[11px] text-slate-600 truncate mt-0.5">{item.subtitle}</div>
                      )}
                    </div>
                    <div className="flex flex-col items-end gap-1 shrink-0">
                      <span className={`text-[10px] font-black px-1.5 py-0.5 rounded ${badge.cls}`}>
                        {badge.label}
                      </span>
                      {dateLabel && <span className="text-[10px] text-slate-400">{dateLabel}</span>}
                    </div>
                  </div>
                );
              })
            )}
          </div>

          <div className="flex justify-end pt-2 border-t">
            <Button variant="outline" size="sm" onClick={() => setDetailsOpen(false)} className="font-bold text-xs">
              বন্ধ করুন
            </Button>
          </div>
        </DialogContent>
      </Dialog>
    </>
  );
}