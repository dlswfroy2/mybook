"use client";

import React, { useState, useEffect, Suspense, useMemo, useRef, useCallback } from 'react';
import { useSearchParams, useRouter } from 'next/navigation';
import { CLASSES, getSubjectsForClass, getChaptersForSubject } from '@/lib/constants';
import { ChapterStatsOverview } from '@/components/ChapterStatsOverview';
import { emitChapterStatsUpdated } from '@/hooks/useChapterStats';
import { incrementChapterStat, logAiGeneration, splitChapterList } from '@/lib/chapter-stats';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardHeader, CardTitle, CardDescription } from '@/components/ui/card';
import { Input } from '@/components/ui/input';
import { Textarea } from '@/components/ui/textarea';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@/components/ui/tabs';
import { 
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
  DialogFooter,
} from "@/components/ui/dialog";
import { Badge } from '@/components/ui/badge';
import { Checkbox } from '@/components/ui/checkbox';
import { 
  Printer, 
  Shuffle,
  GraduationCap,
  Plus, 
  Minus,
  Trash2, 
  BookOpen, 
  Save, 
  FileText, 
  ArrowLeft, 
  Loader2, 
  Image as ImageIcon, 
  X, 
  ScanText, 
  CheckCircle2,
  BrainCircuit,
  Search,
  Layers,
  LayoutGrid,
  Eye,
  QrCode,
  LayoutTemplate,
  Sparkles,
  ListChecks,
  Code2,
  ChevronDown,
  ChevronLeft,
  ChevronRight,
  Award,
  AlertTriangle,
  Copy
} from 'lucide-react';
import {
  getMathSubChapters,
  getParentChapterSelectionState,
  toggleParentChapterWithSubs,
  toggleSubChapterItem,
} from '@/lib/math-subchapters';
import { getEnglishSubChapters } from '@/lib/english-subchapters';

const getChapterSubItems = (classId?: string | number | null, subject?: string | null, chapter?: string | null) => {
  const mathSubs = getMathSubChapters(classId, subject, chapter);
  return mathSubs.length > 0 ? mathSubs : getEnglishSubChapters(classId, subject, chapter);
};
import { BoardQuestionSection } from '@/components/BoardQuestionSection';
import { useToast } from '@/hooks/use-toast';
import { useFirestore, useUser, useDoc } from '@/firebase';
import { collection, setDoc, doc, getDoc, serverTimestamp } from 'firebase/firestore';
import { errorEmitter } from '@/firebase/error-emitter';
import { FirestorePermissionError } from '@/firebase/errors';
import { cn } from '@/lib/utils';
import { useAuth } from '@/hooks/useAuth';
import { PermissionNotice } from '@/components/PermissionNotice';
import { generatePracticeQuestions } from '@/ai/flows/generate-practice-questions';
import { getSubjectCategory } from '@/lib/subject-utils';
import { getBoardItemsForSubject } from '@/lib/board-question-items';
import { generateAssistantQuestionsStructured, expandLectureContent, generateLectureSheet } from '@/ai/flows/generate-lecture-sheet-flow';
import { addQuestionsToBank, getBankQuestions, loadBankFromIndexedDbCacheAsync } from '@/lib/question-bank-storage';
import { performAiOcr } from '@/ai/flows/ocr-flow';
import { QuestionPrintView } from '@/components/QuestionPrintView';
import { formatQuestionToBoardStandardHtml, stripAnswers, stripQuestionAnswersComplete, parseGeneratedQuestions, convertMarkdownTablesToHtml } from '@/lib/question-formatter';
import { repairCorruptedLatex } from '@/lib/math-formatter';
import { fetchClassSubjectReferences } from '@/lib/book-reference';
import {
  clearDuplicateHighlightsFromDom,
  findAndHighlightDuplicatesInDom,
  findDuplicateQuestionsInList,
  stripDuplicateHighlightsFromHtml,
  type DuplicateGroup,
  type DuplicateItemInfo,
} from '@/lib/duplicate-question-checker';
import { format } from 'date-fns';

type Question = {
  id: string;
  type: 'creative' | 'short' | 'mcq';
  content: string;
  answer?: string;
  imageUrl?: string;
  diagramPrompt?: string;
  isFromBank?: boolean;
  section?: string;
};

function toBengaliNumber(n: number | string | undefined | null): string {
  if (n === undefined || n === null || n === '') return '';
  const bengaliDigits = ['০', '১', '২', '৩', '৪', '৫', '৬', '৭', '৮', '৯'];
  return n.toString().replace(/\d/g, (digit) => bengaliDigits[parseInt(digit)]);
}

function stripDirtyHtml(html: string): string {
  if (!html) return '';
  return html
    .replace(/<\/p\s*>\s*<\s*p\s*style\s*=[^>]*0px0px4px[^>]*>/gi, '<br/>')
    .replace(/<\/p\s*>\s*<\s*p\s*style\s*=[^>]*margin[^>]*>/gi, '<br/>');
}

function formatMath(text: string): string {
  if (!text) return '';
  text = convertMarkdownTablesToHtml(repairCorruptedLatex(text));
  const preservedHtml: string[] = [];
  let formatted = text.replace(/<svg[\s\S]*?<\/svg>|<img\b[^>]*>/gi, (m) => {
    const idx = preservedHtml.length;
    preservedHtml.push(m);
    return `\uE004HTML${idx}\uE005`;
  });
  formatted = formatted.replace(/\$|\\\(|\\\)|\\\[|\\\]|###|\*\*/g, '');
  formatted = formatted.replace(/\(\((.*?)\)\)/g, '$1').replace(/\[\[(.*?)\]\]/g, '$1').trim();
  formatted = formatted.replace(/\\text\{([^}]+)\}/g, '<span class="math-text">$1</span>');
  const fracRegex = /\\frac\{((?:[^{}]|\{[^{}]*\})*)\}\s*\{((?:[^{}]|\{[^{}]*\})*)\}/g;
  formatted = formatted.replace(fracRegex, '<span class="math-frac"><span class="math-num">$1</span><span class="math-den">$2</span></span>');
  formatted = formatted.replace(/\\sqrt\[([^\]]+)\]\{([^}]+)\}/g, '<span class="math-sqrt"><sup class="math-root">$1</sup>√<span class="math-sqrt-stem">$2</span></span>');
  formatted = formatted.replace(/\\sqrt\{([^}]+)\}/g, '<span class="math-sqrt">√<span class="math-sqrt-stem">$1</span></span>');
  formatted = formatted.replace(/\^\{([^}]+)\}/g, '<sup class="math-sup">$1</sup>');
  formatted = formatted.replace(/\^(\d+|[a-z]|[A-Z])/g, '<sup class="math-sup">$1</sup>');
  formatted = formatted.replace(/_\{([^}]+)\}/g, '<sub class="math-sub">$1</sub>');
  formatted = formatted.replace(/_(\d+|[a-z]|[A-Z])/g, '<sub class="math-sub">$1</sub>');
  const symbolMap: Record<string, string> = {
    '\\\\log': 'log', '\\\\triangle': '△', '\\\\angle': '∠', '\\\\circ': '°',
    '\\\\theta': 'θ', '\\\\pi': 'π', '\\\\pm': '±', '\\\\times': '×',
    '\\\\neq': '≠', '\\\\ne': '≠', '\\\\leq': '≤', '\\\\geq': '≥',
    '\\\\degree': '°', '\\\\cdot': '·', '\\\\infty': '∞', '\\\\approx': '≈',
    '\\\\sum': '∑', '\\\\prod': '∏', '\\\\alpha': 'α', '\\\\beta': 'β',
    '\\\\gamma': 'γ', '\\\\delta': 'δ', '\\\\sigma': 'σ', '\\\\phi': 'φ', '\\\\omega': 'ω',
    '\\\\eta': 'η', '\\\\rho': 'র', '\\\\lambda': 'λ', '\\\\mu': 'μ',
    '\\\\div': '÷', '\\\\rightarrow': '→', '\\\\to': '→', '\\\\arrow': '→',
    '\\\\in': '∈', '\\\\mathbb\\{N\\}': 'ℕ', '\\\\mathbb\\{R\\}': 'ℝ', '\\\\mathbb\\{Z\\}': 'ℤ',
    '\\\\mathbb\\{Q\\}': 'ℚ', '\\\\subset': '⊂', '\\\\subseteq': '⊆', '\\\\cup': '∪',
    '\\\\cap': '∩', '\\\\emptyset': '∅', '\\\\forall': '∀', '\\\\exists': '∃', 
    '\\\\Rightarrow': '⇒', '\\\\leftarrow': '←', '\\\\Leftarrow': '⇐', 
    '\\\\leftrightarrow': '↔', '\\\\Leftrightarrow': '⇔',
    '\\\\left': '', '\\\\right': '', '\\\\%': '%', '\\\\setminus': '\\', '\\\\backslash': '\\',
    '\\\\propto': '∝', '\\\\parallel': '∥', '\\\\perp': '⊥'
  };
  Object.entries(symbolMap).forEach(([key, val]) => { formatted = formatted.replace(new RegExp(key, 'g'), val); });
  formatted = formatted.replace(/\\dot\{([^}]+)\}/g, '<span class="math-dot">$1</span>');
  formatted = formatted.replace(/\\/g, '');
  formatted = formatted.replace(/\uE004HTML(\d+)\uE005/g, (_, idx) => preservedHtml[Number(idx)] ?? '');
  return formatted;
}

