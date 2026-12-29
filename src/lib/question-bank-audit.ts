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
  /** Copies that exist in the same subject/class outside the current chapter filter */
  crossChapter?: boolean;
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
    missingStimulusOrPartsCount: number;
    missingDiagramCount: number;
    missingOptionsCount: number;
    multipleShortCount: number;
    textErrorCount: number;
    wrongChapterCount: number;
    totalFlagged: number;
  };
}

const BENGALI_TO_ASCII_DIGITS: Record<string, string> = {
  '০': '0', '১': '1', '২': '2', '৩': '3', '৪': '4',
  '৫': '5', '৬': '6', '৭': '7', '৮': '8', '৯': '9',
};

/**
 * Normalizes Bengali Unicode variants, zero-width chars, NBSP, and common HTML entities.
 * Fixes mismatches such as decomposed 'য়'/'ড়'/'ঢ়' vs precomposed 'য়'/'ড়'/'ঢ়'.
 */
export function normalizeUnicodeBn(raw: string): string {
  return String(raw || '')
    .normalize('NFC')
    .replace(/[\u200B-\u200F\uFEFF\u00AD]/g, '')
    .replace(/\u00A0/g, ' ')
    .replace(/\u09AF\u09BC/g, 'য়')
    .replace(/\u09A1\u09BC/g, 'ড়')
    .replace(/\u09A2\u09BC/g, 'ঢ়')
    .replace(/&nbsp;/gi, ' ')
    .replace(/&amp;/gi, '&')
    .replace(/&lt;/gi, '<')
    .replace(/&gt;/gi, '>')
    .replace(/&quot;/gi, '"')
    .replace(/&#39;/gi, "'");
}

function toAsciiDigits(text: string): string {
  return text.replace(/[০-৯]/g, (d) => BENGALI_TO_ASCII_DIGITS[d] || d);
}

function stripLeadingSerial(text: string): string {
  return normalizeUnicodeBn(text)
    .replace(/^[০-৯0-9]+[।.)]\s*/u, '')
    .trim();
}

/**
 * Strictly strips ONLY explicit MCQ option prefixes like "(ক) ", "ক) ", "ক. ", "ক। ", "(a) ", "a) ", "a. ".
 * Never strips bare leading consonants/letters from real words (e.g., "কলকাতা", "খ", "a + b").
 */
function stripOptionPrefix(opt: string): string {
  return normalizeUnicodeBn(opt)
    .replace(/^(?:\([ক-ঘa-d]\)|[ক-ঘa-d][.)।])\s*/iu, '')
    .trim();
}

function splitInlineMcqOptions(text: string): { stem: string; options: string[]; markerCount: number } {
  const cleaned = stripLeadingSerial(text);
  // Look for the first option (ক) / ক) / ক. / (a) / a) / a.
  const firstMarkerRe = /(?:^|\n|\s)(?:\([কaA]\)|[কaA][.)।])\s*/u;
  const match = cleaned.match(firstMarkerRe);
  if (!match || match.index === undefined) {
    return { stem: cleaned, options: [], markerCount: 0 };
  }

  const markerOffset = match[0].length - match[0].trimStart().length;
  const splitAt = match.index + markerOffset;
  const stem = cleaned.slice(0, splitAt).trim();
  const optSection = cleaned.slice(splitAt);

  // Split strictly on option markers at start of string, newline, or preceded by whitespace
  const optionMarkerGlobal = /(?:^|\n|\s)(?:\([ক-ঘa-d]\)|[ক-ঘa-d][.)।])\s*/giu;
  const markers = Array.from(optSection.matchAll(optionMarkerGlobal));
  if (markers.length === 0) {
    return { stem: cleaned, options: [], markerCount: 0 };
  }

  const options: string[] = [];
  for (let i = 0; i < markers.length; i++) {
    const start = (markers[i].index ?? 0) + markers[i][0].length;
    const end = i + 1 < markers.length ? (markers[i + 1].index ?? optSection.length) : optSection.length;
    const part = optSection.slice(start, end).trim();
    if (part) options.push(part);
  }

  return { stem, options, markerCount: markers.length };
}

function extractMcqStructure(q: BankQuestion): {
  stem: string;
  options: string[];
  hasArrayOptions: boolean;
  markerCount: number;
} {
  const inline = splitInlineMcqOptions(q.content || '');
  const arrayOpts = Array.isArray(q.options)
    ? q.options.map((o) => stripOptionPrefix(String(o || ''))).filter(Boolean)
    : [];

  if (arrayOpts.length > 0 && arrayOpts.length >= inline.options.length) {
    return {
      stem: inline.options.length > 0 && inline.stem.length >= 3 ? inline.stem : stripLeadingSerial(q.content || ''),
      options: arrayOpts,
      hasArrayOptions: true,
      markerCount: Math.max(arrayOpts.length, inline.markerCount),
    };
  }

  if (inline.options.length > 0) {
    return {
      stem: inline.stem,
      options: inline.options,
      hasArrayOptions: false,
      markerCount: inline.markerCount,
    };
  }

  return {
    stem: stripLeadingSerial(q.content || ''),
    options: arrayOpts,
    hasArrayOptions: arrayOpts.length > 0,
    markerCount: arrayOpts.length,
  };
}

