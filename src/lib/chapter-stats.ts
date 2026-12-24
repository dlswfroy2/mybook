import {
  addDoc,
  collection,
  Firestore,
  getDocs,
  serverTimestamp,
} from 'firebase/firestore';
import { normalizeBankKeyPart, normalizeCurriculumClassId } from '@/lib/question-bank-serials';
import { getChaptersForSubject } from '@/lib/constants';

export type AiGenerationMode = 'question' | 'lecture-sheet' | 'answer-sheet';

export interface AiBreakdown {
  mcq: number;
  cq: number;
  short: number;
  lectureSheet: number;
}

export interface QuestionBankChapterCounts {
  total: number;
  mcq: number;
  cq: number;
  short: number;
  other: number;
}

export interface ChapterDetailedItem {
  id: string;
  source: 'ai-log' | 'question' | 'pdf' | 'lecture-sheet';
  title: string;
  subtitle?: string;
  createdAtMs: number;
}

export interface DirectChapterStatsResult {
  aiGeneratedTotal: number;
  aiBreakdown: AiBreakdown;
  savedQuestionsCount: number;
  savedPdfCount: number;
  lectureSheetCount: number;
  questionBank: QuestionBankChapterCounts;
  details: ChapterDetailedItem[];
}

const LOCAL_AI_LOGS_KEY = 'tgt_ai_generation_logs_v1';

const ORDINAL_MAP: Record<string, string> = {
  'প্রথম': '১ম',
  'দ্বিতীয়': '২য়',
  'দ্বিতীয়': '২য়',
  'তৃতীয়': '৩য়',
  'তৃতীয়': '৩য়',
  'চতুর্থ': '৪র্থ',
  'পঞ্চম': '৫ম',
  'ষষ্ঠ': '৬ষ্ঠ',
  'সপ্তম': '৭ম',
  'অষ্টম': '৮ম',
  'নবম': '৯ম',
  'দশম': '১০ম',
  'একাদশ': '১১শ',
  'দ্বাদশ': '১২শ',
};

export function normalizeChapterText(chapter?: string | null): string {
  if (!chapter) return '';
  let s = chapter
    .trim()
    .toLowerCase()
    .replace(/[\u200B-\u200D\uFEFF]/g, '')
    .replace(/[：]/g, ':')
    .replace(/\s+/g, ' ');

  for (const [word, short] of Object.entries(ORDINAL_MAP)) {
    s = s.replace(new RegExp(word, 'g'), short);
  }
  return s;
}

export function extractChapterCore(chapter?: string | null): string {
  const norm = normalizeChapterText(chapter);
  if (!norm) return '';
  const colonIdx = norm.indexOf(':');
  if (colonIdx !== -1 && colonIdx < norm.length - 1) {
    return norm.slice(colonIdx + 1).trim();
  }
  return norm.replace(/^(?:[০-৯0-9]+(?:ম|য়|য|র্থ|ষ্ঠ|শ|st|nd|rd|th)?\s*(?:অধ্যায়|অধ্যায়|chapter)\s*[-–:]?\s*)/i, '').trim();
}

export function isChapterMatch(a?: string | null, b?: string | null): boolean {
  const na = normalizeChapterText(a);
  const nb = normalizeChapterText(b);
  if (!na || !nb) return false;
  if (na === nb) return true;

  const ca = extractChapterCore(na);
  const cb = extractChapterCore(nb);
  if (ca && cb) {
    if (ca === cb) return true;
    if (ca.length >= 4 && cb.length >= 4 && (ca.includes(cb) || cb.includes(ca))) {
      return true;
    }
  }
  return false;
}

