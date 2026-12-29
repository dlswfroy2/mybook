import { BankQuestion, normalizeText } from '@/lib/question-bank-storage';

export type QuestionIssueKind =
  | 'duplicate'
  | 'missing-stimulus'
  | 'missing-subquestions'
  | 'missing-diagram'
  | 'missing-options'
  | 'multiple-short'
  | 'text-error'
  | 'wrong-chapter';

export interface QuestionAuditIssue {
  kind: QuestionIssueKind;
  label: string;
  detail: string;
  suggestedChapter?: string;
}

export interface DuplicateGroup {
  key: string;
  type: BankQuestion['type'];
  preview: string;
  questions: BankQuestion[];
}

export interface QuestionAuditResult {
  totalScanned: number;
  issuesByQuestionId: Record<string, QuestionAuditIssue[]>;
  duplicateGroups: DuplicateGroup[];
  flaggedQuestions: Array<{
    question: BankQuestion;
    displaySerial: number;
    issues: QuestionAuditIssue[];
  }>;
  summary: {
    duplicateQuestionsCount: number;
    duplicateExtraCount: number;
    missingStimulusCount: number;
    missingSubquestionsCount: number;
    missingDiagramCount: number;
    missingOptionsCount: number;
    multipleShortCount: number;
    textErrorCount: number;
    wrongChapterCount: number;
    totalFlagged: number;
  };
}

function stripLeadingSerial(text: string): string {
  return String(text || '')
    .replace(/^[০-৯0-9]+[।.)]\s*/u, '')
    .trim();
}

function normalizeForDuplicateCheck(q: BankQuestion): string {
  let raw = stripLeadingSerial(q.content || '');
  if (q.type === 'mcq' && Array.isArray(q.options) && q.options.length > 0) {
    raw += ' ' + q.options.join(' ');
  }
  return raw
    .replace(/<[^>]+>/g, ' ')
    .replace(/\$+/g, '')
    .replace(/\(?[ক-ঘa-d]\)[.)।]?\s*/gi, ' ')
    .replace(/[।.,!?;:'"“”‘’()[\]{}\-–—_]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim()
    .toLowerCase();
}

function extractMcqOptionsCount(q: BankQuestion): { stem: string; count: number } {
  const cleaned = stripLeadingSerial(q.content || '');
  const marker = /(?:^|\n|\s)(?:\(([কaA])\)|([কaA])[.)।])\s*/;
  const match = cleaned.match(marker);
  let stem = cleaned;
  let optionCount = 0;

  if (Array.isArray(q.options) && q.options.length > 0) {
    const valid = q.options
      .map((o) => String(o || '').replace(/^\(?[ক-ঘa-d]\)?[.)।]?\s*/i, '').trim())
      .filter(Boolean);
    optionCount = valid.length;
  }

  if (match && match.index !== undefined) {
    stem = cleaned.slice(0, match.index).trim();
    const optPart = cleaned.slice(match.index);
    const inlineMatches = optPart.match(/(?:\([ক-ঘa-d]\)|(?:^|\s)[ক-ঘa-d][.)।])/gi) || [];
    if (inlineMatches.length > optionCount) {
      optionCount = inlineMatches.length;
    }
  }

  return { stem, count: optionCount };
}

function extractChapterKeywords(chapterTitle: string): string[] {
  const cleaned = String(chapterTitle || '')
    .replace(/^(?:প্রথম|দ্বিতীয়|তৃতীয়|চতুর্থ|পঞ্চম|ষষ্ঠ|সপ্তম|অষ্টম|নবম|দশম|একাদশ|দ্বাদশ|[০-৯0-9]+(?:ম|য়|র্থ|ষ্ঠ|শ)?)\s*অধ্যায়\s*[:ঃ-]?\s*/u, '')
    .replace(/^(?:গদ্য|পদ্য|কবিতা|সহপাঠ|নাটক|উপন্যাস|অধ্যায়|পরিচ্ছেদ|Unit|Lesson|Chapter)\s*[:ঃ-]?\s*/iu, '')
    .trim();

  const stopWords = new Set([
    'ও', 'এবং', 'এর', 'থেকে', 'নিয়ে', 'ওপর', 'অধ্যায়', 'পরিচ্ছেদ', 'পাঠ', 'বিষয়',
    'বাংলাদেশ', 'আমাদের', 'পরিচিতি', 'ধারণা', 'গুরুত্ব', 'সমস্যা', 'সমাধান',
    'and', 'the', 'of', 'in', 'to', 'for', 'with',
  ]);

  const tokens = cleaned
    .split(/[\s,;:()[\]/\-–—]+/)
    .map((t) => t.trim())
    .filter((t) => t.length >= 3 && !stopWords.has(t.toLowerCase()));

  const phrases: string[] = [];
  if (cleaned.length >= 4) phrases.push(cleaned);
  for (const t of tokens) {
    if (!phrases.includes(t)) phrases.push(t);
  }
  return phrases;
}