function normalizePieceForDuplicate(raw: string): string {
  return toAsciiDigits(normalizeUnicodeBn(raw))
    .replace(/<[^>]+>/g, ' ')
    .replace(/\\\\([a-zA-Z]+)/g, '\\$1')
    .replace(/\$([^$]*)\$/g, '$1')
    .replace(/\$+/g, '')
    .replace(/\\text\{([^}]*)\}/g, '$1')
    .replace(/\[\s*[০-৯0-9]+\s*\]/g, ' ')
    .replace(/\.{2,}|…+/g, ' ')
    .replace(/[−–—]/g, '-')
    // Keep minus sign attached to digits/letters (e.g. -5 vs 5, -a vs a), drop decorative dashes
    .replace(/(^|\s)-+(\s|$)/g, ' ')
    .replace(/[।.,!?;:'"“”‘’()[\]{}_•*+=|/\\~`?]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim()
    .toLowerCase();
}

function normalizeForDuplicateCheck(q: BankQuestion): string {
  if (q.type === 'mcq') {
    const { stem, options } = extractMcqStructure(q);
    const normStem = normalizePieceForDuplicate(stem);
    if (!normStem) return '';
    // Sort canonicalized option values so shuffled option order or inline-vs-array matches 100%
    const normOpts = options
      .map((o) => normalizePieceForDuplicate(o))
      .filter(Boolean)
      .sort();
    return `${normStem}||${normOpts.join('|')}`;
  }

  return normalizePieceForDuplicate(stripLeadingSerial(q.content || ''));
}

function normalizeOptionForIntraCheck(opt: string): string {
  return toAsciiDigits(normalizeUnicodeBn(stripOptionPrefix(opt)))
    .replace(/<[^>]+>/g, ' ')
    .replace(/\\\\([a-zA-Z]+)/g, '\\$1')
    .replace(/\$+/g, '')
    .replace(/\\text\{([^}]*)\}/g, '$1')
    .replace(/\s+/g, ' ')
    .trim()
    .toLowerCase();
}

function isMathSubject(subject?: string): boolean {
  const s = normalizeUnicodeBn(subject || '').toLowerCase();
  return s.includes('গণিত') || s.includes('math');
}

function isIslamOrArabicSubject(subject?: string): boolean {
  const s = normalizeUnicodeBn(subject || '').toLowerCase();
  return s.includes('ইসলাম') || s.includes('আরবি') || s.includes('কুরআন') || s.includes('arabic') || s.includes('islam');
}

function extractChapterKeywords(chapterTitle: string): string[] {
  const cleaned = normalizeUnicodeBn(chapterTitle)
    .replace(/^(?:প্রথম|দ্বিতীয়|তৃতীয়|চতুর্থ|পঞ্চম|ষষ্ঠ|সপ্তম|অষ্টম|নবম|দশম|একাদশ|দ্বাদশ|ত্রয়োদশ|চতুর্দশ|পঞ্চদশ|ষোড়শ|সপ্তদশ|অষ্টাদশ|ঊনবিংশ|বিংশ|[০-৯0-9]+(?:ম|য়|র্থ|ষ্ঠ|শ)?)\s*অধ্যায়\s*[:ঃ-]?\s*/u, '')
    .replace(/^(?:গদ্য|পদ্য|কবিতা|সহপাঠ|নাটক|উপন্যাস|অধ্যায়|পরিচ্ছেদ|Unit|Lesson|Chapter)\s*[:ঃ-]?\s*/iu, '')
    .trim();

  const stopWords = new Set([
    'ও', 'এবং', 'এর', 'থেকে', 'নিয়ে', 'ওপর', 'অধ্যায়', 'পরিচ্ছেদ', 'পাঠ', 'বিষয়', 'কথা',
    'বাংলাদেশ', 'বাংলাদেশের', 'বাংলা', 'বাংলার', 'আমাদের', 'পরিচিতি', 'ধারণা', 'গুরুত্ব',
    'সমস্যা', 'সমাধান', 'বৈশিষ্ট্য', 'ব্যবহার', 'প্রকারভেদ', 'প্রভাব', 'কারণ', 'ফলাফল',
    'ইতিহাস', 'প্রাচীন', 'মধ্যযুগের', 'আধুনিক', 'আন্দোলন', 'শাসন', 'শাসনের', 'শাসনকাল', 'শাসনামলে', 'ইংরেজ',
    'বঙ্গবন্ধু', 'শেখ', 'মুজিবুর', 'রহমান', 'রহমানের',
    'রাজনৈতিক', 'সামাজিক', 'অর্থনৈতিক', 'সাংস্কৃতিক', 'সূচনা', 'পরবর্তী', 'ঘটনাপ্রবাহ',
    'বিশ্ব', 'ধর্ম', 'নৈতিক', 'শিক্ষা', 'তথ্য', 'যোগাযোগ', 'প্রযুক্তি', 'পদ্ধতি', 'প্রক্রিয়া',
    'বিজ্ঞান', 'রসায়ন', 'পদার্থ', 'গণিত', 'পর্যায়', 'গ্রুপ', 'সংখ্যা', 'রাশি', 'নীতি',
    'and', 'the', 'of', 'in', 'to', 'for', 'with',
  ]);

  const tokens = cleaned
    .split(/[\s,;:()[\]/\-–—]+/)
    .map((t) => t.trim())
    .filter((t) => t.length >= 4 && !stopWords.has(t.toLowerCase()));

  const phrases: string[] = [];
  if (cleaned.length >= 6 && !stopWords.has(cleaned.toLowerCase())) phrases.push(cleaned);
  for (const t of tokens) {
    if (!phrases.includes(t)) phrases.push(t);
  }
  return phrases;
}