function splitOutsideParens(text: string): string[] {
  const parts: string[] = [];
  let current = '';
  let depth = 0;
  for (let i = 0; i < text.length; i++) {
    const ch = text[i];
    if (ch === '(') depth += 1;
    else if (ch === ')' && depth > 0) depth -= 1;

    if (depth === 0 && (ch === ',' || ch === '|' || ch === '\n')) {
      const trimmed = current.trim();
      if (trimmed) parts.push(trimmed);
      current = '';
    } else {
      current += ch;
    }
  }
  const last = current.trim();
  if (last) parts.push(last);
  return parts;
}

export function splitChapterList(
  chapterStr?: string | null,
  classId?: string | number | null,
  subject?: string | null
): string[] {
  const raw = String(chapterStr || '').trim();
  if (!raw) return [];

  const known = (classId && subject)
    ? getChaptersForSubject(String(classId), subject)
    : [];

  if (known.length === 0) {
    return Array.from(new Set(splitOutsideParens(raw)));
  }

  const found: { idx: number; ch: string }[] = [];
  let working = raw;
  const sorted = [...known].sort((a, b) => b.length - a.length);
  for (const ch of sorted) {
    const pos = working.indexOf(ch);
    if (pos !== -1) {
      found.push({ idx: raw.indexOf(ch), ch });
      working = working.slice(0, pos) + ' '.repeat(ch.length) + working.slice(pos + ch.length);
    }
  }
  found.sort((a, b) => a.idx - b.idx);
  const result = found.map((f) => f.ch);
  for (const left of splitOutsideParens(working)) {
    if (left && !result.includes(left)) result.push(left);
  }
  return Array.from(new Set(result));
}

export function normalizeChapterKey(
  classId?: string | number | null,
  subject?: string | null,
  chapter?: string | null
): string {
  const nc = normalizeCurriculumClassId(classId);
  const ns = normalizeBankKeyPart(subject || '');
  const nch = extractChapterCore(chapter || '') || normalizeChapterText(chapter || '');
  return `${nc}::${ns}::${nch}`;
}

interface LocalAiLog {
  id: string;
  userId: string;
  classId: string;
  subject: string;
  chapter: string;
  mode: AiGenerationMode;
  title: string;
  breakdown: AiBreakdown;
  totalGenerated: number;
  createdAtMs: number;
}

function readLocalAiLogs(): LocalAiLog[] {
  if (typeof window === 'undefined') return [];
  try {
    const raw = localStorage.getItem(LOCAL_AI_LOGS_KEY);
    const parsed = raw ? JSON.parse(raw) : [];
    return Array.isArray(parsed) ? parsed : [];
  } catch {
    return [];
  }
}

function writeLocalAiLogs(logs: LocalAiLog[]): void {
  if (typeof window === 'undefined') return;
  try {
    localStorage.setItem(LOCAL_AI_LOGS_KEY, JSON.stringify(logs.slice(0, 500)));
  } catch {
    // ignore quota errors
  }
}

export interface LogAiGenerationParams {
  db: Firestore | null | undefined;
  userId: string;
  classId: string;
  subject: string;
  chapters: string[];
  mode: AiGenerationMode;
  breakdown?: Partial<AiBreakdown>;
  totalGenerated?: number;
  title?: string;
}

/**
 * Logs an AI generation event locally (immediate) and to Firestore (best-effort).
 */