function detectTextErrors(q: BankQuestion): string[] {
  const content = String(q.content || '').trim();
  const reasons: string[] = [];

  if (!content || content.length < 5) {
    reasons.push('প্রশ্নের লেখা খালি বা অতি ক্ষুদ্র');
  }
  if (/\uFFFD/.test(content)) {
    reasons.push('ভাঙা/অস্পষ্ট ক্যারেক্টার () রয়েছে');
  }
  if (/\b(undefined|null)\b|\[object Object\]/i.test(content)) {
    reasons.push('অবৈধ টেক্সট (undefined/null) রয়েছে');
  }
  if (/\?\?\?/.test(content)) {
    reasons.push('অস্পষ্ট প্রশ্নবোধক চিহ্ন (???) রয়েছে');
  }
  const dollarMatches = content.match(/(?<!\\)\$/g);
  if (dollarMatches && dollarMatches.length % 2 !== 0) {
    reasons.push('গণিতের LaTeX ($) চিহ্ন সঠিকভাবে বন্ধ করা হয়নি');
  }
  if (/<(div|span|p|table|tr|td|b|i|strong)\b[^>]*$/i.test(content)) {
    reasons.push('অসম্পূর্ণ HTML ট্যাগ রয়েছে');
  }
  if (/\[(?:চিত্র|ছবি|image|diagram)\s*(?:যুক্ত করুন|নেই|missing)?\]/i.test(content)) {
    reasons.push('প্লেসহোল্ডার লেখা ([চিত্র...]) রয়ে গেছে');
  }
  return reasons;
}

function detectMissingDiagram(q: BankQuestion): boolean {
  const content = String(q.content || '');
  const hasValidImg =
    Boolean(q.imageUrl && /^(data:image\/|https?:\/\/|\/)/i.test(q.imageUrl.trim())) ||
    /<(?:img|svg)\b/i.test(content);

  if (q.imageUrl && q.imageUrl.trim() && !/^(data:image\/|https?:\/\/|\/)/i.test(q.imageUrl.trim())) {
    return true; // broken image URL
  }
  if (hasValidImg) return false;

  const diagramCueRegex =
    /(?:প্রদত্ত\s*চিত্রে|পাশের\s*চিত্রে|নিচের\s*চিত্রে|উপরের\s*চিত্রে|চিত্র\s*অনুযায়ী|চিত্রে\s*(?:দেখা|প্রদর্শিত|উল্লিখিত)|চিত্রটি\s*(?:লক্ষ্য|দেখ)|ছবিটি\s*দেখে|গ্রাফ\s*থেকে|লেখচিত্র\s*থেকে|বিন্দুগুলোর\s*অবস্থান\s*চিত্রে)/u;

  return diagramCueRegex.test(content);
}

function detectMultipleShortQuestions(q: BankQuestion): boolean {
  if (q.type !== 'short') return false;
  const content = String(q.content || '').trim();
  if (!content) return false;

  const lines = content
    .split(/\n+/)
    .map((l) => l.trim())
    .filter(Boolean);

  const numberedLines = lines.filter((l) =>
    /^(?:[০-৯0-9]+[।.)]|[ক-ঙa-e][।.)]|\([০-৯0-9ক-ঙa-e]\))\s+/u.test(l)
  );
  if (numberedLines.length >= 2) return true;

  const questionMarkLines = lines.filter((l) => l.endsWith('?') || l.endsWith('?'));
  if (questionMarkLines.length >= 2) return true;

  const inlineNumbers = content.match(/(?:^|\s)[০-৯0-9]+[।.)]\s+[^\n]{5,}/gu) || [];
  if (inlineNumbers.length >= 2) return true;

  return false;
}