function detectTextErrors(q: BankQuestion): string[] {
  const rawContent = normalizeUnicodeBn(q.content || '').trim();
  const options = Array.isArray(q.options) ? q.options.map((o) => normalizeUnicodeBn(String(o || '')).trim()) : [];
  const fullText = [rawContent, ...options].filter(Boolean).join('\n');
  const textWithoutMarkup = fullText
    .replace(/<[^>]+>/g, ' ')
    .replace(/https?:\/\/\S+/gi, ' ');
  const reasons: string[] = [];

  if (!rawContent || rawContent.length < 5) {
    reasons.push('প্রশ্নের লেখা খালি বা অতি ক্ষুদ্র');
  }
  if (/\uFFFD/.test(fullText)) {
    reasons.push('ভাঙা/অস্পষ্ট ক্যারেক্টার () রয়েছে');
  }
  if (/[\u0000-\u0008\u000B\u000C\u000E-\u001F]/.test(fullText)) {
    reasons.push('অবৈধ কন্ট্রোল ক্যারেক্টার (যেমন ভাঙা \\frac) রয়েছে');
  }
  if (/\b(undefined|null)\b|\[object Object\]/i.test(rawContent)) {
    reasons.push('অবৈধ টেক্সট (undefined/null) রয়েছে');
  }
  if (/\?\?\?/.test(textWithoutMarkup)) {
    reasons.push('অস্পষ্ট প্রশ্নবোধক চিহ্ন (???) রয়েছে');
  }
  const dollarMatches = rawContent.match(/(?<!\\)\$/g);
  if (dollarMatches && dollarMatches.length % 2 !== 0) {
    reasons.push('গণিতের LaTeX ($) চিহ্ন সঠিকভাবে বন্ধ করা হয়নি');
  }
  if (/<(div|span|p|table|tr|td|b|i|strong)\b[^>]*$/i.test(rawContent)) {
    reasons.push('অসম্পূর্ণ HTML ট্যাগ রয়েছে');
  }
  if (/\[(?:চিত্র|ছবি|image|diagram)\s*(?:যুক্ত করুন|নেই|missing)?\]/i.test(rawContent)) {
    reasons.push('প্লেসহোল্ডার লেখা ([চিত্র...]) রয়ে গেছে');
  }

  // Foreign-script AI/OCR corruption inside Bengali questions (Cyrillic, CJK, Hangul, Kana, Thai, etc.)
  if (/[\u0400-\u04FF]/.test(textWithoutMarkup)) {
    reasons.push('ভুল ভাষা/সিরিলিক (Cyrillic) অক্ষর মিশে আছে');
  }
  if (/[\u3040-\u30FF\u3400-\u4DBF\u4E00-\u9FFF\uAC00-\uD7AF]/.test(textWithoutMarkup)) {
    reasons.push('ভুল ভাষা/চীনা-জাপানি-কোরিয়ান অক্ষর মিশে আছে');
  }
  if (/[\u0E00-\u0EFF\u1000-\u109F\u1780-\u17FF]/.test(textWithoutMarkup)) {
    reasons.push('ভুল ভাষা/থাই-মিয়ানমার অক্ষর মিশে আছে');
  }
  // Devanagari excluding Bengali danda (। U+0964) and double danda (॥ U+0965)
  if (/[\u0900-\u0963\u0966-\u097F]/.test(textWithoutMarkup)) {
    reasons.push('ভুল ভাষা/দেবনাগরী অক্ষর মিশে আছে');
  }
  // Arabic/Persian glued to Bengali OR outside Islam/Arabic subjects
  if (
    /[\u0980-\u09FF][\u0600-\u06FF]|[\u0600-\u06FF][\u0980-\u09FF]/u.test(textWithoutMarkup) ||
    (!isIslamOrArabicSubject(q.subject) && /[\u0600-\u06FF]/.test(textWithoutMarkup))
  ) {
    reasons.push('বাংলা লেখায় আরবি/ফারসি অক্ষর মিশে আছে');
  }

  // Broken Bengali Unicode sequences (after NFC normalization!)
  const orphanVowelMatch = textWithoutMarkup.match(
    /(?:^|[\s"'‘’“”(\[,:;।?!])([\u09BE-\u09C4\u09C7\u09C8\u09CB\u09CC\u09CD\u09D7][^\s"'‘’“”)\],:;।?!]{0,12})/u
  );
  if (orphanVowelMatch) {
    reasons.push(`ভাঙা বাংলা বানান/প্রথম অক্ষর কাটা (${orphanVowelMatch[1]})`);
  }
  const doubleKarMatch = textWithoutMarkup.match(/[^\s]{0,6}[\u09BE-\u09C4\u09C7\u09C8\u09CB\u09CC]{2}[^\s]{0,6}/u);
  if (doubleKarMatch) {
    reasons.push(`ভাঙা/দ্বৈত স্বরচিহ্ন (${doubleKarMatch[0]})`);
  }
  const doubleHasantaMatch = textWithoutMarkup.match(/[^\s]{0,6}\u09CD\u09CD[^\s]{0,6}/u);
  if (doubleHasantaMatch) {
    reasons.push(`অতিরিক্ত হসন্ত (${doubleHasantaMatch[0]})`);
  }

  // Corrupted inline MCQ marker (e.g. "C) ... খ) ... গ) ... ঘ) ..." or "(k) ... (খ) ..." or "(কন) ...")
  if (
    q.type === 'mcq' &&
    options.length === 0 &&
    /(?:^|\n|\s)(?:\([খ-ঘ]\)|[খ-ঘ][.)।])\s*/u.test(rawContent) &&
    !/(?:^|\n|\s)(?:\([কaA]\)|[কaA][.)।])\s*/u.test(rawContent)
  ) {
    reasons.push('প্রথম অপশন মার্কার (ক) ভুল/বিকৃতভাবে লেখা হয়েছে');
  }

  // Duplicate options inside the SAME MCQ (e.g. ["শৈব", "শৈব", "বৈষ্ণব", "মৈত্র"])
  if (q.type === 'mcq') {
    const struct = extractMcqStructure(q);
    if (struct.options.length >= 2) {
      const seen = new Map<string, number>();
      let dupOptLabel = '';
      for (const opt of struct.options) {
        const key = normalizeOptionForIntraCheck(opt);
        if (!key) continue;
        const cnt = (seen.get(key) || 0) + 1;
        seen.set(key, cnt);
        if (cnt === 2 && !dupOptLabel) dupOptLabel = opt.slice(0, 30);
      }
      if (dupOptLabel) {
        reasons.push(`একই অপশন একাধিকবার রয়েছে ("${dupOptLabel}")`);
      }
    }
  }

  return reasons;
}