export async function logAiGeneration(params: LogAiGenerationParams): Promise<void> {
  const { db, userId, classId, subject, chapters, mode, breakdown, totalGenerated, title } = params;
  if (!classId || !subject) return;

  const cleanChapters = chapters.map((c) => c.trim()).filter(Boolean);
  if (cleanChapters.length === 0) return;

  const mcq = Math.max(0, Number(breakdown?.mcq || 0));
  const cq = Math.max(0, Number(breakdown?.cq || 0));
  const short = Math.max(0, Number(breakdown?.short || 0));
  const lectureSheet = Math.max(0, Number(breakdown?.lectureSheet || 0));
  const total =
    totalGenerated !== undefined
      ? Math.max(0, Number(totalGenerated))
      : mcq + cq + short + lectureSheet;

  if (total <= 0) return;

  const normClass = normalizeCurriculumClassId(classId);
  const nowMs = Date.now();
  const existingLogs = readLocalAiLogs();

  const newEntries: LocalAiLog[] = cleanChapters.map((chapter, idx) => ({
    id: `local_${nowMs}_${idx}_${Math.random().toString(36).slice(2, 7)}`,
    userId: userId || '',
    classId: normClass,
    subject: subject.trim(),
    chapter,
    mode,
    title: title || '',
    breakdown: { mcq, cq, short, lectureSheet },
    totalGenerated: total,
    createdAtMs: nowMs,
  }));

  writeLocalAiLogs([...newEntries, ...existingLogs]);

  if (db && userId) {
    await Promise.all(
      cleanChapters.map(async (chapter) => {
        try {
          await addDoc(collection(db, 'ai-generation-logs'), {
            userId,
            classId: normClass,
            subject: subject.trim(),
            chapter,
            chapterKey: normalizeChapterKey(normClass, subject, chapter),
            mode,
            title: title || '',
            breakdown: { mcq, cq, short, lectureSheet },
            totalGenerated: total,
            createdAt: serverTimestamp(),
          });
        } catch {
          // Best-effort: local log already saved
        }
      })
    );
  }
}

export type ChapterCounterField = 'savedQuestionsCount' | 'savedPdfCount' | 'lectureSheetCount';

export async function incrementChapterStat(_params: {
  db: Firestore | null | undefined;
  userId: string;
  classId: string;
  subject: string;
  chapters: string[];
  field: ChapterCounterField;
  delta?: number;
}): Promise<void> {
  // Stats are computed directly from live collections; invalidate cache so UI refreshes immediately.
  invalidateChapterCollectionsCache();
}

// ── Cached Firestore collections & Question Bank ──
interface CachedCollections {
  questions: any[];
  pdfs: any[];
  lectureSheets: any[];
  aiLogs: any[];
  fetchedAt: number;
}
let cachedCollections: CachedCollections | null = null;
let inflightCollectionsPromise: Promise<CachedCollections> | null = null;

export function invalidateChapterCollectionsCache(): void {
  cachedCollections = null;
}

async function getCollectionsCached(db: Firestore | null | undefined) {
  const now = Date.now();
  if (cachedCollections && now - cachedCollections.fetchedAt < 30_000) {
    return cachedCollections;
  }
  if (!db) {
    return { questions: [], pdfs: [], lectureSheets: [], aiLogs: [], fetchedAt: now };
  }
  if (inflightCollectionsPromise) return inflightCollectionsPromise;

  inflightCollectionsPromise = Promise.all([
    getDocs(collection(db, 'questions')).catch(() => null),
    getDocs(collection(db, 'pdf-sheets')).catch(() => null),
    getDocs(collection(db, 'lecture-sheets')).catch(() => null),
    getDocs(collection(db, 'ai-generation-logs')).catch(() => null),
  ])
    .then(([qSnap, pSnap, lSnap, aiSnap]) => {
      const result = {
        questions: qSnap ? qSnap.docs.map((d) => ({ id: d.id, ...d.data() })) : [],
        pdfs: pSnap ? pSnap.docs.map((d) => ({ id: d.id, ...d.data() })) : [],
        lectureSheets: lSnap ? lSnap.docs.map((d) => ({ id: d.id, ...d.data() })) : [],
        aiLogs: aiSnap ? aiSnap.docs.map((d) => ({ id: d.id, ...d.data() })) : [],
        fetchedAt: Date.now(),
      };
      cachedCollections = result;
      return result;
    })
    .finally(() => {
      inflightCollectionsPromise = null;
    });

  return inflightCollectionsPromise;
}

let cachedBankQuestions: any[] | null = null;
let cachedBankAt = 0;
let inflightBankPromise: Promise<any[]> | null = null;

export function invalidateQuestionBankStatsCache(): void {
  cachedBankQuestions = null;
  cachedBankAt = 0;
}

