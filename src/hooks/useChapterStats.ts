'use client';

import { useCallback, useEffect, useMemo, useState } from 'react';
import { Firestore } from 'firebase/firestore';
import {
  AiBreakdown,
  ChapterDetailedItem,
  fetchDirectChapterStats,
  invalidateChapterCollectionsCache,
  invalidateQuestionBankStatsCache,
  QuestionBankChapterCounts,
  splitChapterList,
} from '@/lib/chapter-stats';

export interface CombinedChapterStats {
  aiGeneratedTotal: number;
  aiBreakdown: AiBreakdown;
  savedQuestionsCount: number;
  savedPdfCount: number;
  lectureSheetCount: number;
  questionBank: QuestionBankChapterCounts;
}

const EMPTY_STATS: CombinedChapterStats = {
  aiGeneratedTotal: 0,
  aiBreakdown: { mcq: 0, cq: 0, short: 0, lectureSheet: 0 },
  savedQuestionsCount: 0,
  savedPdfCount: 0,
  lectureSheetCount: 0,
  questionBank: { total: 0, mcq: 0, cq: 0, short: 0, other: 0 },
};

export function emitChapterStatsUpdated(): void {
  if (typeof window !== 'undefined') {
    window.dispatchEvent(new CustomEvent('chapter-stats-updated'));
  }
}

export function useChapterStats(params: {
  db: Firestore | null | undefined;
  userId?: string | null;
  classId?: string | null;
  subject?: string | null;
  chapters?: string[] | string | null;
}) {
  const { db, classId, subject, chapters } = params;

  const chapterList = useMemo(() => {
    if (Array.isArray(chapters)) {
      return chapters.map((c) => c.trim()).filter(Boolean);
    }
    return splitChapterList(chapters, classId, subject);
  }, [chapters, classId, subject]);

  const chapterKeySignature = useMemo(
    () => `${classId || ''}::${subject || ''}::${chapterList.join('|')}`,
    [classId, subject, chapterList]
  );

  const [stats, setStats] = useState<CombinedChapterStats>(EMPTY_STATS);
  const [loading, setLoading] = useState(false);
  const [details, setDetails] = useState<ChapterDetailedItem[]>([]);
  const [detailsLoading, setDetailsLoading] = useState(false);

  const loadStats = useCallback(async (forceBust = false) => {
    if (!classId || !subject || chapterList.length === 0) {
      setStats(EMPTY_STATS);
      setDetails([]);
      return;
    }

    if (forceBust) {
      invalidateChapterCollectionsCache();
      invalidateQuestionBankStatsCache();
    }

    setLoading(true);
    try {
      const res = await fetchDirectChapterStats({
        db,
        classId,
        subject,
        chapters: chapterList,
      });

      setStats({
        aiGeneratedTotal: res.aiGeneratedTotal,
        aiBreakdown: res.aiBreakdown,
        savedQuestionsCount: res.savedQuestionsCount,
        savedPdfCount: res.savedPdfCount,
        lectureSheetCount: res.lectureSheetCount,
        questionBank: res.questionBank,
      });
      setDetails(res.details);
    } catch (err) {
      console.warn('useChapterStats loadStats failed:', err);
    } finally {
      setLoading(false);
    }
  }, [db, classId, subject, chapterKeySignature]);

  useEffect(() => {
    loadStats(false);
  }, [loadStats]);

  useEffect(() => {
    if (typeof window === 'undefined') return;
    const handler = () => {
      loadStats(true);
    };
    window.addEventListener('chapter-stats-updated', handler);
    return () => window.removeEventListener('chapter-stats-updated', handler);
  }, [loadStats]);

  const refresh = useCallback(() => {
    return loadStats(true);
  }, [loadStats]);

  const loadDetails = useCallback(async () => {
    setDetailsLoading(true);
    try {
      await loadStats(false);
    } finally {
      setDetailsLoading(false);
    }
  }, [loadStats]);

  return {
    stats,
    loading,
    hasSelection: Boolean(classId && subject && chapterList.length > 0),
    chapterList,
    refresh,
    details,
    detailsLoading,
    loadDetails,
  };
}