function detectMissingDiagram(q: BankQuestion): boolean {
  const content = normalizeUnicodeBn(q.content || '');
  const hasValidImg =
    Boolean(q.imageUrl && /^(data:image\/|https?:\/\/|\/)/i.test(q.imageUrl.trim())) ||
    /<(?:img|svg)\b/i.test(content);

  if (q.imageUrl && q.imageUrl.trim() && !/^(data:image\/|https?:\/\/|\/)/i.test(q.imageUrl.trim())) {
    return true; // broken image URL
  }
  if (hasValidImg) return false;

  // Strip non-diagram compound words like "প্রামাণ্য চিত্রে" (documentary), "মানচিত্রে", "চলচ্চিত্রে"
  const sanitized = content.replace(/(?:প্রামাণ্য\s*চিত্র|চলচ্চিত্র|ছায়াচিত্র|মানচিত্র)/gu, '');

  const diagramCueRegex =
    /(?:প্রদত্ত\s*চিত্রে|পাশের\s*চিত্রে|নিচের\s*চিত্রে|উপরের\s*চিত্রে|উদ্দীপকের\s*চিত্রে|চিত্র\s*অনুযায়ী|চিত্র\s*অনুসারে|চিত্রে\s*(?:একটি|দেখা|প্রদর্শিত|উল্লিখিত)|চিত্রটি\s*(?:লক্ষ্য|লক্ষ|দেখ|পর্যবেক্ষণ|অনুসরণ)|ছবিটি\s*(?:দেখে|লক্ষ্য|লক্ষ)|ছবি\s*অনুযায়ী|গ্রাফ\s*(?:থেকে|অনুযায়ী|দেখে)|গ্রাফটি\s*(?:দেখ|লক্ষ্য|লক্ষ)|লেখচিত্র\s*(?:থেকে|অনুযায়ী|দেখে|লক্ষ্য|লক্ষ)|লেখচিত্রটি\s*(?:দেখ|লক্ষ্য|লক্ষ)|বিন্দুগুলোর\s*অবস্থান\s*চিত্রে|উদ্দীপকের\s*বর্তনী|নিচের\s*বর্তনী|প্রদত্ত\s*বর্তনী|বর্তনীটি\s*(?:লক্ষ্য|লক্ষ|দেখ)|সার্কিটটি\s*(?:লক্ষ্য|লক্ষ|দেখ)|ডায়াগ্রাম\s*থেকে|নকশাটি\s*(?:দেখে|লক্ষ্য|লক্ষ))/u;

  if (diagramCueRegex.test(sanitized)) return true;

  // Catch table/chart cues ONLY when there is no inline pipe table or colon-separated numeric table
  const tableCueRegex = /(?:নিচের\s*ছকটি|উপরের\s*ছকটি|নিচের\s*সারণিটি|প্রদত্ত\s*সারণি|সারণিটি\s*(?:লক্ষ্য|লক্ষ|দেখ))/u;
  if (tableCueRegex.test(content)) {
    const hasInlineTable = /\|/.test(content) || /(?:শ্রেণিব্যাপ্তি|গণসংখ্যা)\s*[:：]/u.test(content);
    if (!hasInlineTable) return true;
  }

  return false;
}