const EXTRA_CHAPTER_TOPIC_HINTS: Array<{ chapterIncludes: string; keywords: string[] }> = [
  { chapterIncludes: 'রসায়নের ধারণা', keywords: ['ফাইটোক্যামিস্ট্রি', 'আলকেমি', 'জাবির', 'ল্যাভয়সিয়ে', 'রসায়নের ধারণা', 'ল্যাবরেটরি', 'নিরাপত্তা প্রতীক', 'রসায়ন'] },
  { chapterIncludes: 'পদার্থের অবস্থা', keywords: ['ব্যাপন', 'নিঃসরণ', 'গলন', 'স্ফুটন', 'উর্ধ্বপাতন', 'কণার গতিতত্ত্ব', 'পদার্থের অবস্থা'] },
  { chapterIncludes: 'পদার্থের গঠন', keywords: ['পরমাণু', 'প্রোটন', 'নিউট্রন', 'ইলেকট্রন', 'আইসোটোপ', 'বোর', 'রাদারফোর্ড', 'পারমাণবিক সংখ্যা'] },
  { chapterIncludes: 'পর্যায় সারণি', keywords: ['পর্যায় সারণি', 'মেন্ডেলিফ', 'গ্রুপ', 'পর্যায়', 'ক্ষার ধাতু', 'হ্যালোজেন', 'নিষ্ক্রিয় গ্যাস'] },
  { chapterIncludes: 'রাসায়নিক বন্ধন', keywords: ['আয়নিক বন্ধন', 'সমযোজী বন্ধন', 'ধাতব বন্ধন', 'যোজনী', 'যোজ্যতা', 'অষ্টক', 'দুইয়ের নিয়ম'] },
  { chapterIncludes: 'মোলের ধারণা', keywords: ['মোল', 'অ্যাভোগাড্রো', 'মোলার', 'স্থূল সংকেত', 'আণবিক সংকেত', 'লিমিটিং বিক্রিয়ক', 'শতকরা সংযুতি'] },
  { chapterIncludes: 'সেট ও ফাংশন', keywords: ['সেট', 'ফাংশন', 'ভেনচিত্র', 'ডোমেন', 'রেঞ্জ', 'অন্বয়'] },
  { chapterIncludes: 'রেখা, কোণ ও ত্রিভুজ', keywords: ['ত্রিভুজ', 'সর্বসম', 'বহিঃস্থ কোণ', 'সমকোণী', 'সূক্ষ্মকোণ', 'স্থূলকোণ', 'সমান্তরাল রেখা'] },
];