async function getBankQuestionsCached(): Promise<any[]> {
  const now = Date.now();
  if (cachedBankQuestions && now - cachedBankAt < 60_000) {
    return cachedBankQuestions;
  }
  if (inflightBankPromise) return inflightBankPromise;

  inflightBankPromise = fetch('/api/question-bank')
    .then((r) => (r.ok ? r.json() : { questions: [] }))
    .then((json) => {
      const list = Array.isArray(json?.questions) ? json.questions : [];
      cachedBankQuestions = list;
      cachedBankAt = Date.now();
      return list;
    })
    .catch(() => [])
    .finally(() => {
      inflightBankPromise = null;
    });

  return inflightBankPromise;
}

function toMillis(ts: any): number {
  if (!ts) return 0;
  if (typeof ts === 'number') return ts;
  if (typeof ts?.toMillis === 'function') return ts.toMillis();
  if (typeof ts?.seconds === 'number') return ts.seconds * 1000;
  const parsed = Date.parse(String(ts));
  return Number.isNaN(parsed) ? 0 : parsed;
}

function matchesAnyChapter(docChapterStr: string | undefined | null, targetChapters: string[], classId?: string, subject?: string): boolean {
  const docChaps = splitChapterList(docChapterStr, classId, subject);
  if (docChaps.length === 0) return false;
  return docChaps.some((dc) => targetChapters.some((tc) => isChapterMatch(dc, tc)));
}