function detectMultipleShortQuestions(q: BankQuestion): boolean {
  if (q.type !== 'short') return false;
  const content = normalizeUnicodeBn(q.content || '').trim();
  if (!content) return false;

  const lines = content
    .split(/\n+/)
    .map((l) => l.trim())
    .filter(Boolean);

  const numberedLines = lines.filter((l) =>
    /^(?:[০-৯0-9]+[।.)]|[ক-ঙa-e][।.)]|\([০-৯0-9ক-ঙa-e]\))\s+/u.test(l)
  );
  if (numberedLines.length >= 2) return true;

  const questionMarkLines = lines.filter((l) => l.endsWith('?') || l.endsWith('？'));
  if (questionMarkLines.length >= 2) return true;

  const inlineNumbers = content.match(/(?:^|\s)[০-৯0-9]+[।.)]\s+[^\n]{5,}/gu) || [];
  if (inlineNumbers.length >= 2) return true;

  // Also catch inline MCQ/multi-part merged short entries like "ক. ... খ. ..." or "(ক) ... (খ) ..."
  const hasKaMarker = /(?:^|\n|\s)(?:\(ক\)|ক[।.)])\s+/u.test(content);
  const hasKhaMarker = /(?:^|\n|\s)(?:\(খ\)|খ[।.)])\s+/u.test(content);
  if (hasKaMarker && hasKhaMarker) return true;

  return false;
}

const EXTRA_CHAPTER_TOPIC_HINTS: Array<{ chapterIncludes: string; keywords: string[] }> = [
  // Chemistry
  { chapterIncludes: 'রসায়নের ধারণা', keywords: ['ফাইটোক্যামিস্ট্রি', 'আলকেমি', 'জাবির', 'ল্যাভয়সিয়ে', 'রসায়নের ধারণা', 'ল্যাবরেটরি', 'নিরাপত্তা প্রতীক'] },
  { chapterIncludes: 'পদার্থের অবস্থা', keywords: ['ব্যাপন', 'নিঃসরণ', 'গলন', 'স্ফুটন', 'উর্ধ্বপাতন', 'কণার গতিতত্ত্ব', 'পদার্থের অবস্থা'] },
  { chapterIncludes: 'পদার্থের গঠন', keywords: ['প্রোটন', 'নিউট্রন', 'আইসোটোপ', 'বোর পরমাণু', 'রাদারফোর্ড', 'পারমাণবিক সংখ্যা', 'ভরসংখ্যা'] },
  { chapterIncludes: 'পর্যায় সারণি', keywords: ['পর্যায় সারণি', 'মেন্ডেলিফ', 'ক্ষার ধাতু', 'মৃৎক্ষার ধাতু', 'হ্যালোজেন', 'নিষ্ক্রিয় গ্যাস', 'ডোবেরাইনার', 'নিউল্যান্ড'] },
  { chapterIncludes: 'রাসায়নিক বন্ধন', keywords: ['আয়নিক বন্ধন', 'সমযোজী বন্ধন', 'ধাতব বন্ধন', 'যোজ্যতা ইলেকট্রন', 'অষ্টক নিয়ম', 'দুইয়ের নিয়ম'] },
  { chapterIncludes: 'মোলের ধারণা', keywords: ['অ্যাভোগাড্রো', 'মোলার ভর', 'মোলার আয়তন', 'স্থূল সংকেত', 'আণবিক সংকেত', 'লিমিটিং বিক্রিয়ক', 'শতকরা সংযুতি'] },
  // Math
  { chapterIncludes: 'সেট ও ফাংশন', keywords: ['ভেনচিত্র', 'ডোমেন', 'রেঞ্জ', 'পাওয়ার সেট', 'কার্তেসীয় গুণজ', 'অন্বয়'] },
  { chapterIncludes: 'রেখা, কোণ ও ত্রিভুজ', keywords: ['বহিঃস্থ কোণ', 'সমকোণী ত্রিভুজ', 'সূক্ষ্মকোণ', 'স্থূলকোণ', 'সমান্তরাল রেখা', 'একান্তর কোণ', 'অনুরূপ কোণ'] },
  // History (SSC) — strictly chapter-unique terms only (avoid ruler/party names shared across political & cultural chapters)
  { chapterIncludes: 'ইতিহাস পরিচিতি', keywords: ['হিস্টোরিয়া', 'হেরোডোটাস', 'লিওপোল্ড ফন', 'থুসিডাইডস', 'ইবন খালদুন', 'ইতিহাসের উপাদান'] },
  { chapterIncludes: 'বিশ্বসভ্যতা', keywords: ['সিন্ধু সভ্যতা', 'মহেঞ্জোদারো', 'হরপ্পা', 'ফারাও', 'পিরামিড', 'হায়ারোগ্লিফিক', 'স্পার্টা', 'এথেন্স', 'পেলোপনেসীয়', 'মেসোপটেমিয়া'] },
  { chapterIncludes: 'প্রাচীন বাংলার জনপদ', keywords: ['পুণ্ড্র', 'পুন্ড্র', 'বরেন্দ্র', 'সমতট', 'হরিকেল', 'তাম্রলিপ্ত', 'চন্দ্রদ্বীপ', 'দণ্ডভুক্তি', 'জনপদ'] },
  { chapterIncludes: 'প্রাচীন বাংলার রাজনৈতিক ইতিহাস', keywords: ['মাৎস্যন্যায়', 'মৌর্য সাম্রাজ্য', 'গুপ্ত সাম্রাজ্য', 'শশাঙ্ক', 'সামন্ত সেন'] },
  { chapterIncludes: 'মধ্যযুগের বাংলার রাজনৈতিক ইতিহাস', keywords: ['বারো ভুঁইয়া', 'ঈসা খাঁ', 'ইলিয়াস শাহি', 'নবাব মুর্শিদকুলি'] },
  { chapterIncludes: 'ইংরেজ শাসনের সূচনা', keywords: ['পলাশীর যুদ্ধ', 'সিরাজউদ্দৌলা', 'বক্সারের যুদ্ধ', 'দ্বৈত শাসন', 'চিরস্থায়ী বন্দোবস্ত', 'লর্ড কর্নওয়ালিস'] },
  { chapterIncludes: 'প্রতিরোধ, নবজাগরণ ও সংস্কার', keywords: ['ফরায়েজি আন্দোলন', 'হাজি শরিয়তুল্লাহ', 'বাঁশের কেল্লা', 'সিপাহি বিদ্রোহ', 'ব্রাহ্ম সমাজ', 'ফকির-সন্ন্যাসী'] },
  { chapterIncludes: 'স্বাধিকার আন্দোলন', keywords: ['বঙ্গভঙ্গ', 'স্বদেশি আন্দোলন', 'লাহোর প্রস্তাব', 'ভারত ছাড়ো', 'অসহযোগ আন্দোলন'] },
  { chapterIncludes: 'ভাষা আন্দোলন', keywords: ['তমুদ্দুন মজলিস', 'যুক্তফ্রন্ট', 'একুশ দফা', 'শহীদ মিনার'] },
  { chapterIncludes: 'সামরিক শাসন ও স্বৈরাচার বিরোধী', keywords: ['মৌলিক গণতন্ত্র', 'আগরতলা ষড়যন্ত্র', 'ঊনসত্তরের গণঅভ্যুত্থান'] },
  { chapterIncludes: 'সত্তর এর নির্বাচন ও মুক্তিযুদ্ধ', keywords: ['সত্তরের নির্বাচন', 'অপারেশন সার্চলাইট', 'মুজিবনগর সরকার', 'বীরশ্রেষ্ঠ', 'সেক্টর কমান্ডার', 'সাতই মার্চ'] },
  { chapterIncludes: 'বঙ্গবন্ধু শেখ মুজিবুর রহমানের শাসনকাল', keywords: ['বাহাত্তরের সংবিধান', 'বাকশাল', 'স্বদেশ প্রত্যাবর্তন', 'রক্ষীবাহিনী'] },
];