function CreateQuestionContent() {
  const db = useFirestore();
  const { user, loading: userLoading } = useUser();
  const { hasPermission } = useAuth();
  const canCreateQuestions = hasPermission('create:questions');
  const canUseAiQuestionGen = hasPermission('manage:ai-question-gen');
  const canViewCreateQuestions = canCreateQuestions || canUseAiQuestionGen || hasPermission('view:create-questions');
  const searchParams = useSearchParams();
  const router = useRouter();
  const editId = searchParams.get('id');
  const source = searchParams.get('source');
  const isPrintMode = searchParams.get('print') === 'true';
  const { toast } = useToast();
  
  const [loading, setLoading] = useState(!!editId || source === 'merge');
  const [saving, setSaving] = useState(false);
  const [activeMainTab, setActiveMainTab] = useState<'editor' | 'cards' | 'raw_code' | 'board'>('editor');
  
  const softwareDocRef = useMemo(() => db ? doc(db, 'config', 'software') : null, [db]);
  const { data: softwareConfig } = useDoc(softwareDocRef);
  const appName = softwareConfig?.appName || 'টপ গ্রেড টিউটোরিয়ালস';
  
  const [meta, setMeta] = useState({
    institution: 'টপ গ্রেড টিউটোরিয়ালস', 
    exam: 'সাপ্তাহিক পরীক্ষা', 
    examType: 'creative',
    chapter: '', 
    classId: '', 
    subject: '', 
    time: '২ ঘণ্টা ৩০ মিনিট', 
    totalMarks: '১০০',
    showTimeMarksInPrint: true,
    creativeInstruction: 'যেকোনো ৭টি প্রশ্নের উত্তর দাও', 
    shortInstruction: 'সকল প্রশ্নের উত্তর দাও',
    mcqInstruction: 'সঠিক উত্তরের বিপরীতের বৃত্তটি বল পয়েন্ট কলম দ্বারা ভরাট কর। সকল প্রশ্নের উত্তর দিতে হবে।', 
    marksA: 1, marksB: 2, marksC: 3, marksD: 4, shortMarks: 2, mcqMarks: 1,
    currentSection: '',
    content: ''
  });
  
  const [questions, setQuestions] = useState<Question[]>([]);
  const [questionsB, setQuestionsB] = useState<Question[]>([]);
  const [activeSet, setActiveSet] = useState<'A' | 'B'>('A');
  const [selectedChapters, setSelectedChapters] = useState<string[]>([]);
  const [aiAssistantChapters, setAiAssistantChapters] = useState<string[]>([]);
  const [expandedChapterKeys, setExpandedChapterKeys] = useState<Record<string, boolean>>({});
  const toggleChapterExpanded = useCallback((key: string) => {
    setExpandedChapterKeys(prev => ({ ...prev, [key]: !prev[key] }));
  }, []);

  // Document Content for Live Visual Editor & Print
  const [documentContent, setDocumentContent] = useState<string>('');
  const loadedDocIdRef = useRef<string | null>(null);
  const latestBoardQuestionsRef = useRef<{ questions: Question[]; rawText?: string } | null>(null);
  const hasAppliedInitialUrlParamsRef = useRef(false);
  const contentEditableRef = useRef<HTMLDivElement>(null);
  const paperContainerRef = useRef<HTMLDivElement>(null);

  // Sync questions to document content when questions change
  const syncQuestionsToContent = useCallback((qList: Question[], qbList: Question[] = [], overrideSubject?: string) => {
    const effectiveSub = overrideSubject ?? meta.subject ?? '';
    const isEng = effectiveSub.toLowerCase().includes('english') || effectiveSub.toLowerCase().includes('ইংরেজি');
    const groupOrder: Array<'creative' | 'short' | 'mcq'> = ['creative', 'short', 'mcq'];
    const orderByType = (list: Question[]) =>
      groupOrder.flatMap(t => list.filter(q => (q.type || 'creative') === t));

    const parts: string[] = [];
    if (qList.length > 0) {
      // ✅ আলাদা ক্রমিক: একই পেপারে CQ/Short/MCQ থাকলে প্রতিটি বিভাগ আলাদাভাবে ১ থেকে শুরু হবে
      const ordered = orderByType(qList);
      const typeCounters: Record<string, number> = {};
      ordered.forEach((q) => {
        const t = q.type || 'creative';
        if (typeCounters[t] === undefined) typeCounters[t] = 0;
        const idx = typeCounters[t];
        typeCounters[t]++;
        parts.push(formatQuestionToBoardStandardHtml(q.content || '', idx, Boolean(isEng), q.type, q.imageUrl, q.answer));
      });
    }
    if (qbList.length > 0) {
      parts.push(`<div class="set-b-header" style="page-break-before: always; margin-top: 24px; border-top: 2px dashed #000; padding-top: 12px; text-align: center; font-weight: bold; font-size: 13pt;">--- সেট: খ (B) ---</div>`);
      const orderedB = orderByType(qbList);
      const typeCountersB: Record<string, number> = {};
      orderedB.forEach((q) => {
        const t = q.type || 'creative';
        if (typeCountersB[t] === undefined) typeCountersB[t] = 0;
        const idx = typeCountersB[t];
        typeCountersB[t]++;
        parts.push(formatQuestionToBoardStandardHtml(q.content || '', idx, Boolean(isEng), q.type, q.imageUrl, q.answer));
      });
    }
    const res = parts.join('\n');
    setDocumentContent(res);
    setMeta(prev => ({ ...prev, content: res }));
    return res;
  }, [meta.subject]);

  const insertSnippet = useCallback((snippetHtml: string) => {
    setDocumentContent(prev => {
      const updated = prev ? `${prev}\n\n${snippetHtml}` : snippetHtml;
      setMeta(m => ({ ...m, content: updated }));
      return updated;
    });
  }, []);

  // 1. AI Full Paper Generator Dialog State
  const [aiModalOpen, setAiModalOpen] = useState(false);
  const [aiGenerating, setAiGenerating] = useState(false);
  const [aiType, setAiType] = useState<'creative' | 'short' | 'mcq' | 'mixed'>('creative');
  const [aiCount, setAiCount] = useState<number>(3);
  const [aiTopic, setAiTopic] = useState('');
  const [aiDifficulty, setAiDifficulty] = useState<'easy' | 'medium' | 'hard' | 'mixed'>('medium');
  const [aiIncludeDiagrams, setAiIncludeDiagrams] = useState<boolean>(false);
  const [aiDiagramPromptOnly, setAiDiagramPromptOnly] = useState<boolean>(false);
  const [aiIncludeAnswers, setAiIncludeAnswers] = useState<boolean>(false);
  const [aiDiagramTypes, setAiDiagramTypes] = useState<Array<'creative' | 'short' | 'mcq'>>(['creative']);
  const [aiDiagramCounts, setAiDiagramCounts] = useState<{ creative: number; mcq: number; short: number }>({
    creative: 3,
    mcq: 2,
    short: 2,
  });
  const [aiBoardSelection, setAiBoardSelection] = useState<Record<string, number>>({});

  // 2. AI Assistant (Multi-Question & Difficulty Dialog) State
  const [aiAssistantOpen, setAiAssistantOpen] = useState(false);
  const [aiAssistantPrompt, setAiAssistantPrompt] = useState('');
  const [aiAssistantClassId, setAiAssistantClassId] = useState<string>('9');
  const [aiAssistantSubject, setAiAssistantSubject] = useState<string>('পদার্থ');
  const [aiAssistantChapter, setAiAssistantChapter] = useState<string>('');
  const [aiAssistantDifficulty, setAiAssistantDifficulty] = useState<'easy' | 'medium' | 'hard' | 'mixed'>('mixed');
  const [aiAssistantDifficultyLevels, setAiAssistantDifficultyLevels] = useState<Array<'easy' | 'medium' | 'hard'>>([]);
  const [aiAssistantShortStyle, setAiAssistantShortStyle] = useState<'both' | 'definition' | 'explanatory'>('both');
  const [aiAssistantIncludeDiagrams, setAiAssistantIncludeDiagrams] = useState<boolean>(false);
  const [aiAssistantDiagramPromptOnly, setAiAssistantDiagramPromptOnly] = useState<boolean>(false);
  const [aiAssistantIncludeAnswers, setAiAssistantIncludeAnswers] = useState<boolean>(false);
  const [aiAssistantCqSubParts, setAiAssistantCqSubParts] = useState<'all' | 'g_only' | 'gh_only' | 'g_gh'>('all');
  const [aiAssistantImportantOnly, setAiAssistantImportantOnly] = useState<boolean>(true);
  const [aiAssistantIncludeTopicHeaders, setAiAssistantIncludeTopicHeaders] = useState<boolean>(true);
  const [aiAssistantTopicHeaderTypes, setAiAssistantTopicHeaderTypes] = useState<{ creative: boolean; short: boolean; mcq: boolean }>({
    creative: true,
    short: true,
    mcq: true,
  });
  const [aiAssistantDiagramTypes, setAiAssistantDiagramTypes] = useState<Array<'creative' | 'short' | 'mcq'>>(['creative']);
  const [aiAssistantDiagramCounts, setAiAssistantDiagramCounts] = useState<{ creative: number; mcq: number; short: number }>({
    creative: 3,
    mcq: 2,
    short: 2,
  });
  const [aiAssistantBoardSelection, setAiAssistantBoardSelection] = useState<Record<string, number>>({});
  const [eng1SeenEnabled, setEng1SeenEnabled] = useState<boolean>(false);
  const [eng1UnseenEnabled, setEng1UnseenEnabled] = useState<boolean>(false);
  const [eng1SelectedUnseens, setEng1SelectedUnseens] = useState<string[]>([]);
  const [eng1SelectedTopics, setEng1SelectedTopics] = useState<Record<string, string[]>>({});
  const [isAiExpanding, setIsAiExpanding] = useState(false);
  const [clearConfirmOpen, setClearConfirmOpen] = useState(false);
  const [isClearingWithSave, setIsClearingWithSave] = useState(false);
  const [mobileInfoCollapsed, setMobileInfoCollapsed] = useState(false);
  const [hasCheckedDuplicates, setHasCheckedDuplicates] = useState(false);
  const [duplicateCount, setDuplicateCount] = useState(0);
  const [duplicateCardIds, setDuplicateCardIds] = useState<Set<string>>(() => new Set());
  const [duplicateCardGroups, setDuplicateCardGroups] = useState<Map<string, number>>(() => new Map());
  const [duplicateCardPeerLabels, setDuplicateCardPeerLabels] = useState<Map<string, string[]>>(() => new Map());
  const [duplicateGroups, setDuplicateGroups] = useState<DuplicateGroup[]>([]);
  const [orderedDuplicateItems, setOrderedDuplicateItems] = useState<DuplicateItemInfo[]>([]);
  const [activeDuplicateJumpIndex, setActiveDuplicateJumpIndex] = useState(0);
  const [showDuplicatePanel, setShowDuplicatePanel] = useState(false);
  const [pulsingCardId, setPulsingCardId] = useState<string | null>(null);
  const pendingDuplicateCheckRef = useRef(false);
  const pulseTimeoutRef = useRef<number | null>(null);
  const [aiQuestionTypes, setAiQuestionTypes] = useState({
    creative: true,
    creativeCount: 3,
    descriptive: false,
    descriptiveCount: 1,
    short: false,
    shortCount: 5,
    mcq: false,
    mcqCount: 10,
    knowledge: false,
    knowledgeCount: 5,
    fillInBlanks: false,
    fillInBlanksCount: 5,
  });

  const rawAssistantBoardSpecs = useMemo(() => getBoardItemsForSubject(aiAssistantSubject || ''), [aiAssistantSubject]);
  const assistantBoardSpecs = useMemo(() => {
    if (!rawAssistantBoardSpecs) return null;
    if (getSubjectCategory(aiAssistantSubject || '') !== 'english_2nd') return rawAssistantBoardSpecs;
    const activeChs = aiAssistantChapters.length > 0
      ? aiAssistantChapters
      : splitChapterList(aiAssistantChapter, aiAssistantClassId, aiAssistantSubject);
    if (!activeChs || activeChs.length === 0) return rawAssistantBoardSpecs;

    const matchChapterToSpecIds = (chName: string): string[] => {
      const c = chName.toLowerCase();
      const ids: string[] = [];
      if (c.includes('suffix') || c.includes('prefix')) ids.push('e2_q8_suffix_prefix');
      if (c.includes('article')) ids.push('e2_articles');
      if (c.includes('preposition')) ids.push('e2_prepositions');
      if (c.includes('parts of speech')) ids.push('e2_parts_of_speech');
      if (c.includes('tense')) ids.push('e2_tense');
      if (c.includes('voice')) ids.push('e2_voice');
      if (c.includes('changing sentence') || c.includes('transformation')) ids.push('e2_q6_transform');
      if (c.includes('right form')) ids.push('e2_q4_verbs');
      if (c.includes('narrative') || c.includes('narration')) ids.push('e2_q5_narration');
      if (c.includes('punctuation') || c.includes('capitalization')) ids.push('e2_q11_punctuation');
      if (c.includes('completing sentence')) ids.push('e2_q7_completing');
      if (c.includes('tag question')) ids.push('e2_q9_tags');
      if (c.includes('connector') || c.includes('linker')) ids.push('e2_q10_connectors');
      if (c.includes('cv')) ids.push('e2_q12_cv_app');
      if (c.includes('formal letter') || c.includes('application')) ids.push('e2_formal_app');
      if (c.includes('email') || c.includes('letter/email')) ids.push('e2_email');
      if (c.includes('dialogue')) ids.push('e2_dialogue');
      if (c.includes('paragraph')) ids.push('e2_q13_para');
      if (c.includes('descriptive composition') || c.endsWith('composition')) ids.push('e2_q14_comp');
      return ids;
    };

    const allowedIds = new Set<string>();
    activeChs.forEach(ch => matchChapterToSpecIds(ch).forEach(id => allowedIds.add(id)));
    if (allowedIds.size === 0) return rawAssistantBoardSpecs;
    return rawAssistantBoardSpecs.filter(spec => allowedIds.has(spec.id));
  }, [rawAssistantBoardSpecs, aiAssistantSubject, aiAssistantClassId, aiAssistantChapters, aiAssistantChapter]);

  useEffect(() => {
    if (!assistantBoardSpecs) return;
    const validIds = new Set(assistantBoardSpecs.map(s => s.id));
    setAiAssistantBoardSelection(prev => {
      const keys = Object.keys(prev);
      if (keys.every(k => validIds.has(k))) return prev;
      const next: Record<string, number> = {};
      keys.forEach(k => {
        if (validIds.has(k)) next[k] = prev[k];
      });
      return next;
    });
  }, [assistantBoardSpecs]);
  const mainModalBoardSpecs = useMemo(() => getBoardItemsForSubject(meta.subject || ''), [meta.subject]);
  const isAssistantLanguageSubject = ['bangla_1st', 'bangla_2nd', 'english_1st', 'english_2nd'].includes(
    getSubjectCategory(aiAssistantSubject || '')
  );
  const isPaperLanguageSubject = ['bangla_1st', 'bangla_2nd', 'english_1st', 'english_2nd'].includes(
    getSubjectCategory(meta.subject || '')
  );

  useEffect(() => {
    setAiAssistantBoardSelection({});
    setEng1SeenEnabled(false);
    setEng1UnseenEnabled(false);
    setEng1SelectedUnseens([]);
    setEng1SelectedTopics({});
    if (getSubjectCategory(aiAssistantSubject || '') !== 'bangla_1st') {
      setAiQuestionTypes(prev => (prev.descriptive ? { ...prev, descriptive: false } : prev));
    }
  }, [aiAssistantSubject]);

  useEffect(() => {
    setAiBoardSelection({});
  }, [meta.subject]);

  const totalAiBaseQuestionsCount = useMemo(() => {
    if (assistantBoardSpecs) {
      return assistantBoardSpecs.reduce((sum, spec) => {
        const cnt = aiAssistantBoardSelection[spec.id];
        return cnt ? sum + cnt : sum;
      }, 0);
    }
    let count = 0;
    if (aiQuestionTypes.creative) count += aiQuestionTypes.creativeCount;
    if (aiQuestionTypes.descriptive && getSubjectCategory(aiAssistantSubject || '') === 'bangla_1st') count += aiQuestionTypes.descriptiveCount;
    if (aiQuestionTypes.short) count += aiQuestionTypes.shortCount;
    if (aiQuestionTypes.mcq) count += aiQuestionTypes.mcqCount;
    if (aiQuestionTypes.knowledge) count += aiQuestionTypes.knowledgeCount;
    if (aiQuestionTypes.fillInBlanks) count += aiQuestionTypes.fillInBlanksCount;
    return count;
  }, [aiQuestionTypes, aiAssistantSubject, assistantBoardSpecs, aiAssistantBoardSelection]);

  const totalAiDiagramQuestionsCount = useMemo(() => {
    if (!aiAssistantIncludeDiagrams || isAssistantLanguageSubject || assistantBoardSpecs) return 0;
    let total = 0;
    if (aiAssistantDiagramTypes.includes('creative')) total += Math.max(1, Number(aiAssistantDiagramCounts.creative) || 1);
    if (aiAssistantDiagramTypes.includes('mcq')) total += Math.max(1, Number(aiAssistantDiagramCounts.mcq) || 1);
    if (aiAssistantDiagramTypes.includes('short')) total += Math.max(1, Number(aiAssistantDiagramCounts.short) || 1);
    return total;
  }, [aiAssistantIncludeDiagrams, isAssistantLanguageSubject, assistantBoardSpecs, aiAssistantDiagramTypes, aiAssistantDiagramCounts]);

  const totalAiQuestionsCount = totalAiBaseQuestionsCount + totalAiDiagramQuestionsCount;

  const totalPaperDiagramQuestionsCount = useMemo(() => {
    if (!aiIncludeDiagrams || isPaperLanguageSubject) return 0;
    let total = 0;
    if (aiDiagramTypes.includes('creative')) total += Math.max(1, Number(aiDiagramCounts.creative) || 1);
    if (aiDiagramTypes.includes('mcq')) total += Math.max(1, Number(aiDiagramCounts.mcq) || 1);
    if (aiDiagramTypes.includes('short')) total += Math.max(1, Number(aiDiagramCounts.short) || 1);
    return total;
  }, [aiIncludeDiagrams, isPaperLanguageSubject, aiDiagramTypes, aiDiagramCounts]);

  const handleOpenAiAssistant = useCallback(() => {
    const targetClassId = meta.classId || '9';
    const availableSubjects = getSubjectsForClass(targetClassId);
    const rawSubject = (meta.subject || '').trim();
    let resolvedSubject = rawSubject;
    if (!availableSubjects.includes(resolvedSubject)) {
      if (resolvedSubject === 'পদার্থবিজ্ঞান' && availableSubjects.includes('পদার্থ')) {
        resolvedSubject = 'পদার্থ';
      } else if (resolvedSubject === 'জীববিজ্ঞান' && availableSubjects.includes('জীব বিজ্ঞান')) {
        resolvedSubject = 'জীব বিজ্ঞান';
      } else {
        resolvedSubject = availableSubjects.includes('পদার্থ')
          ? 'পদার্থ'
          : (availableSubjects[0] || '');
      }
    }
    const syncedAssistantChapters = selectedChapters.length > 0
      ? [...selectedChapters]
      : splitChapterList(meta.chapter || '', targetClassId, resolvedSubject);
    setAiAssistantClassId(targetClassId);
    setAiAssistantSubject(resolvedSubject);
    setAiAssistantChapters(syncedAssistantChapters);
    setAiAssistantChapter(meta.chapter || syncedAssistantChapters.join(', '));
    setAiAssistantOpen(true);
  }, [meta.classId, meta.subject, meta.chapter, selectedChapters]);

  const handleAiAssistantSubmit = useCallback(async () => {
    if (aiAssistantDifficulty !== 'mixed' && aiAssistantDifficultyLevels.length === 0) {
      toast({ variant: 'destructive', title: 'কাঠিন্য মান নির্বাচন করুন', description: 'অন্তত একটি প্রশ্নের কাঠিন্য মান (Difficulty) টিক দিন।' });
      return;
    }
    if (totalAiQuestionsCount <= 0) {
      toast({ variant: 'destructive', title: 'প্রশ্নের সংখ্যা দিন', description: 'অন্তত একটি প্রশ্নের ধরন ও সংখ্যা নির্বাচন করুন।' });
      return;
    }
    setIsAiExpanding(true);
    try {
      const chosenBoardItems = assistantBoardSpecs
        ? assistantBoardSpecs
            .filter(s => (aiAssistantBoardSelection[s.id] || 0) > 0)
            .map(s => {
              let directive = s.promptDirective;
              if ((s.id === 'e1_q4_info_table' || s.id === 'e1_q5_summary') && eng1SelectedUnseens.length > 0) {
                directive += ` Strictly base on Unseen Passage topic(s): ${eng1SelectedUnseens.join(', ')}.`;
              }
              const extraTopics = eng1SelectedTopics[s.id];
              if (extraTopics && extraTopics.length > 0) {
                directive += ` Preferred topic(s): ${extraTopics.join(', ')}.`;
              }
              return {
                id: s.id,
                serial: s.serial,
                label: s.label,
                promptDirective: directive,
                itemType: s.itemType,
                count: aiAssistantBoardSelection[s.id] || s.defaultCount,
              };
            })
        : undefined;

      const [refs, allBank] = await Promise.all([
        fetchClassSubjectReferences(db, aiAssistantClassId, aiAssistantSubject, aiAssistantChapter),
        loadBankFromIndexedDbCacheAsync().catch(() => getBankQuestions()),
      ]);

      let boardReferenceSamples: string[] | undefined = undefined;
      const currentEditorQuestions = [...questions, ...questionsB]
        .map(q => (q.content || '').replace(/📌\s*(?:টপিক|Topic)\s*[:：][^\n]*\n?/gi, '').replace(/\s+/g, ' ').trim())
        .filter(q => q.length >= 10);
      const bankAvoidQuestions: string[] = [];

      try {
        const normSub = (aiAssistantSubject || '').trim().toLowerCase();
        const normClass = String(aiAssistantClassId || '').trim();
        const chList = aiAssistantChapter
          ? aiAssistantChapter.split(',').map(s => s.trim().toLowerCase()).filter(Boolean)
          : [];

        const matched = (allBank || []).filter(q => {
          if (!q || !q.content) return false;
          const qClass = String(q.classId || '').trim();
          const qSub = (q.subject || '').trim().toLowerCase();
          if (normClass && qClass && qClass !== normClass) return false;
          if (normSub && qSub && !qSub.includes(normSub) && !normSub.includes(qSub)) return false;
          if (chList.length > 0 && q.chapter) {
            const qCh = q.chapter.trim().toLowerCase();
            if (!chList.some(c => qCh.includes(c) || c.includes(qCh))) return false;
          }
          return true;
        });

        const shuffleItems = <T,>(arr: T[]): T[] => {
          const out = [...arr];
          for (let i = out.length - 1; i > 0; i--) {
            const j = Math.floor(Math.random() * (i + 1));
            [out[i], out[j]] = [out[j], out[i]];
          }
          return out;
        };

        // Always collect matching bank questions to prevent repeating already-saved questions
        const shuffledMatched = shuffleItems(matched);
        for (const q of shuffledMatched.slice(0, 30)) {
          const snippet = q.content.replace(/📌\s*(?:টপিক|Topic)\s*[:：][^\n]*\n?/gi, '').replace(/\s+/g, ' ').trim().slice(0, 120);
          if (snippet.length >= 10) bankAvoidQuestions.push(snippet);
        }

        if (aiAssistantImportantOnly) {
          // Prioritize real Board / Year questions first, shuffled so each run sees fresh samples
          const boardPriority = shuffleItems(matched.filter(q => q.board || q.year || q.source === 'board-pdf'));
          const otherPriority = shuffleItems(matched.filter(q => !q.board && !q.year && q.source !== 'board-pdf'));
          const prioritized = [...boardPriority, ...otherPriority];
          if (prioritized.length > 0) {
            boardReferenceSamples = prioritized.slice(0, 10).map(q => {
              const tag = [q.board, q.year].filter(Boolean).join(' ');
              const cleanSnippet = q.content.replace(/\s+/g, ' ').trim().slice(0, 140);
              return tag ? `(${tag}) ${cleanSnippet}` : cleanSnippet;
            });
          }
        }
      } catch {
        // Proceed cleanly with model board-trend analysis even if bank read fails
      }

      const avoidQuestions = Array.from(new Set([...currentEditorQuestions, ...bankAvoidQuestions])).slice(-35);

      const diagramCountsPayload =
        totalAiDiagramQuestionsCount > 0
          ? {
              creative: aiAssistantDiagramTypes.includes('creative') ? Math.max(1, Number(aiAssistantDiagramCounts.creative) || 1) : 0,
              mcq: aiAssistantDiagramTypes.includes('mcq') ? Math.max(1, Number(aiAssistantDiagramCounts.mcq) || 1) : 0,
              short: aiAssistantDiagramTypes.includes('short') ? Math.max(1, Number(aiAssistantDiagramCounts.short) || 1) : 0,
            }
          : undefined;

      const result = await generateAssistantQuestionsStructured({
        referencePdfUrls: refs.referencePdfUrls,
        referenceTitles: refs.referenceTitles,
        topicPrompt: aiAssistantPrompt.trim(),
        shortStyle: aiAssistantShortStyle,
        className: aiAssistantClassId,
        subject: aiAssistantSubject,
        chapter: aiAssistantChapter,
        difficulty: aiAssistantDifficulty,
        difficultyLevels: aiAssistantDifficulty === 'mixed' ? undefined : aiAssistantDifficultyLevels,
        includeDiagrams: totalAiDiagramQuestionsCount > 0,
        diagramPromptOnly: totalAiDiagramQuestionsCount > 0 && aiAssistantDiagramPromptOnly,
        includeAnswers: aiAssistantIncludeAnswers,
        cqSubParts: (aiQuestionTypes.creative || (diagramCountsPayload?.creative || 0) > 0) ? aiAssistantCqSubParts : 'all',
        importantOnly: aiAssistantImportantOnly,
        includeTopicHeaders: aiAssistantIncludeTopicHeaders,
        boardReferenceSamples,
        avoidQuestions,
        diagramQuestionTypes: totalAiDiagramQuestionsCount > 0 ? aiAssistantDiagramTypes : undefined,
        diagramQuestionCounts: diagramCountsPayload,
        mode: 'questions',
        questionCounts: {
          creative: aiQuestionTypes.creative ? Number(aiQuestionTypes.creativeCount) || 0 : 0,
          descriptive: (aiQuestionTypes.descriptive && getSubjectCategory(aiAssistantSubject || '') === 'bangla_1st') ? Number(aiQuestionTypes.descriptiveCount) || 0 : 0,
          short: aiQuestionTypes.short ? Number(aiQuestionTypes.shortCount) || 0 : 0,
          mcq: aiQuestionTypes.mcq ? Number(aiQuestionTypes.mcqCount) || 0 : 0,
          knowledge: aiQuestionTypes.knowledge ? Number(aiQuestionTypes.knowledgeCount) || 0 : 0,
          fillInBlanks: aiQuestionTypes.fillInBlanks ? Number(aiQuestionTypes.fillInBlanksCount) || 0 : 0,
        },
        selectedBoardItems: chosenBoardItems && chosenBoardItems.length > 0 ? chosenBoardItems : undefined,
        totalQuestions: totalAiQuestionsCount,
        type: 'qa'
      });

      if (result?.questions && result.questions.length > 0) {
        const effectiveAssistantSubject = aiAssistantSubject || meta.subject || '';
        const isAssistantEng = effectiveAssistantSubject.toLowerCase().includes('english') || effectiveAssistantSubject.toLowerCase().includes('ইংরেজি');
        const newQList: Question[] = result.questions.map(pq => {
          const typeKey: 'creative' | 'short' | 'mcq' = pq.type === 'creative' ? 'creative' : pq.type === 'mcq' ? 'mcq' : 'short';
          const shouldAddTopic = aiAssistantIncludeTopicHeaders && Boolean(pq.topicTitle) && aiAssistantTopicHeaderTypes[typeKey];
          const topicPrefix = isAssistantEng ? '📌 Topic:' : '📌 টপিক:';
          return {
            id: Math.random().toString(36).substr(2, 9),
            type: pq.type,
            content: shouldAddTopic
              ? `${topicPrefix} ${pq.topicTitle}\n${pq.content}`
              : pq.content,
            ...(pq.answer ? { answer: pq.answer } : {}),
            imageUrl: pq.imageUrl || '',
            ...(pq.diagramPrompt ? { diagramPrompt: pq.diagramPrompt } : {}),
            section: meta.currentSection
          };
        });

        const syncedChList = aiAssistantChapters.length > 0 ? aiAssistantChapters : splitChapterList(aiAssistantChapter);
        const syncedChapterText = syncedChList.length > 0 ? syncedChList.join(', ') : aiAssistantChapter;
        setMeta(prev => ({
          ...prev,
          classId: aiAssistantClassId || prev.classId,
          subject: aiAssistantSubject || prev.subject,
          chapter: syncedChapterText || prev.chapter,
        }));
        if (syncedChList.length > 0) {
          setSelectedChapters(syncedChList);
        }

        if (activeSet === 'B') {
          const updatedB = [...questionsB, ...newQList];
          setQuestionsB(updatedB);
          syncQuestionsToContent(questions, updatedB, effectiveAssistantSubject);
        } else {
          const updatedA = [...questions, ...newQList];
          setQuestions(updatedA);
          syncQuestionsToContent(updatedA, questionsB, effectiveAssistantSubject);
        }

        if (db && user?.uid) {
          const chList = aiAssistantChapters.length > 0 ? aiAssistantChapters : splitChapterList(aiAssistantChapter || meta.chapter);
          const breakdown = {
            mcq: newQList.filter(q => q.type === 'mcq').length,
            cq: newQList.filter(q => q.type === 'creative').length,
            short: newQList.filter(q => q.type !== 'mcq' && q.type !== 'creative').length,
          };
          logAiGeneration({ db, userId: user.uid, classId: aiAssistantClassId, subject: aiAssistantSubject, chapters: chList, mode: 'question', breakdown, totalGenerated: newQList.length, title: 'AI অ্যাসিস্ট্যান্ট প্রশ্ন' }).then(() => emitChapterStatsUpdated());
        }
        if (newQList.some((q) => Boolean(q.diagramPrompt))) {
          setActiveMainTab('cards');
        }
        toast({ title: 'AI প্রশ্ন তৈরি সম্পন্ন! ✨', description: `মোট ${toBengaliNumber(newQList.length)}টি প্রশ্ন নির্ভুল ফরম্যাটে যুক্ত হয়েছে।` });
        setAiAssistantOpen(false);
        setAiAssistantPrompt('');
      }
    } catch (e: any) {
      toast({ variant: 'destructive', title: 'ত্রুটি', description: e.message || 'প্রশ্ন তৈরি করা সম্ভব হয়নি।' });
    } finally {
      setIsAiExpanding(false);
    }
  }, [
    aiAssistantPrompt,
    aiAssistantClassId,
    aiAssistantSubject,
    aiAssistantChapter,
    aiAssistantDifficulty, aiAssistantDifficultyLevels,
    aiAssistantIncludeDiagrams,
    aiAssistantDiagramPromptOnly,
    aiAssistantIncludeAnswers,
    aiAssistantCqSubParts,
    aiAssistantImportantOnly,
    aiAssistantIncludeTopicHeaders, aiAssistantTopicHeaderTypes,
    aiAssistantDiagramTypes,
    aiAssistantDiagramCounts,
    totalAiDiagramQuestionsCount,
    assistantBoardSpecs,
    aiAssistantBoardSelection,
    aiQuestionTypes,
    totalAiQuestionsCount,
    activeSet,
    questions,
    questionsB,
    syncQuestionsToContent,
    meta.currentSection,
    toast
  ]);

  // 3. Ready-made Question Paper Templates
  const [templateModalOpen, setTemplateModalOpen] = useState(false);
  const QUESTION_TEMPLATES = useMemo(() => [
    {
      id: 'cq_standard',
      title: '📝 সৃজনশীল প্রশ্ন কাঠামো (CQ Standard)',
      desc: 'বোর্ড স্ট্যান্ডার্ড উদ্দীপক ও ক, খ, গ, ঘ প্রশ্ন এবং নম্বর বণ্টন [১, ২, ৩, ৪]',
      content: `<div class="template-section my-3">
<div style="background-color: #f8fafc; border: 1px solid #cbd5e1; border-radius: 6px; padding: 12px; margin-bottom: 8px;">
  <p><strong>১। উদ্দীপক:</strong> একটি গতিশীল বস্তুর ক্ষেত্রে পর্যবেক্ষণে দেখা গেল যে, আদিবেগ ২০ মি./সে. থেকে সমত্বরণে ৫ সেকেন্ডে বেগ ৪০ মি./সে. হলো। বস্তুর ভর ছিল ৫০ কেজি।</p>
</div>
<ol type="a" style="padding-left: 20px; line-height: 1.8;">
  <li><strong>ক.</strong> ত্বরণ কাকে বলে? <span style="float: right; font-weight: bold;">[১]</span></li>
  <li><strong>খ.</strong> সুষম বেগ ও সমত্বরণের মধ্যে পার্থক্য লিখো। <span style="float: right; font-weight: bold;">[২]</span></li>
  <li><strong>গ.</strong> উদ্দীপকের বস্তুটির ত্বরণ ও অতিক্রান্ত দূরত্ব নির্ণয় করো। <span style="float: right; font-weight: bold;">[৩]</span></li>
  <li><strong>ঘ.</strong> উদ্দীপকের তথ্যানুযায়ী বলের মান পরিবর্তন হলে কী ঘটবে তা গাণিতিকভাবে বিশ্লেষণ করো। <span style="float: right; font-weight: bold;">[৪]</span></li>
</ol>
</div>`
    },
    {
      id: 'mcq_grid',
      title: '🔘 বহুনির্বাচনী প্র্যাকটিস গ্রিড (MCQ Grid)',
      desc: '৪টি অপশনসহ সাজানো বহুনির্বাচনী প্রশ্ন কাঠামো',
      content: `<div class="template-section my-3">
<div style="display: grid; grid-template-columns: 1fr 1fr; gap: 12px; margin-top: 8px;">
  <div style="border: 1px solid #e2e8f0; border-radius: 6px; padding: 8px;">
    <p><strong>১. মৌলিক রাশি কোনটি?</strong></p>
    <p style="font-size: 0.9em; margin-top: 4px;">(ক) বেগ &nbsp;&nbsp;&nbsp; (খ) ত্বরণ<br/>(গ) দৈর্ঘ্য &nbsp;&nbsp;&nbsp; (ঘ) বল</p>
  </div>
  <div style="border: 1px solid #e2e8f0; border-radius: 6px; padding: 8px;">
    <p><strong>২. কাজের এস.আই একক কী?</strong></p>
    <p style="font-size: 0.9em; margin-top: 4px;">(ক) জুল &nbsp;&nbsp;&nbsp; (খ) ওয়াট<br/>(গ) নিউটন &nbsp;&nbsp;&nbsp; (ঘ) ক্যালরি</p>
  </div>
</div>
</div>`
    },
    {
      id: 'knowledge_comprehension',
      title: '💡 জ্ঞান ও অনুধাবনমূলক প্রশ্নোত্তর সেট',
      desc: 'সংক্ষিপ্ত সংজ্ঞা, একক, সমীকরণ ও ব্যাখ্যাধর্মী প্রশ্ন',
      content: `<div class="template-section my-3">
<div style="margin-bottom: 12px;">
  <p><strong>১। (জ্ঞানমূলক):</strong> নির্দিষ্ট বৈজ্ঞানিক/পাঠ্য বিষয় কাকে বলে? <span style="float: right; font-weight: bold;">[১]</span></p>
  <p style="color: #1f2937; padding-left: 16px;"><strong>উত্তর:</strong> পাঠ্যবইয়ের প্রমিত ভাষা অনুযায়ী সুনির্দিষ্ট এক লাইনের সংজ্ঞা লিখুন।</p>
</div>
<div style="margin-bottom: 12px;">
  <p><strong>২। (অনুধাবনমূলক):</strong> উক্তিটির তাৎপর্য ব্যাখ্যা করো। <span style="float: right; font-weight: bold;">[২]</span></p>
  <p style="color: #1f2937; padding-left: 16px;"><strong>উত্তর:</strong> প্রথমে মূল বিষয় উল্লেখ করে দুই-তিন বাক্যে কারণ ও প্রভাব ব্যাখ্যা করুন।</p>
</div>
</div>`
    },
    {
      id: 'model_test_header',
      title: '🏆 পূর্ণাঙ্গ মডেল টেস্ট কাঠামো',
      desc: 'বিভাগ ক (সৃজনশীল) ও বিভাগ খ (বহুনির্বাচনী) সমন্বিত',
      content: `<div class="template-section my-3">
<div style="text-align: center; border-bottom: 2px solid #000; padding-bottom: 6px; margin-bottom: 12px;">
  <h3 style="font-weight: bold; font-size: 13pt; margin: 0;">ক-বিভাগ (সৃজনশীল প্রশ্ন)</h3>
  <p style="font-size: 10pt; margin: 2px 0 0 0; font-style: italic;">(যেকোনো ৪টি প্রশ্নের উত্তর দাও: ৪ × ১০ = ৪০)</p>
</div>
<p><strong>১। উদ্দীপক:</strong> এখানে প্রথম সৃজনশীল প্রশ্নের উদ্দীপক ও ক, খ, গ, ঘ লিখুন।</p>
</div>`
    }
  ], []);

  // 4. QR Code Generator Dialog
  const [qrModalOpen, setQrModalOpen] = useState(false);
  const [qrUrl, setQrUrl] = useState('');
  const [qrCaption, setQrCaption] = useState('অনলাইন সমাধান ও বিস্তারিত দেখতে স্ক্যান করুন');
  const [qrSize, setQrSize] = useState('110');

  const handleInsertQrCode = useCallback(() => {
    if (!qrUrl.trim()) {
      toast({ variant: 'destructive', title: 'লিংক প্রয়োজন', description: 'দয়া করে একটি সঠিক URL দিন।' });
      return;
    }
    const safeUrl = qrUrl.trim();
    const qrImgSrc = `https://api.qrserver.com/v1/create-qr-code/?data=${encodeURIComponent(safeUrl)}&size=${qrSize}x${qrSize}&margin=2`;
    const qrHtml = `<div class="qr-container my-3 p-2 bg-slate-50 border border-slate-200 rounded-lg inline-flex flex-col items-center gap-1.5" style="display: inline-flex; text-align: center;">
  <img src="${qrImgSrc}" alt="QR Code" width="${qrSize}" height="${qrSize}" style="border-radius: 4px;" />
  <span style="font-size: 9pt; font-weight: bold; color: #4b5563;">${qrCaption || 'স্ক্যান করুন'}</span>
</div>`;
    insertSnippet(qrHtml);
    setQrModalOpen(false);
    setQrUrl('');
    toast({ title: 'QR কোড যুক্ত হয়েছে! 📱', description: 'প্রশ্নপত্রে QR কোড সফলভাবে যুক্ত হয়েছে।' });
  }, [qrUrl, qrSize, qrCaption, insertSnippet, toast]);

  // 5. OCR Scanner State
  const [isScanning, setIsScanning] = useState(false);
  const ocrInputRef = useRef<HTMLInputElement>(null);

  const handleOCR = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    setIsScanning(true);
    try {
      const reader = new FileReader();
      reader.onload = async () => {
        const fileDataUri = reader.result as string;
        const result = await performAiOcr({ fileDataUri, mimeType: file.type });
        if (result?.text) {
          const text = result.text;
          const newQ: Question = {
            id: Math.random().toString(36).substr(2, 9),
            type: 'creative',
            content: text,
            imageUrl: '',
            section: meta.currentSection
          };
          if (activeSet === 'B') setQuestionsB(prev => [...prev, newQ]);
          else setQuestions(prev => [...prev, newQ]);
          insertSnippet(`<div class="ocr-scanned-block my-3 p-3 bg-amber-50/50 border border-amber-200 rounded-lg"><p><strong>স্ক্যানকৃত প্রশ্ন:</strong></p>${text.replace(/\n/g, '<br/>')}</div>`);
          toast({ title: 'এআই স্ক্যান সফল!', description: 'প্রশ্নপত্রে কন্টেন্ট যুক্ত হয়েছে।' });
        }
      };
      reader.readAsDataURL(file);
    } catch (err: any) {
      toast({ variant: 'destructive', title: 'স্ক্যান ত্রুটি', description: err.message || 'স্ক্যান ব্যর্থ হয়েছে।' });
    } finally {
      setIsScanning(false);
      if (ocrInputRef.current) ocrInputRef.current.value = '';
    }
  };

  // Random Question Paper Generator
  const [randomGenerating, setRandomGenerating] = useState(false);
  const handleGenerateRandomPaper = async () => {
    if (!meta.classId || !meta.subject) {
      toast({
        variant: 'destructive',
        title: 'তথ্য দিন',
        description: 'র‍্যান্ডম প্রশ্নপত্র তৈরির জন্য শ্রেণি এবং বিষয় নির্বাচন করুন।'
      });
      return;
    }
    setRandomGenerating(true);
    try {
      const count = meta.examType === 'mcq' ? 20 : 5;
      const refs = await fetchClassSubjectReferences(db, meta.classId, meta.subject, meta.chapter || '');
      const existingOnBoard = [...questions, ...questionsB]
        .map(q => (q.content || '').replace(/📌\s*(?:টপিক|Topic)\s*[:：][^\n]*\n?/gi, '').replace(/\s+/g, ' ').trim())
        .filter(q => q.length >= 10);
      const result = await generatePracticeQuestions({
        referencePdfUrls: refs.referencePdfUrls,
        referenceTitles: refs.referenceTitles,
        classId: meta.classId,
        subject: meta.subject,
        chapter: meta.chapter || 'সম্পূর্ণ বইয়ের গুরুত্বপূর্ণ অধ্যায়সমূহ',
        type: meta.examType === 'mcq' ? 'mcq' : 'mixed',
        count: count,
        institutionName: meta.institution,
        includeDiagrams: false,
        importantOnly: true,
        avoidQuestions: existingOnBoard.slice(-35),
      });

      if (!result.questions || result.questions.length === 0) {
        throw new Error('র‍্যান্ডম প্রশ্ন জেনারেট করা সম্ভব হয়নি।');
      }

      const generatedList: Question[] = result.questions.map((q) => ({
        id: Math.random().toString(36).substr(2, 9),
        type: q.type,
        content: q.formattedText,
        imageUrl: q.imageUrl || '',
        ...(q.diagramPrompt ? { diagramPrompt: q.diagramPrompt } : {}),
        isFromBank: false,
        section: meta.currentSection,
      }));

      setQuestions(generatedList);
      syncQuestionsToContent(generatedList, questionsB);
      if (db && user?.uid) {
        const chList = selectedChapters.length > 0 ? selectedChapters : splitChapterList(meta.chapter);
        const breakdown = {
          mcq: generatedList.filter(q => q.type === 'mcq').length,
          cq: generatedList.filter(q => q.type === 'creative').length,
          short: generatedList.filter(q => q.type !== 'mcq' && q.type !== 'creative').length,
        };
        logAiGeneration({ db, userId: user.uid, classId: meta.classId, subject: meta.subject, chapters: chList, mode: 'question', breakdown, totalGenerated: generatedList.length, title: 'র‍্যান্ডম AI প্রশ্নপত্র' }).then(() => emitChapterStatsUpdated());
      }
      toast({
        title: 'র‍্যান্ডম প্রশ্নপত্র প্রস্তুত! 🎲',
        description: `মোট ${generatedList.length}টি প্রশ্ন দিয়ে সম্পূর্ণ প্রশ্নপত্র তৈরি করা হয়েছে।`
      });
    } catch (err: any) {
      toast({
        variant: 'destructive',
        title: 'ত্রুটি',
        description: err.message || 'র‍্যান্ডম প্রশ্নপত্র তৈরি ব্যর্থ হয়েছে।'
      });
    } finally {
      setRandomGenerating(false);
    }
  };

  // Full AI Question Paper Generator
  const handleGenerateAiQuestions = async () => {
    if (!meta.classId || !meta.subject) {
      toast({
        variant: 'destructive',
        title: 'অসম্পূর্ণ তথ্য',
        description: 'দয়া করে শ্রেণি এবং বিষয় নির্বাচন করুন।',
      });
      return;
    }

    setAiGenerating(true);
    try {
      const chosenMainItems = mainModalBoardSpecs
        ? mainModalBoardSpecs
            .filter(s => (aiBoardSelection[s.id] || 0) > 0)
            .map(s => ({
              id: s.id,
              serial: s.serial,
              label: s.label,
              promptDirective: s.promptDirective,
              itemType: s.itemType,
              count: aiBoardSelection[s.id] || s.defaultCount,
            }))
        : undefined;

      const [refs, allBank] = await Promise.all([
        fetchClassSubjectReferences(db, meta.classId, meta.subject, meta.chapter || ''),
        loadBankFromIndexedDbCacheAsync().catch(() => getBankQuestions()),
      ]);
      const currentBoardAvoid = [...questions, ...questionsB]
        .map(q => (q.content || '').replace(/📌\s*(?:টপিক|Topic)\s*[:：][^\n]*\n?/gi, '').replace(/\s+/g, ' ').trim())
        .filter(q => q.length >= 10);
      const bankAvoid: string[] = [];
      let boardSamples: string[] | undefined = undefined;
      try {
        const normSub = (meta.subject || '').trim().toLowerCase();
        const normClass = String(meta.classId || '').trim();
        const chList = meta.chapter
          ? meta.chapter.split(',').map(s => s.trim().toLowerCase()).filter(Boolean)
          : [];
        const matched = (allBank || []).filter(q => {
          if (!q || !q.content) return false;
          const qClass = String(q.classId || '').trim();
          const qSub = (q.subject || '').trim().toLowerCase();
          if (normClass && qClass && qClass !== normClass) return false;
          if (normSub && qSub && !qSub.includes(normSub) && !normSub.includes(qSub)) return false;
          if (chList.length > 0 && q.chapter) {
            const qCh = q.chapter.trim().toLowerCase();
            if (!chList.some(c => qCh.includes(c) || c.includes(qCh))) return false;
          }
          return true;
        });
        const shuffleLocal = <T,>(arr: T[]): T[] => {
          const out = [...arr];
          for (let i = out.length - 1; i > 0; i--) {
            const j = Math.floor(Math.random() * (i + 1));
            [out[i], out[j]] = [out[j], out[i]];
          }
          return out;
        };
        for (const q of shuffleLocal(matched).slice(0, 30)) {
          const sn = q.content.replace(/📌\s*(?:টপিক|Topic)\s*[:：][^\n]*\n?/gi, '').replace(/\s+/g, ' ').trim().slice(0, 120);
          if (sn.length >= 10) bankAvoid.push(sn);
        }
        const prioritized = [
          ...shuffleLocal(matched.filter(q => q.board || q.year || q.source === 'board-pdf')),
          ...shuffleLocal(matched.filter(q => !q.board && !q.year && q.source !== 'board-pdf')),
        ];
        if (prioritized.length > 0) {
          boardSamples = prioritized.slice(0, 10).map(q => {
            const tag = [q.board, q.year].filter(Boolean).join(' ');
            const sn = q.content.replace(/\s+/g, ' ').trim().slice(0, 140);
            return tag ? `(${tag}) ${sn}` : sn;
          });
        }
      } catch {}

      const paperDiagramCountsPayload =
        totalPaperDiagramQuestionsCount > 0
          ? {
              creative: aiDiagramTypes.includes('creative') ? Math.max(1, Number(aiDiagramCounts.creative) || 1) : 0,
              mcq: aiDiagramTypes.includes('mcq') ? Math.max(1, Number(aiDiagramCounts.mcq) || 1) : 0,
              short: aiDiagramTypes.includes('short') ? Math.max(1, Number(aiDiagramCounts.short) || 1) : 0,
            }
          : undefined;

      const result = await generatePracticeQuestions({
        referencePdfUrls: refs.referencePdfUrls,
        referenceTitles: refs.referenceTitles,
        classId: meta.classId,
        subject: meta.subject,
        chapter: meta.chapter || '',
        type: aiType,
        count: chosenMainItems && chosenMainItems.length > 0
          ? chosenMainItems.reduce((s, it) => s + it.count, 0)
          : aiCount,
        institutionName: meta.institution,
        difficulty: aiDifficulty,
        includeDiagrams: totalPaperDiagramQuestionsCount > 0,
        diagramPromptOnly: totalPaperDiagramQuestionsCount > 0 && aiDiagramPromptOnly,
        includeAnswers: aiIncludeAnswers,
        importantOnly: true,
        boardReferenceSamples: boardSamples,
        avoidQuestions: Array.from(new Set([...currentBoardAvoid, ...bankAvoid])).slice(-35),
        diagramQuestionTypes: totalPaperDiagramQuestionsCount > 0 ? aiDiagramTypes : undefined,
        diagramQuestionCounts: paperDiagramCountsPayload,
        focusInstruction: aiTopic.trim(),
        selectedBoardItems: chosenMainItems && chosenMainItems.length > 0 ? chosenMainItems : undefined,
      });

      if (!result.questions || result.questions.length === 0) {
        throw new Error('কোনো প্রশ্ন জেনারেট হয়নি।');
      }

      const newGeneratedList: Question[] = result.questions.map((q) => ({
        id: Math.random().toString(36).substr(2, 9),
        type: q.type,
        content: q.formattedText,
        ...(q.answer ? { answer: q.answer } : {}),
        imageUrl: q.imageUrl || '',
        isFromBank: false,
        section: meta.currentSection,
      }));

      if (activeSet === 'B') {
        const updatedB = [...questionsB, ...newGeneratedList];
        setQuestionsB(updatedB);
        syncQuestionsToContent(questions, updatedB);
      } else {
        const updatedA = [...questions, ...newGeneratedList];
        setQuestions(updatedA);
        syncQuestionsToContent(updatedA, questionsB);
      }
      if (newGeneratedList.some((q) => Boolean(q.diagramPrompt))) {
        setActiveMainTab('cards');
      }
      setAiModalOpen(false);
      if (db && user?.uid) {
        const chList = selectedChapters.length > 0 ? selectedChapters : splitChapterList(meta.chapter);
        const breakdown = {
          mcq: newGeneratedList.filter(q => q.type === 'mcq').length,
          cq: newGeneratedList.filter(q => q.type === 'creative').length,
          short: newGeneratedList.filter(q => q.type !== 'mcq' && q.type !== 'creative').length,
        };
        logAiGeneration({ db, userId: user.uid, classId: meta.classId, subject: meta.subject, chapters: chList, mode: 'question', breakdown, totalGenerated: newGeneratedList.length, title: 'AI প্রশ্নপত্র' }).then(() => emitChapterStatsUpdated());
      }
      toast({
        title: 'প্রশ্নপত্র প্রস্তুত! 🎉',
        description: `সফলভাবে ${result.questions.length}টি প্রশ্ন বোর্ডে যুক্ত করা হয়েছে।`,
      });
    } catch (err: any) {
      toast({
        variant: 'destructive',
        title: 'ব্যর্থ হয়েছে',
        description: err.message || 'প্রশ্ন তৈরি করা যায়নি। পুনরায় চেষ্টা করুন।',
      });
    } finally {
      setAiGenerating(false);
    }
  };

  // Save current questions to the central Question Bank
  // ALWAYS uses structured questions array — never parses DOM/innerText → prevents math breakage & double-save
  // Smart chapter auto-routing: if the user accidentally selected the wrong chapter,
  // match question content against all chapters of the selected class & subject.
  const detectBestChapterForQuestion = useCallback((
    content: string,
    options: any[],
    chapters: string[],
    fallbackChapter: string
  ): { chapter: string; autoCorrected: boolean } => {
    if (!chapters || chapters.length <= 1) {
      return { chapter: fallbackChapter, autoCorrected: false };
    }
    const text = `${content || ''} ${Array.isArray(options) ? options.join(' ') : ''}`.toLowerCase();
    const stopWords = new Set(['অধ্যায়', 'অধ্যায়', 'ও', 'এবং', 'এর', 'থেকে', 'নিয়ে', 'সম্পর্কে', 'প্রথম', 'দ্বিতীয়', 'তৃতীয়', 'চতুর্থ', 'পঞ্চম', 'ষষ্ঠ', 'সপ্তম', 'অষ্টম', 'নবম', 'দশম', 'একাদশ', 'দ্বাদশ']);

    const scoreChapter = (ch: string): number => {
      const cleanTitle = ch
        .replace(/^[^:ঃ-]+[:ঃ-]\s*/, '')
        .replace(/[()\[\],।?!]/g, ' ')
        .trim()
        .toLowerCase();
      if (!cleanTitle) return 0;
      let score = 0;
      if (cleanTitle.length >= 3 && text.includes(cleanTitle)) {
        score += 10;
      }
      const words = cleanTitle.split(/\s+/).filter(w => w.length >= 2 && !stopWords.has(w));
      for (const w of words) {
        if (text.includes(w)) score += 3;
      }
      return score;
    };

    const fallbackScore = fallbackChapter ? scoreChapter(fallbackChapter) : 0;
    let bestChapter = fallbackChapter;
    let bestScore = fallbackScore;

    for (const ch of chapters) {
      const sc = scoreChapter(ch);
      if (sc > bestScore) {
        bestScore = sc;
        bestChapter = ch;
      }
    }

    // Only override the selected chapter when another chapter has a clear stronger match
    if (bestChapter && bestChapter !== fallbackChapter && bestScore >= 3 && bestScore > fallbackScore + 2) {
      return { chapter: bestChapter, autoCorrected: true };
    }
    return { chapter: fallbackChapter, autoCorrected: false };
  }, []);

  const handleSaveToQuestionBank = async (): Promise<boolean> => {
    if (!meta.classId || !String(meta.classId).trim() || !meta.subject || !meta.subject.trim()) {
      toast({
        variant: 'destructive',
        title: 'শ্রেণি ও বিষয় নির্বাচন করুন',
        description: 'প্রশ্ন ব্যাংকে সেভ করার আগে অনুগ্রহ করে বাম পাশ থেকে শ্রেণি এবং বিষয় নির্বাচন করুন।'
      });
      return false;
    }

    const activeList = activeSet === 'A' ? questions : questionsB;
    let list = activeList && activeList.length > 0 ? activeList : (questions.length > 0 ? questions : questionsB);

    // Fallback: if structured list is empty, check if user typed directly into the Live Editor canvas
    if ((!list || list.length === 0) && contentEditableRef.current) {
      const rawText = (contentEditableRef.current.innerText || '').trim();
      if (rawText && !rawText.includes('এখানে আপনার প্রশ্নপত্রের কন্টেন্ট সরাসরি লিখুন')) {
        const blocks = rawText
          .split(/\n(?=\s*[০-৯0-9]+[।.)]\s*)/)
          .map(b => b.trim())
          .filter(Boolean);
        if (blocks.length > 0) {
          list = blocks.map((b, i) => ({
            id: `dom_${Date.now()}_${i}`,
            type: (meta.examType === 'mcq' ? 'mcq' : 'creative') as any,
            content: b,
          }));
        }
      }
    }

    if (!list || list.length === 0) {
      toast({
        variant: 'destructive',
        title: 'কোনো প্রশ্ন নেই',
        description: 'প্রশ্ন ব্যাংকে সংরক্ষণ করার জন্য প্রথমে প্রশ্ন তৈরি বা যোগ করুন।'
      });
      return false;
    }

    const pendingPromptCount = list.filter((q) => Boolean(q.diagramPrompt && q.diagramPrompt.trim())).length;
    if (pendingPromptCount > 0) {
      setActiveMainTab('cards');
      toast({
        variant: 'destructive',
        title: 'প্রম্পট থাকা অবস্থায় সেভ করা যাবে না',
        description: `${toBengaliNumber(pendingPromptCount)}টি প্রশ্নে এখনো ছবির প্রম্পট রয়েছে। আগে ছবি সেট করুন অথবা কার্ড তালিকা থেকে প্রম্পট মুছুন।`,
      });
      return false;
    }

    const subjectChapters = getChaptersForSubject(String(meta.classId).trim(), meta.subject.trim());
    const explicitSelectedChapters = (
      selectedChapters.length > 0
        ? selectedChapters
        : (meta.chapter ? splitChapterList(meta.chapter, meta.classId, meta.subject) : [])
    ).filter(Boolean);
    const baseChapter = explicitSelectedChapters[0] || subjectChapters[0] || '১ম অধ্যায়';
    let autoRoutedCount = 0;
    const itemsToSave = list.map(q => {
      const cleanQuestionContent = stripQuestionAnswersComplete(q.content || '');
      const opts = (q as any).options || [];
      let targetChapter = baseChapter;
      if (explicitSelectedChapters.length === 1) {
        // Strict lock: user selected a single chapter -> send strictly to that chapter only
        targetChapter = explicitSelectedChapters[0];
      } else if (explicitSelectedChapters.length > 1) {
        // Strict lock: user selected multiple chapters -> classify ONLY among those selected chapters
        const detected = detectBestChapterForQuestion(cleanQuestionContent, opts, explicitSelectedChapters, explicitSelectedChapters[0]);
        targetChapter = detected.chapter;
      } else {
        // No chapter selected -> auto-route to best matching chapter of the subject
        const detected = detectBestChapterForQuestion(cleanQuestionContent, opts, subjectChapters, baseChapter);
        targetChapter = detected.chapter;
        if (detected.autoCorrected) autoRoutedCount++;
      }
      const qDiff = (q as any).difficulty || (aiAssistantDifficulty !== 'mixed' ? aiAssistantDifficulty : undefined);
      return {
        classId: String(meta.classId).trim(),
        subject: meta.subject.trim(),
        chapter: targetChapter,
        type: (q.type === 'mcq' ? 'mcq' : q.type === 'short' ? 'short' : 'creative') as 'creative' | 'short' | 'mcq',
        content: cleanQuestionContent,
        options: opts,
        ...(q.imageUrl ? { imageUrl: q.imageUrl } : {}),
        ...(qDiff ? { difficulty: qDiff } : {}),
        source: 'create-question'
      };
    }).filter(item => item.content.length > 0);

    const result = addQuestionsToBank(itemsToSave, db);
    const syncRes = await result.syncPromise;

    if (result.addedCount === 0) {
      toast({
        title: 'হুবহু মিল থাকায় কোনো নতুন প্রশ্ন সেভ হয়নি',
        description: `হুবহু একই থাকার কারণে ${toBengaliNumber(result.skippedCount)}টি প্রশ্ন সেভ হয়নি (আগে থেকেই প্রশ্ন ব্যাংকে রয়েছে)।`,
      });
      return true;
    }

    const routeNote = autoRoutedCount > 0 ? ` (${toBengaliNumber(autoRoutedCount)}টি প্রশ্ন স্বয়ংক্রিয়ভাবে সঠিক অধ্যায়ে পাঠানো হয়েছে)` : '';
    const extraNote = (result.skippedCount > 0 ? ` (হুবহু মিল থাকায় ${toBengaliNumber(result.skippedCount)}টি প্রশ্ন সেভ হয়নি)` : '') + routeNote;
    toast({
      title: syncRes.synced ? 'প্রশ্ন ব্যাংক ও মূল সার্ভারে সংরক্ষিত! ☁️📥' : 'লোকাল প্রশ্ন ব্যাংকে সংরক্ষিত',
      description: syncRes.synced
        ? `মোট ${toBengaliNumber(result.addedCount)}টি নতুন প্রশ্ন মেইন ক্লাউড সার্ভারে সেভ হয়েছে${extraNote}—মোবাইল ও কম্পিউটার সব জায়গা থেকে দেখা যাবে।`
        : `মোট ${toBengaliNumber(result.addedCount)}টি নতুন প্রশ্ন লোকালে সেভ হয়েছে${extraNote} (সার্ভার সংযোগ পেলে স্বয়ংক্রিয় সিঙ্ক হবে)।`
    });
    return true;
  };

  const getClassLabel = useCallback((cid?: string | number) => {
    if (!cid) return '';
    const s = String(cid).trim();
    const found = CLASSES.find(c => c.id === s || c.label === s || c.value === s || s.includes(c.label));
    return found ? found.label : s;
  }, []);

  // Update document title for clean print / PDF save file names
  useEffect(() => {
    const classLabel = getClassLabel(meta.classId);
    const parts = [
      classLabel ? `${classLabel} শ্রেণি` : '',
      meta.subject || '',
      meta.chapter || '',
      meta.exam || 'পরীক্ষা'
    ].map(s => String(s).trim()).filter(Boolean);
    const title = parts.length > 0 ? parts.join(' - ') : (meta.exam || 'প্রশ্নপত্র');
    if (typeof document !== 'undefined') {
      document.title = title;
    }
  }, [meta.classId, meta.subject, meta.chapter, meta.exam, getClassLabel]);

  // Load from DB or Session (only once on initial mount so toggling ?print=true never wipes generated questions!)
  useEffect(() => {
    if (hasAppliedInitialUrlParamsRef.current) return;
    if (!editId && source !== 'merge') {
      hasAppliedInitialUrlParamsRef.current = true;
      const classIdParam = searchParams.get('classId');
      const subjectParam = searchParams.get('subject');
      const chapterParam = searchParams.get('chapter');
      const typeParam = searchParams.get('type');
      if (classIdParam || subjectParam || chapterParam) { 
        setMeta(prev => ({ ...prev, classId: classIdParam || prev.classId, subject: subjectParam || prev.subject, chapter: chapterParam || prev.chapter, examType: typeParam || 'creative' })); 
      }
      if (questions.length === 0 && (typeParam === 'creative' || typeParam === 'mcq' || typeParam === 'short')) { 
        const initQ: Question[] = [{ id: Math.random().toString(36).substr(2, 9), type: typeParam === 'mcq' ? 'mcq' : (typeParam === 'creative' ? 'creative' : 'short'), content: '', imageUrl: '', section: '' }];
        setQuestions(initQ);
        syncQuestionsToContent(initQ);
      }
    }
  }, [searchParams, editId, source, questions.length, syncQuestionsToContent]);

  useEffect(() => { 
    if (!userLoading && !user) router.push('/auth'); 
  }, [user, userLoading, router]);
  
  useEffect(() => {
    async function loadQuestions() {
      if (!db || !user) return;
      if (editId) {
        if (loadedDocIdRef.current === editId) return; // Prevent re-fetching and overwriting local user edits
        try {
          const docRef = doc(db, 'questions', editId);
          const docSnap = await getDoc(docRef);
          if (docSnap.exists()) {
            loadedDocIdRef.current = editId;
            const data = docSnap.data();
            
            // Normalize classId from possible variations (e.g. number 10, label 'দশম', or string '10')
            const rawClass = data.classId ?? data.className ?? data.class ?? '';
            let normalizedClassId = '';
            if (rawClass !== undefined && rawClass !== null && rawClass !== '') {
              const str = String(rawClass).trim();
              const matched = CLASSES.find(c => c.id === str || c.label === str || c.value === str || str.includes(c.label));
              normalizedClassId = matched ? matched.id : str;
            }

            setMeta(prev => ({
              ...prev,
              ...data,
              classId: normalizedClassId || (prev.classId ? String(prev.classId) : ''),
              subject: data.subject || data.subjectName || prev.subject || '',
              chapter: data.chapter || data.chapterName || prev.chapter || '',
            }));

            if (data.content) {
              setDocumentContent(data.content);
              setMeta(prev => ({ ...prev, content: data.content }));
            }
            if (data.manualPages) {
              setMeta(prev => ({ ...prev, manualPages: data.manualPages, pageStyles: data.pageStyles }));
            }
            const reconstructed = (data.questions || []).map((q: any) => {
              const id = Math.random().toString(36).substr(2, 9);
              const commonFields = { id, type: q.type, imageUrl: q.imageUrl || '', section: q.section || '' };
              if (q.type === 'mcq') return { ...commonFields, content: `${q.mcqQuestion || ''}\nক. ${q.optA || ''}\nখ. ${q.optB || ''}\nগ. ${q.optC || ''}\nঘ. ${q.optD || ''}`.trim() };
              if (q.type === 'creative') return { ...commonFields, content: `${q.stimulus || ''}\nক. ${q.qA || ''}\nখ. ${q.qB || ''}\nগ. ${q.qC || ''}\nঘ. ${q.qD || ''}`.trim() };
              return { ...commonFields, content: (q.shortText || '').trim() };
            });
            setQuestions(reconstructed);
            if (!data.content && reconstructed.length > 0) {
              syncQuestionsToContent(reconstructed);
            }
          }
        } catch (e) {} finally { setLoading(false); }
      } else if (source === 'merge') {
        const stored = sessionStorage.getItem('merged_questions_data');
        if (stored) {
          const mergedData = JSON.parse(stored);
          const reconstructed = mergedData.map((q: any) => {
            const id = Math.random().toString(36).substr(2, 9);
            const commonFields = { id, type: q.type, imageUrl: q.imageUrl || '', section: q.section || '' };
            if (q.type === 'mcq') return { ...commonFields, content: `${q.mcqQuestion || ''}\nক. ${q.optA || ''}\nখ. ${q.optB || ''}\nগ. ${q.optC || ''}\nঘ. ${q.optD || ''}`.trim() };
            if (q.type === 'creative') return { ...commonFields, content: `${q.stimulus || ''}\nক. ${q.qA || ''}\nখ. ${q.qB || ''}\nগ. ${q.qC || ''}\nঘ. ${q.qD || ''}`.trim() };
            return { ...commonFields, content: (q.shortText || '').trim() };
          });
          setQuestions(reconstructed);
          syncQuestionsToContent(reconstructed);
          sessionStorage.removeItem('merged_questions_data');
        }
        setLoading(false);
      }
    }
    if (user && db) loadQuestions();
  }, [editId, source, db, user]);

  const subjects = useMemo(() => meta.classId ? getSubjectsForClass(meta.classId) : [], [meta.classId]);
  const chapters = useMemo(() => (meta.classId && meta.subject) ? getChaptersForSubject(meta.classId, meta.subject) : [], [meta.classId, meta.subject]);

  const updateQuestionDiagramFields = (qId: string, patch: { imageUrl?: string; diagramPrompt?: string }) => {
    const applyPatch = (list: Question[]) =>
      list.map((item) => {
        if (item.id !== qId) return item;
        const next = { ...item };
        if (patch.imageUrl !== undefined) next.imageUrl = patch.imageUrl;
        if (patch.diagramPrompt !== undefined) {
          if (patch.diagramPrompt) next.diagramPrompt = patch.diagramPrompt;
          else delete next.diagramPrompt;
        }
        return next;
      });
    if (activeSet === 'A') {
      const updated = applyPatch(questions);
      setQuestions(updated);
      syncQuestionsToContent(updated, questionsB);
    } else {
      const updated = applyPatch(questionsB);
      setQuestionsB(updated);
      syncQuestionsToContent(questions, updated);
    }
  };

  const handleImageFileForQuestion = (qId: string, file: File) => {
    if (!file || !file.type.startsWith('image/')) return;
    const reader = new FileReader();
    reader.onload = () => {
      const dataUri = typeof reader.result === 'string' ? reader.result : '';
      if (!dataUri) return;
      updateQuestionDiagramFields(qId, { imageUrl: dataUri, diagramPrompt: '' });
      toast({ title: 'চিত্র সেট করা হয়েছে ✓', description: 'প্রশ্নপত্রে ছবি যুক্ত হয়েছে এবং প্রম্পট মুছে দেওয়া হয়েছে।' });
    };
    reader.readAsDataURL(file);
  };

  const handleAddQuestion = (type: 'creative' | 'short' | 'mcq') => {
    const newQ: Question = { id: Math.random().toString(36).substr(2, 9), type, content: '', imageUrl: '', section: meta.currentSection };
    if (activeSet === 'B') {
      const updated = [...questionsB, newQ];
      setQuestionsB(updated);
      syncQuestionsToContent(questions, updated);
    } else {
      const updated = [...questions, newQ];
      setQuestions(updated);
      syncQuestionsToContent(updated, questionsB);
    }
  };

  const handleSaveToDb = () => {
    if (!user || !db) return;
    const pendingPromptCount = [...questions, ...questionsB].filter((q) => Boolean(q.diagramPrompt && q.diagramPrompt.trim())).length;
    if (pendingPromptCount > 0) {
      setActiveMainTab('cards');
      toast({
        variant: 'destructive',
        title: 'প্রম্পট থাকা অবস্থায় সেভ করা যাবে না',
        description: `${toBengaliNumber(pendingPromptCount)}টি প্রশ্নে এখনো ছবির প্রম্পট রয়েছে। আগে ছবি সেট করুন অথবা কার্ড তালিকা থেকে প্রম্পট মুছুন।`,
      });
      return;
    }
    setSaving(true);
    const formattedQuestions = questions.map(q => {
      const parts = { main: '', k: '', kh: '', g: '', gh: '' };
      const markers = ['ক', 'খ', 'গ', 'ঘ'];
      const findMarkerPos = (m: string, fromIndex: number = 0) => { 
        const patterns = [ m + '.', m + ')', m + ' .', m + ' )', '(' + m + ')', '(' + m + ' )', '\n' + m + '.', '\n' + m + ')', '\n' + '(' + m + ')' ]; 
        let minIdx = -1; 
        for (const p of patterns) { 
          let idx = q.content.indexOf(p, fromIndex); 
          if (idx !== -1) { if (minIdx === -1 || idx < minIdx) minIdx = idx; } 
        } 
        return minIdx; 
      };
      let firstM = -1; 
      for (const m of markers) { 
        const pos = findMarkerPos(m); 
        if (pos !== -1 && (firstM === -1 || pos < firstM)) firstM = pos; 
      }
      if (firstM !== -1) { 
        parts.main = q.content.substring(0, firstM).trim(); 
        const extract = (m: string) => { 
          const startIdx = findMarkerPos(m); 
          if (startIdx === -1) return ''; 
          let markerEnd = startIdx; 
          while (markerEnd < q.content.length && ( q.content[markerEnd] === ' ' || q.content[markerEnd] === '\n' || q.content[markerEnd] === '(' || markers.includes(q.content[markerEnd]) || ['.', ')'].includes(q.content[markerEnd]) )) markerEnd++; 
          let end = q.content.length; 
          for (const otherM of markers) { 
            if (otherM === m) continue; 
            const e = findMarkerPos(otherM, markerEnd); 
            if (e !== -1 && e < end) end = e; 
          } 
          return q.content.substring(markerEnd, end).trim(); 
        }; 
        parts.k = extract('ক'); 
        parts.kh = extract('খ'); 
        parts.g = extract('গ'); 
        parts.gh = extract('ঘ'); 
      } else { 
        parts.main = q.content.trim(); 
      }
      const common = { type: q.type, imageUrl: q.imageUrl || '', section: q.section || '' };
      if (q.type === 'creative') return { ...common, stimulus: parts.main, qA: parts.k, qB: parts.kh, qC: parts.g, qD: parts.gh };
      if (q.type === 'mcq') return { ...common, mcqQuestion: parts.main, optA: parts.k, optB: parts.kh, optC: parts.g, optD: parts.gh };
      return { ...common, shortText: q.content };
    });

    const docId = editId || doc(collection(db, 'questions')).id;
    const data: any = { 
      ...meta, 
      content: stripDuplicateHighlightsFromHtml(documentContent),
      questions: formattedQuestions, 
      userId: user.uid, 
      updatedAt: serverTimestamp(), 
      isMcq: questions.some(q => q.type === 'mcq') 
    };
    if (!editId) data.createdAt = serverTimestamp();
    const ref = doc(db, 'questions', docId);
    setDoc(ref, data, { merge: true }).then(() => { 
      setSaving(false); 
      if (!editId) {
        const chList = selectedChapters.length > 0 ? selectedChapters : splitChapterList(meta.chapter);
        incrementChapterStat({ db, userId: user.uid, classId: meta.classId, subject: meta.subject, chapters: chList, field: 'savedQuestionsCount' }).then(() => emitChapterStatsUpdated());
      }
      toast({ title: "সফল!", description: "প্রশ্নপত্র সফলভাবে সেভ হয়েছে।" }); 
      if (!editId) router.replace(`/create-question?id=${docId}`); 
    }).catch(async () => { 
      setSaving(false); 
      errorEmitter.emit('permission-error', new FirestorePermissionError({ path: ref.path, operation: 'write', requestResourceData: data })); 
    });
  };

  const isEnglish = meta.subject?.toLowerCase().includes('english') || meta.subject?.toLowerCase().includes('ইংরেজি');

  const performClearCanvas = useCallback(() => {
    setQuestions([]);
    setQuestionsB([]);
    setDocumentContent('');
    setMeta(prev => ({ ...prev, content: '' }));
    if (contentEditableRef.current) {
      clearDuplicateHighlightsFromDom(contentEditableRef.current);
      contentEditableRef.current.innerHTML = '';
    }
    setHasCheckedDuplicates(false);
    setDuplicateCount(0);
    setDuplicateCardIds(new Set());
    setDuplicateCardGroups(new Map());
    setDuplicateCardPeerLabels(new Map());
    setDuplicateGroups([]);
    setOrderedDuplicateItems([]);
    setActiveDuplicateJumpIndex(0);
    setShowDuplicatePanel(false);
    setPulsingCardId(null);
    pendingDuplicateCheckRef.current = false;
    setClearConfirmOpen(false);
    toast({ title: 'ক্যানভাস পরিষ্কার করা হয়েছে ✓' });
  }, [toast]);

  const pulseDomElement = useCallback((el: HTMLElement | null) => {
    if (!el) return;
    if (pulseTimeoutRef.current !== null) {
      window.clearTimeout(pulseTimeoutRef.current);
    }
    contentEditableRef.current
      ?.querySelectorAll('.duplicate-question-pulse')
      .forEach((node) => node.classList.remove('duplicate-question-pulse'));
    // Force reflow so re-clicking the same chip replays the animation
    el.classList.remove('duplicate-question-pulse');
    void el.offsetWidth;
    el.classList.add('duplicate-question-pulse');
    pulseTimeoutRef.current = window.setTimeout(() => {
      el.classList.remove('duplicate-question-pulse');
    }, 1700);
  }, []);

  const jumpToDuplicateItem = useCallback((item: DuplicateItemInfo, jumpIdx?: number) => {
    if (typeof jumpIdx === 'number') {
      setActiveDuplicateJumpIndex(jumpIdx);
    }

    if (activeMainTab === 'editor' && contentEditableRef.current && typeof item.domIndex === 'number') {
      const target = contentEditableRef.current.querySelector<HTMLElement>(
        `[data-duplicate-index="${item.domIndex}"]`
      );
      if (target) {
        target.scrollIntoView({ behavior: 'smooth', block: 'center' });
        pulseDomElement(target);
      }
      return;
    }

    if (activeMainTab === 'cards' && item.cardId) {
      const safeId = item.cardId.replace(/"/g, '\\"');
      const target = document.querySelector<HTMLElement>(`[data-duplicate-card-id="${safeId}"]`);
      if (target) {
        target.scrollIntoView({ behavior: 'smooth', block: 'center' });
        setPulsingCardId(null);
        requestAnimationFrame(() => {
          setPulsingCardId(item.cardId || null);
          if (pulseTimeoutRef.current !== null) {
            window.clearTimeout(pulseTimeoutRef.current);
          }
          pulseTimeoutRef.current = window.setTimeout(() => {
            setPulsingCardId(null);
          }, 1700);
        });
      }
    }
  }, [activeMainTab, pulseDomElement]);

  const stepDuplicateJump = useCallback((delta: number) => {
    if (orderedDuplicateItems.length === 0) return;
    const total = orderedDuplicateItems.length;
    const nextIdx = (activeDuplicateJumpIndex + delta + total) % total;
    const target = orderedDuplicateItems[nextIdx];
    if (target) {
      jumpToDuplicateItem(target, nextIdx);
    }
  }, [orderedDuplicateItems, activeDuplicateJumpIndex, jumpToDuplicateItem]);

  useEffect(() => {
    return () => {
      if (pulseTimeoutRef.current !== null) {
        window.clearTimeout(pulseTimeoutRef.current);
      }
    };
  }, []);

  const reportDuplicateResult = useCallback((
    totalChecked: number,
    dupCount: number,
    groupCount: number,
    labels: string[]
  ) => {
    if (totalChecked === 0) {
      toast({
        title: 'চেক করার মতো কোনো প্রশ্ন নেই',
        description: 'এডিটরে আগে প্রশ্ন লিখুন বা যোগ করুন।'
      });
      return;
    }
    if (dupCount > 0) {
      const shownLabels = labels.slice(0, 8).join(', ');
      const extraMore = labels.length > 8 ? ` ও আরও ${toBengaliNumber(labels.length - 8)}টি` : '';
      toast({
        variant: 'destructive',
        title: 'ডুপ্লিকেট প্রশ্ন পাওয়া গেছে!',
        description: `মোট ${toBengaliNumber(dupCount)}টি প্রশ্ন (${toBengaliNumber(groupCount)}টি গ্রুপ) ডুপ্লিকেট হিসেবে লাল রঙে চিহ্নিত করা হয়েছে।${shownLabels ? ` (${shownLabels}${extraMore})` : ''}`
      });
    } else {
      toast({
        title: 'কোনো ডুপ্লিকেট প্রশ্ন পাওয়া যায়নি ✓',
        description: `মোট ${toBengaliNumber(totalChecked)}টি প্রশ্ন চেক করা হয়েছে — সব প্রশ্ন আলাদা।`
      });
    }
  }, [toast]);

  const runDuplicateCheckInCurrentView = useCallback((shouldNotify: boolean, shouldScroll: boolean) => {
    const activeList = activeSet === 'A' ? questions : questionsB;
    const listResult = findDuplicateQuestionsInList(activeList, { isEnglish, set: activeSet });
    setDuplicateCardIds(listResult.duplicateIds);
    setDuplicateCardGroups(listResult.groupById);
    setDuplicateCardPeerLabels(listResult.peerLabelsById);

    if (activeMainTab === 'editor' && contentEditableRef.current) {
      const domResult = findAndHighlightDuplicatesInDom(contentEditableRef.current, isEnglish);
      setHasCheckedDuplicates(true);
      setDuplicateCount(domResult.duplicateCount);
      setDuplicateGroups(domResult.duplicateGroups);
      setOrderedDuplicateItems(domResult.orderedItems);
      setActiveDuplicateJumpIndex((prev) =>
        domResult.orderedItems.length === 0 ? 0 : (shouldScroll ? 0 : Math.min(prev, domResult.orderedItems.length - 1))
      );
      if (shouldNotify) {
        setShowDuplicatePanel(domResult.duplicateCount > 0);
      } else if (domResult.duplicateCount === 0) {
        setShowDuplicatePanel(false);
      }
      if (shouldScroll && domResult.firstDuplicateElement) {
        domResult.firstDuplicateElement.scrollIntoView({ behavior: 'smooth', block: 'center' });
        pulseDomElement(domResult.firstDuplicateElement);
      }
      if (shouldNotify) {
        reportDuplicateResult(
          domResult.totalChecked,
          domResult.duplicateCount,
          domResult.duplicateGroupCount,
          domResult.duplicateLabels
        );
      }
      return;
    }

    if (activeMainTab === 'cards') {
      setHasCheckedDuplicates(true);
      setDuplicateCount(listResult.duplicateCount);
      setDuplicateGroups(listResult.duplicateGroups);
      setOrderedDuplicateItems(listResult.orderedItems);
      setActiveDuplicateJumpIndex((prev) =>
        listResult.orderedItems.length === 0 ? 0 : (shouldScroll ? 0 : Math.min(prev, listResult.orderedItems.length - 1))
      );
      if (shouldNotify) {
        setShowDuplicatePanel(listResult.duplicateCount > 0);
      } else if (listResult.duplicateCount === 0) {
        setShowDuplicatePanel(false);
      }
      if (shouldScroll && listResult.orderedItems[0]?.cardId) {
        const firstCardId = listResult.orderedItems[0].cardId;
        const safeId = firstCardId.replace(/"/g, '\\"');
        const firstCard = document.querySelector<HTMLElement>(`[data-duplicate-card-id="${safeId}"]`);
        firstCard?.scrollIntoView({ behavior: 'smooth', block: 'center' });
        setPulsingCardId(firstCardId);
        if (pulseTimeoutRef.current !== null) {
          window.clearTimeout(pulseTimeoutRef.current);
        }
        pulseTimeoutRef.current = window.setTimeout(() => setPulsingCardId(null), 1700);
      }
      if (shouldNotify) {
        const labels = listResult.orderedItems.map((item) => item.label);
        reportDuplicateResult(
          listResult.totalChecked,
          listResult.duplicateCount,
          listResult.duplicateGroupCount,
          labels
        );
      }
      return;
    }

    if (shouldNotify) {
      pendingDuplicateCheckRef.current = true;
      setHasCheckedDuplicates(true);
      setActiveMainTab('editor');
    }
  }, [activeMainTab, activeSet, questions, questionsB, isEnglish, reportDuplicateResult, pulseDomElement]);

  const handleCheckDuplicates = useCallback(() => {
    // If duplicates are already found and displayed in the current view, re-open the list and cycle to the next duplicate
    if (
      hasCheckedDuplicates &&
      duplicateCount > 0 &&
      orderedDuplicateItems.length > 0 &&
      (activeMainTab === 'editor' || activeMainTab === 'cards')
    ) {
      if (!showDuplicatePanel) {
        setShowDuplicatePanel(true);
        const current = orderedDuplicateItems[Math.min(activeDuplicateJumpIndex, orderedDuplicateItems.length - 1)];
        if (current) jumpToDuplicateItem(current, Math.min(activeDuplicateJumpIndex, orderedDuplicateItems.length - 1));
        return;
      }
      stepDuplicateJump(1);
      return;
    }
    runDuplicateCheckInCurrentView(true, true);
  }, [
    hasCheckedDuplicates,
    duplicateCount,
    orderedDuplicateItems,
    activeMainTab,
    showDuplicatePanel,
    activeDuplicateJumpIndex,
    jumpToDuplicateItem,
    stepDuplicateJump,
    runDuplicateCheckInCurrentView,
  ]);

  // Re-apply duplicate highlights cleanly when switching back to editor/cards after a check
  useEffect(() => {
    if (pendingDuplicateCheckRef.current && activeMainTab === 'editor') {
      const raf = requestAnimationFrame(() => {
        if (contentEditableRef.current) {
          pendingDuplicateCheckRef.current = false;
          runDuplicateCheckInCurrentView(true, true);
        }
      });
      return () => cancelAnimationFrame(raf);
    }
    if (!hasCheckedDuplicates) return;
    if (activeMainTab === 'editor' || activeMainTab === 'cards') {
      const raf = requestAnimationFrame(() => {
        runDuplicateCheckInCurrentView(false, false);
      });
      return () => cancelAnimationFrame(raf);
    }
  }, [activeMainTab, activeSet, hasCheckedDuplicates, runDuplicateCheckInCurrentView]);

  // Keep highlights & duplicate list alive after editor blur/input or question card edits
  useEffect(() => {
    if (!hasCheckedDuplicates) return;
    if (activeMainTab !== 'editor' && activeMainTab !== 'cards') return;
    const timer = window.setTimeout(() => {
      runDuplicateCheckInCurrentView(false, false);
    }, 180);
    return () => window.clearTimeout(timer);
  }, [documentContent, questions, questionsB, hasCheckedDuplicates, activeMainTab, runDuplicateCheckInCurrentView]);

  const handleSaveAndClearCanvas = async () => {
    setIsClearingWithSave(true);
    try {
      const saved = await handleSaveToQuestionBank();
      if (saved) performClearCanvas();
    } finally {
      setIsClearingWithSave(false);
    }
  };

  const handleGoToPrint = useCallback(() => {
    let contentToUse = stripDuplicateHighlightsFromHtml(meta.content || documentContent || '');
    if (contentEditableRef.current) {
      const currentHtml = stripDuplicateHighlightsFromHtml(contentEditableRef.current.innerHTML?.trim() || '');
      if (currentHtml && !currentHtml.includes('এখানে আপনার প্রশ্নপত্রের কন্টেন্ট সরাসরি লিখুন')) {
        contentToUse = currentHtml;
      }
    }
    if (!contentToUse && questions && questions.length > 0) {
      contentToUse = syncQuestionsToContent(questions, questionsB);
    }
    if ((!contentToUse || !contentToUse.trim()) && latestBoardQuestionsRef.current) {
      const boardData = latestBoardQuestionsRef.current;
      if (boardData.questions.length > 0) {
        setQuestions(boardData.questions);
        contentToUse = syncQuestionsToContent(boardData.questions, questionsB);
      } else if (boardData.rawText && boardData.rawText.trim()) {
        contentToUse = convertMarkdownTablesToHtml(boardData.rawText)
          .split(/\r?\n+/)
          .map(l => l.trim())
          .filter(Boolean)
          .map(l => /^<table\b/i.test(l) ? l : `<p style="margin: 0 0 6px 0;">${l}</p>`)
          .join('');
      }
      latestBoardQuestionsRef.current = null;
    }
    if (!contentToUse || !contentToUse.trim()) {
      contentToUse = '<p style="margin: 8px 0;"><br></p>';
    }
    setDocumentContent(contentToUse);
    setMeta(prev => ({ ...prev, content: contentToUse }));

    const p = new URLSearchParams(window.location.search);
    p.set('print', 'true');
    if (editId) p.set('id', editId);
    router.push(`${window.location.pathname}?${p.toString()}`);
  }, [questions, questionsB, syncQuestionsToContent, isEnglish, editId, router, meta, documentContent, appName]);

  // Free MS Word-like editing in the main editor without auto-numbering or auto-marks locking
  const handleEditorKeyDown = useCallback((_e: React.KeyboardEvent<HTMLDivElement>) => {
    // Allow normal MS Word Enter, Backspace, Delete, and free editing
  }, []);

  if (!userLoading && !canViewCreateQuestions) {
    return <PermissionNotice title="প্রশ্নপত্র তৈরি সেকশন দেখার অনুমতি নেই" />;
  }

  return (
    <div className="max-w-[1400px] mx-auto space-y-6 sm:space-y-8 px-2.5 sm:px-4 md:px-6 pb-36 sm:pb-16 font-kalpurush w-full max-w-full overflow-x-clip box-border">
      <div className={cn("no-print space-y-6 sm:space-y-8 w-full max-w-full overflow-x-clip", isPrintMode && "hidden")}>
        {/* Header */}
        <header className="flex flex-col xl:flex-row xl:items-center justify-between gap-4 border-b pb-4 w-full max-w-full">
          <div className="flex items-center gap-3 sm:gap-4">
            <div className="w-10 h-10 sm:w-12 sm:h-12 rounded-xl bg-indigo-600 text-white flex items-center justify-center shadow-sm shrink-0">
              <FileText className="w-5 h-5 sm:w-7 sm:h-7" />
            </div>
            <div>
              <h2 className="text-xl sm:text-2xl font-black text-indigo-950">প্রশ্নপত্র নির্মাতা ও লাইভ এডিটর</h2>
              <p className="text-[11px] sm:text-xs text-slate-500 font-bold mt-0.5">বোর্ড পরীক্ষার মানসম্পন্ন প্রশ্নপত্র তৈরি, এআই সহায়তা ও পূর্ণাঙ্গ ওয়ার্ড লেআউট</p>
            </div>
          </div>
          {/* Header Action Buttons: 2x2 large grid on mobile, clean inline row on tablet/desktop */}
          <div className="flex flex-col sm:flex-row sm:flex-wrap items-stretch sm:items-center gap-2 w-full xl:w-auto shrink-0">
            <Button 
              variant="ghost" 
              onClick={() => router.back()} 
              className="self-start sm:self-auto gap-1.5 font-bold h-9 sm:h-11 text-xs sm:text-sm px-3 justify-center text-slate-700 hover:bg-slate-100"
            >
              <ArrowLeft className="w-4 h-4 shrink-0" /> <span>ফিরে যান</span>
            </Button>

            <input type="file" ref={ocrInputRef} className="hidden" accept="image/*,application/pdf" onChange={handleOCR} />

            {/* Mobile-only: all action & AI buttons in a single scrollable row with equal size and distinct colors */}
            <div className="flex sm:hidden flex-nowrap items-center gap-2 overflow-x-auto no-scrollbar pb-1 w-full">
              {canCreateQuestions && (
              <Button 
                variant="default" 
                onClick={handleSaveToQuestionBank} 
                className="shrink-0 w-[148px] h-10 gap-1.5 font-bold bg-emerald-600 hover:bg-emerald-700 text-white text-xs px-2.5 justify-center shadow-sm whitespace-nowrap"
              >
                <BrainCircuit className="w-4 h-4 text-white shrink-0" /> <span>প্রশ্ন ব্যাংকে সেভ</span>
              </Button>
              )}
              {canUseAiQuestionGen && (
              <Button
                type="button"
                title="AI সহকারী (মান ও ধরণ নিয়ন্ত্রণ)"
                onClick={handleOpenAiAssistant}
                className="shrink-0 w-[148px] h-10 gap-1.5 font-bold bg-teal-600 hover:bg-teal-700 text-white text-xs px-2.5 justify-center shadow-sm whitespace-nowrap"
              >
                <Sparkles className="w-4 h-4 text-amber-300 shrink-0" /> <span>AI সহকারী</span>
              </Button>
              )}
              <Button
                type="button"
                title="বোর্ড প্রশ্ন ব্যাংক (AI)"
                onClick={() => setActiveMainTab('board')}
                className="shrink-0 w-[148px] h-10 gap-1.5 font-bold bg-amber-600 hover:bg-amber-700 text-white text-xs px-2.5 justify-center shadow-sm whitespace-nowrap"
              >
                <Award className="w-4 h-4 text-yellow-200 shrink-0" /> <span>বোর্ড ব্যাংক</span>
              </Button>
              <Button
                type="button"
                onClick={() => ocrInputRef.current?.click()}
                disabled={isScanning}
                className="shrink-0 w-[148px] h-10 gap-1.5 font-bold bg-rose-600 hover:bg-rose-700 text-white text-xs px-2.5 justify-center shadow-sm whitespace-nowrap"
              >
                {isScanning ? <Loader2 className="w-4 h-4 animate-spin text-white shrink-0" /> : <ScanText className="w-4 h-4 text-white shrink-0" />} <span>এআই প্রশ্ন স্ক্যান</span>
              </Button>
              {canUseAiQuestionGen && (
              <Button
                type="button"
                title="AI দিয়ে প্রশ্নপত্র তৈরি করুন"
                onClick={() => setAiModalOpen(true)}
                className="shrink-0 w-[148px] h-10 gap-1.5 font-bold bg-violet-600 hover:bg-violet-700 text-white text-xs px-2.5 justify-center shadow-sm whitespace-nowrap"
              >
                <BrainCircuit className="w-4 h-4 text-amber-300 shrink-0" /> <span>AI প্রশ্নপত্র</span>
              </Button>
              )}
              <Button 
                variant="default" 
                onClick={() => router.push('/question-bank')} 
                className="shrink-0 w-[148px] h-10 gap-1.5 font-bold bg-sky-600 hover:bg-sky-700 text-white text-xs px-2.5 justify-center shadow-sm whitespace-nowrap"
              >
                <span>📚</span> <span>প্রশ্ন ব্যাংক</span>
              </Button>
              <Button 
                variant="default" 
                onClick={handleGoToPrint} 
                className="shrink-0 w-[148px] h-10 gap-1.5 font-bold bg-indigo-600 hover:bg-indigo-700 text-white shadow-sm text-xs px-2.5 justify-center whitespace-nowrap"
              >
                <Printer className="w-4 h-4 text-white shrink-0" /> <span>প্রিন্ট ও পেজ লেআউট</span>
              </Button>
              <Button 
                variant="default" 
                onClick={() => router.push(editId ? `/omr-sheet?id=${editId}` : `/omr-sheet?count=${questions.length || 25}`)} 
                className="shrink-0 w-[148px] h-10 gap-1.5 font-bold bg-purple-600 hover:bg-purple-700 text-white text-xs px-2.5 justify-center shadow-sm whitespace-nowrap"
              >
                <CheckCircle2 className="w-4 h-4 text-white shrink-0" /> <span>OMR শিট</span>
              </Button>
              {editId && (
                <Button 
                  variant="default" 
                  onClick={() => router.push(`/online-exam?id=${editId}`)} 
                  className="shrink-0 w-[148px] h-10 gap-1.5 font-bold bg-cyan-600 hover:bg-cyan-700 text-white text-xs px-2.5 justify-center shadow-sm whitespace-nowrap"
                >
                  <GraduationCap className="w-4 h-4 text-white shrink-0" /> <span>অনলাইন পরীক্ষা</span>
                </Button>
              )}
            </div>

            {/* Desktop/Tablet: original clean header buttons only */}
            <div className="hidden sm:flex sm:flex-wrap sm:items-center gap-2">
              {canCreateQuestions && (
              <Button 
                variant="outline" 
                onClick={handleSaveToQuestionBank} 
                className="gap-1.5 font-bold border-indigo-300 text-indigo-800 bg-indigo-50/70 hover:bg-indigo-100 h-11 text-sm px-4 justify-center shadow-sm"
                title="বর্তমান প্রশ্নগুলো সেন্ট্রাল প্রশ্ন ব্যাংকে সেভ করুন"
              >
                <BrainCircuit className="w-4 h-4 text-indigo-600 shrink-0" /> <span>প্রশ্ন ব্যাংকে সেভ</span>
              </Button>
              )}
              <Button 
                variant="outline" 
                onClick={() => router.push('/question-bank')} 
                className="gap-1.5 font-bold border-indigo-200 text-indigo-700 hover:bg-indigo-50 h-11 text-sm px-4 justify-center shadow-sm"
              >
                <span>📚</span> <span>প্রশ্ন ব্যাংক</span>
              </Button>
              <Button 
                variant="default" 
                onClick={handleGoToPrint} 
                className="gap-1.5 font-bold bg-indigo-600 hover:bg-indigo-700 text-white shadow-sm h-11 text-sm px-4 justify-center"
              >
                <Printer className="w-4 h-4 shrink-0" /> <span>প্রিন্ট ও পেজ লেআউট</span>
              </Button>
              <Button 
                variant="outline" 
                onClick={() => router.push(editId ? `/omr-sheet?id=${editId}` : `/omr-sheet?count=${questions.length || 25}`)} 
                className="gap-1.5 font-bold border-purple-400 text-purple-700 hover:bg-purple-50 h-11 text-sm px-4 justify-center shadow-sm"
              >
                <CheckCircle2 className="w-4 h-4 text-purple-600 shrink-0" /> <span>OMR শিট</span>
              </Button>
              {editId && (
                <Button 
                  variant="outline" 
                  onClick={() => router.push(`/online-exam?id=${editId}`)} 
                  className="gap-1.5 font-bold border-emerald-500 text-emerald-700 hover:bg-emerald-50 h-11 text-sm px-4 justify-center shadow-sm"
                >
                  <GraduationCap className="w-4 h-4 text-emerald-600 shrink-0" /> <span>অনলাইন পরীক্ষা</span>
                </Button>
              )}
            </div>
          </div>
        </header>

        {/* 2-Column Layout: Left Sidebar + Right Main Editor Area */}
        <div className="flex flex-col lg:flex-row gap-6 lg:gap-8 items-start lg:h-[calc(100vh-150px)] lg:overflow-hidden">
          {/* Left Sidebar: Controls & AI Actions */}
          <aside className="w-full lg:w-80 shrink-0 space-y-6 lg:h-full lg:overflow-y-auto no-scrollbar pb-4">
            <Card className="shadow-md border-indigo-100 border-2">
              <CardHeader className="bg-indigo-50/60 border-b py-3 flex flex-row items-center justify-between gap-2">
                <CardTitle className="text-base flex items-center gap-2 font-bold text-indigo-900">
                  <FileText className="w-4 h-4 text-indigo-600" /> পরীক্ষার তথ্য ও এআই টুলস
                </CardTitle>
                <button
                  type="button"
                  onClick={() => setMobileInfoCollapsed(v => !v)}
                  className="sm:hidden text-xs font-black text-indigo-700 bg-white border border-indigo-200 px-2.5 py-1 rounded-lg shadow-xs shrink-0"
                >
                  {mobileInfoCollapsed ? 'দেখান ▼' : 'হাইড ▲'}
                </button>
              </CardHeader>
              <CardContent className={cn("pt-4 space-y-4", mobileInfoCollapsed && "hidden sm:block")}>
                <div className="hidden sm:block space-y-3">
                  <div className="grid grid-cols-3 gap-1.5">
                    {canUseAiQuestionGen && (
                    <Button
                      type="button"
                      title="AI দিয়ে প্রশ্নপত্র তৈরি করুন"
                      onClick={() => setAiModalOpen(true)}
                      className="w-full px-1.5 bg-gradient-to-r from-purple-600 via-indigo-600 to-blue-600 hover:from-purple-700 hover:to-indigo-700 text-white font-bold text-[11px] h-9 shadow-sm gap-1 whitespace-nowrap"
                    >
                      <BrainCircuit className="w-3.5 h-3.5 text-amber-300 shrink-0" /> AI প্রশ্নপত্র
                    </Button>
                    )}

                    {canUseAiQuestionGen && (
                    <Button
                      type="button"
                      title="AI সহকারী (মান ও ধরণ নিয়ন্ত্রণ)"
                      onClick={handleOpenAiAssistant}
                      className="w-full px-1.5 bg-gradient-to-r from-emerald-600 via-teal-600 to-indigo-700 hover:from-emerald-700 hover:to-indigo-800 text-white font-bold text-[11px] h-9 shadow-sm gap-1 whitespace-nowrap"
                    >
                      <Sparkles className="w-3.5 h-3.5 text-amber-300 shrink-0" /> AI সহকারী
                    </Button>
                    )}

                    <Button
                      type="button"
                      title="বোর্ড প্রশ্ন ব্যাংক (AI)"
                      onClick={() => setActiveMainTab('board')}
                      className="w-full px-1.5 bg-gradient-to-r from-amber-600 via-orange-600 to-amber-700 hover:from-amber-700 hover:to-orange-800 text-white font-bold text-[11px] h-9 shadow-sm gap-1 whitespace-nowrap"
                    >
                      <Award className="w-3.5 h-3.5 text-yellow-200 shrink-0" /> বোর্ড ব্যাংক
                    </Button>
                  </div>

                  <Button
                    type="button"
                    onClick={() => ocrInputRef.current?.click()}
                    disabled={isScanning}
                    variant="outline"
                    className="w-full font-bold text-xs h-9 border-emerald-200 text-emerald-800 hover:bg-emerald-50 gap-2"
                  >
                    {isScanning ? <Loader2 className="w-4 h-4 animate-spin text-emerald-600" /> : <ScanText className="w-4 h-4 text-emerald-600" />} এআই প্রশ্ন স্ক্যান (OCR)
                  </Button>
                </div>

                <div className="pt-2 sm:border-t space-y-3">
                  <div className="space-y-1">
                    <label className="text-xs font-bold text-slate-700">প্রতিষ্ঠানের নাম</label>
                    <Input 
                      value={meta.institution || ''} 
                      onChange={e => setMeta(prev => ({...prev, institution: e.target.value}))} 
                      className="h-8 text-xs font-bold" 
                    />
                  </div>
                  <div className="space-y-1">
                    <label className="text-xs font-bold text-slate-700">পরীক্ষার নাম</label>
                    <Select 
                      value={['সাপ্তাহিক পরীক্ষা', 'মাসিক পরীক্ষা', 'মডেল টেস্ট', '১ম সাময়িক পরীক্ষা', '২য় সাময়িক পরীক্ষা', 'অর্ধ-বার্ষিক পরীক্ষা', 'বার্ষিক পরীক্ষা', 'প্রাক-নির্বাচনি পরীক্ষা', 'নির্বাচনি (টেস্ট) পরীক্ষা', 'ক্লাস টেস্ট'].includes(meta.exam) ? meta.exam : 'custom'} 
                      onValueChange={v => {
                        if (v !== 'custom') setMeta(prev => ({...prev, exam: v}));
                        else setMeta(prev => ({...prev, exam: ''}));
                      }}
                    >
                      <SelectTrigger className="h-8 text-xs font-bold"><SelectValue placeholder="পরীক্ষা বেছে নিন" /></SelectTrigger>
                      <SelectContent>
                        <SelectItem value="সাপ্তাহিক পরীক্ষা" className="text-xs font-bold">সাপ্তাহিক পরীক্ষা</SelectItem>
                        <SelectItem value="মাসিক পরীক্ষা" className="text-xs font-bold">মাসিক পরীক্ষা</SelectItem>
                        <SelectItem value="মডেল টেস্ট" className="text-xs font-bold">মডেল টেস্ট</SelectItem>
                        <SelectItem value="১ম সাময়িক পরীক্ষা" className="text-xs font-bold">১ম সাময়িক পরীক্ষা</SelectItem>
                        <SelectItem value="২য় সাময়িক পরীক্ষা" className="text-xs font-bold">২য় সাময়িক পরীক্ষা</SelectItem>
                        <SelectItem value="অর্ধ-বার্ষিক পরীক্ষা" className="text-xs font-bold">অর্ধ-বার্ষিক পরীক্ষা</SelectItem>
                        <SelectItem value="বার্ষিক পরীক্ষা" className="text-xs font-bold">বার্ষিক পরীক্ষা</SelectItem>
                        <SelectItem value="প্রাক-নির্বাচনি পরীক্ষা" className="text-xs font-bold">প্রাক-নির্বাচনি পরীক্ষা</SelectItem>
                        <SelectItem value="নির্বাচনি (টেস্ট) পরীক্ষা" className="text-xs font-bold">নির্বাচনি (টেস্ট) পরীক্ষা</SelectItem>
                        <SelectItem value="ক্লাস টেস্ট" className="text-xs font-bold">ক্লাস টেস্ট</SelectItem>
                        <SelectItem value="custom" className="text-xs font-bold">কাস্টম নাম লিখুন...</SelectItem>
                      </SelectContent>
                    </Select>
                    {(!['সাপ্তাহিক পরীক্ষা', 'মাসিক পরীক্ষা', 'মডেল টেস্ট', '১ম সাময়িক পরীক্ষা', '২য় সাময়িক পরীক্ষা', 'অর্ধ-বার্ষিক পরীক্ষা', 'বার্ষিক পরীক্ষা', 'প্রাক-নির্বাচনি পরীক্ষা', 'নির্বাচনি (টেস্ট) পরীক্ষা', 'ক্লাস টেস্ট'].includes(meta.exam)) && (
                      <Input 
                        value={meta.exam || ''} 
                        onChange={e => setMeta(prev => ({...prev, exam: e.target.value}))} 
                        placeholder="কাস্টম পরীক্ষার নাম লিখুন..." 
                        className="h-8 text-xs font-bold mt-1" 
                      />
                    )}
                  </div>
                  <div className="space-y-1">
                    <label className="text-xs font-bold text-slate-700">শ্রেণি</label>
                    <Select onValueChange={v => setMeta(prev => ({...prev, classId: v}))} value={meta.classId ? String(meta.classId) : ''}>
                      <SelectTrigger className="h-8 text-xs font-bold"><SelectValue placeholder="শ্রেণি" /></SelectTrigger>
                      <SelectContent>{CLASSES.map(c => <SelectItem key={c.id} value={c.id} className="text-xs font-bold">{c.label} শ্রেণি</SelectItem>)}</SelectContent>
                    </Select>
                  </div>
                  <div className="space-y-1">
                    <label className="text-xs font-bold text-slate-700">বিষয়</label>
                    <Select onValueChange={v => setMeta(prev => ({...prev, subject: v}))} value={meta.subject || ''} disabled={!meta.classId}>
                      <SelectTrigger className="h-8 text-xs font-bold"><SelectValue placeholder="বিষয়" /></SelectTrigger>
                      <SelectContent>
                        {subjects.map(s => <SelectItem key={s} value={s} className="text-xs font-bold">{s}</SelectItem>)}
                        {meta.subject && !subjects.includes(meta.subject) && (
                          <SelectItem key={meta.subject} value={meta.subject} className="text-xs font-bold">{meta.subject}</SelectItem>
                        )}
                      </SelectContent>
                    </Select>
                  </div>
                  <div className="grid grid-cols-2 gap-2">
                    <div className="space-y-1">
                      <label className="text-xs font-bold text-slate-700">সময়</label>
                      <Input
                        value={meta.time || ''}
                        onChange={(e) => setMeta(prev => ({ ...prev, time: e.target.value }))}
                        placeholder="যেমন: ২ ঘণ্টা ৩০ মিনিট"
                        className="h-8 text-xs font-bold"
                      />
                    </div>
                    <div className="space-y-1">
                      <label className="text-xs font-bold text-slate-700">পূর্ণমান</label>
                      <Input
                        value={meta.totalMarks || ''}
                        onChange={(e) => setMeta(prev => ({ ...prev, totalMarks: e.target.value }))}
                        placeholder="যেমন: ১০০"
                        className="h-8 text-xs font-bold"
                      />
                    </div>
                  </div>
                  <label className="flex items-center gap-2 text-xs font-bold text-indigo-800 cursor-pointer select-none">
                    <Checkbox
                      checked={(meta as any).showTimeMarksInPrint !== false}
                      onCheckedChange={(c) => setMeta(prev => ({ ...prev, showTimeMarksInPrint: Boolean(c) }))}
                    />
                    <span>প্রিন্টে সময় ও পূর্ণমান দেখান</span>
                  </label>
                  <div className="space-y-1">
                    <div className="flex items-center justify-between">
                      <label className="text-xs font-bold text-slate-700">অধ্যায় নির্বাচন (একাধিক যুক্ত করুন)</label>
                      {chapters.length > 0 && (
                        <button
                          type="button"
                          onClick={() => {
                            if (selectedChapters.length === chapters.length) {
                              setSelectedChapters([]);
                              setMeta(prev => ({ ...prev, chapter: '' }));
                            } else {
                              setSelectedChapters([...chapters]);
                              setMeta(prev => ({ ...prev, chapter: chapters.join(', ') }));
                            }
                          }}
                          className="text-[10px] text-indigo-600 hover:underline font-bold"
                        >
                          {selectedChapters.length === chapters.length ? 'মুছুন' : 'সব অধ্যায়'}
                        </button>
                      )}
                    </div>
                    {chapters.length > 0 ? (
                      <div className="border border-slate-200 rounded-lg p-2 max-h-48 overflow-y-auto space-y-1 bg-slate-50/60">
                        {chapters.map(ch => {
                          const subChapters = getChapterSubItems(meta.classId, meta.subject, ch);
                          const { isParentSelected, selectedSubs, anySelected } = getParentChapterSelectionState(ch, subChapters, selectedChapters);
                          const isChecked = anySelected || Boolean(meta.chapter && meta.chapter.includes(ch));
                          const expandKey = `main:${meta.classId}:${meta.subject}:${ch}`;
                          const isExpanded = subChapters.length > 0 && (Boolean(expandedChapterKeys[expandKey]) || anySelected || Boolean(meta.chapter && meta.chapter.includes(ch)));
                          const isPartial = !isParentSelected && selectedSubs.length > 0 && selectedSubs.length < subChapters.length;
                          return (
                            <div key={ch} className="rounded transition-colors">
                              <div className="flex items-center gap-1.5 hover:bg-white p-1 rounded select-none">
                                <Checkbox
                                  checked={Boolean(isChecked)}
                                  onCheckedChange={() => {
                                    const updated = toggleParentChapterWithSubs(ch, subChapters, selectedChapters);
                                    setSelectedChapters(updated);
                                    setMeta(prev => ({ ...prev, chapter: updated.join(', ') }));
                                    if (!anySelected && subChapters.length > 0) {
                                      setExpandedChapterKeys(prev => ({ ...prev, [expandKey]: true }));
                                    }
                                  }}
                                />
                                <button
                                  type="button"
                                  onClick={() => {
                                    if (subChapters.length > 0) {
                                      toggleChapterExpanded(expandKey);
                                    } else {
                                      const updated = toggleParentChapterWithSubs(ch, subChapters, selectedChapters);
                                      setSelectedChapters(updated);
                                      setMeta(prev => ({ ...prev, chapter: updated.join(', ') }));
                                    }
                                  }}
                                  className="flex-1 flex items-center justify-between gap-1 text-left text-xs font-bold leading-tight text-slate-800 cursor-pointer"
                                >
                                  <span className="flex items-center gap-1.5">
                                    <span>{ch}</span>
                                    {isPartial && (
                                      <span className="text-[10px] font-black text-indigo-700 bg-indigo-50 border border-indigo-200 px-1 rounded">
                                        {selectedSubs.map(s => s.code).join(', ')}
                                      </span>
                                    )}
                                  </span>
                                  {subChapters.length > 0 && (
                                    <span className="inline-flex items-center gap-0.5 text-[10px] text-indigo-600 shrink-0">
                                      {isExpanded ? <ChevronDown className="w-3.5 h-3.5" /> : <ChevronRight className="w-3.5 h-3.5" />}
                                    </span>
                                  )}
                                </button>
                              </div>
                              {isExpanded && (
                                <div className="pl-6 pr-1 pb-1.5 pt-0.5 flex flex-wrap gap-1">
                                  {subChapters.map(sub => {
                                    const subChecked = isParentSelected || selectedChapters.includes(sub.fullLabel);
                                    return (
                                      <label
                                        key={sub.fullLabel}
                                        className={cn(
                                          "inline-flex items-center gap-1.5 px-2 py-1 rounded-md border text-[11px] font-bold cursor-pointer transition-colors select-none",
                                          subChecked
                                            ? "bg-indigo-50 border-indigo-400 text-indigo-900"
                                            : "bg-white border-slate-200 text-slate-700 hover:bg-indigo-50/50"
                                        )}
                                      >
                                        <Checkbox
                                          checked={subChecked}
                                          onCheckedChange={() => {
                                            const updated = toggleSubChapterItem(ch, subChapters, sub, selectedChapters);
                                            setSelectedChapters(updated);
                                            setMeta(prev => ({ ...prev, chapter: updated.join(', ') }));
                                          }}
                                          className="h-3.5 w-3.5"
                                        />
                                        <span>{sub.label}</span>
                                      </label>
                                    );
                                  })}
                                </div>
                              )}
                            </div>
                          );
                        })}
                      </div>
                    ) : null}
                    <Input 
                      value={meta.chapter || ''} 
                      onChange={e => {
                        setMeta(prev => ({ ...prev, chapter: e.target.value }));
                        setSelectedChapters(splitChapterList(e.target.value, meta.classId, meta.subject));
                      }} 
                      placeholder="যেমন: ১ম অধ্যায়, ২য় অধ্যায়..." 
                      className="h-8 text-xs font-bold mt-1" 
                    />
                  </div>
                  <ChapterStatsOverview
                    db={db}
                    userId={user?.uid}
                    classId={meta.classId}
                    subject={meta.subject}
                    chapters={selectedChapters.length > 0 ? selectedChapters : splitChapterList(meta.chapter)}
                  />
                </div>
              </CardContent>
            </Card>
          </aside>

          {/* Right Main Editor Area */}
          <div className="flex-1 min-w-0 space-y-6 w-full max-w-full lg:h-full lg:overflow-y-auto no-scrollbar pb-10">
            <Tabs value={activeMainTab} onValueChange={(v: any) => setActiveMainTab(v)} className="w-full max-w-full">
              {/* Shared Live Print-Style Layout Header with Editor / Cards / Code Tabs inside */}
              <Card className="shadow-lg border-2 border-slate-200 bg-slate-100/50 w-full max-w-full overflow-hidden rounded-2xl">
                <CardHeader className="py-2.5 px-3 sm:px-4 bg-white border-b space-y-2">
                  <div className="flex flex-wrap items-center justify-between gap-1.5 sm:gap-2">
                    <span className="text-xs sm:text-sm font-black text-slate-800 flex items-center gap-1.5">
                      📄 লাইভ প্রিন্ট-স্টাইল লেআউট
                    </span>
                    <div className="flex flex-wrap items-center gap-1.5">
                      <Button
                        type="button"
                        size="sm"
                        variant="outline"
                        onClick={handleCheckDuplicates}
                        className={cn(
                          "text-xs font-bold h-7 px-2.5 gap-1 shrink-0 transition-colors",
                          duplicateCount > 0
                            ? "bg-red-600 text-white border-red-600 hover:bg-red-700 hover:text-white"
                            : hasCheckedDuplicates
                              ? "text-emerald-700 border-emerald-300 bg-emerald-50 hover:bg-emerald-100"
                              : "text-amber-700 border-amber-300 bg-amber-50 hover:bg-amber-100"
                        )}
                        title={
                          duplicateCount > 0
                            ? 'ট্যাপ করলে প্রতিটি ডুপ্লিকেট প্রশ্নে একে একে নিয়ে যাবে'
                            : 'এডিটরে কোনো ডুপ্লিকেট প্রশ্ন আছে কিনা চেক করে লাল রঙে দেখাবে'
                        }
                      >
                        {duplicateCount > 0 ? (
                          <AlertTriangle className="w-3.5 h-3.5 shrink-0" />
                        ) : (
                          <Search className="w-3.5 h-3.5 shrink-0" />
                        )}
                        <span>
                          {duplicateCount > 0
                            ? `ডুপ্লিকেট (${toBengaliNumber(duplicateCount)})`
                            : 'ডুপ্লিকেট চেক'}
                        </span>
                      </Button>
                      <Button
                        type="button"
                        size="sm"
                        variant="outline"
                        onClick={() => setClearConfirmOpen(true)}
                        className="text-xs font-bold text-rose-600 border-rose-200 hover:bg-rose-50 h-7 px-2.5 gap-1 shrink-0"
                        title="ক্যানভাসের লেখা ক্লিয়ার করুন"
                      >
                        <Trash2 className="w-3.5 h-3.5" /> ক্লিয়ার
                      </Button>
                      <Button
                        size="sm"
                        variant="ghost"
                        onClick={handleGoToPrint}
                        className="text-xs font-bold text-indigo-700 hover:bg-indigo-50 h-7 px-2 shrink-0"
                      >
                        ওয়ার্ড ভিউ ↗
                      </Button>
                    </div>
                  </div>
                  <TabsList className="flex flex-nowrap overflow-x-auto no-scrollbar bg-slate-100 p-1 h-auto border border-slate-200 w-full rounded-xl gap-1.5 justify-start">
                    <TabsTrigger value="editor" className="shrink-0 w-[120px] h-9 sm:w-auto sm:h-9 py-1.5 px-2.5 sm:px-3 font-bold text-xs gap-1.5 bg-indigo-50 text-indigo-800 data-[state=active]:bg-indigo-600 data-[state=active]:text-white rounded-lg justify-center whitespace-nowrap">
                      <Eye className="w-3.5 h-3.5 shrink-0" /> লাইভ এডিটর
                    </TabsTrigger>
                    <TabsTrigger value="cards" className="shrink-0 w-[120px] h-9 sm:w-auto sm:h-9 py-1.5 px-2.5 sm:px-3 font-bold text-xs gap-1.5 bg-emerald-50 text-emerald-800 data-[state=active]:bg-emerald-600 data-[state=active]:text-white rounded-lg justify-center whitespace-nowrap">
                      <ListChecks className="w-3.5 h-3.5 shrink-0" /> কার্ড তালিকা ({toBengaliNumber(activeSet === 'A' ? questions.length : questionsB.length)})
                    </TabsTrigger>
                    <TabsTrigger value="raw_code" className="shrink-0 w-[120px] h-9 sm:w-auto sm:h-9 py-1.5 px-2.5 sm:px-3 font-bold text-xs gap-1.5 bg-purple-50 text-purple-800 data-[state=active]:bg-purple-600 data-[state=active]:text-white rounded-lg justify-center whitespace-nowrap">
                      <Code2 className="w-3.5 h-3.5 shrink-0" /> কোড ভিউ
                    </TabsTrigger>
                  </TabsList>

                  {hasCheckedDuplicates && duplicateCount > 0 && showDuplicatePanel && duplicateGroups.length > 0 && (activeMainTab === 'editor' || activeMainTab === 'cards') && (
                    <div className="no-print rounded-xl border border-red-200 bg-red-50/90 p-2.5 space-y-2 text-xs">
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <div className="flex items-center gap-1.5 font-black text-red-700 min-w-0">
                          <AlertTriangle className="w-3.5 h-3.5 shrink-0" />
                          <span className="leading-snug">
                            ডুপ্লিকেট প্রশ্ন: মোট {toBengaliNumber(duplicateCount)}টি ({toBengaliNumber(duplicateGroups.length)}টি গ্রুপ)
                          </span>
                        </div>
                        <div className="flex items-center gap-1 shrink-0">
                          {orderedDuplicateItems.length > 1 && (
                            <>
                              <span className="text-[11px] font-bold text-red-600 px-1">
                                {toBengaliNumber(Math.min(activeDuplicateJumpIndex, orderedDuplicateItems.length - 1) + 1)}/{toBengaliNumber(orderedDuplicateItems.length)}
                              </span>
                              <Button
                                type="button"
                                size="icon"
                                variant="outline"
                                onClick={() => stepDuplicateJump(-1)}
                                className="h-6 w-6 border-red-300 bg-white text-red-700 hover:bg-red-100"
                                title="আগের ডুপ্লিকেট প্রশ্ন"
                              >
                                <ChevronLeft className="w-3.5 h-3.5" />
                              </Button>
                              <Button
                                type="button"
                                size="icon"
                                variant="outline"
                                onClick={() => stepDuplicateJump(1)}
                                className="h-6 w-6 border-red-300 bg-white text-red-700 hover:bg-red-100"
                                title="পরের ডুপ্লিকেট প্রশ্ন"
                              >
                                <ChevronRight className="w-3.5 h-3.5" />
                              </Button>
                            </>
                          )}
                          <Button
                            type="button"
                            size="icon"
                            variant="ghost"
                            onClick={() => setShowDuplicatePanel(false)}
                            className="h-6 w-6 text-red-600 hover:bg-red-100 hover:text-red-800"
                            title="তালিকা লুকান"
                          >
                            <X className="w-3.5 h-3.5" />
                          </Button>
                        </div>
                      </div>

                      <div className="space-y-1.5 max-h-48 overflow-y-auto pr-0.5">
                        {duplicateGroups.map((group) => (
                          <div
                            key={group.groupNumber}
                            className="rounded-lg bg-white/95 border border-red-200 px-2.5 py-2 space-y-1.5"
                          >
                            <div className="flex flex-wrap items-center gap-1.5">
                              <span className="px-1.5 py-0.5 rounded-full bg-red-600 text-white text-[10px] font-black shrink-0">
                                {group.groupLabel}
                              </span>
                              <div className="flex flex-wrap items-center gap-1">
                                {group.items.map((item, idx) => {
                                  const jumpIdx = orderedDuplicateItems.findIndex((ord) =>
                                    activeMainTab === 'editor'
                                      ? ord.domIndex === item.domIndex
                                      : ord.cardId === item.cardId
                                  );
                                  const isActive = jumpIdx >= 0 && jumpIdx === activeDuplicateJumpIndex;
                                  return (
                                    <button
                                      key={`${group.groupNumber}-${item.label}-${idx}`}
                                      type="button"
                                      onClick={() => jumpToDuplicateItem(item, jumpIdx >= 0 ? jumpIdx : undefined)}
                                      className={cn(
                                        "px-2 py-0.5 rounded-md text-[11px] font-black border transition-colors cursor-pointer",
                                        isActive
                                          ? "bg-red-600 text-white border-red-700 shadow-xs"
                                          : "bg-red-50 text-red-700 border-red-300 hover:bg-red-100"
                                      )}
                                      title="এই প্রশ্নে সরাসরি যেতে ট্যাপ করুন"
                                    >
                                      {item.label}
                                    </button>
                                  );
                                })}
                              </div>
                            </div>
                            {group.preview && (
                              <p className="text-[11px] font-medium text-slate-600 truncate" title={group.preview}>
                                {group.preview}
                              </p>
                            )}
                          </div>
                        ))}
                      </div>

                      <p className="text-[10px] font-semibold text-red-600/90">
                        প্রশ্ন নম্বরে ট্যাপ করলে সরাসরি ওই প্রশ্নে চলে যাবে।
                      </p>
                    </div>
                  )}
                </CardHeader>

              {/* Tab 1: Live Visual Paper Editor */}
              <TabsContent value="editor" className="mt-0 space-y-4 w-full max-w-full">
                  <CardContent 
                    ref={paperContainerRef}
                    className="px-2.5 py-3 sm:p-6 md:p-8 flex justify-center w-full max-w-full overflow-hidden box-border"
                  >
                    {/* Visual A4 Paper Preview - 100% responsive on mobile, standard A4 on desktop */}
                    <div className="w-full min-w-0 max-w-full sm:max-w-[8.27in] bg-white rounded-xl shadow-md border-2 border-slate-300 p-2.5 sm:p-8 md:p-12 font-kalpurush min-h-[11in] text-slate-900 leading-relaxed text-sm transition-all overflow-hidden break-words box-border">
                      {/* Institutional Header */}
                      <div className="text-center border-b-2 border-black pb-3 mb-6 select-none">
                        <h1 className="font-black text-2xl text-black leading-tight uppercase tracking-wide">
                          {meta.institution || appName}
                        </h1>
                        <h2 className="text-base font-bold text-black mt-1 underline">
                          {meta.exam || 'পরীক্ষা'}
                        </h2>
                        <div className="flex justify-center items-center gap-4 sm:gap-8 text-xs font-bold mt-3 px-2 flex-wrap">
                          <span>শ্রেণি: {getClassLabel(meta.classId)}</span>
                          {questionsB.length > 0 && <span className="text-xs font-black border border-black px-2 py-0.5">সেট: ক (A)</span>}
                          <span>বিষয়: {meta.subject} {meta.chapter && `(${meta.chapter})`}</span>
                        </div>
                        {(meta as any).showTimeMarksInPrint !== false && (meta.time || meta.totalMarks) && (
                          <div className="flex justify-between items-center text-xs font-bold mt-1.5 px-2">
                            <span>{meta.time ? `সময়: ${meta.time}` : ''}</span>
                            <span>{meta.totalMarks ? `পূর্ণমান: ${meta.totalMarks}` : ''}</span>
                          </div>
                        )}
                      </div>

                      {/* ContentEditable Live Area */}
                      <div
                        ref={contentEditableRef}
                        contentEditable
                        suppressContentEditableWarning
                        onKeyDown={handleEditorKeyDown}
                        onInput={(e) => {
                          const newHtml = stripDuplicateHighlightsFromHtml(e.currentTarget.innerHTML);
                          setDocumentContent(newHtml);
                          setMeta(prev => ({ ...prev, content: newHtml }));
                        }}
                        onBlur={(e) => {
                          const newHtml = stripDuplicateHighlightsFromHtml(e.currentTarget.innerHTML);
                          setDocumentContent(newHtml);
                          setMeta(prev => ({ ...prev, content: newHtml }));
                        }}
                        className="outline-none focus:ring-2 focus:ring-indigo-300 rounded-lg p-3 min-h-[600px] space-y-3 prose max-w-none text-slate-900 leading-relaxed"
                        dangerouslySetInnerHTML={{
                          __html: formatMath(stripDirtyHtml(documentContent || '')) || '<p class="text-slate-400 italic">এখানে আপনার প্রশ্নপত্রের কন্টেন্ট সরাসরি লিখুন বা এআই দিয়ে স্বয়ংক্রিয়ভাবে তৈরি করুন...</p>'
                        }}
                      />
                    </div>
                  </CardContent>
              </TabsContent>

              {/* Tab 2: Item-by-item Cards View */}
              <TabsContent value="cards" className="mt-0 space-y-4">
                <Card className="shadow-md border-slate-200">
                  <CardHeader className="py-3 px-3 sm:px-6 bg-slate-50 border-b flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                    <div className="flex items-center gap-3">
                      <span className="text-xs sm:text-sm font-bold text-slate-800">সেট নির্বাচন:</span>
                      <div className="flex items-center gap-1 bg-white border border-slate-300 rounded-lg p-0.5">
                        <button
                          type="button"
                          onClick={() => setActiveSet('A')}
                          className={cn("px-3 py-1 text-xs font-black rounded-md transition-all", activeSet === 'A' ? "bg-indigo-600 text-white shadow" : "text-slate-600 hover:bg-slate-100")}
                        >সেট A</button>
                        <button
                          type="button"
                          onClick={() => setActiveSet('B')}
                          className={cn("px-3 py-1 text-xs font-black rounded-md transition-all", activeSet === 'B' ? "bg-indigo-600 text-white shadow" : "text-slate-600 hover:bg-slate-100")}
                        >সেট B</button>
                      </div>
                    </div>

                    <div className="flex flex-wrap items-center gap-2">
                      <Button
                        type="button"
                        onClick={handleGenerateRandomPaper}
                        disabled={randomGenerating}
                        size="sm"
                        className="bg-amber-600 hover:bg-amber-700 text-white font-bold text-xs h-8 gap-1.5"
                      >
                        {randomGenerating ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Shuffle className="w-3.5 h-3.5" />} র‍্যান্ডম প্রশ্ন তৈরি
                      </Button>
                      <Button variant="outline" size="sm" onClick={() => handleAddQuestion('creative')} className="h-8 border-indigo-500 text-indigo-700 font-bold text-xs">
                        <Plus className="w-3 h-3 mr-1" /> সৃজনশীল
                      </Button>
                      <Button variant="outline" size="sm" onClick={() => handleAddQuestion('short')} className="h-8 border-emerald-500 text-emerald-700 font-bold text-xs">
                        <Plus className="w-3 h-3 mr-1" /> সংক্ষিপ্ত
                      </Button>
                      <Button variant="outline" size="sm" onClick={() => handleAddQuestion('mcq')} className="h-8 border-orange-500 text-orange-600 font-bold text-xs">
                        <Plus className="w-3 h-3 mr-1" /> বহুনির্বাচনি
                      </Button>
                    </div>
                  </CardHeader>

                  <CardContent className="p-3 sm:p-6 space-y-4">
                    {(activeSet === 'A' ? questions : questionsB).length === 0 ? (
                      <div className="text-center py-16 text-slate-400">
                        <FileText className="w-12 h-12 mx-auto mb-2 opacity-40" />
                        <p className="font-bold text-base">কোনো প্রশ্ন কার্ড যোগ করা হয়নি।</p>
                        <p className="text-xs text-slate-500 mt-1">বাম পাশের AI বাটন বা ওপরের বাটন ব্যবহার করে প্রশ্ন যোগ করুন।</p>
                      </div>
                    ) : (
                      (activeSet === 'A' ? questions : questionsB).map((q, idx) => {
                        const isDuplicateCard = hasCheckedDuplicates && duplicateCardIds.has(q.id);
                        const dupGroup = isDuplicateCard ? duplicateCardGroups.get(q.id) : undefined;
                        const peerLabels = isDuplicateCard ? (duplicateCardPeerLabels.get(q.id) || []) : [];
                        const peerText = peerLabels.length > 0
                          ? ` • একই: ${peerLabels.slice(0, 3).join(', ')}${peerLabels.length > 3 ? ` +${toBengaliNumber(peerLabels.length - 3)}` : ''}`
                          : '';
                        return (
                        <Card
                          key={q.id}
                          data-duplicate-card={isDuplicateCard ? 'true' : undefined}
                          data-duplicate-card-id={isDuplicateCard ? q.id : undefined}
                          className={cn(
                            "relative border-l-4 shadow-xs transition-all",
                            isDuplicateCard
                              ? "border-2 border-red-500 border-l-4 border-l-red-600 bg-red-50/70"
                              : q.type === 'mcq'
                                ? 'border-l-orange-500'
                                : q.type === 'short'
                                  ? 'border-l-emerald-500'
                                  : 'border-l-indigo-600',
                            pulsingCardId === q.id && "ring-4 ring-red-400/80 ring-offset-2"
                          )}
                        >
                          <div className="absolute top-2 right-2 no-print flex gap-1">
                            <Button 
                              variant="ghost" 
                              size="icon" 
                              className="text-destructive h-8 w-8 hover:bg-red-50" 
                              onClick={() => {
                                if (activeSet === 'A') {
                                  const updated = questions.filter(item => item.id !== q.id);
                                  setQuestions(updated);
                                  syncQuestionsToContent(updated, questionsB);
                                } else {
                                  const updated = questionsB.filter(item => item.id !== q.id);
                                  setQuestionsB(updated);
                                  syncQuestionsToContent(questions, updated);
                                }
                              }}
                            >
                              <Trash2 className="w-4 h-4" />
                            </Button>
                          </div>
                          <CardContent className="pt-4 space-y-3">
                            <div className="flex flex-wrap items-center gap-2 pr-8">
                              <span className={cn("px-2 py-0.5 text-[10px] font-bold rounded", q.type === 'mcq' ? 'bg-orange-100 text-orange-700' : q.type === 'short' ? 'bg-emerald-100 text-emerald-700' : 'bg-indigo-100 text-indigo-700')}>
                                {q.type === 'mcq' ? 'বহুনির্বাচনি' : q.type === 'short' ? 'সংক্ষিপ্ত' : 'সৃজনশীল'}
                              </span>
                              <span className={cn("text-xs font-black", isDuplicateCard ? "text-red-700" : "text-slate-700")}>
                                প্রশ্ন নং: {isEnglish ? (idx + 1) : toBengaliNumber(idx + 1)}
                              </span>
                              {isDuplicateCard && (
                                <span className="px-2 py-0.5 text-[10px] font-black rounded-full bg-red-600 text-white">
                                  ডুপ্লিকেট{dupGroup ? ` #${toBengaliNumber(dupGroup)}` : ''}{peerText}
                                </span>
                              )}
                            </div>
                            <Textarea 
                              placeholder="উদ্দীপক ও প্রশ্ন ক. খ. গ. ঘ. সহ লিখুন..." 
                              value={q.content} 
                              onChange={e => {
                                const newContent = e.target.value;
                                if (activeSet === 'A') {
                                  const updated = questions.map(item => item.id === q.id ? { ...item, content: newContent } : item);
                                  setQuestions(updated);
                                  syncQuestionsToContent(updated, questionsB);
                                } else {
                                  const updated = questionsB.map(item => item.id === q.id ? { ...item, content: newContent } : item);
                                  setQuestionsB(updated);
                                  syncQuestionsToContent(questions, updated);
                                }
                              }} 
                              className={cn(
                                "min-h-[100px] text-xs font-bold leading-relaxed",
                                isDuplicateCard && "text-red-700 border-red-400 bg-white focus-visible:ring-red-400"
                              )} 
                            />
                            {q.diagramPrompt && (
                              <div
                                className="p-2.5 rounded-lg border-2 border-amber-300 bg-amber-50/70 space-y-2"
                                onPaste={(e) => {
                                  const items = e.clipboardData?.items;
                                  if (!items) return;
                                  for (let i = 0; i < items.length; i++) {
                                    if (items[i].type.startsWith('image/')) {
                                      const file = items[i].getAsFile();
                                      if (file) {
                                        e.preventDefault();
                                        handleImageFileForQuestion(q.id, file);
                                        return;
                                      }
                                    }
                                  }
                                }}
                              >
                                <div className="flex flex-wrap items-center justify-between gap-1.5">
                                  <span className="text-[11px] font-black text-amber-900 flex items-center gap-1">
                                    <Sparkles className="w-3.5 h-3.5 text-amber-600" /> Gemini / ChatGPT চিত্রের প্রম্পট:
                                  </span>
                                  <div className="flex flex-wrap items-center gap-1">
                                    <Button
                                      type="button"
                                      size="sm"
                                      variant="outline"
                                      onClick={() => {
                                        navigator.clipboard?.writeText(q.diagramPrompt || '');
                                        toast({ title: 'চিত্রের প্রম্পট কপি হয়েছে ✓', description: 'এখন Gemini বা ChatGPT-তে পেস্ট করে ছবি বানান।' });
                                      }}
                                      className="h-6 px-2 text-[10px] font-black border-amber-400 bg-white text-amber-900 hover:bg-amber-100 gap-1"
                                    >
                                      <Copy className="w-3 h-3" /> প্রম্পট কপি
                                    </Button>
                                    <label className="inline-flex items-center gap-1 h-6 px-2 rounded-md border border-indigo-400 bg-indigo-600 hover:bg-indigo-700 text-white text-[10px] font-black cursor-pointer">
                                      <ImageIcon className="w-3 h-3" /> ছবি সেট করুন
                                      <input
                                        type="file"
                                        accept="image/*"
                                        className="hidden"
                                        onChange={(e) => {
                                          const f = e.target.files?.[0];
                                          if (f) handleImageFileForQuestion(q.id, f);
                                          e.target.value = '';
                                        }}
                                      />
                                    </label>
                                    <Button
                                      type="button"
                                      size="sm"
                                      variant="outline"
                                      onClick={() => updateQuestionDiagramFields(q.id, { diagramPrompt: '' })}
                                      className="h-6 px-2 text-[10px] font-black border-rose-300 bg-white text-rose-700 hover:bg-rose-50 gap-1"
                                    >
                                      <Trash2 className="w-3 h-3" /> প্রম্পট মুছুন
                                    </Button>
                                  </div>
                                </div>
                                <Textarea
                                  value={q.diagramPrompt}
                                  onChange={(e) => updateQuestionDiagramFields(q.id, { diagramPrompt: e.target.value })}
                                  rows={3}
                                  className="text-[11px] font-bold bg-white border-amber-200 leading-relaxed"
                                />
                                <p className="text-[10px] font-bold text-amber-800">
                                  টিপস: তৈরি করা ছবিটি কপি করে এখানে ক্লিক করে <strong>Ctrl+V</strong> দিয়ে পেস্ট করলে বা 'ছবি সেট করুন' থেকে আপলোড করলে প্রম্পট স্বয়ংক্রিয়ভাবে মুছে ছবি সেট হয়ে যাবে।
                                </p>
                              </div>
                            )}
                            {q.imageUrl ? (
                              <div className="p-2 rounded-lg border border-indigo-100 bg-slate-50 flex flex-col items-center gap-1.5">
                                <img src={q.imageUrl} alt="প্রশ্নের চিত্র" className="max-h-36 object-contain" />
                                <div className="flex items-center gap-1.5">
                                  <label className="inline-flex items-center gap-1 h-6 px-2 rounded border border-indigo-300 bg-white hover:bg-indigo-50 text-indigo-800 text-[10px] font-black cursor-pointer">
                                    <ImageIcon className="w-3 h-3" /> ছবি বদলান
                                    <input
                                      type="file"
                                      accept="image/*"
                                      className="hidden"
                                      onChange={(e) => {
                                        const f = e.target.files?.[0];
                                        if (f) handleImageFileForQuestion(q.id, f);
                                        e.target.value = '';
                                      }}
                                    />
                                  </label>
                                  <Button
                                    type="button"
                                    size="sm"
                                    variant="outline"
                                    onClick={() => updateQuestionDiagramFields(q.id, { imageUrl: '' })}
                                    className="h-6 px-2 text-[10px] font-black border-rose-300 text-rose-700 bg-white hover:bg-rose-50 gap-1"
                                  >
                                    <Trash2 className="w-3 h-3" /> চিত্র মুছুন
                                  </Button>
                                </div>
                              </div>
                            ) : !q.diagramPrompt && (
                              <div className="flex justify-end">
                                <label className="inline-flex items-center gap-1 h-6 px-2 rounded border border-slate-200 bg-slate-50 hover:bg-indigo-50 text-slate-600 hover:text-indigo-800 text-[10px] font-bold cursor-pointer">
                                  <ImageIcon className="w-3 h-3" /> + ছবি যোগ করুন
                                  <input
                                    type="file"
                                    accept="image/*"
                                    className="hidden"
                                    onChange={(e) => {
                                      const f = e.target.files?.[0];
                                      if (f) handleImageFileForQuestion(q.id, f);
                                      e.target.value = '';
                                    }}
                                  />
                                </label>
                              </div>
                            )}
                          </CardContent>
                        </Card>
                        );
                      })
                    )}
                  </CardContent>
                </Card>
              </TabsContent>

              {/* Tab 3: Raw HTML Code */}
              <TabsContent value="raw_code" className="mt-0">
                <Card className="shadow-md bg-slate-900 border-slate-800">
                  <CardHeader className="py-2.5 px-4 border-b border-slate-800">
                    <span className="text-xs font-mono text-emerald-400 font-bold">HTML / Source Code View</span>
                  </CardHeader>
                  <CardContent className="p-4">
                    <Textarea
                      value={documentContent}
                      onChange={e => {
                        setDocumentContent(e.target.value);
                        setMeta(prev => ({ ...prev, content: e.target.value }));
                      }}
                      className="min-h-[550px] font-mono text-xs leading-relaxed text-emerald-300 bg-transparent border-none focus-visible:ring-0 p-0 resize-y"
                    />
                  </CardContent>
                </Card>
              </TabsContent>

              {/* Tab 4: Board Question Bank & AI Section */}
              <TabsContent value="board" className="mt-0 space-y-4">
                <BoardQuestionSection
                  defaultSubject={meta.subject}
                  defaultClassId={meta.classId}
                  onQuestionsGenerated={(genQuestions, rawText) => {
                    const converted: Question[] = (genQuestions || []).map(q => ({
                      id: Math.random().toString(36).substr(2, 9),
                      type: q.type,
                      content: q.content,
                      imageUrl: '',
                      isFromBank: true,
                      section: meta.currentSection,
                    }));
                    latestBoardQuestionsRef.current = { questions: converted, rawText };
                  }}
                  onInsertQuestions={(newQuestions, rawText) => {
                    latestBoardQuestionsRef.current = null;
                    const sourceQuestions = (newQuestions && newQuestions.length > 0)
                      ? newQuestions
                      : (rawText ? parseGeneratedQuestions(rawText) : []);
                    if (sourceQuestions.length > 0) {
                      const converted: Question[] = sourceQuestions.map(q => ({
                        id: Math.random().toString(36).substr(2, 9),
                        type: q.type,
                        content: q.content,
                        imageUrl: '',
                        isFromBank: true,
                        section: meta.currentSection,
                      }));
                      if (activeSet === 'B') {
                        const updatedB = [...questionsB, ...converted];
                        setQuestionsB(updatedB);
                        syncQuestionsToContent(questions, updatedB);
                      } else {
                        const updatedA = [...questions, ...converted];
                        setQuestions(updatedA);
                        syncQuestionsToContent(updatedA, questionsB);
                      }
                    } else if (rawText && rawText.trim()) {
                      const htmlParas = rawText.split(/\r?\n+/).map(l => l.trim()).filter(Boolean).map(l => `<p style="margin: 0 0 6px 0;">${l}</p>`).join('');
                      insertSnippet(htmlParas);
                    }
                    setActiveMainTab('editor');
                  }}
                />
              </TabsContent>
              </Card>
            </Tabs>

            {/* Bottom Actions */}
            <div className="flex flex-wrap items-center gap-4 pt-4 border-t">
              <Button onClick={handleGoToPrint} className="w-full sm:w-auto max-w-full gap-2 px-4 sm:px-8 py-2.5 h-auto min-h-[42px] font-black bg-indigo-600 hover:bg-indigo-700 text-white shadow-md text-xs sm:text-sm whitespace-normal text-center leading-tight">
                <Printer className="w-4 h-4 text-white shrink-0" /> <span>এডিটর ও প্রিন্ট প্রিভিউতে যান (সেভ ও PDF তৈরি) ↗</span>
              </Button>
            </div>
          </div>
        </div>

        {/* ── Dialog 1: AI Full Paper Generator Modal ── */}
        <Dialog open={aiModalOpen} onOpenChange={setAiModalOpen}>
          <DialogContent className="font-kalpurush max-w-md bg-white border-2 border-indigo-200">
            <DialogHeader>
              <DialogTitle className="text-lg font-black flex items-center gap-2 text-indigo-900">
                <BrainCircuit className="h-5 w-5 text-indigo-600" /> AI প্রশ্নপত্র জেনারেটর
              </DialogTitle>
            </DialogHeader>
            <div className="space-y-4 py-2">
              <p className="text-xs text-slate-600 font-bold">
                বোর্ড পরীক্ষার সিলেবাস অনুযায়ী স্বয়ংক্রিয়ভাবে মানসম্পন্ন প্রশ্ন তৈরি হবে।
              </p>
              <div className="space-y-2">
                <label className="text-xs font-bold text-slate-700">প্রশ্নের ধরণ</label>
                <Select value={aiType} onValueChange={(v: any) => setAiType(v)}>
                  <SelectTrigger className="h-9 font-bold text-xs"><SelectValue /></SelectTrigger>
                  <SelectContent>
                    {(() => {
                      const cat = getSubjectCategory(meta.subject || '');
                      if (cat === 'bangla_2nd') {
                        return (
                          <>
                            <SelectItem value="mcq">ব্যাকরণ বহুনির্বাচনি (MCQ + ৪টি অপশন)</SelectItem>
                            <SelectItem value="creative">নির্মিতি / রচনামূলক (সারাংশ, ভাবসম্প্রসারণ, পত্র, অনুচ্ছেদ, প্রবন্ধ)</SelectItem>
                            <SelectItem value="short">ব্যাকরণিক সংক্ষিপ্ত প্রশ্ন ও রূপান্তর</SelectItem>
                            <SelectItem value="mixed">পূর্ণাঙ্গ বাংলা ২য় মডেল সেট (ব্যাকরণ + নির্মিতি)</SelectItem>
                          </>
                        );
                      }
                      if (cat === 'bangla_1st') {
                        return (
                          <>
                            <SelectItem value="creative">সৃজনশীল প্রশ্ন (গদ্য / পদ্য / সহপাঠ উদ্দীপক + ক-ঘ)</SelectItem>
                            <SelectItem value="mcq">বহুনির্বাচনি (সাহিত্য ও ব্যাকরণভিত্তিক MCQ)</SelectItem>
                            <SelectItem value="short">জ্ঞান, অনুধাবন ও সংক্ষিপ্ত প্রশ্ন</SelectItem>
                            <SelectItem value="mixed">পূর্ণাঙ্গ বাংলা ১ম মডেল সেট (সৃজনশীল + MCQ)</SelectItem>
                          </>
                        );
                      }
                      if (cat === 'english_1st') {
                        return (
                          <>
                            <SelectItem value="creative">Seen Passage Reading Test (MCQ + Q&A + Gap Filling)</SelectItem>
                            <SelectItem value="short">Guided Writing (Paragraph / Story / Letter / Dialogue)</SelectItem>
                            <SelectItem value="mcq">Multiple Choice Questions (MCQ)</SelectItem>
                            <SelectItem value="mixed">Full Board Model Set (Seen + Unseen + Writing)</SelectItem>
                          </>
                        );
                      }
                      if (cat === 'english_2nd') {
                        return (
                          <>
                            <SelectItem value="creative">Composition (CV / Application / Paragraph / Report)</SelectItem>
                            <SelectItem value="short">Grammar Items (Right Forms, Narration, Transformation, Tags)</SelectItem>
                            <SelectItem value="mcq">MCQ / Short Grammar Test</SelectItem>
                            <SelectItem value="mixed">Full Board Model Set (Grammar 1-11 + Composition)</SelectItem>
                          </>
                        );
                      }
                      if (cat === 'math') {
                        return (
                          <>
                            <SelectItem value="creative">গণিত সৃজনশীল প্রশ্ন (উদ্দীপক + ক [২], খ [৪], গ [৪] = ১০)</SelectItem>
                            <SelectItem value="mcq">গণিত বহুনির্বাচনি (MCQ ও বহুপদী সমাপ্তিসূচক)</SelectItem>
                            <SelectItem value="short">সংক্ষিপ্ত প্রশ্ন ও মান নির্ণয়</SelectItem>
                            <SelectItem value="mixed">মিশ্রিত প্রশ্ন (সৃজনশীল ও MCQ)</SelectItem>
                          </>
                        );
                      }
                      return (
                        <>
                          <SelectItem value="creative">সৃজনশীল প্রশ্ন (উদ্দীপক + ক, খ, গ, ঘ)</SelectItem>
                          <SelectItem value="mcq">বহুনির্বাচনি (MCQ + ৪টি অপশন)</SelectItem>
                          <SelectItem value="short">সংক্ষিপ্ত ও জ্ঞানমূলক প্রশ্ন</SelectItem>
                          <SelectItem value="mixed">মিশ্রিত প্রশ্ন (সৃজনশীল ও MCQ)</SelectItem>
                        </>
                      );
                    })()}
                  </SelectContent>
                </Select>
              </div>
              <div className="space-y-2">
                <label className="text-xs font-bold text-slate-700">প্রশ্নের সংখ্যা</label>
                <Select value={String(aiCount)} onValueChange={(v) => setAiCount(Number(v))}>
                  <SelectTrigger className="h-9 font-bold text-xs"><SelectValue /></SelectTrigger>
                  <SelectContent>
                    <SelectItem value="1">১টি প্রশ্ন</SelectItem>
                    <SelectItem value="2">২টি প্রশ্ন</SelectItem>
                    <SelectItem value="3">৩টি প্রশ্ন (স্ট্যান্ডার্ড)</SelectItem>
                    <SelectItem value="5">৫টি প্রশ্ন</SelectItem>
                    <SelectItem value="10">১০টি প্রশ্ন</SelectItem>
                  </SelectContent>
                </Select>
              </div>
              <div className="space-y-2">
                <label className="text-xs font-bold text-slate-700">কাঠিন্যের মান (Difficulty)</label>
                <Select value={aiDifficulty} onValueChange={(v: any) => setAiDifficulty(v)}>
                  <SelectTrigger className="h-9 font-bold text-xs"><SelectValue /></SelectTrigger>
                  <SelectContent>
                    <SelectItem value="easy">🟢 সহজ মান (Easy - মূল বই ও সংজ্ঞা)</SelectItem>
                    <SelectItem value="medium">🟡 মধ্যম মান (Medium - বোর্ড আদর্শ)</SelectItem>
                    <SelectItem value="hard">🔴 কঠিন মান (Hard - উচ্চতর বিশ্লেষণ)</SelectItem>
                    <SelectItem value="mixed">🟣 মিশ্র বোর্ড মান (২০% সহজ, ৩০% মধ্যম, ৫০% কঠিন)</SelectItem>
                  </SelectContent>
                </Select>
              </div>
              {mainModalBoardSpecs && (
                <div className="space-y-1.5 bg-indigo-50/50 p-2.5 rounded-xl border border-indigo-200 max-h-48 overflow-y-auto">
                  <div className="flex items-center justify-between">
                    <span className="text-[11px] font-black text-indigo-950">বোর্ড প্রশ্ন আইটেম (একাধিক বাছাই ও সংখ্যা দিন)</span>
                    {Object.keys(aiBoardSelection).length > 0 && (
                      <button type="button" onClick={() => setAiBoardSelection({})} className="text-[10px] font-bold text-rose-600 hover:underline">রিসেট</button>
                    )}
                  </div>
                  {mainModalBoardSpecs.map(spec => {
                    const checked = (aiBoardSelection[spec.id] || 0) > 0;
                    return (
                      <div key={spec.id} className="flex items-center justify-between gap-2 text-xs py-0.5">
                        <label className="flex items-center gap-1.5 cursor-pointer flex-1 min-w-0">
                          <Checkbox
                            checked={checked}
                            onCheckedChange={(c) => {
                              setAiBoardSelection(prev => {
                                const next = { ...prev };
                                if (c) next[spec.id] = spec.defaultCount;
                                else delete next[spec.id];
                                return next;
                              });
                            }}
                          />
                          <span className="font-bold text-slate-800 truncate" title={spec.label}>{spec.label}</span>
                        </label>
                        {checked && (
                          <Input
                            type="number"
                            min={1}
                            max={30}
                            value={aiBoardSelection[spec.id]}
                            onChange={(e) => setAiBoardSelection(prev => ({ ...prev, [spec.id]: Math.max(1, parseInt(e.target.value) || 1) }))}
                            className="h-6 w-12 text-center font-bold text-[11px] p-0 bg-white"
                          />
                        )}
                      </div>
                    );
                  })}
                </div>
              )}
              {!isPaperLanguageSubject && (
                <div className="p-2.5 rounded-lg border border-indigo-200 bg-indigo-50/40 space-y-2">
                  <label className="flex items-start gap-2 cursor-pointer select-none">
                    <Checkbox
                      checked={aiIncludeDiagrams}
                      onCheckedChange={(c) => {
                        const checked = !!c;
                        setAiIncludeDiagrams(checked);
                        if (checked && aiDiagramTypes.length === 0) {
                          setAiDiagramTypes(['creative']);
                        }
                      }}
                      className="mt-0.5"
                    />
                    <span className="text-xs font-black text-indigo-950 leading-snug">
                      🖼️ চিত্রসহ প্রশ্ন যোগ করুন (উপরের সংখ্যার সাথে অতিরিক্ত যোগ হবে)
                    </span>
                  </label>
                  {aiIncludeDiagrams && (
                    <div className="space-y-1.5 pl-1 pt-2 border-t border-indigo-200/70">
                      <span className="text-[11px] font-bold text-slate-700 block">কোন ধরনের প্রশ্নে কয়টি চিত্রসহ প্রশ্ন যোগ হবে:</span>
                      {([
                        { key: 'creative', label: 'সৃজনশীল (CQ)' },
                        { key: 'mcq', label: 'বহুনির্বাচনী (MCQ)' },
                        { key: 'short', label: 'সংক্ষিপ্ত প্রশ্ন' },
                      ] as const).map(opt => {
                        const active = aiDiagramTypes.includes(opt.key);
                        const cnt = aiDiagramCounts[opt.key];
                        return (
                          <div
                            key={opt.key}
                            className={cn(
                              "flex items-center justify-between gap-2 px-2 py-1.5 rounded-md border",
                              active ? "bg-white border-indigo-300" : "bg-white/50 border-slate-200"
                            )}
                          >
                            <label className="flex items-center gap-1.5 text-[11px] font-black text-indigo-900 cursor-pointer select-none">
                              <Checkbox
                                checked={active}
                                onCheckedChange={(c) => {
                                  setAiDiagramTypes(prev =>
                                    c
                                      ? Array.from(new Set([...prev, opt.key]))
                                      : prev.filter(x => x !== opt.key)
                                  );
                                }}
                              />
                              <span>{opt.label}</span>
                            </label>
                            {active && (
                              <div className="flex items-center gap-1">
                                <Button
                                  type="button"
                                  variant="outline"
                                  size="icon"
                                  className="h-6 w-6 border-indigo-200"
                                  onClick={() => setAiDiagramCounts(prev => ({ ...prev, [opt.key]: Math.max(1, prev[opt.key] - 1) }))}
                                >
                                  <Minus className="w-3 h-3 text-indigo-700" />
                                </Button>
                                <Input
                                  type="number"
                                  min={1}
                                  max={20}
                                  value={cnt}
                                  onChange={(e) => {
                                    const val = Math.max(1, Math.min(20, parseInt(e.target.value, 10) || 1));
                                    setAiDiagramCounts(prev => ({ ...prev, [opt.key]: val }));
                                  }}
                                  className="h-6 w-10 text-center font-bold text-xs p-0 border-indigo-200 bg-white"
                                />
                                <Button
                                  type="button"
                                  variant="outline"
                                  size="icon"
                                  className="h-6 w-6 border-indigo-200"
                                  onClick={() => setAiDiagramCounts(prev => ({ ...prev, [opt.key]: Math.min(20, prev[opt.key] + 1) }))}
                                >
                                  <Plus className="w-3 h-3 text-indigo-700" />
                                </Button>
                                <span className="text-[11px] font-bold text-slate-500 ml-0.5">টি</span>
                              </div>
                            )}
                          </div>
                        );
                      })}
                      <label className="flex items-start gap-2 p-2 rounded-md border border-amber-300 bg-amber-50/80 cursor-pointer select-none">
                        <Checkbox
                          checked={aiDiagramPromptOnly}
                          onCheckedChange={(c) => setAiDiagramPromptOnly(!!c)}
                          className="mt-0.5"
                        />
                        <span className="text-[11px] font-black text-amber-950 leading-snug">
                          ✨ চিত্রের বদলে Gemini/ChatGPT ছবির প্রম্পট দিন (নিজে ছবি বানিয়ে সেট করার জন্য)
                        </span>
                      </label>
                      {totalPaperDiagramQuestionsCount > 0 && (
                        <p className="text-[11px] font-black text-indigo-800 bg-indigo-100/80 rounded-md px-2 py-1 text-center">
                          সাধারণ: {toBengaliNumber(aiCount)}টি + চিত্রসহ: {toBengaliNumber(totalPaperDiagramQuestionsCount)}টি = মোট {toBengaliNumber(aiCount + totalPaperDiagramQuestionsCount)}টি প্রশ্ন তৈরি হবে
                        </p>
                      )}
                    </div>
                  )}
                </div>
              )}
              <label className="flex items-center gap-2 p-2.5 rounded-lg border border-emerald-200 bg-emerald-50/50 cursor-pointer select-none">
                <Checkbox checked={aiIncludeAnswers} onCheckedChange={(c) => setAiIncludeAnswers(!!c)} />
                <span className="text-xs font-black text-emerald-950">
                  ✅ উত্তরসহ তৈরি করুন (সহজ ভাষায় ও পূর্ণ নম্বর উপযোগী সংক্ষিপ্ত উত্তর)
                </span>
              </label>
              <div className="space-y-2">
                <label className="text-xs font-bold text-slate-700">নির্দিষ্ট টপিক বা ফোকাস এরিয়া (ঐচ্ছিক)</label>
                <Input
                  placeholder="যেমন: বল ও গতির সমীকরণ, নিউটনের ২য় সূত্র, বা কোনো বিশেষ নির্দেশনা..."
                  value={aiTopic}
                  onChange={(e) => setAiTopic(e.target.value)}
                  className="h-9 text-xs font-bold"
                />
              </div>
            </div>
            <DialogFooter className="gap-2 sm:gap-0">
              <Button variant="outline" size="sm" onClick={() => setAiModalOpen(false)}>বাতিল</Button>
              <Button
                onClick={handleGenerateAiQuestions}
                disabled={aiGenerating}
                className="bg-indigo-600 hover:bg-indigo-700 text-white font-black text-xs"
              >
                {aiGenerating ? (
                  <>
                    <Loader2 className="h-3.5 w-3.5 mr-1.5 animate-spin" /> তৈরি হচ্ছে...
                  </>
                ) : totalPaperDiagramQuestionsCount > 0 ? (
                  `মোট ${toBengaliNumber(aiCount + totalPaperDiagramQuestionsCount)}টি প্রশ্ন তৈরি করুন (${toBengaliNumber(aiCount)}+${toBengaliNumber(totalPaperDiagramQuestionsCount)})`
                ) : (
                  'প্রশ্ন তৈরি করুন'
                )}
              </Button>
            </DialogFooter>
          </DialogContent>
        </Dialog>

        {/* ── Dialog 2: AI Multi-type & Difficulty Assistant Modal ── */}
        <Dialog open={aiAssistantOpen} onOpenChange={setAiAssistantOpen}>
          <DialogContent className="font-kalpurush max-w-2xl flex flex-col overflow-hidden bg-white border-2 border-purple-200 p-4 sm:p-5 z-[160]" style={{ maxHeight: 'calc(100vh - 110px)' }}>
            <DialogHeader className="shrink-0 border-b pb-2.5">
              <DialogTitle className="text-lg font-black flex items-center gap-2 text-purple-950">
                <Sparkles className="h-5 w-5 text-amber-500 animate-spin" /> AI সহকারী — উন্নত প্রশ্নমালা ও মান নিয়ন্ত্রণ
              </DialogTitle>
              <p className="text-xs text-slate-600 font-bold mt-1">
                নির্দিষ্ট অধ্যায়, টপিক, কাঠিন্য মান (সহজ/মধ্যম/কঠিন) এবং প্রশ্নের ধরণ অনুযায়ী মানসম্পন্ন প্রশ্ন তৈরি করুন।
              </p>
            </DialogHeader>

            <div className="flex-1 min-h-0 overflow-y-auto custom-scrollbar pr-1 space-y-4 py-3">
              {/* Class & Subject */}
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div className="space-y-1">
                  <label className="text-xs font-black text-slate-700">শ্রেণি</label>
                  <Select
                    value={aiAssistantClassId}
                    onValueChange={(val) => {
                      setAiAssistantClassId(val);
                      const availableSubs = getSubjectsForClass(val);
                      if (availableSubs.length > 0) {
                        setAiAssistantSubject(availableSubs[0]);
                        const chaps = getChaptersForSubject(val, availableSubs[0]);
                        if (chaps.length > 0) setAiAssistantChapter(chaps[0]);
                      }
                    }}
                  >
                    <SelectTrigger className="h-9 font-bold text-xs bg-slate-50 border-purple-200"><SelectValue /></SelectTrigger>
                    <SelectContent className="z-[200]">
                      {CLASSES.map((c) => (
                        <SelectItem key={c.id} value={c.id} className="font-bold text-xs">{c.label} শ্রেণি</SelectItem>
                      ))}
                    </SelectContent>
                  </Select>
                </div>
                <div className="space-y-1">
                  <label className="text-xs font-black text-slate-700">বিষয়</label>
                  <Select
                    value={aiAssistantSubject}
                    onValueChange={(val) => {
                      setAiAssistantSubject(val);
                      const chaps = getChaptersForSubject(aiAssistantClassId, val);
                      if (chaps.length > 0) setAiAssistantChapter(chaps[0]);
                    }}
                  >
                    <SelectTrigger className="h-9 font-bold text-xs bg-slate-50 border-purple-200"><SelectValue /></SelectTrigger>
                    <SelectContent className="z-[200]">
                      {getSubjectsForClass(aiAssistantClassId).map((s) => (
                        <SelectItem key={s} value={s} className="font-bold text-xs">{s}</SelectItem>
                      ))}
                    </SelectContent>
                  </Select>
                </div>
              </div>

              {/* Chapter & Difficulty */}
              <div className={cn("grid grid-cols-1 gap-3", getSubjectCategory(aiAssistantSubject || '') !== 'english_1st' && "sm:grid-cols-2")}>
                {getSubjectCategory(aiAssistantSubject || '') !== 'english_1st' && (
                <div className="space-y-1">
                  <div className="flex items-center justify-between">
                    <label className="text-xs font-black text-slate-700">📖 অধ্যায় নির্বাচন (একসাথে একাধিক সম্ভব)</label>
                    {getChaptersForSubject(aiAssistantClassId, aiAssistantSubject).length > 0 && (
                      <button
                        type="button"
                        onClick={() => {
                          const allCh = getChaptersForSubject(aiAssistantClassId, aiAssistantSubject);
                          if (aiAssistantChapters.length === allCh.length) {
                            setAiAssistantChapters([]);
                            setAiAssistantChapter('');
                          } else {
                            setAiAssistantChapters([...allCh]);
                            setAiAssistantChapter(allCh.join(', '));
                          }
                        }}
                        className="text-[10px] text-purple-700 hover:underline font-bold"
                      >
                        {aiAssistantChapters.length === getChaptersForSubject(aiAssistantClassId, aiAssistantSubject).length ? 'মুছুন' : 'সব অধ্যায়'}
                      </button>
                    )}
                  </div>
                  {getChaptersForSubject(aiAssistantClassId, aiAssistantSubject).length > 0 ? (
                    <div className="border border-purple-200 rounded-lg p-2 max-h-52 overflow-y-auto space-y-1 bg-slate-50">
                      {getChaptersForSubject(aiAssistantClassId, aiAssistantSubject).map(ch => {
                        const subChapters = getChapterSubItems(aiAssistantClassId, aiAssistantSubject, ch);
                        const { isParentSelected, selectedSubs, anySelected } = getParentChapterSelectionState(ch, subChapters, aiAssistantChapters);
                        const isChecked = anySelected || Boolean(aiAssistantChapter && aiAssistantChapter.includes(ch));
                        const expandKey = `ai:${aiAssistantClassId}:${aiAssistantSubject}:${ch}`;
                        const isExpanded = subChapters.length > 0 && (Boolean(expandedChapterKeys[expandKey]) || anySelected || Boolean(aiAssistantChapter && aiAssistantChapter.includes(ch)));
                        const isPartial = !isParentSelected && selectedSubs.length > 0 && selectedSubs.length < subChapters.length;
                        return (
                          <div key={ch} className="rounded transition-colors">
                            <div className="flex items-center gap-1.5 hover:bg-purple-50 p-1 rounded select-none">
                              <Checkbox
                                checked={Boolean(isChecked)}
                                onCheckedChange={() => {
                                  const updated = toggleParentChapterWithSubs(ch, subChapters, aiAssistantChapters);
                                  setAiAssistantChapters(updated);
                                  setAiAssistantChapter(updated.join(', '));
                                  if (!anySelected && subChapters.length > 0) {
                                    setExpandedChapterKeys(prev => ({ ...prev, [expandKey]: true }));
                                  }
                                }}
                              />
                              <button
                                type="button"
                                onClick={() => {
                                  if (subChapters.length > 0) {
                                    toggleChapterExpanded(expandKey);
                                  } else {
                                    const updated = toggleParentChapterWithSubs(ch, subChapters, aiAssistantChapters);
                                    setAiAssistantChapters(updated);
                                    setAiAssistantChapter(updated.join(', '));
                                  }
                                }}
                                className="flex-1 flex items-center justify-between gap-1 text-left text-xs font-bold leading-tight text-slate-800 cursor-pointer"
                              >
                                <span className="flex items-center gap-1.5">
                                  <span>{ch}</span>
                                  {isPartial && (
                                    <span className="text-[10px] font-black text-purple-700 bg-purple-100 border border-purple-200 px-1 rounded">
                                      {selectedSubs.map(s => s.code).join(', ')}
                                    </span>
                                  )}
                                </span>
                                {subChapters.length > 0 && (
                                  <span className="inline-flex items-center gap-0.5 text-[10px] text-purple-700 shrink-0">
                                    {isExpanded ? <ChevronDown className="w-3.5 h-3.5" /> : <ChevronRight className="w-3.5 h-3.5" />}
                                  </span>
                                )}
                              </button>
                            </div>
                            {isExpanded && (
                              <div className="pl-6 pr-1 pb-1.5 pt-0.5 flex flex-wrap gap-1">
                                {subChapters.map(sub => {
                                  const subChecked = isParentSelected || aiAssistantChapters.includes(sub.fullLabel);
                                  return (
                                    <label
                                      key={sub.fullLabel}
                                      className={cn(
                                        "inline-flex items-center gap-1.5 px-2 py-1 rounded-md border text-[11px] font-bold cursor-pointer transition-colors select-none",
                                        subChecked
                                          ? "bg-purple-100 border-purple-400 text-purple-950"
                                          : "bg-white border-purple-200 text-slate-700 hover:bg-purple-50"
                                      )}
                                    >
                                      <Checkbox
                                        checked={subChecked}
                                        onCheckedChange={() => {
                                          const updated = toggleSubChapterItem(ch, subChapters, sub, aiAssistantChapters);
                                          setAiAssistantChapters(updated);
                                          setAiAssistantChapter(updated.join(', '));
                                        }}
                                        className="h-3.5 w-3.5"
                                      />
                                      <span>{sub.label}</span>
                                    </label>
                                  );
                                })}
                              </div>
                            )}
                          </div>
                        );
                      })}
                    </div>
                  ) : null}
                  <Input
                    placeholder="অধ্যায়ের নাম বা নম্বর লিখুন..."
                    value={aiAssistantChapter}
                    onChange={e => {
                      setAiAssistantChapter(e.target.value);
                      setAiAssistantChapters(splitChapterList(e.target.value, aiAssistantClassId, aiAssistantSubject));
                    }}
                    className="h-8 font-bold text-xs bg-slate-50 border-purple-200 mt-1"
                  />
                  <ChapterStatsOverview
                    db={db}
                    userId={user?.uid}
                    classId={aiAssistantClassId}
                    subject={aiAssistantSubject}
                    chapters={aiAssistantChapters.length > 0 ? aiAssistantChapters : splitChapterList(aiAssistantChapter)}
                    compact
                  />
                </div>
                )}

                <div className="space-y-1.5">
                  <div className="flex items-center justify-between gap-2">
                    <label className="text-xs font-black text-slate-700">🎯 প্রশ্নের কাঠিন্য মান (Difficulty) <span className="text-rose-600">*</span></label>
                    <span className="text-[10px] font-bold text-purple-700">বাধ্যতামূলক (টিক দিন)</span>
                  </div>
                  <div className="space-y-1.5">
                    {([
                      { key: 'easy', label: '🟢 সহজ মান (Easy - মূল বই ও সংজ্ঞা)' },
                      { key: 'medium', label: '🟡 মধ্যম মান (Medium - বোর্ড পরীক্ষার আদর্শ মান)' },
                      { key: 'hard', label: '🔴 কঠিন মান (Hard - উচ্চতর চিন্তন ও বিশ্লেষণ)' },
                      { key: 'mixed', label: '🟣 বোর্ড স্ট্যান্ডার্ড মিশ্র (সহজ ২০%, মধ্যম ৩০%, কঠিন ৫০%)' },
                    ] as const).map(opt => {
                      const isChecked =
                        opt.key === 'mixed'
                          ? aiAssistantDifficulty === 'mixed' && aiAssistantDifficultyLevels.length === 0
                          : aiAssistantDifficultyLevels.includes(opt.key);
                      const handleToggle = () => {
                        if (opt.key === 'mixed') {
                          setAiAssistantDifficulty('mixed');
                          setAiAssistantDifficultyLevels([]);
                          return;
                        }
                        const lvl = opt.key;
                        setAiAssistantDifficultyLevels(prev => {
                          const exists = prev.includes(lvl);
                          if (exists) {
                            if (prev.length <= 1) {
                              toast({ title: 'অন্তত একটি মান থাকা বাধ্যতামূলক', description: 'প্রশ্নের কাঠিন্য মান নির্বাচন করা বাধ্যতামূলক।' });
                              return prev;
                            }
                            const next = prev.filter(x => x !== lvl);
                            setAiAssistantDifficulty(next.length === 1 ? next[0] : 'mixed');
                            return next;
                          } else {
                            const next = [...prev, lvl];
                            setAiAssistantDifficulty(next.length === 1 ? next[0] : 'mixed');
                            return next;
                          }
                        });
                      };
                      return (
                        <div
                          key={opt.key}
                          role="button"
                          tabIndex={0}
                          onClick={handleToggle}
                          onKeyDown={(e) => {
                            if (e.key === 'Enter' || e.key === ' ') {
                              e.preventDefault();
                              handleToggle();
                            }
                          }}
                          className={cn(
                            "w-full flex items-center gap-2 px-2.5 py-1.5 rounded-lg border text-left transition-all cursor-pointer select-none",
                            isChecked
                              ? "bg-purple-50 border-purple-400 text-purple-950 shadow-2xs"
                              : "bg-slate-50/70 border-slate-200 text-slate-700 hover:border-purple-300"
                          )}
                        >
                          <Checkbox checked={isChecked} className="pointer-events-none" />
                          <span className="text-[11px] font-bold leading-snug">{opt.label}</span>
                        </div>
                      );
                    })}
                  </div>
                  {aiQuestionTypes.short && (
                    <div className="pt-1.5 space-y-1">
                      <label className="text-[11px] font-black text-purple-800">✍️ সংক্ষিপ্ত প্রশ্নের ধরণ</label>
                      <Select
                        value={aiAssistantShortStyle}
                        onValueChange={(val: any) => setAiAssistantShortStyle(val)}
                      >
                        <SelectTrigger className="h-8 font-bold text-xs bg-purple-50 border-purple-300"><SelectValue /></SelectTrigger>
                        <SelectContent className="z-[200]">
                          <SelectItem value="definition" className="font-bold text-xs">📘 শুধু সংজ্ঞামূলক (সংজ্ঞা / কী / কাকে বলে)</SelectItem>
                          <SelectItem value="explanatory" className="font-bold text-xs">📙 শুধু ব্যাখ্যামূলক (কেন / কীভাবে / ব্যাখ্যা কর)</SelectItem>
                          <SelectItem value="both" className="font-bold text-xs">📗 উভয় (সংজ্ঞামূলক ও ব্যাখ্যামূলক মিশ্র)</SelectItem>
                        </SelectContent>
                      </Select>
                    </div>
                  )}
                </div>
              </div>

              {/* Question Types & Individual Counters (Adapts dynamically to Board Syllabus Items for Bangla/English!) */}
              <div className="p-4 rounded-xl border-2 border-purple-100 bg-purple-50/30 space-y-3">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <span className="text-xs font-black text-purple-900 flex items-center gap-1.5">
                    <ListChecks className="w-4 h-4 text-purple-600" />
                    {assistantBoardSpecs
                      ? `${aiAssistantSubject} — বোর্ডমান অনুযায়ী আইটেম ও সংখ্যা নির্বাচন:`
                      : 'প্রশ্নের ধরণ নির্বাচন ও কোনটি কয়টি তৈরি হবে:'}
                  </span>
                  <div className="flex items-center gap-2">
                    {assistantBoardSpecs && Object.keys(aiAssistantBoardSelection).length > 0 && (
                      <button
                        type="button"
                        onClick={() => setAiAssistantBoardSelection({})}
                        className="text-[11px] font-bold text-rose-600 hover:underline"
                      >
                        সব আনচেক করুন
                      </button>
                    )}
                    <Badge className="bg-purple-600 text-white font-black text-xs px-2.5 py-0.5">
                      মোট আইটেম/প্রশ্ন: {toBengaliNumber(totalAiQuestionsCount)}টি
                      {totalAiDiagramQuestionsCount > 0 ? ` (${toBengaliNumber(totalAiBaseQuestionsCount)}+${toBengaliNumber(totalAiDiagramQuestionsCount)})` : ''}
                    </Badge>
                  </div>
                </div>

                {assistantBoardSpecs && getSubjectCategory(aiAssistantSubject || '') === 'english_1st' ? (() => {
                  const specMap = new Map(assistantBoardSpecs.map(s => [s.id, s]));
                  const eng1UnseenCatalog = [
                    'Nelson Mandela', 'Albert Einstein', 'Rabindranath Tagore', 'Kazi Nazrul Islam',
                    'Begum Rokeya', 'Mother Teresa', 'Zainul Abedin', 'Abraham Lincoln',
                    'Neil Armstrong', 'The Eiffel Tower', 'Padma Multipurpose Bridge', 'Jibanananda Das',
                    'Stephen Hawking', 'Charles Babbage', 'Alexander Fleming', 'Louis Pasteur',
                    'Dr. Muhammad Shahidullah', 'Sir Jagadish Chandra Bose', 'Begum Sufia Kamal', 'Sher-e-Bangla A.K. Fazlul Huq',
                    'Florence Nightingale', 'Yuri Gagarin', 'William Shakespeare', 'John Milton',
                    'Guglielmo Marconi', 'Wright Brothers', 'Captain Mohiuddin Jahangir', 'Munshi Abdur Rouf',
                    'Bangabandhu Tunnel', 'Dhaka Metro Rail',
                  ];
                  const eng1TopicCatalog: Record<string, string[]> = {
                    e1_q8_poems: [
                      'O Me! O Life!', 'Books', 'Two Mothers Remembered', 'The Sands of Dee',
                      'Time, You Old Gypsy Man', 'Stopping by Woods on a Snowy Evening', 'Solitude',
                      'The Schoolboy', 'Holding Hands', 'The Daffodils', 'Patriotism',
                      'The Song of the Rain', 'Under the Greenwood Tree', 'Blow, Blow, Thou Winter Wind',
                    ],
                    e1_q9_stories: [
                      'The Merchant of Venice', 'The Story of Lipi', 'Mr. Moti', 'A Mother in Mannville',
                      'Rosamond and the Purple Jar', 'The Necklace', 'The Gift of the Magi',
                      'The Luncheon', 'Two Gentlemen of Verona', 'The Happy Prince',
                      'The Ant and the Grasshopper', 'The Selfish Giant',
                    ],
                    e1_q10_story: [
                      'Unity is Strength (Old Farmer & Sons)', 'A Thirsty Crow', 'Honesty is the Best Policy (Woodcutter)',
                      "Sheikh Saadi's Dress", 'Who Will Bell the Cat', 'Robert Bruce (Spider)',
                      'The Fox Without a Tail', "Bayazid Bostami's Devotion", 'Slow and Steady Wins the Race',
                      'A Liar Shepherd', 'Grasp All, Lose All (Golden Egg)', 'The Pied Piper of Hamelin',
                      'A Friend in Need is a Friend Indeed', 'Where There is a Will, There is a Way',
                      'King Midas (Golden Touch)', 'The Crow and the Peacock', 'Two Rats and the Monkey',
                      'A Scholar and a Boatman', 'The Lion and the Mouse', "King Solomon's Wisdom",
                      'Devotion to Mother (Thomas Edison)', 'Money Cannot Bring Happiness (Cobbler)',
                      'Failure is the Pillar of Success', "Dress Doesn't Make a Man Great",
                    ],
                    e1_q11_dialogue: [
                      'Importance of Learning English', 'Early Rising', 'Uses & Abuses of Mobile Phone',
                      'Uses & Abuses of Internet / Facebook', 'Tree Plantation', 'Road Accident & Safety',
                      'SSC Exam Preparation', 'Future Plan After SSC', 'Importance of Reading Newspaper',
                      'Importance of Physical Exercise', 'Benefits of Morning Walk', 'Load-Shedding Problem',
                      'Traffic Jam Problem', 'Environment / Air Pollution', 'Deforestation & Climate Change',
                      'Dengue Fever Awareness', 'Drug Addiction & Its Remedy', 'Eradication of Illiteracy',
                      'Village Life vs City Life', 'Importance of Computer Learning', 'Aim in Life',
                      'Visiting a Book Fair', 'Visiting a Historical Place', 'Water Pollution & Safe Water',
                    ],
                  };
                  const renderEng1SpecRow = (specId: string, showTopics?: boolean) => {
                    const spec = specMap.get(specId);
                    if (!spec) return null;
                    const isChecked = (aiAssistantBoardSelection[spec.id] || 0) > 0;
                    const cnt = aiAssistantBoardSelection[spec.id] ?? spec.defaultCount;
                    const topicsList = showTopics ? eng1TopicCatalog[spec.id] : undefined;
                    const selectedForSpec = eng1SelectedTopics[spec.id] || [];
                    return (
                      <div key={spec.id} className={cn("p-2 rounded-lg border transition-all space-y-1.5", isChecked ? "bg-white border-purple-400 shadow-xs" : "bg-slate-50/80 border-slate-200")}>
                        <div className="flex items-center justify-between gap-2">
                          <label className="flex items-center gap-2 cursor-pointer select-none flex-1 min-w-0">
                            <Checkbox
                              checked={isChecked}
                              onCheckedChange={(c) => {
                                setAiAssistantBoardSelection(prev => {
                                  const next = { ...prev };
                                  if (c) next[spec.id] = spec.defaultCount;
                                  else delete next[spec.id];
                                  return next;
                                });
                              }}
                            />
                            <span className="text-[11px] font-black text-slate-800 leading-snug">{spec.label}</span>
                          </label>
                          {isChecked && (
                            <div className="flex items-center gap-1 shrink-0">
                              <Button type="button" variant="outline" size="icon" className="h-6 w-6" onClick={() => setAiAssistantBoardSelection(prev => ({ ...prev, [spec.id]: Math.max(1, (prev[spec.id] || 1) - 1) }))}>
                                <Minus className="w-3 h-3 text-purple-700" />
                              </Button>
                              <Input type="number" min={1} max={30} value={cnt} onChange={(e) => setAiAssistantBoardSelection(prev => ({ ...prev, [spec.id]: Math.max(1, parseInt(e.target.value) || 1) }))} className="h-6 w-9 text-center font-bold text-xs p-0 border-purple-200" />
                              <Button type="button" variant="outline" size="icon" className="h-6 w-6" onClick={() => setAiAssistantBoardSelection(prev => ({ ...prev, [spec.id]: Math.min(30, (prev[spec.id] || 1) + 1) }))}>
                                <Plus className="w-3 h-3 text-purple-700" />
                              </Button>
                            </div>
                          )}
                        </div>
                        {isChecked && topicsList && (
                          <div className="pl-6 pt-1 flex flex-wrap gap-1.5 max-h-36 overflow-y-auto pr-1">
                            {topicsList.map(tp => {
                              const activeTp = selectedForSpec.includes(tp);
                              return (
                                <label key={tp} className={cn("inline-flex items-center gap-1 px-2 py-0.5 rounded border text-[10px] font-bold cursor-pointer select-none", activeTp ? "bg-purple-100 border-purple-400 text-purple-900" : "bg-slate-50 border-slate-200 text-slate-700 hover:border-purple-300")}>
                                  <Checkbox
                                    checked={activeTp}
                                    onCheckedChange={(c) => {
                                      setEng1SelectedTopics(prev => {
                                        const cur = prev[spec.id] || [];
                                        const next = c ? [...cur, tp] : cur.filter(x => x !== tp);
                                        return { ...prev, [spec.id]: next };
                                      });
                                    }}
                                  />
                                  <span>{tp}</span>
                                </label>
                              );
                            })}
                          </div>
                        )}
                      </div>
                    );
                  };

                  const eng1Chapters = getChaptersForSubject(aiAssistantClassId, aiAssistantSubject);
                  return (
                    <div className="space-y-2.5 max-h-[340px] overflow-y-auto pr-1 pt-1">
                      {/* Step 1: Seen Comprehension */}
                      <div className={cn("rounded-xl border p-2.5 space-y-2 transition-all", eng1SeenEnabled ? "bg-indigo-50/50 border-indigo-300" : "bg-white border-slate-200")}>
                        <label className="flex items-center gap-2 cursor-pointer select-none">
                          <Checkbox
                            checked={eng1SeenEnabled}
                            onCheckedChange={(c) => {
                              const on = !!c;
                              setEng1SeenEnabled(on);
                              if (!on) {
                                setAiAssistantBoardSelection(prev => {
                                  const next = { ...prev };
                                  delete next.e1_q1_seen_mcq;
                                  delete next.e1_q2_seen_qa;
                                  delete next.e1_q3_gap;
                                  return next;
                                });
                              }
                            }}
                          />
                          <span className="text-xs font-black text-indigo-950">📘 ১. Seen Comprehension (Q.1 MCQ, Q.2 Answering Questions, Q.3 Gap Filling)</span>
                        </label>
                        {eng1SeenEnabled && (
                          <div className="pl-2 space-y-2 border-l-2 border-indigo-200">
                            <div className="bg-white rounded-lg border border-indigo-200 p-2 space-y-1.5">
                              <div className="flex items-center justify-between">
                                <span className="text-[11px] font-black text-indigo-900">📖 অধ্যায় নির্বাচন (একসাথে একাধিক সম্ভব)</span>
                                {eng1Chapters.length > 0 && (() => {
                                  const allEng1Selected = eng1Chapters.every(ch => aiAssistantChapters.includes(ch));
                                  return (
                                    <button
                                      type="button"
                                      onClick={() => {
                                        if (allEng1Selected) {
                                          setAiAssistantChapters([]);
                                          setAiAssistantChapter('');
                                        } else {
                                          setAiAssistantChapters([...eng1Chapters]);
                                          setAiAssistantChapter(eng1Chapters.join(', '));
                                        }
                                      }}
                                      className="text-[10px] text-purple-700 hover:underline font-bold"
                                    >
                                      {allEng1Selected ? 'সব আনচেক' : 'সব অধ্যায়'}
                                    </button>
                                  );
                                })()}
                              </div>
                              <div className="max-h-56 overflow-y-auto space-y-1 pr-0.5">
                                {eng1Chapters.map(ch => {
                                  const subChapters = getChapterSubItems(aiAssistantClassId, aiAssistantSubject, ch);
                                  const { isParentSelected, selectedSubs, anySelected } = getParentChapterSelectionState(ch, subChapters, aiAssistantChapters);
                                  const isChecked = anySelected || Boolean(aiAssistantChapter && aiAssistantChapter.includes(ch));
                                  const expandKey = `ai-e1:${aiAssistantClassId}:${aiAssistantSubject}:${ch}`;
                                  const isExpanded = subChapters.length > 0 && (Boolean(expandedChapterKeys[expandKey]) || anySelected || Boolean(aiAssistantChapter && aiAssistantChapter.includes(ch)));
                                  const isPartial = !isParentSelected && selectedSubs.length > 0 && selectedSubs.length < subChapters.length;
                                  return (
                                    <div key={ch} className="rounded transition-colors">
                                      <div className="flex items-center gap-1.5 hover:bg-indigo-50/70 p-1 rounded select-none">
                                        <Checkbox
                                          checked={Boolean(isChecked)}
                                          onCheckedChange={() => {
                                            const updated = toggleParentChapterWithSubs(ch, subChapters, aiAssistantChapters);
                                            setAiAssistantChapters(updated);
                                            setAiAssistantChapter(updated.join(', '));
                                            if (!anySelected && subChapters.length > 0) {
                                              setExpandedChapterKeys(prev => ({ ...prev, [expandKey]: true }));
                                            }
                                          }}
                                        />
                                        <button
                                          type="button"
                                          onClick={() => {
                                            if (subChapters.length > 0) {
                                              toggleChapterExpanded(expandKey);
                                            } else {
                                              const updated = toggleParentChapterWithSubs(ch, subChapters, aiAssistantChapters);
                                              setAiAssistantChapters(updated);
                                              setAiAssistantChapter(updated.join(', '));
                                            }
                                          }}
                                          className="flex-1 flex items-center justify-between gap-1 text-left text-[11px] font-bold leading-tight text-slate-800 cursor-pointer"
                                        >
                                          <span className="flex flex-wrap items-center gap-1.5 min-w-0">
                                            <span className="leading-snug">{ch}</span>
                                            {isPartial && (
                                              <span className="text-[10px] font-black text-indigo-700 bg-indigo-50 border border-indigo-200 px-1 rounded shrink-0">
                                                {selectedSubs.map(s => s.code).join(', ')}
                                              </span>
                                            )}
                                          </span>
                                          {subChapters.length > 0 && (
                                            <span className="inline-flex items-center gap-0.5 text-[10px] text-indigo-600 shrink-0">
                                              {isExpanded ? <ChevronDown className="w-3.5 h-3.5" /> : <ChevronRight className="w-3.5 h-3.5" />}
                                            </span>
                                          )}
                                        </button>
                                      </div>
                                      {isExpanded && (
                                        <div className="pl-6 pr-1 pb-1.5 pt-0.5 flex flex-wrap gap-1">
                                          {subChapters.map(sub => {
                                            const subChecked = isParentSelected || aiAssistantChapters.includes(sub.fullLabel);
                                            return (
                                              <label
                                                key={sub.fullLabel}
                                                className={cn(
                                                  "inline-flex items-center gap-1.5 px-2 py-1 rounded-md border text-[11px] font-bold cursor-pointer transition-colors select-none",
                                                  subChecked
                                                    ? "bg-indigo-50 border-indigo-400 text-indigo-900"
                                                    : "bg-white border-slate-200 text-slate-700 hover:bg-indigo-50/50"
                                                )}
                                              >
                                                <Checkbox
                                                  checked={subChecked}
                                                  onCheckedChange={() => {
                                                    const updated = toggleSubChapterItem(ch, subChapters, sub, aiAssistantChapters);
                                                    setAiAssistantChapters(updated);
                                                    setAiAssistantChapter(updated.join(', '));
                                                  }}
                                                  className="h-3.5 w-3.5"
                                                />
                                                <span>{sub.label}</span>
                                              </label>
                                            );
                                          })}
                                        </div>
                                      )}
                                    </div>
                                  );
                                })}
                              </div>
                            </div>
                            <div className="space-y-1.5">
                              {renderEng1SpecRow('e1_q1_seen_mcq')}
                              {renderEng1SpecRow('e1_q2_seen_qa')}
                              {renderEng1SpecRow('e1_q3_gap')}
                            </div>
                          </div>
                        )}
                      </div>

                      {/* Step 2: Unseen Passage */}
                      <div className={cn("rounded-xl border p-2.5 space-y-2 transition-all", eng1UnseenEnabled ? "bg-emerald-50/50 border-emerald-300" : "bg-white border-slate-200")}>
                        <label className="flex items-center gap-2 cursor-pointer select-none">
                          <Checkbox
                            checked={eng1UnseenEnabled}
                            onCheckedChange={(c) => {
                              const on = !!c;
                              setEng1UnseenEnabled(on);
                              if (!on) {
                                setAiAssistantBoardSelection(prev => {
                                  const next = { ...prev };
                                  delete next.e1_q4_info_table;
                                  delete next.e1_q5_summary;
                                  return next;
                                });
                              }
                            }}
                          />
                          <span className="text-xs font-black text-emerald-950">📗 ২. Unseen Passage (Q.4 Information Transfer, Q.5 Writing Summary)</span>
                        </label>
                        {eng1UnseenEnabled && (
                          <div className="pl-2 space-y-2 border-l-2 border-emerald-200">
                            <div className="bg-white rounded-lg border border-emerald-200 p-2 space-y-1.5">
                              <div className="flex items-center justify-between">
                                <span className="text-[11px] font-black text-emerald-900">📄 গুরুত্বপূর্ণ Unseen Passage সমূহ (একসাথে একাধিক নির্বাচন সম্ভব)</span>
                                {eng1SelectedUnseens.length > 0 && (
                                  <button type="button" onClick={() => setEng1SelectedUnseens([])} className="text-[10px] text-rose-600 hover:underline font-bold">সব আনচেক</button>
                                )}
                              </div>
                              <div className="flex flex-wrap gap-1.5 max-h-36 overflow-y-auto pr-1">
                                {eng1UnseenCatalog.map(up => {
                                  const active = eng1SelectedUnseens.includes(up);
                                  return (
                                    <label key={up} className={cn("inline-flex items-center gap-1 px-2 py-0.5 rounded border text-[10px] font-bold cursor-pointer select-none", active ? "bg-emerald-100 border-emerald-400 text-emerald-950" : "bg-slate-50 border-slate-200 text-slate-700 hover:border-emerald-300")}>
                                      <Checkbox
                                        checked={active}
                                        onCheckedChange={(c) => setEng1SelectedUnseens(prev => c ? [...prev, up] : prev.filter(x => x !== up))}
                                      />
                                      <span>{up}</span>
                                    </label>
                                  );
                                })}
                              </div>
                            </div>
                            <div className="space-y-1.5">
                              {renderEng1SpecRow('e1_q4_info_table')}
                              {renderEng1SpecRow('e1_q5_summary')}
                            </div>
                          </div>
                        )}
                      </div>

                      {/* Step 3: Matching & Re-arranging */}
                      <div className="rounded-xl border border-slate-200 bg-white p-2.5 space-y-1.5">
                        <div className="text-xs font-black text-slate-800">📙 ৩. Matching ও Re-arranging (Q.6, Q.7)</div>
                        {renderEng1SpecRow('e1_q6_matching')}
                        {renderEng1SpecRow('e1_q7_rearrange')}
                      </div>

                      {/* Step 4: Poems & Stories */}
                      <div className="rounded-xl border border-slate-200 bg-white p-2.5 space-y-1.5">
                        <div className="text-xs font-black text-slate-800">🎭 ৪. Poems ও Stories (Q.8, Q.9)</div>
                        {renderEng1SpecRow('e1_q8_poems', true)}
                        {renderEng1SpecRow('e1_q9_stories', true)}
                      </div>

                      {/* Step 5: Part B - Writing */}
                      <div className="rounded-xl border border-slate-200 bg-white p-2.5 space-y-1.5">
                        <div className="text-xs font-black text-slate-800">✍️ ৫. Part B — Writing (Q.10, Q.11)</div>
                        {renderEng1SpecRow('e1_q10_story', true)}
                        {renderEng1SpecRow('e1_q11_dialogue', true)}
                      </div>
                    </div>
                  );
                })() : assistantBoardSpecs ? (
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-2 max-h-60 overflow-y-auto pr-1 pt-1">
                    {assistantBoardSpecs.map(spec => {
                      const isChecked = (aiAssistantBoardSelection[spec.id] || 0) > 0;
                      const cnt = aiAssistantBoardSelection[spec.id] ?? spec.defaultCount;
                      return (
                        <div
                          key={spec.id}
                          className={cn(
                            "flex items-center justify-between gap-2 p-2 rounded-lg border transition-all",
                            isChecked ? "bg-white border-purple-400 shadow-xs" : "bg-slate-50/80 border-slate-200 hover:border-purple-200"
                          )}
                        >
                          <label className="flex items-center gap-2 cursor-pointer select-none flex-1 min-w-0">
                            <Checkbox
                              checked={isChecked}
                              onCheckedChange={(c) => {
                                setAiAssistantBoardSelection(prev => {
                                  const next = { ...prev };
                                  if (c) next[spec.id] = spec.defaultCount;
                                  else delete next[spec.id];
                                  return next;
                                });
                              }}
                            />
                            <span className="text-[11px] font-black text-slate-800 leading-snug">{spec.label}</span>
                          </label>
                          {isChecked && (
                            <div className="flex items-center gap-1 shrink-0">
                              <Button
                                type="button"
                                variant="outline"
                                size="icon"
                                className="h-6 w-6"
                                onClick={() =>
                                  setAiAssistantBoardSelection(prev => ({
                                    ...prev,
                                    [spec.id]: Math.max(1, (prev[spec.id] || 1) - 1),
                                  }))
                                }
                              >
                                <Minus className="w-3 h-3 text-purple-700" />
                              </Button>
                              <Input
                                type="number"
                                min={1}
                                max={30}
                                value={cnt}
                                onChange={(e) =>
                                  setAiAssistantBoardSelection(prev => ({
                                    ...prev,
                                    [spec.id]: Math.max(1, parseInt(e.target.value) || 1),
                                  }))
                                }
                                className="h-6 w-9 text-center font-bold text-xs p-0 border-purple-200"
                              />
                              <Button
                                type="button"
                                variant="outline"
                                size="icon"
                                className="h-6 w-6"
                                onClick={() =>
                                  setAiAssistantBoardSelection(prev => ({
                                    ...prev,
                                    [spec.id]: Math.min(30, (prev[spec.id] || 1) + 1),
                                  }))
                                }
                              >
                                <Plus className="w-3 h-3 text-purple-700" />
                              </Button>
                            </div>
                          )}
                        </div>
                      );
                    })}
                  </div>
                ) : null}

                {assistantBoardSpecs && Object.keys(aiAssistantBoardSelection).length === 0 && (
                  <p className="text-[11px] font-bold text-purple-800 bg-purple-100/60 border border-purple-200 rounded-lg px-3 py-2">
                    উপরের তালিকা থেকে যে যে আইটেম তৈরি করতে চান সেগুলোতে টিক দিন (একাধিক টিক দেওয়া যাবে) — কেবল টিক দেওয়া আইটেমের সংখ্যাই দেখানো হবে।
                  </p>
                )}

                {!assistantBoardSpecs && (
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5 pt-1">
                  {/* সৃজনশীল */}
                  <div className={cn("flex items-center justify-between p-2.5 rounded-lg border transition-all", aiQuestionTypes.creative ? "bg-white border-purple-300 shadow-xs" : "bg-slate-50/60 border-slate-200 opacity-60")}>
                    <label className="flex items-center gap-2 cursor-pointer select-none">
                      <Checkbox
                        checked={aiQuestionTypes.creative}
                        onCheckedChange={(c) => setAiQuestionTypes(prev => ({ ...prev, creative: !!c }))}
                      />
                      <span className="text-xs font-black text-slate-800">
                        {(() => {
                          const cat = getSubjectCategory(aiAssistantSubject || '');
                          if (cat === 'math') return '📝 গণিত সৃজনশীল (ক-২, খ-৪, গ-৪ = ১০)';
                          if (cat === 'bangla_2nd') return '📝 নির্মিতি (সারাংশ, ভাবসম্প্রসারণ, পত্র, প্রবন্ধ)';
                          if (cat === 'bangla_1st') return '📝 সৃজনশীল প্রশ্ন (গদ্য/পদ্য/সহপাঠ)';
                          if (cat === 'english_1st') return '📝 Reading Test (Seen/Unseen Passage)';
                          if (cat === 'english_2nd') return '📝 Composition (CV, Application, Para)';
                          return '📝 সৃজনশীল প্রশ্ন (CQ)';
                        })()}
                      </span>
                    </label>
                    {aiQuestionTypes.creative && (
                      <div className="flex items-center gap-1">
                        <Button type="button" variant="outline" size="icon" className="h-6 w-6" onClick={() => setAiQuestionTypes(prev => ({ ...prev, creativeCount: Math.max(1, prev.creativeCount - 1) }))}><Minus className="w-3 h-3 text-purple-700" /></Button>
                        <Input type="number" min={1} max={20} value={aiQuestionTypes.creativeCount} onChange={(e) => setAiQuestionTypes(prev => ({ ...prev, creativeCount: parseInt(e.target.value) || 1 }))} className="h-6 w-10 text-center font-bold text-xs p-0 border-purple-200" />
                        <Button type="button" variant="outline" size="icon" className="h-6 w-6" onClick={() => setAiQuestionTypes(prev => ({ ...prev, creativeCount: Math.min(20, prev.creativeCount + 1) }))}><Plus className="w-3 h-3 text-purple-700" /></Button>
                        <span className="text-[11px] font-bold text-slate-500 ml-1">টি</span>
                      </div>
                    )}
                  </div>

                  {/* সৃজনশীল উপ-প্রশ্ন অংশ নির্বাচন (সব / শুধু গ / শুধু ঘ / শুধু গ ও ঘ) */}
                  {aiQuestionTypes.creative && !['bangla_2nd', 'english_1st', 'english_2nd'].includes(getSubjectCategory(aiAssistantSubject || '')) && (
                    <div className="sm:col-span-2 p-2.5 rounded-lg border border-purple-200 bg-white space-y-1.5">
                      <div className="flex items-center justify-between flex-wrap gap-1">
                        <span className="text-[11px] font-black text-purple-900">🧩 সৃজনশীলের কোন অংশ তৈরি হবে:</span>
                        <span className="text-[10px] font-bold text-slate-500">উদ্দীপকসহ কাঙ্ক্ষিত অংশ বেছে নিন</span>
                      </div>
                      <div className="grid grid-cols-2 sm:grid-cols-4 gap-1.5">
                        {([
                          { key: 'all', label: 'সবগুলো (ক–ঘ)' },
                          { key: 'g_only', label: 'শুধু গ নং' },
                          { key: 'gh_only', label: 'শুধু ঘ নং' },
                          { key: 'g_gh', label: 'শুধু গ ও ঘ নং' },
                        ] as const).map(opt => {
                          const isActive = aiAssistantCqSubParts === opt.key;
                          return (
                            <button
                              key={opt.key}
                              type="button"
                              onClick={() => setAiAssistantCqSubParts(opt.key)}
                              className={cn(
                                "h-7 px-2 rounded-md border text-[11px] font-black transition-all",
                                isActive
                                  ? "bg-purple-600 text-white border-purple-600 shadow-xs"
                                  : "bg-slate-50 text-slate-700 border-slate-200 hover:border-purple-400"
                              )}
                            >
                              {opt.label}
                            </button>
                          );
                        })}
                      </div>
                    </div>
                  )}

                  {/* বাংলা ১ম পত্র: বর্ণনামূলক প্রশ্ন (ক - ২, খ - ৮ = ১০) */}
                  {getSubjectCategory(aiAssistantSubject || '') === 'bangla_1st' && (
                    <div className={cn("flex items-center justify-between p-2.5 rounded-lg border transition-all", aiQuestionTypes.descriptive ? "bg-white border-purple-300 shadow-xs" : "bg-slate-50/60 border-slate-200 opacity-60")}>
                      <label className="flex items-center gap-2 cursor-pointer select-none">
                        <Checkbox
                          checked={aiQuestionTypes.descriptive}
                          onCheckedChange={(c) => setAiQuestionTypes(prev => ({ ...prev, descriptive: !!c }))}
                        />
                        <span className="text-xs font-black text-slate-800">
                          📖 বর্ণনামূলক প্রশ্ন (ক - ২, খ - ৮ = ১০)
                        </span>
                      </label>
                      {aiQuestionTypes.descriptive && (
                        <div className="flex items-center gap-1">
                          <Button type="button" variant="outline" size="icon" className="h-6 w-6" onClick={() => setAiQuestionTypes(prev => ({ ...prev, descriptiveCount: Math.max(1, prev.descriptiveCount - 1) }))}><Minus className="w-3 h-3 text-purple-700" /></Button>
                          <Input type="number" min={1} max={15} value={aiQuestionTypes.descriptiveCount} onChange={(e) => setAiQuestionTypes(prev => ({ ...prev, descriptiveCount: Math.max(1, Math.min(15, parseInt(e.target.value) || 1)) }))} className="h-6 w-10 text-center font-bold text-xs p-0 border-purple-200" />
                          <Button type="button" variant="outline" size="icon" className="h-6 w-6" onClick={() => setAiQuestionTypes(prev => ({ ...prev, descriptiveCount: Math.min(15, prev.descriptiveCount + 1) }))}><Plus className="w-3 h-3 text-purple-700" /></Button>
                          <span className="text-[11px] font-bold text-slate-500 ml-1">টি</span>
                        </div>
                      )}
                    </div>
                  )}

                  {/* সংক্ষিপ্ত */}
                  <div className={cn("flex items-center justify-between p-2.5 rounded-lg border transition-all", aiQuestionTypes.short ? "bg-white border-purple-300 shadow-xs" : "bg-slate-50/60 border-slate-200 opacity-60")}>
                    <label className="flex items-center gap-2 cursor-pointer select-none">
                      <Checkbox
                        checked={aiQuestionTypes.short}
                        onCheckedChange={(c) => setAiQuestionTypes(prev => ({ ...prev, short: !!c }))}
                      />
                      <span className="text-xs font-black text-slate-800">
                        {(() => {
                          const cat = getSubjectCategory(aiAssistantSubject || '');
                          if (cat === 'bangla_2nd') return '✍️ ব্যাকরণিক সংক্ষিপ্ত প্রশ্ন ও রূপান্তর';
                          if (cat === 'bangla_1st') return '✍️ অনুধাবন ও পাঠভিত্তিক সংক্ষিপ্ত';
                          if (cat === 'english_1st') return '✍️ Guided Writing Items';
                          if (cat === 'english_2nd') return '✍️ Grammar Items (1-11)';
                          return '✍️ সংক্ষিপ্ত প্রশ্নাবলী';
                        })()}
                      </span>
                    </label>
                    {aiQuestionTypes.short && (
                      <div className="flex items-center gap-1">
                        <Button type="button" variant="outline" size="icon" className="h-6 w-6" onClick={() => setAiQuestionTypes(prev => ({ ...prev, shortCount: Math.max(1, prev.shortCount - 1) }))}><Minus className="w-3 h-3 text-purple-700" /></Button>
                        <Input type="number" min={1} max={50} value={aiQuestionTypes.shortCount} onChange={(e) => setAiQuestionTypes(prev => ({ ...prev, shortCount: parseInt(e.target.value) || 1 }))} className="h-6 w-10 text-center font-bold text-xs p-0 border-purple-200" />
                        <Button type="button" variant="outline" size="icon" className="h-6 w-6" onClick={() => setAiQuestionTypes(prev => ({ ...prev, shortCount: Math.min(50, prev.shortCount + 1) }))}><Plus className="w-3 h-3 text-purple-700" /></Button>
                        <span className="text-[11px] font-bold text-slate-500 ml-1">টি</span>
                      </div>
                    )}
                  </div>

                  {/* বহুনির্বাচনী */}
                  <div className={cn("flex items-center justify-between p-2.5 rounded-lg border transition-all", aiQuestionTypes.mcq ? "bg-white border-purple-300 shadow-xs" : "bg-slate-50/60 border-slate-200 opacity-60")}>
                    <label className="flex items-center gap-2 cursor-pointer select-none">
                      <Checkbox
                        checked={aiQuestionTypes.mcq}
                        onCheckedChange={(c) => setAiQuestionTypes(prev => ({ ...prev, mcq: !!c }))}
                      />
                      <span className="text-xs font-black text-slate-800">
                        {(() => {
                          const cat = getSubjectCategory(aiAssistantSubject || '');
                          if (cat === 'bangla_2nd') return '🔘 ব্যাকরণ বহুনির্বাচনি (MCQ)';
                          if (cat === 'english_1st' || cat === 'english_2nd') return '🔘 MCQ / Objective Items';
                          return '🔘 বহুনির্বাচনী (MCQ)';
                        })()}
                      </span>
                    </label>
                    {aiQuestionTypes.mcq && (
                      <div className="flex items-center gap-1">
                        <Button type="button" variant="outline" size="icon" className="h-6 w-6" onClick={() => setAiQuestionTypes(prev => ({ ...prev, mcqCount: Math.max(1, prev.mcqCount - 1) }))}><Minus className="w-3 h-3 text-purple-700" /></Button>
                        <Input type="number" min={1} max={50} value={aiQuestionTypes.mcqCount} onChange={(e) => setAiQuestionTypes(prev => ({ ...prev, mcqCount: parseInt(e.target.value) || 1 }))} className="h-6 w-10 text-center font-bold text-xs p-0 border-purple-200" />
                        <Button type="button" variant="outline" size="icon" className="h-6 w-6" onClick={() => setAiQuestionTypes(prev => ({ ...prev, mcqCount: Math.min(50, prev.mcqCount + 1) }))}><Plus className="w-3 h-3 text-purple-700" /></Button>
                        <span className="text-[11px] font-bold text-slate-500 ml-1">টি</span>
                      </div>
                    )}
                  </div>

                  {/* জ্ঞানমূলক */}
                  <div className={cn("flex items-center justify-between p-2.5 rounded-lg border transition-all", aiQuestionTypes.knowledge ? "bg-white border-purple-300 shadow-xs" : "bg-slate-50/60 border-slate-200 opacity-60")}>
                    <label className="flex items-center gap-2 cursor-pointer select-none">
                      <Checkbox
                        checked={aiQuestionTypes.knowledge}
                        onCheckedChange={(c) => setAiQuestionTypes(prev => ({ ...prev, knowledge: !!c }))}
                      />
                      <span className="text-xs font-black text-slate-800">
                        {(() => {
                          const cat = getSubjectCategory(aiAssistantSubject || '');
                          if (cat === 'bangla_2nd') return '💡 ব্যাকরণিক নিয়ম ও উদাহরণ প্রশ্ন';
                          if (cat === 'english_1st' || cat === 'english_2nd') return '💡 Short Q&A / Matching / Fill Gaps';
                          return '💡 জ্ঞানমূলক প্রশ্নোত্তর';
                        })()}
                      </span>
                    </label>
                    {aiQuestionTypes.knowledge && (
                      <div className="flex items-center gap-1">
                        <Button type="button" variant="outline" size="icon" className="h-6 w-6" onClick={() => setAiQuestionTypes(prev => ({ ...prev, knowledgeCount: Math.max(1, prev.knowledgeCount - 1) }))}><Minus className="w-3 h-3 text-purple-700" /></Button>
                        <Input type="number" min={1} max={50} value={aiQuestionTypes.knowledgeCount} onChange={(e) => setAiQuestionTypes(prev => ({ ...prev, knowledgeCount: parseInt(e.target.value) || 1 }))} className="h-6 w-10 text-center font-bold text-xs p-0 border-purple-200" />
                        <Button type="button" variant="outline" size="icon" className="h-6 w-6" onClick={() => setAiQuestionTypes(prev => ({ ...prev, knowledgeCount: Math.min(50, prev.knowledgeCount + 1) }))}><Plus className="w-3 h-3 text-purple-700" /></Button>
                        <span className="text-[11px] font-bold text-slate-500 ml-1">টি</span>
                      </div>
                    )}
                  </div>
                </div>
                )}

                {/* Diagram Toggle Option (additive exact count per selected type — e.g. 10 + 3 = 13) */}
                {!isAssistantLanguageSubject && !assistantBoardSpecs && (
                  <div className="p-2.5 rounded-lg border border-indigo-200 bg-indigo-50/70 space-y-2">
                    <label className="flex items-start gap-2.5 cursor-pointer select-none">
                      <Checkbox
                        checked={aiAssistantIncludeDiagrams}
                        onCheckedChange={(c) => {
                          const checked = !!c;
                          setAiAssistantIncludeDiagrams(checked);
                          if (checked && aiAssistantDiagramTypes.length === 0) {
                            setAiAssistantDiagramTypes(['creative']);
                          }
                        }}
                        className="mt-0.5"
                      />
                      <span className="text-xs font-black text-indigo-950 leading-snug">
                        🖼️ চিত্রসহ প্রশ্ন তৈরি করুন (টিক দিয়ে সংখ্যা লিখলে উপরের সংখ্যার সাথে যোগ হয়ে তৈরি হবে)
                      </span>
                    </label>
                    {aiAssistantIncludeDiagrams && (
                      <div className="space-y-1.5 pt-2 border-t border-indigo-200/70">
                        <span className="text-[11px] font-bold text-slate-700 block">কোন ধরনের প্রশ্নে কয়টি চিত্রসহ প্রশ্ন যোগ হবে:</span>
                        {([
                          { key: 'creative', label: 'সৃজনশীল (CQ)' },
                          { key: 'mcq', label: 'বহুনির্বাচনী (MCQ)' },
                          { key: 'short', label: 'সংক্ষিপ্ত প্রশ্ন' },
                        ] as const).map(opt => {
                          const active = aiAssistantDiagramTypes.includes(opt.key);
                          const cnt = aiAssistantDiagramCounts[opt.key];
                          return (
                            <div
                              key={opt.key}
                              className={cn(
                                "flex items-center justify-between gap-2 px-2.5 py-1.5 rounded-md border",
                                active ? "bg-white border-indigo-300 shadow-xs" : "bg-white/60 border-slate-200"
                              )}
                            >
                              <label className="flex items-center gap-2 text-[11px] font-black text-indigo-900 cursor-pointer select-none">
                                <Checkbox
                                  checked={active}
                                  onCheckedChange={(c) => {
                                    setAiAssistantDiagramTypes(prev =>
                                      c
                                        ? Array.from(new Set([...prev, opt.key]))
                                        : prev.filter(x => x !== opt.key)
                                    );
                                  }}
                                />
                                <span>{opt.label}</span>
                              </label>
                              {active && (
                                <div className="flex items-center gap-1">
                                  <Button
                                    type="button"
                                    variant="outline"
                                    size="icon"
                                    className="h-6 w-6 border-indigo-200"
                                    onClick={() => setAiAssistantDiagramCounts(prev => ({ ...prev, [opt.key]: Math.max(1, prev[opt.key] - 1) }))}
                                  >
                                    <Minus className="w-3 h-3 text-indigo-700" />
                                  </Button>
                                  <Input
                                    type="number"
                                    min={1}
                                    max={20}
                                    value={cnt}
                                    onChange={(e) => {
                                      const val = Math.max(1, Math.min(20, parseInt(e.target.value, 10) || 1));
                                      setAiAssistantDiagramCounts(prev => ({ ...prev, [opt.key]: val }));
                                    }}
                                    className="h-6 w-10 text-center font-bold text-xs p-0 border-indigo-200 bg-white"
                                  />
                                  <Button
                                    type="button"
                                    variant="outline"
                                    size="icon"
                                    className="h-6 w-6 border-indigo-200"
                                    onClick={() => setAiAssistantDiagramCounts(prev => ({ ...prev, [opt.key]: Math.min(20, prev[opt.key] + 1) }))}
                                  >
                                    <Plus className="w-3 h-3 text-indigo-700" />
                                  </Button>
                                  <span className="text-[11px] font-bold text-slate-500 ml-0.5">টি</span>
                                </div>
                              )}
                            </div>
                          );
                        })}
                        <label className="flex items-start gap-2 p-2 rounded-md border border-amber-300 bg-amber-50/80 cursor-pointer select-none">
                          <Checkbox
                            checked={aiAssistantDiagramPromptOnly}
                            onCheckedChange={(c) => setAiAssistantDiagramPromptOnly(!!c)}
                            className="mt-0.5"
                          />
                          <span className="text-[11px] font-black text-amber-950 leading-snug">
                            ✨ চিত্রের বদলে Gemini/ChatGPT ছবির প্রম্পট দিন (নিজে ছবি বানিয়ে সেট ও প্রম্পট মুছতে পারবেন)
                          </span>
                        </label>
                        {totalAiDiagramQuestionsCount > 0 ? (
                          <p className="text-[11px] font-black text-indigo-800 bg-indigo-100/90 rounded-md px-2 py-1 text-center">
                            {totalAiBaseQuestionsCount > 0
                              ? `চিত্রবিহীন: ${toBengaliNumber(totalAiBaseQuestionsCount)}টি + চিত্রসহ: ${toBengaliNumber(totalAiDiagramQuestionsCount)}টি = মোট ${toBengaliNumber(totalAiQuestionsCount)}টি প্রশ্ন তৈরি হবে`
                              : `চিত্রসহ: ${toBengaliNumber(totalAiDiagramQuestionsCount)}টি প্রশ্ন তৈরি হবে`}
                          </p>
                        ) : (
                          <p className="text-[11px] font-bold text-amber-700 px-1">
                            অন্তত একটি প্রশ্নের ধরন টিক দিন।
                          </p>
                        )}
                      </div>
                    )}
                  </div>
                )}
              </div>

              {/* Important Board-Analyzed Questions Toggle */}
              <div className={cn("p-2.5 rounded-xl border transition-all", aiAssistantImportantOnly ? "border-amber-400 bg-amber-50/80 shadow-xs" : "border-amber-200 bg-amber-50/40")}>
                <label className="flex items-start gap-2.5 cursor-pointer select-none">
                  <Checkbox
                    checked={aiAssistantImportantOnly}
                    onCheckedChange={(c) => setAiAssistantImportantOnly(!!c)}
                    className="mt-0.5"
                  />
                  <div>
                    <span className="text-xs font-black text-amber-950 block">
                      ⭐ গুরুত্বপূর্ণ প্রশ্ন তৈরি করুন (বোর্ড প্রশ্ন বিশ্লেষণ)
                    </span>
                    <span className="text-[11px] font-bold text-amber-800">
                      টিক দিলে প্রশ্ন ব্যাংক ও সকল শিক্ষা বোর্ডে বারবার আসা প্রশ্নগুলো বিশ্লেষণ করে সবচেয়ে গুরুত্বপূর্ণ ও কমন-উপযোগী প্রশ্ন তৈরি করে দিবে।
                    </span>
                  </div>
                </label>
              </div>

              {/* Topic Header Toggle */}
              <div className="p-2.5 rounded-xl border border-indigo-200 bg-indigo-50/50 space-y-2">
                <label className="flex items-start gap-2.5 cursor-pointer select-none">
                  <Checkbox
                    checked={aiAssistantIncludeTopicHeaders}
                    onCheckedChange={(c) => setAiAssistantIncludeTopicHeaders(!!c)}
                    className="mt-0.5"
                  />
                  <div>
                    <span className="text-xs font-black text-indigo-950 block">
                      📌 প্রশ্নের উপরে টপিকের নাম দেখান
                    </span>
                    <span className="text-[11px] font-bold text-indigo-800">
                      {['english_1st', 'english_2nd'].includes(getSubjectCategory(aiAssistantSubject || ''))
                        ? 'টিক দেওয়া থাকলে প্রতিটি প্রশ্নের উপরে টপিকের নাম যুক্ত হবে (পরীক্ষার প্রশ্নপত্র চাইলে টিক তুলে দিন)।'
                        : 'নিচে থেকে বেছে নিন কোন কোন ধরনের প্রশ্নের উপরে টপিকের নাম যুক্ত হবে (পরীক্ষার প্রশ্নপত্র চাইলে টিক তুলে দিন)।'}
                    </span>
                  </div>
                </label>
                {aiAssistantIncludeTopicHeaders && !['english_1st', 'english_2nd'].includes(getSubjectCategory(aiAssistantSubject || '')) && (
                  <div className="flex flex-wrap items-center gap-3 pl-7 pt-0.5">
                    {([
                      { key: 'creative', label: 'সৃজনশীল (CQ)' },
                      { key: 'short', label: 'সংক্ষিপ্ত প্রশ্ন' },
                      { key: 'mcq', label: 'বহুনির্বাচনী (MCQ)' },
                    ] as const).map(item => (
                      <label key={item.key} className="inline-flex items-center gap-1.5 cursor-pointer select-none bg-white border border-indigo-200 rounded-md px-2 py-1 text-[11px] font-black text-indigo-900 hover:border-indigo-400">
                        <Checkbox
                          checked={aiAssistantTopicHeaderTypes[item.key]}
                          onCheckedChange={(c) =>
                            setAiAssistantTopicHeaderTypes(prev => ({ ...prev, [item.key]: !!c }))
                          }
                        />
                        <span>{item.label}</span>
                      </label>
                    ))}
                  </div>
                )}
              </div>

              {/* Include Answers Toggle */}
              <div className="p-2.5 rounded-xl border border-emerald-300 bg-emerald-50/60">
                <label className="flex items-start gap-2.5 cursor-pointer select-none">
                  <Checkbox
                    checked={aiAssistantIncludeAnswers}
                    onCheckedChange={(c) => setAiAssistantIncludeAnswers(!!c)}
                    className="mt-0.5"
                  />
                  <div>
                    <span className="text-xs font-black text-emerald-950 block">
                      ✅ উত্তরসহ তৈরি করুন (প্রশ্ন + সহজ ও পূর্ণ-নম্বর উপযোগী উত্তর)
                    </span>
                    <span className="text-[11px] font-bold text-emerald-800">
                      টিক দিলে শুধু তৈরিকৃত প্রশ্নগুলোর উত্তর সহজ সরল ভাষায় (অযথা বড় না করে ক=১, খ=২, গ=৩, ঘ=৪ ও গণিতে পূর্ণ নম্বর পাওয়ার মতো করে) সাথে যুক্ত হবে।
                    </span>
                  </div>
                </label>
              </div>

              {/* Custom Topic Input */}
              <div className="space-y-1">
                <label className="text-xs font-black text-slate-700">📌 নির্দিষ্ট টপিক বা ফোকাস এরিয়া (ঐচ্ছিক)</label>
                <Input
                  placeholder="যেমন: সমত্বরণ ও গতির সমীকরণসমূহ, নিউটনের ৩য় সূত্র..."
                  value={aiAssistantPrompt}
                  onChange={(e) => setAiAssistantPrompt(e.target.value)}
                  className="h-9 font-bold text-xs bg-slate-50 border-purple-200"
                />
              </div>
            </div>

            <DialogFooter className="shrink-0 gap-2 sm:gap-0 border-t pt-3">
              <Button variant="outline" size="sm" onClick={() => setAiAssistantOpen(false)}>বাতিল</Button>
              <Button
                onClick={handleAiAssistantSubmit}
                disabled={isAiExpanding || totalAiQuestionsCount === 0}
                className="font-black bg-gradient-to-r from-purple-600 via-indigo-600 to-emerald-600 hover:from-purple-700 hover:to-emerald-700 text-white text-xs h-9 shadow-md"
              >
                {isAiExpanding ? (
                  <>
                    <Loader2 className="w-3.5 h-3.5 mr-1.5 animate-spin" /> তৈরি হচ্ছে...
                  </>
                ) : (
                  totalAiDiagramQuestionsCount > 0
                    ? `✨ ${toBengaliNumber(totalAiQuestionsCount)}টি প্রশ্ন তৈরি ও যুক্ত করুন (${toBengaliNumber(totalAiBaseQuestionsCount)}+${toBengaliNumber(totalAiDiagramQuestionsCount)})`
                    : `✨ ${toBengaliNumber(totalAiQuestionsCount)}টি প্রশ্ন তৈরি ও যুক্ত করুন`
                )}
              </Button>
            </DialogFooter>
          </DialogContent>
        </Dialog>

        {/* ── Dialog 3: Ready-made Templates Modal ── */}
        <Dialog open={templateModalOpen} onOpenChange={setTemplateModalOpen}>
          <DialogContent className="font-kalpurush max-w-2xl bg-white border-2 border-indigo-200">
            <DialogHeader>
              <DialogTitle className="text-lg font-black flex items-center gap-2 text-indigo-950">
                <LayoutTemplate className="h-5 w-5 text-indigo-600" /> রেডিমেড প্রশ্নপত্র টেমপ্লেট
              </DialogTitle>
            </DialogHeader>
            <div className="space-y-3 py-2 max-h-[70vh] overflow-y-auto pr-1">
              <p className="text-xs text-slate-600 font-bold">
                যেকোনো একটি রেডিমেড কাঠামো বেছে নিন। এটি বর্তমান প্রশ্নপত্রে ফরম্যাটসহ স্বয়ংক্রিয়ভাবে যুক্ত হবে।
              </p>
              <div className="grid grid-cols-1 gap-2.5">
                {QUESTION_TEMPLATES.map(tmpl => (
                  <div
                    key={tmpl.id}
                    className="p-3 border-2 border-slate-200 hover:border-indigo-500 rounded-xl transition-all cursor-pointer bg-slate-50/50 hover:bg-indigo-50/30 flex items-center justify-between"
                    onClick={() => {
                      insertSnippet(tmpl.content);
                      setTemplateModalOpen(false);
                      toast({ title: 'টেমপ্লেট যুক্ত হয়েছে! 📑', description: `${tmpl.title} সফলভাবে যুক্ত হয়েছে।` });
                    }}
                  >
                    <div>
                      <p className="font-black text-sm text-slate-900">{tmpl.title}</p>
                      <p className="text-xs text-slate-500 font-bold mt-0.5">{tmpl.desc}</p>
                    </div>
                    <Button size="sm" className="font-bold bg-indigo-600 hover:bg-indigo-700 text-white shrink-0 ml-3">
                      যুক্ত করুন
                    </Button>
                  </div>
                ))}
              </div>
            </div>
          </DialogContent>
        </Dialog>

        {/* ── Dialog 4: QR Code Modal ── */}
        <Dialog open={qrModalOpen} onOpenChange={setQrModalOpen}>
          <DialogContent className="font-kalpurush max-w-md bg-white border-2 border-indigo-200">
            <DialogHeader>
              <DialogTitle className="text-lg font-black flex items-center gap-2 text-indigo-950">
                <QrCode className="h-5 w-5 text-indigo-600" /> প্রশ্নপত্রে QR কোড যুক্ত করুন
              </DialogTitle>
            </DialogHeader>
            <div className="space-y-3 py-2">
              <div className="space-y-1">
                <label className="text-xs font-bold text-slate-700">লিংক বা ইউআরএল (URL) *</label>
                <Input
                  placeholder="যেমন: https://youtube.com/watch?v=... বা ড্রাইভ লিংক"
                  value={qrUrl}
                  onChange={e => setQrUrl(e.target.value)}
                  className="h-9 text-xs font-bold"
                />
              </div>
              <div className="space-y-1">
                <label className="text-xs font-bold text-slate-700">ক্যাপশন / শিরোনাম</label>
                <Input
                  placeholder="যেমন: ক্লাসের ভিডিও দেখতে স্ক্যান করুন"
                  value={qrCaption}
                  onChange={e => setQrCaption(e.target.value)}
                  className="h-9 text-xs font-bold"
                />
              </div>
              <div className="space-y-1">
                <label className="text-xs font-bold text-slate-700">সাইজ</label>
                <Select value={qrSize} onValueChange={setQrSize}>
                  <SelectTrigger className="h-9 font-bold text-xs"><SelectValue /></SelectTrigger>
                  <SelectContent>
                    <SelectItem value="90" className="font-bold text-xs">ছোট (90px)</SelectItem>
                    <SelectItem value="110" className="font-bold text-xs">মাঝারি (110px)</SelectItem>
                    <SelectItem value="140" className="font-bold text-xs">বড় (140px)</SelectItem>
                  </SelectContent>
                </Select>
              </div>
            </div>
            <DialogFooter className="gap-2 sm:gap-0">
              <Button variant="outline" size="sm" onClick={() => setQrModalOpen(false)}>বাতিল</Button>
              <Button onClick={handleInsertQrCode} className="font-bold bg-indigo-600 hover:bg-indigo-700 text-white">QR কোড বসান</Button>
            </DialogFooter>
          </DialogContent>
        </Dialog>
      </div>

      {/* ── Print & Word-like Full-screen Mode ── */}
      {isPrintMode && (
        <QuestionPrintView
          meta={{
            ...meta,
            content: stripDuplicateHighlightsFromHtml(
              (contentEditableRef.current?.innerHTML?.trim() && !contentEditableRef.current?.innerHTML?.includes('এখানে আপনার প্রশ্নপত্রের কন্টেন্ট সরাসরি লিখুন'))
                ? contentEditableRef.current.innerHTML
                : (documentContent || meta.content)
            )
          }}
          questions={questions}
          questionsB={questionsB}
          appName={appName}
          softwareConfig={softwareConfig}
          onMetaChange={(updates) => setMeta(prev => ({ ...prev, ...updates }))}
          onSave={async (updatedContent, styles, extra) => {
            if (!user || !db) return;
            const docId = editId || doc(collection(db, 'questions')).id;
            const dataToSave: any = {
              ...meta,
              ...(extra?.metaUpdates || {}),
              content: stripDuplicateHighlightsFromHtml(updatedContent),
              manualPages: extra?.manualPages || null,
              pageStyles: styles,
              fileName: extra?.fileName || null,
              exam: extra?.exam || meta.exam || 'পরীক্ষা',
              isEditorSaved: true,
              userId: user.uid,
              updatedAt: serverTimestamp(),
              isMcq: questions.some(q => q.type === 'mcq'),
            };
            if (extra?.metaUpdates) {
              setMeta(prev => ({ ...prev, ...extra.metaUpdates }));
            }
            if (!editId) dataToSave.createdAt = serverTimestamp();
            if (questions && questions.length > 0) {
              dataToSave.questions = questions.map(q => ({
                id: q.id,
                type: q.type,
                content: q.content,
                imageUrl: q.imageUrl || '',
                section: q.section || ''
              }));
            }
            await setDoc(doc(db, 'questions', docId), dataToSave, { merge: true });
            if (!editId) {
              const chList = splitChapterList(extra?.metaUpdates?.chapter || meta.chapter);
              incrementChapterStat({ db, userId: user.uid, classId: extra?.metaUpdates?.classId || meta.classId, subject: extra?.metaUpdates?.subject || meta.subject, chapters: chList, field: 'savedQuestionsCount' }).then(() => emitChapterStatsUpdated());
              router.replace(`/create-question?id=${docId}&print=true`);
            }
          }}
          onBack={() => {
            const p = new URLSearchParams(window.location.search);
            p.delete('print');
            router.push(`${window.location.pathname}?${p.toString()}`);
          }}
        />
      )}

      <style dangerouslySetInnerHTML={{ __html: `
        @media screen {
          .math-frac { display: inline-flex; flex-direction: column; vertical-align: middle; text-align: center; font-size: 0.85em; margin: 0 2px; }
          .math-num { border-bottom: 0.5pt solid black; padding: 0 1px; }
          .math-den { padding: 0 1px; }
          .math-sqrt { display: inline-flex; align-items: center; }
          .math-sqrt-stem { border-top: 0.5pt solid black; padding-top: 1px; }
          .math-sup { font-size: 0.7em; vertical-align: super; }
          .math-sub { font-size: 0.7em; vertical-align: sub; }
          .q-num,
          strong[contenteditable="false"] {
            display: inline !important;
            font-weight: bold !important;
            color: black !important;
            user-select: text !important;
            margin-right: 6px !important;
          }
          .cq-item > div,
          .cq-item div,
          .short-item div {
            display: block !important;
          }
          .cq-mark,
          .short-mark {
            float: right !important;
            display: inline-block !important;
            user-select: text !important;
          }
          .duplicate-question-highlight {
            position: relative !important;
            background-color: #fef2f2 !important;
            border: 1.5px solid #ef4444 !important;
            border-left: 5px solid #dc2626 !important;
            border-radius: 6px !important;
            padding: 8px 10px !important;
            margin: 6px 0 !important;
            color: #dc2626 !important;
          }
          .duplicate-question-highlight *,
          .duplicate-question-highlight .q-num,
          .duplicate-question-highlight strong {
            color: #dc2626 !important;
          }
          .duplicate-question-highlight::before {
            content: attr(data-duplicate-label);
            display: inline-block;
            max-width: 100%;
            box-sizing: border-box;
            background-color: #dc2626;
            color: #ffffff !important;
            font-size: 10px;
            font-weight: 800;
            line-height: 1.3;
            padding: 2px 8px;
            border-radius: 9999px;
            margin-bottom: 5px;
            margin-right: 6px;
            vertical-align: middle;
            overflow-wrap: anywhere;
          }
          @keyframes duplicatePulseRing {
            0% {
              box-shadow: 0 0 0 0 rgba(220, 38, 38, 0.65);
              background-color: #fee2e2;
            }
            50% {
              box-shadow: 0 0 0 8px rgba(220, 38, 38, 0.15);
              background-color: #fecaca;
            }
            100% {
              box-shadow: 0 0 0 0 rgba(220, 38, 38, 0);
              background-color: #fef2f2;
            }
          }
          .duplicate-question-pulse {
            animation: duplicatePulseRing 0.8s ease-in-out 2 !important;
          }
        }
        @media print {
          :root,
          html,
          html.dark,
          body,
          body.dark,
          #__next,
          .dark,
          [data-theme="dark"],
          .paper {
            color-scheme: light !important;
            background: #ffffff !important;
            background-color: #ffffff !important;
            color: #000000 !important;
            -webkit-print-color-adjust: exact !important;
            print-color-adjust: exact !important;
          }
          html, body {
            background: #ffffff !important;
            background-color: #ffffff !important;
            color: #000000 !important;
            margin: 0 !important;
            padding: 0 !important;
            height: auto !important;
            min-height: 0 !important;
            width: 100% !important;
            overflow: visible !important;
            position: static !important;
          }
          .no-print,
          .no-print * {
            display: none !important;
          }
          .paper-institutional-header,
          .paper header {
            display: block !important;
            visibility: visible !important;
          }
          .paper {
            position: relative !important;
            margin: 0 auto !important;
            background: #ffffff !important;
            background-color: #ffffff !important;
            color: #000000 !important;
            box-shadow: none !important;
          }
          .paper * {
            color: #000000 !important;
            text-shadow: none !important;
          }
          .duplicate-question-highlight {
            background: transparent !important;
            background-color: transparent !important;
            border: none !important;
            padding: 0 !important;
            margin: 0 !important;
          }
          .duplicate-question-highlight::before {
            display: none !important;
            content: none !important;
          }
          body > div,
          #__next,
          .min-h-screen {
            position: static !important;
            display: block !important;
            height: auto !important;
            min-height: 0 !important;
            max-height: none !important;
            width: 100% !important;
            overflow: visible !important;
            margin: 0 !important;
            padding: 0 !important;
            background: #ffffff !important;
          }
          @page {
            size: auto;
            margin: 0 !important;
          }
        }
      `}} />

      {/* Canvas Clear Confirmation Dialog (asks whether to save before clearing) */}
      <Dialog open={clearConfirmOpen} onOpenChange={setClearConfirmOpen}>
        <DialogContent className="font-kalpurush max-w-md bg-white border-2 border-rose-200 z-[160]">
          <DialogHeader>
            <DialogTitle className="text-base font-black text-rose-900 flex items-center gap-2">
              <Trash2 className="w-5 h-5 text-rose-600" /> ক্যানভাসের লেখা ক্লিয়ার করবেন?
            </DialogTitle>
          </DialogHeader>
          <div className="py-2 text-xs font-bold text-slate-700 leading-relaxed">
            ক্যানভাস পরিষ্কার করার আগে বর্তমান প্রশ্নগুলো প্রশ্ন ব্যাংকে সেভ করতে চান কি?
          </div>
          <DialogFooter className="gap-2 flex-wrap sm:justify-end">
            <Button type="button" variant="outline" size="sm" onClick={() => setClearConfirmOpen(false)} disabled={isClearingWithSave}>
              বাতিল
            </Button>
            <Button type="button" variant="destructive" size="sm" onClick={performClearCanvas} disabled={isClearingWithSave} className="font-black">
              সেভ ছাড়াই ক্লিয়ার করুন
            </Button>
            <Button type="button" size="sm" onClick={handleSaveAndClearCanvas} disabled={isClearingWithSave} className="bg-indigo-600 hover:bg-indigo-700 text-white font-black">
              {isClearingWithSave ? 'সেভ হচ্ছে...' : 'আগে সেভ করে ক্লিয়ার করুন'}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

    </div>
  );
}

export default function CreateQuestionPage() { 
  return (
    <Suspense fallback={<div className="flex justify-center p-20 font-kalpurush"><Loader2 className="animate-spin text-primary" /></div>}>
      <CreateQuestionContent />
    </Suspense>
  ); 
}