export async function fetchDirectChapterStats(params: {
  db: Firestore | null | undefined;
  classId: string;
  subject: string;
  chapters: string[];
}): Promise<DirectChapterStatsResult> {
  const { db, classId, subject, chapters } = params;
  const empty: DirectChapterStatsResult = {
    aiGeneratedTotal: 0,
    aiBreakdown: { mcq: 0, cq: 0, short: 0, lectureSheet: 0 },
    savedQuestionsCount: 0,
    savedPdfCount: 0,
    lectureSheetCount: 0,
    questionBank: { total: 0, mcq: 0, cq: 0, short: 0, other: 0 },
    details: [],
  };

  if (!classId || !subject || chapters.length === 0) return empty;

  const normClass = normalizeCurriculumClassId(classId);
  const normSub = normalizeBankKeyPart(subject);

  const [cols, bankList] = await Promise.all([
    getCollectionsCached(db),
    getBankQuestionsCached(),
  ]);

  const details: ChapterDetailedItem[] = [];

  // 1. Saved Questions
  let savedQuestionsCount = 0;
  for (const q of cols.questions) {
    if (normalizeCurriculumClassId(q.classId) !== normClass) continue;
    if (normalizeBankKeyPart(q.subject) !== normSub) continue;
    if (!matchesAnyChapter(q.chapter || q.topic, chapters, classId, subject)) continue;
    savedQuestionsCount += 1;
    details.push({
      id: `q_${q.id}`,
      source: 'question',
      title: q.fileName || q.exam || 'সেভ করা প্রশ্নপত্র',
      subtitle: q.chapter || q.topic || '',
      createdAtMs: toMillis(q.updatedAt || q.createdAt),
    });
  }

  // 2. Saved PDFs
  let savedPdfCount = 0;
  for (const p of cols.pdfs) {
    if (normalizeCurriculumClassId(p.classId) !== normClass) continue;
    if (normalizeBankKeyPart(p.subject) !== normSub) continue;
    if (!matchesAnyChapter(p.chapterName || p.chapter || p.topic, chapters, classId, subject)) continue;
    savedPdfCount += 1;
    details.push({
      id: `pdf_${p.id}`,
      source: 'pdf',
      title: p.fileName || p.chapterName || 'সেভ করা PDF',
      subtitle: p.category === 'lecture' || p.category === 'lecture_sheet' ? 'লেকচার PDF' : 'প্রশ্ন PDF',
      createdAtMs: toMillis(p.uploadedAt || p.createdAt),
    });
  }

  // 3. Lecture Sheets
  let lectureSheetCount = 0;
  for (const l of cols.lectureSheets) {
    if (normalizeCurriculumClassId(l.classId) !== normClass) continue;
    if (normalizeBankKeyPart(l.subject) !== normSub) continue;
    if (!matchesAnyChapter(l.topic || l.chapter, chapters, classId, subject)) continue;
    lectureSheetCount += 1;
    details.push({
      id: `ls_${l.id}`,
      source: 'lecture-sheet',
      title: l.fileName || l.title || 'লেকচার শিট',
      subtitle: l.topic || l.chapter || '',
      createdAtMs: toMillis(l.updatedAt || l.createdAt),
    });
  }

  // 4. AI Generation Logs (Firestore + localStorage deduplicated)
  const localLogs = readLocalAiLogs();
  const seenAiKeys = new Set<string>();
  const combinedAiLogs = [...cols.aiLogs, ...localLogs];

  let aiGeneratedTotal = 0;
  const aiBreakdown: AiBreakdown = { mcq: 0, cq: 0, short: 0, lectureSheet: 0 };

  for (const log of combinedAiLogs) {
    if (normalizeCurriculumClassId(log.classId) !== normClass) continue;
    if (normalizeBankKeyPart(log.subject) !== normSub) continue;
    if (!matchesAnyChapter(log.chapter, chapters, classId, subject)) continue;

    const tsMs = log.createdAtMs || toMillis(log.createdAt);
    const dedupKey = `${Math.floor(tsMs / 5000)}::${log.mode}::${log.totalGenerated}::${extractChapterCore(log.chapter)}`;
    if (seenAiKeys.has(dedupKey)) continue;
    seenAiKeys.add(dedupKey);

    const b = log.breakdown || {};
    aiGeneratedTotal += Number(log.totalGenerated || 0);
    aiBreakdown.mcq += Number(b.mcq || 0);
    aiBreakdown.cq += Number(b.cq || 0);
    aiBreakdown.short += Number(b.short || 0);
    aiBreakdown.lectureSheet += Number(b.lectureSheet || 0);

    const parts: string[] = [];
    if (b.mcq) parts.push(`MCQ ${b.mcq}টি`);
    if (b.cq) parts.push(`সৃজনশীল ${b.cq}টি`);
    if (b.short) parts.push(`সংক্ষিপ্ত ${b.short}টি`);
    if (b.lectureSheet) parts.push(`শিট ${b.lectureSheet}টি`);

    details.push({
      id: `ai_${log.id}`,
      source: 'ai-log',
      title: log.title || `AI জেনারেশন (${log.totalGenerated || 0}টি)`,
      subtitle: parts.join(', ') || log.mode,
      createdAtMs: tsMs,
    });
  }

  // 5. Question Bank
  const questionBank: QuestionBankChapterCounts = { total: 0, mcq: 0, cq: 0, short: 0, other: 0 };
  for (const q of bankList) {
    if (normalizeCurriculumClassId(q?.classId) !== normClass) continue;
    if (normalizeBankKeyPart(q?.subject) !== normSub) continue;
    const qChap = q?.chapter || q?.topic || '';
    if (!matchesAnyChapter(qChap, chapters, classId, subject)) continue;

    questionBank.total += 1;
    const t = String(q?.type || '').toLowerCase();
    if (t === 'mcq') questionBank.mcq += 1;
    else if (t === 'cq' || t === 'creative' || t === 'cq_stem') questionBank.cq += 1;
    else if (t === 'short' || t === 'short_question') questionBank.short += 1;
    else questionBank.other += 1;
  }

  details.sort((a, b) => b.createdAtMs - a.createdAtMs);

  return {
    aiGeneratedTotal,
    aiBreakdown,
    savedQuestionsCount,
    savedPdfCount,
    lectureSheetCount,
    questionBank,
    details,
  };
}