/**
 * Ranks duplicate copies so the cleanest, most complete, well-tagged copy is kept
 * and lower-quality extra copies are returned for safe deletion.
 */
export function getExtraDuplicateIds(
  duplicateGroups: DuplicateGroup[],
  issuesByQuestionId: Record<string, QuestionAuditIssue[]> = {},
  allowedIds?: Set<string>
): string[] {
  const ids = new Set<string>();
  duplicateGroups.forEach((group) => {
    const sorted = [...group.questions].sort((a, b) => {
      const scoreOf = (q: BankQuestion) => {
        const issues = issuesByQuestionId[q.id] || [];
        const hasValidImg = Boolean(q.imageUrl && /^(data:image\/|https?:\/\/|\/)/i.test(q.imageUrl.trim()));
        const hasTextErr = issues.some((i) => i.kind === 'text-error');
        const hasWrongChap = issues.some((i) => i.kind === 'wrong-chapter');
        const struct = q.type === 'mcq' ? extractMcqStructure(q) : null;
        const optScore = struct
          ? (struct.hasArrayOptions && struct.options.length === 4 ? 15 : struct.options.length * 2)
          : 0;
        const normCh = normalizeUnicodeBn(q.chapter || '').trim();
        const chValidScore = normCh && normCh !== 'সাধারণ অধ্যায়' && !hasWrongChap ? 6 : 0;
        return (
          (hasValidImg ? 20 : 0) +
          optScore +
          (hasTextErr ? 0 : 12) +
          chValidScore +
          (q.board && q.board.trim() ? 3 : 0) +
          (q.year && q.year.trim() ? 2 : 0)
        );
      };
      const diff = scoreOf(b) - scoreOf(a);
      if (diff !== 0) return diff;
      return (a.serialNo || 0) - (b.serialNo || 0);
    });

    // Keep index 0, mark extras for deletion (only if allowed in current scope)
    sorted.slice(1).forEach((q) => {
      if (!allowedIds || allowedIds.has(q.id)) {
        ids.add(q.id);
      }
    });
  });
  return Array.from(ids);
}