export function auditBankQuestions(
  scopedQuestions: BankQuestion[],
  options: {
    availableChapters: string[];
    selectedChapter: string;
    isSameChapterFn?: (a?: string, b?: string) => boolean;
  }
): QuestionAuditResult {
  const issuesByQuestionId: Record<string, QuestionAuditIssue[]> = {};
  const addIssue = (id: string, issue: QuestionAuditIssue) => {
    if (!issuesByQuestionId[id]) issuesByQuestionId[id] = [];
    if (!issuesByQuestionId[id].some((i) => i.kind === issue.kind && i.detail === issue.detail)) {
      issuesByQuestionId[id].push(issue);
    }
  };

  // 1. Duplicate detection grouped by (type + normalized text)
  const dupBuckets = new Map<string, BankQuestion[]>();
  for (const q of scopedQuestions) {
    const norm = normalizeForDuplicateCheck(q);
    if (!norm || norm.length < 6) continue;
    const key = `${q.type}::${norm}`;
    const arr = dupBuckets.get(key) || [];
    arr.push(q);
    dupBuckets.set(key, arr);
  }

  const duplicateGroups: DuplicateGroup[] = [];
  let duplicateExtraCount = 0;

  dupBuckets.forEach((group, key) => {
    if (group.length > 1) {
      duplicateGroups.push({
        key,
        type: group[0].type,
        preview: stripLeadingSerial(group[0].content || '').slice(0, 120),
        questions: group,
      });
      duplicateExtraCount += group.length - 1;
      group.forEach((q, idx) => {
        addIssue(q.id, {
          kind: 'duplicate',
          label: 'ডুপ্লিকেট প্রশ্ন',
          detail: `এই প্রশ্নটি মোট ${group.length} বার রয়েছে (কপি #${idx + 1})`,
        });
      });
    }
  });

  const sameChapter = options.isSameChapterFn || ((a?: string, b?: string) => normalizeText(a || '') === normalizeText(b || ''));

  // Precompute chapter keywords
  const chapterKeywordEntries = options.availableChapters.map((ch) => {
    const kws = extractChapterKeywords(ch);
    const normCh = normalizeText(ch);
    for (const hint of EXTRA_CHAPTER_TOPIC_HINTS) {
      if (normCh.includes(normalizeText(hint.chapterIncludes))) {
        hint.keywords.forEach((hk) => { if (!kws.includes(hk)) kws.push(hk); });
      }
    }
    return {
      chapter: ch,
      normChapter: normCh,
      keywords: kws,
    };
  });

  // 2. Per-question structural & quality checks
  for (const q of scopedQuestions) {
    const content = String(q.content || '').trim();

    // Text / formatting errors
    const textErrs = detectTextErrors(q);
    if (textErrs.length > 0) {
      addIssue(q.id, {
        kind: 'text-error',
        label: 'লেখার ভুল / অসম্পূর্ণ',
        detail: textErrs.join('; '),
      });
    }

    // Creative checks: missing stimulus & sub-questions
    if (q.type === 'creative') {
      const subIdx = content.search(/(?:^|\n)\s*ক\s*[।.)]/u);
      const stimulus = subIdx === -1 ? content : content.slice(0, subIdx).trim();
      const hasImage = Boolean(q.imageUrl && q.imageUrl.trim());

      if (subIdx === 0 || (subIdx > 0 && stimulus.length < 8 && !hasImage)) {
        addIssue(q.id, {
          kind: 'missing-stimulus',
          label: 'উদ্দীপক নেই',
          detail: 'সৃজনশীল প্রশ্নের ক-এর আগে কোনো উদ্দীপক বা চিত্র পাওয়া যায়নি',
        });
      }

      const hasKa = /(?:^|\n)\s*ক\s*[।.)]/u.test(content);
      const hasKha = /(?:^|\n)\s*খ\s*[।.)]/u.test(content);
      const hasGa = /(?:^|\n)\s*গ\s*[।.)]/u.test(content);
      const hasGha = /(?:^|\n)\s*ঘ\s*[।.)]/u.test(content);
      const missingParts: string[] = [];
      if (!hasKa) missingParts.push('ক');
      if (!hasKha) missingParts.push('খ');
      if (!hasGa) missingParts.push('গ');
      // ঘ is optional in some math/science 3-part CQs, flag only if ক/খ/গ missing
      if (missingParts.length > 0) {
        addIssue(q.id, {
          kind: 'missing-subquestions',
          label: 'উপ-প্রশ্ন অসম্পূর্ণ',
          detail: `সৃজনশীল প্রশ্নে (${missingParts.join(', ')}) অংশ পাওয়া যায়নি${!hasGha ? ' (ঘ-ও নেই)' : ''}`,
        });
      }
    }

    // MCQ checks: missing / incomplete options or stem
    if (q.type === 'mcq') {
      const { stem, count } = extractMcqOptionsCount(q);
      if (!stem || stem.length < 3) {
        addIssue(q.id, {
          kind: 'text-error',
          label: 'প্রশ্নের মূল লেখা নেই',
          detail: 'বহুনির্বাচনী প্রশ্নের মূল অংশ (উদ্দীপক/প্রশ্ন) খালি',
        });
      }
      if (count === 0) {
        addIssue(q.id, {
          kind: 'missing-options',
          label: 'বহুনির্বাচনী অপশন নেই',
          detail: 'কোনো (ক, খ, গ, ঘ) অপশন পাওয়া যায়নি',
        });
      } else if (count < 4) {
        addIssue(q.id, {
          kind: 'missing-options',
          label: 'অপশন অসম্পূর্ণ',
          detail: `৪টির বদলে মাত্র ${count}টি অপশন পাওয়া গেছে`,
        });
      }
    }

    // Short question: multiple merged questions
    if (detectMultipleShortQuestions(q)) {
      addIssue(q.id, {
        kind: 'multiple-short',
        label: 'একাধিক সংক্ষিপ্ত প্রশ্ন একসাথে',
        detail: 'একটি এন্ট্রির ভেতর একাধিক সংক্ষিপ্ত প্রশ্ন একসাথে যুক্ত রয়েছে',
      });
    }

    // Missing diagram check
    if (detectMissingDiagram(q)) {
      addIssue(q.id, {
        kind: 'missing-diagram',
        label: 'সঠিক চিত্র নেই',
        detail: 'প্রশ্নে চিত্রের উল্লেখ আছে, কিন্তু সঠিক চিত্র/ছবি যুক্ত নেই',
      });
    }

    // Chapter mismatch check
    const qChapterNorm = normalizeText(q.chapter || '');
    const ownEntry = chapterKeywordEntries.find((c) => sameChapter(q.chapter, c.chapter));
    if (
      !qChapterNorm ||
      qChapterNorm === normalizeText('সাধারণ অধ্যায়') ||
      (chapterKeywordEntries.length > 0 && !ownEntry)
    ) {
      // Try to guess which valid chapter it belongs to
      let bestMatch: { chapter: string; score: number } | null = null;
      const lowerContent = content.toLowerCase();
      for (const entry of chapterKeywordEntries) {
        let score = 0;
        for (const kw of entry.keywords) {
          if (kw.length >= 4 && lowerContent.includes(kw.toLowerCase())) {
            score += kw.length >= 7 ? 2 : 1;
          }
        }
        if (score > 0 && (!bestMatch || score > bestMatch.score)) {
          bestMatch = { chapter: entry.chapter, score };
        }
      }
      addIssue(q.id, {
        kind: 'wrong-chapter',
        label: 'অন্য/অনির্ধারিত অধ্যায়ের প্রশ্ন',
        detail: bestMatch
          ? `বর্তমান অধ্যায় "${q.chapter || 'নেই'}" সঠিক নয় — সম্ভাব্য অধ্যায়: ${bestMatch.chapter}`
          : `বর্তমান অধ্যায় "${q.chapter || 'নেই'}" এই বিষয়ের তালিকায় নেই`,
        suggestedChapter: bestMatch?.chapter,
      });
    } else if (chapterKeywordEntries.length > 1 && ownEntry) {
      // Check if content strongly matches a DIFFERENT chapter while having 0 match with its own chapter
      const lowerContent = content.toLowerCase();
      const ownScore = ownEntry.keywords.reduce(
        (acc, kw) => acc + (kw.length >= 4 && lowerContent.includes(kw.toLowerCase()) ? 1 : 0),
        0
      );

      if (ownScore === 0) {
        let bestOther: { chapter: string; score: number; matchedKw: string } | null = null;
        for (const entry of chapterKeywordEntries) {
          if (sameChapter(q.chapter, entry.chapter)) continue;
          let score = 0;
          let matchedKw = '';
          for (const kw of entry.keywords) {
            if (kw.length >= 5 && lowerContent.includes(kw.toLowerCase())) {
              score += kw.length >= 8 ? 2 : 1;
              if (!matchedKw) matchedKw = kw;
            }
          }
          if (score >= 2 && (!bestOther || score > bestOther.score)) {
            bestOther = { chapter: entry.chapter, score, matchedKw };
          }
        }
        if (bestOther) {
          addIssue(q.id, {
            kind: 'wrong-chapter',
            label: 'অন্য অধ্যায়ের প্রশ্ন হতে পারে',
            detail: `"${bestOther.matchedKw}" অনুযায়ী এটি "${bestOther.chapter}" অধ্যায়ের প্রশ্ন হতে পারে`,
            suggestedChapter: bestOther.chapter,
          });
        }
      }
    }
  }

  const flaggedQuestions = scopedQuestions
    .map((q, idx) => ({
      question: q,
      displaySerial: idx + 1,
      issues: issuesByQuestionId[q.id] || [],
    }))
    .filter((item) => item.issues.length > 0);

  const countKind = (kind: QuestionIssueKind) =>
    flaggedQuestions.filter((item) => item.issues.some((i) => i.kind === kind)).length;

  return {
    totalScanned: scopedQuestions.length,
    issuesByQuestionId,
    duplicateGroups,
    flaggedQuestions,
    summary: {
      duplicateQuestionsCount: countKind('duplicate'),
      duplicateExtraCount,
      missingStimulusCount: countKind('missing-stimulus'),
      missingSubquestionsCount: countKind('missing-subquestions'),
      missingDiagramCount: countKind('missing-diagram'),
      missingOptionsCount: countKind('missing-options'),
      multipleShortCount: countKind('multiple-short'),
      textErrorCount: countKind('text-error'),
      wrongChapterCount: countKind('wrong-chapter'),
      totalFlagged: flaggedQuestions.length,
    },
  };
}