export function auditBankQuestions(
  scopedQuestions: BankQuestion[],
  options: {
    availableChapters: string[];
    canonicalChapters?: string[];
    selectedChapter: string;
    isSameChapterFn?: (a?: string, b?: string) => boolean;
    /** Optional wider pool (all questions in the same class+subject) to detect cross-chapter duplicates */
    crossChapterPool?: BankQuestion[];
  }
): QuestionAuditResult {
  const issuesByQuestionId: Record<string, QuestionAuditIssue[]> = {};
  const scopedIdSet = new Set(scopedQuestions.map((q) => q.id));

  const addIssue = (id: string, issue: QuestionAuditIssue) => {
    if (!scopedIdSet.has(id)) return;
    if (!issuesByQuestionId[id]) issuesByQuestionId[id] = [];
    if (!issuesByQuestionId[id].some((i) => i.kind === issue.kind && i.detail === issue.detail)) {
      issuesByQuestionId[id].push(issue);
    }
  };

  // 1. Exact canonical duplicate detection grouped by (type + normalized stem + sorted normalized options)
  const duplicatePool =
    options.crossChapterPool && options.crossChapterPool.length > scopedQuestions.length
      ? options.crossChapterPool
      : scopedQuestions;

  const dupBuckets = new Map<string, BankQuestion[]>();
  const seenInPool = new Set<string>();
  for (const q of duplicatePool) {
    if (seenInPool.has(q.id)) continue;
    seenInPool.add(q.id);
    const norm = normalizeForDuplicateCheck(q);
    const bareNorm = norm.replace(/\|/g, '').trim();
    if (!bareNorm || bareNorm.length < 6) continue;
    const key = `${q.type}::${norm}`;
    const arr = dupBuckets.get(key) || [];
    arr.push(q);
    dupBuckets.set(key, arr);
  }

  const duplicateGroups: DuplicateGroup[] = [];

  dupBuckets.forEach((group, key) => {
    if (group.length <= 1) return;
    const scopedMembers = group.filter((q) => scopedIdSet.has(q.id));
    if (scopedMembers.length === 0) return;

    const hasOutsideCopy = scopedMembers.length < group.length;
    duplicateGroups.push({
      key,
      type: group[0].type,
      preview: stripLeadingSerial(group[0].content || '').slice(0, 120),
      questions: group,
      crossChapter: hasOutsideCopy,
    });

    group.forEach((q, idx) => {
      if (!scopedIdSet.has(q.id)) return;
      const otherChapters = Array.from(
        new Set(
          group
            .filter((o) => o.id !== q.id && normalizeUnicodeBn(o.chapter || '') !== normalizeUnicodeBn(q.chapter || ''))
            .map((o) => o.chapter || 'অনির্ধারিত অধ্যায়')
        )
      );
      const crossNote =
        otherChapters.length > 0
          ? ` (অন্য অধ্যায়েও: ${otherChapters.slice(0, 2).join(', ')})`
          : '';
      addIssue(q.id, {
        kind: 'duplicate',
        label: hasOutsideCopy ? 'ডুপ্লিকেট (অন্য অধ্যায়েও)' : 'ডুপ্লিকেট প্রশ্ন',
        detail: `এই প্রশ্নটি মোট ${group.length} বার রয়েছে (কপি #${idx + 1})${crossNote}`,
      });
    });
  });

  const sameChapter =
    options.isSameChapterFn ||
    ((a?: string, b?: string) => normalizeText(normalizeUnicodeBn(a || '')) === normalizeText(normalizeUnicodeBn(b || '')));

  // Use canonical textbook chapters for validation when available, falling back to availableChapters
  const chapterListForValidation =
    options.canonicalChapters && options.canonicalChapters.length > 0
      ? options.canonicalChapters
      : options.availableChapters;

  const chapterKeywordEntries = chapterListForValidation.map((ch) => {
    const kws = extractChapterKeywords(ch);
    const normCh = normalizeText(normalizeUnicodeBn(ch));
    for (const hint of EXTRA_CHAPTER_TOPIC_HINTS) {
      if (normCh.includes(normalizeText(normalizeUnicodeBn(hint.chapterIncludes)))) {
        hint.keywords.forEach((hk) => {
          const nhk = normalizeUnicodeBn(hk);
          if (!kws.includes(nhk)) kws.push(nhk);
        });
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
    const content = normalizeUnicodeBn(q.content || '').trim();

    // Text / formatting / Unicode / duplicate-option errors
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
      const hasKa = /(?:^|\n)\s*ক\s*[।.)]/u.test(content);
      const hasKha = /(?:^|\n)\s*খ\s*[।.)]/u.test(content);
      const hasGa = /(?:^|\n)\s*গ\s*[।.)]/u.test(content);
      const hasGha = /(?:^|\n)\s*ঘ\s*[।.)]/u.test(content);
      const subIdx = content.search(/(?:^|\n)\s*[ক-ঘ]\s*[।.)]/u);
      const stimulus = subIdx === -1 ? content : content.slice(0, subIdx).trim();
      const hasImage = Boolean(q.imageUrl && q.imageUrl.trim());
      const startsWithLaterPart = !hasKa && (hasKha || hasGa || hasGha);

      if (subIdx === 0 || (subIdx > 0 && stimulus.length < 8 && !hasImage) || (startsWithLaterPart && stimulus.length < 20 && !hasImage)) {
        addIssue(q.id, {
          kind: 'missing-stimulus',
          label: 'উদ্দীপক নেই',
          detail: 'সৃজনশীল প্রশ্নের উপ-প্রশ্নের আগে কোনো উদ্দীপক বা চিত্র পাওয়া যায়নি',
        });
      }

      const missingParts: string[] = [];
      if (!hasKa) missingParts.push('ক');
      if (!hasKha) missingParts.push('খ');
      if (!hasGa) missingParts.push('গ');
      // Math & Higher Math use 3-part CQs (ক, খ, গ); all other subjects require 4 parts (ক, খ, গ, ঘ)
      const isGenericMath = normalizeUnicodeBn(q.subject || '') === 'সাধারণ' && /\$|\\frac|\\sqrt|\\sin|\\cos/.test(content);
      const requireGha = !isMathSubject(q.subject) && !isGenericMath;
      if (requireGha && !hasGha) missingParts.push('ঘ');

      if (missingParts.length > 0) {
        addIssue(q.id, {
          kind: 'missing-subquestions',
          label: 'উপ-প্রশ্ন অসম্পূর্ণ',
          detail: `সৃজনশীল প্রশ্নে (${missingParts.join(', ')}) অংশ পাওয়া যায়নি`,
        });
      }
    }

    // MCQ checks: missing / incomplete options or stem
    if (q.type === 'mcq') {
      const { stem, options: opts, markerCount } = extractMcqStructure(q);
      const count = Math.max(opts.length, markerCount);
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
    const qChapterNorm = normalizeText(normalizeUnicodeBn(q.chapter || ''));
    const ownEntry = chapterKeywordEntries.find((c) => sameChapter(normalizeUnicodeBn(q.chapter || ''), normalizeUnicodeBn(c.chapter)));
    if (
      !qChapterNorm ||
      qChapterNorm === normalizeText('সাধারণ অধ্যায়') ||
      (chapterKeywordEntries.length > 0 && !ownEntry)
    ) {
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
      // Score against stem only (not distractor options) so mentioning another chapter in option (গ)/(ঘ) never triggers false positives
      const stemForChapter = q.type === 'mcq' ? extractMcqStructure(q).stem : content;
      const lowerStem = stemForChapter.toLowerCase();
      const ownScore = ownEntry.keywords.reduce(
        (acc, kw) => acc + (kw.length >= 4 && lowerStem.includes(kw.toLowerCase()) ? 1 : 0),
        0
      );

      if (ownScore === 0) {
        let bestOther: { chapter: string; score: number; matchedKw: string; matches: number } | null = null;
        let secondBestScore = 0;
        for (const entry of chapterKeywordEntries) {
          if (sameChapter(normalizeUnicodeBn(q.chapter || ''), normalizeUnicodeBn(entry.chapter))) continue;
          let score = 0;
          let matches = 0;
          let matchedKw = '';
          for (const kw of entry.keywords) {
            if (kw.length >= 5 && lowerStem.includes(kw.toLowerCase())) {
              const weight = kw.includes(' ') ? 3 : kw.length >= 8 ? 2 : 1;
              score += weight;
              matches += 1;
              if (!matchedKw) matchedKw = kw;
            }
          }
          if (score > 0) {
            if (!bestOther || score > bestOther.score) {
              if (bestOther) secondBestScore = Math.max(secondBestScore, bestOther.score);
              bestOther = { chapter: entry.chapter, score, matchedKw, matches };
            } else {
              secondBestScore = Math.max(secondBestScore, score);
            }
          }
        }
        if (
          bestOther &&
          (bestOther.matches >= 2 || bestOther.matchedKw.includes(' ')) &&
          bestOther.score >= 3 &&
          bestOther.score - secondBestScore >= 2
        ) {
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

  const missingStimulusOrPartsCount = flaggedQuestions.filter((item) =>
    item.issues.some((i) => i.kind === 'missing-stimulus' || i.kind === 'missing-subquestions')
  ).length;

  const computedDuplicateExtraCount = getExtraDuplicateIds(
    duplicateGroups,
    issuesByQuestionId,
    scopedIdSet
  ).length;

  return {
    totalScanned: scopedQuestions.length,
    issuesByQuestionId,
    duplicateGroups,
    flaggedQuestions,
    summary: {
      duplicateQuestionsCount: countKind('duplicate'),
      duplicateExtraCount: computedDuplicateExtraCount,
      missingStimulusCount: countKind('missing-stimulus'),
      missingSubquestionsCount: countKind('missing-subquestions'),
      missingStimulusOrPartsCount,
      missingDiagramCount: countKind('missing-diagram'),
      missingOptionsCount: countKind('missing-options'),
      multipleShortCount: countKind('multiple-short'),
      textErrorCount: countKind('text-error'),
      wrongChapterCount: countKind('wrong-chapter'),
      totalFlagged: flaggedQuestions.length,
    },
  };
}