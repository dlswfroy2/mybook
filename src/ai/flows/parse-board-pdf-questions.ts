import { createAiClient, getAvailableApiKeys, CANDIDATE_MODELS } from '@/ai/genkit';
import { CHAPTERS_DATA } from '@/lib/subject-chapters';
import { repairCorruptedLatex } from '@/lib/math-formatter';

export interface ParseBoardPdfBatchInput {
  mediaDataUris?: string[];
  textPages?: Array<{ pageIndex: number; text: string }>;
  board: string;
  year: string;
  classId: string;
  subject: string;
  chapters?: string[];
  fixedChapter?: string;
  keyOffset?: number;
}

export interface DiagramBoundingBox {
  pageIndex: number; // 0-based index within the mediaDataUris batch
  ymin: number; // 0 to 1000
  xmin: number; // 0 to 1000
  ymax: number; // 0 to 1000
  xmax: number; // 0 to 1000
}

export interface ParsedBoardQuestion {
  type: 'creative' | 'mcq' | 'short';
  chapter: string;
  content: string;
  options?: string[];
  diagramBox?: DiagramBoundingBox;
  diagramSvgDataUri?: string;
  detectedBoard?: string;
  detectedYear?: string;
  difficulty?: 'easy' | 'medium' | 'hard';
}

export interface ParseBoardPdfBatchOutput {
  detectedSubject?: string;
  detectedBoard?: string;
  detectedYear?: string;
  questions: ParsedBoardQuestion[];
}

const SUBJECT_ALIAS_TO_CHAPTER_KEY: Record<string, string> = {
  'পদার্থবিজ্ঞান': 'পদার্থ',
  'পদার্থ বিজ্ঞান': 'পদার্থ',
  'physics': 'পদার্থ',
  'রসায়ন': 'রসায়ন',
  'রসায়ন বিজ্ঞান': 'রসায়ন',
  'chemistry': 'রসায়ন',
  'জীববিজ্ঞান': 'জীব বিজ্ঞান',
  'biology': 'জীব বিজ্ঞান',
  'উচ্চতর গণিত': 'উচ্চতর গণিত',
  'higher math': 'উচ্চতর গণিত',
  'সাধারণ গণিত': 'গণিত',
  'mathematics': 'গণিত',
  'math': 'গণিত',
  'সাধারণ বিজ্ঞান': 'সাধারণ বিজ্ঞান',
  'বিজ্ঞান': 'সাধারণ বিজ্ঞান',
  'বাংলা ১ম': 'বাংলা প্রথম',
  'বাংলা প্রথম পত্র': 'বাংলা প্রথম',
  'বাংলা ২য়': 'বাংলা দ্বিতীয়',
  'বাংলা দ্বিতীয় পত্র': 'বাংলা দ্বিতীয়',
  'ইংরেজি ১ম': 'ইংরেজি প্রথম',
  'ইংরেজি প্রথম পত্র': 'ইংরেজি প্রথম',
  'ইংরেজি ২য়': 'ইংরেজি দ্বিতীয়',
  'ইংরেজি দ্বিতীয় পত্র': 'ইংরেজি দ্বিতীয়',
  'তথ্য ও যোগাযোগ প্রযুক্তি': 'তথ্য ও যোগাযোগ প্রযুক্তি',
  'আইসিটি': 'তথ্য ও যোগাযোগ প্রযুক্তি',
  'ict': 'তথ্য ও যোগাযোগ প্রযুক্তি',
  'কৃষি শিক্ষা': 'কৃষি শিক্ষা',
  'বাংলাদেশ ও বিশ্ব পরিচয়': 'বাংলাদেশ ও বিশ্ব পরিচয়',
  'বাংলাদেশের ইতিহাস ও বিশ্বসভ্যতা': 'বাংলাদেশের ইতিহাস ও বিশ্বসভ্যতা',
  'ভূগোল ও পরিবেশ': 'ভূগোল ও পরিবেশ',
  'পৌরনীতি ও নাগরিকতা': 'পৌরনীতি ও নাগরিকতা',
  'হিসাব বিজ্ঞান': 'হিসাব বিজ্ঞান',
  'হিসাববিজ্ঞান': 'হিসাব বিজ্ঞান',
  'ফিন্যান্স ও ব্যাংকিং': 'ফিন্যান্স ও ব্যাংকিং',
  'ব্যবসায় উদ্যোগ': 'ব্যবসায় উদ্যোগ',
  'ইসলাম ধর্ম': 'ইসলাম ধর্ম ও নৈতিক শিক্ষা',
  'ইসলাম ও নৈতিক শিক্ষা': 'ইসলাম ধর্ম ও নৈতিক শিক্ষা',
  'হিন্দু ধর্ম': 'হিন্দু ধর্ম ও নৈতিক শিক্ষা',
  'হিন্দুধর্ম ও নৈতিক শিক্ষা': 'হিন্দু ধর্ম ও নৈতিক শিক্ষা',
};

function resolveOfficialSubject(rawDetected: string | undefined, classId: string, fallbackSubject: string): string {
  const clsMap = CHAPTERS_DATA[String(classId)] || {};
  const availableKeys = Object.keys(clsMap);
  if (!rawDetected || !rawDetected.trim()) return fallbackSubject;
  const cleaned = rawDetected.trim().normalize('NFC');
  const exact = availableKeys.find(k => k.normalize('NFC') === cleaned);
  if (exact) return exact;

  const lower = cleaned.toLowerCase();
  for (const [alias, target] of Object.entries(SUBJECT_ALIAS_TO_CHAPTER_KEY)) {
    if (lower === alias.toLowerCase() || lower.includes(alias.toLowerCase())) {
      const matched = availableKeys.find(k => k.normalize('NFC') === target.normalize('NFC'));
      if (matched) return matched;
    }
  }
  const partial = availableKeys.find(k => {
    const kl = k.normalize('NFC').toLowerCase();
    return kl.includes(lower) || lower.includes(kl);
  });
  return partial || fallbackSubject;
}

function getChaptersList(classId: string, subject: string, provided?: string[]): string[] {
  const clsMap = CHAPTERS_DATA[String(classId)] || {};
  if (clsMap[subject]) return clsMap[subject];
  const nfcSubject = subject.normalize('NFC');
  const matchedKey = Object.keys(clsMap).find(k => k.normalize('NFC') === nfcSubject);
  if (matchedKey) return clsMap[matchedKey];
  if (provided && provided.length > 0) return provided;
  return [];
}

function cleanQuestionBody(raw: string): string {
  if (!raw) return '';
  return repairCorruptedLatex(raw)
    .replace(/```[a-z]*\n?/gi, '')
    .replace(/`([^`]*)`/g, '$1')
    // Unwrap \text{...} safely
    .replace(/\\text\{([^}]+)\}/g, '$1')
    // Strip AI diagram placeholder text like [চিত্র: ...] when real cropped diagram will be attached
    .replace(/\[\s*চিত্র\s*:[^\]]*\]\s*\n?/gi, '')
    // Strip ONLY explicit short answer keys like "(উত্তর: গ)", "[উত্তর: ক]" or standalone "উত্তর: গ" lines — NEVER delete question stems/passages/উদ্দীপক!
    .replace(/\(\s*(?:সঠিক\s*)?উত্তর\s*[:：\-]\s*[^)\n]{1,40}\)/gi, '')
    .replace(/^(?:সঠিক\s*উত্তর|উত্তর|সমাধান|Ans\.?|Answer)\s*[:：\-]\s*(?:\(?[ক-ঘa-dA-D0-9১-৪]\)?[.)।]?|.{1,80})$/gim, '')
    // Remove leading serial numbers like "১। ", "১. ", "1) ", "প্রশ্ন ১:"
    .replace(/^(?:প্রশ্ন\s*(?:নং\s*)?)?[০-৯0-9]+[।.):\-]\s*/u, '')
    // Remove ONLY explicit board/year citation tags like [ঢাকা বোর্ড-২০২৪] or (রা. বো. ২০২৩) — NEVER delete school/year words inside a question body
    .replace(/[\[(]\s*[^\]\n)]{2,45}?(?:বোর্ড|Board)\s*[-–—:,]?\s*(?:(?:২০|20)?[০-৯0-9]{2,4})?\s*[\])]/gi, '')
    .replace(/\r\n/g, '\n')
    .trim();
}

function toBnYear(raw?: string): string {
  if (!raw) return '';
  const cleaned = String(raw).trim();
  const match = cleaned.match(/(?:২০|20)\d{2}|[০-৯]{4}|[0-9]{4}/);
  if (!match) return cleaned;
  const enToBn: Record<string, string> = { '0':'০','1':'১','2':'২','3':'৩','4':'৪','5':'৫','6':'৬','7':'৭','8':'৮','9':'৯' };
  return match[0].replace(/[0-9]/g, d => enToBn[d] || d);
}

function sanitizeReplicatedSvgToDataUri(rawSvg?: string): string | undefined {
  if (!rawSvg || typeof rawSvg !== 'string') return undefined;
  const trimmed = rawSvg.replace(/^```(?:svg|xml|html)?\s*/i, '').replace(/\s*```$/i, '').trim();
  if (!/<svg[\s>]/i.test(trimmed) || !/<\/svg>/i.test(trimmed)) return undefined;
  const hasRealShapes = /<(?:path|circle|line|polygon|polyline|ellipse)\b/i.test(trimmed) || (trimmed.match(/<rect\b/gi) || []).length >= 2;
  if (!hasRealShapes) return undefined;
  const normalized = trimmed
    .replace(/<svg\b([^>]*)>/i, (_full, attrs) => {
      let nextAttrs = attrs;
      if (!/xmlns=/.test(nextAttrs)) nextAttrs += ' xmlns="http://www.w3.org/2000/svg"';
      if (!/style=/.test(nextAttrs)) nextAttrs += ' style="background:#ffffff;color:#000000"';
      return `<svg${nextAttrs}>`;
    })
    // Ensure all lines/strokes are dark pure black and crisp for print
    .replace(/stroke\s*=\s*["'](?:#(?:[3-9a-fA-F]{3,6})|gray|grey|silver|slate)["']/gi, 'stroke="#000000"')
    .replace(/stroke-width\s*=\s*["']0?\.[1-9]["']/gi, 'stroke-width="1.6"');

  try {
    return `data:image/svg+xml;charset=utf-8,${encodeURIComponent(normalized)}`;
  } catch {
    return undefined;
  }
}

function normalizeCreativeSubQuestions(raw: string): string {
  const cleaned = cleanQuestionBody(raw);
  // Ensure ক. খ. গ. ঘ. start on clean lines and strip trailing [১]/[২]/[৩]/[৪] marks (formatter re-adds them cleanly)
  return cleaned
    .replace(/\s+(?=(?:ক|খ|গ|ঘ)\s*[।.)])/g, '\n')
    .split('\n')
    .map(line => {
      const t = line.trim();
      if (!t) return '';
      if (/^(ক|খ|গ|ঘ)\s*[।.)]/.test(t)) {
        return t
          .replace(/^(ক|খ|গ|ঘ)\s*[।.)]\s*/, '$1. ')
          .replace(/\s*[\[(]?[১-৪1-4][\]\)]?\s*$/, '')
          .trim();
      }
      return t;
    })
    .filter(Boolean)
    .join('\n');
}

function splitInlineMcqOptions(text: string): string[] {
  const splitRegex = /(?:^|\s+)(?:\(([ক-ঘa-d])\)|([ক-ঘa-d])[.)।])\s*/gi;
  const matches = [...text.matchAll(splitRegex)];
  if (matches.length < 2) return [];
  const extracted: string[] = [];
  for (let i = 0; i < matches.length; i++) {
    const cur = matches[i];
    const start = (cur.index || 0) + cur[0].length;
    const end = i + 1 < matches.length ? matches[i + 1].index : text.length;
    const val = text.slice(start, end).trim();
    if (val) extracted.push(val);
  }
  return extracted;
}

function extractMcqStemAndOptions(rawContent: string, rawOptions?: string[]): { stem: string; options: string[] } {
  const cleanOpt = (s: string) =>
    s
      .replace(/^\(?[ক-ঘa-d]\)?[।.)]?\s*/i, '')
      .replace(/[\[(]\s*[^\]\n)]*(?:বোর্ড|Board)[^\]\n)]*[\])]/gi, '')
      .trim();

  if (Array.isArray(rawOptions) && rawOptions.length > 0) {
    const expanded: string[] = [];
    for (const item of rawOptions) {
      const str = String(item || '').trim();
      if (!str) continue;
      const inlineParts = splitInlineMcqOptions(str);
      if (inlineParts.length >= 2) {
        expanded.push(...inlineParts.map(cleanOpt).filter(Boolean));
      } else {
        const cleanedItem = cleanOpt(str);
        if (cleanedItem) expanded.push(cleanedItem);
      }
    }
    if (expanded.length >= 4) {
      return {
        stem: cleanQuestionBody(rawContent),
        options: expanded.slice(0, 4),
      };
    }
    if (expanded.length > 0) {
      const cleanedStem = cleanQuestionBody(rawContent);
      const fromStem = extractMcqStemAndOptions(cleanedStem, undefined);
      if (fromStem.options.length >= 4) {
        return fromStem;
      }
      return {
        stem: cleanedStem,
        options: expanded,
      };
    }
  }

  const cleaned = cleanQuestionBody(rawContent);
  const marker = /(?:^|\n|\s)(?:\(([কaA])\)|([কaA])[.)।])\s*/;
  const firstMatch = cleaned.match(marker);
  if (firstMatch && firstMatch.index !== undefined) {
    const stem = cleaned.slice(0, firstMatch.index).trim();
    const optsPart = cleaned.slice(firstMatch.index).trim();
    const parts = splitInlineMcqOptions(optsPart).map(cleanOpt).filter(Boolean);
    if (parts.length >= 4) {
      return { stem, options: parts.slice(0, 4) };
    }
    if (parts.length >= 2) {
      return { stem, options: parts };
    }
  }

  return {
    stem: cleaned,
    options: Array.isArray(rawOptions) ? rawOptions.map(cleanOpt).filter(Boolean) : [],
  };
}

function classifyQuestionType(
  rawType: string,
  rawContent: string,
  rawOptions?: any[]
): 'creative' | 'mcq' | 'short' {
  const t = String(rawType || '').toLowerCase().trim();
  const txt = String(rawContent || '');

  // 1. Strong structural signals first (prevents mislabeling across thousands of formats)
  const hasCqSubQuestions =
    /(?:^|\n)\s*ক[.)।]\s+\S+[\s\S]*(?:^|\n)\s*খ[.)।]\s+\S+/.test(txt) &&
    (/(?:^|\n)\s*গ[.)।]\s+\S+/.test(txt) || /\[\s*[১-৪1-4]\s*\]/.test(txt));
  if (hasCqSubQuestions) return 'creative';
  if (Array.isArray(rawOptions) && rawOptions.filter(Boolean).length >= 2) {
    return 'mcq';
  }
  const hasMcqOptions =
    /(?:^|\n|\s)(?:\(?[কখগঘ]\)|[কখগঘ][.)])\s*\S+[\s\S]*(?:\(?খ\)|খ[.)])[\s\S]*(?:\(?গ\)|গ[.)])/.test(txt) ||
    /(?:^|\n|\s)(?:\(?[abcd]\)|[abcd][.)])\s*\S+[\s\S]*(?:\(?b\)|b[.)])[\s\S]*(?:\(?c\)|c[.)])/i.test(txt);

  if (hasMcqOptions) return 'mcq';

  // 2. Explicit type aliases (English + Bengali)
  if (/^(mcq|multiple.?choice|objective|বহুনির্বাচনী|বহুনির্বাচনি|নৈর্ব্যক্তিক)$/.test(t)) return 'mcq';
  if (/^(short|vsa|sa|knowledge|comprehension|fill.?in.?blanks|সংক্ষিপ্ত|জ্ঞান|অনুধাবন|শূন্যস্থান|টীকা)$/.test(t)) return 'short';
  if (/^(cq|creative|essay|broad|সৃজনশীল|রচনামূলক|বড়)$/.test(t)) return 'creative';

  // 3. Fallback based on content cues
  if (/নিচের কোনটি|কোনটি সঠিক|i,\s*ii\s*ও\s*iii/i.test(txt)) return 'mcq';
  if (txt.length < 220 && !/(?:^|\n)\s*ক[.)।]/.test(txt)) return 'short';
  return 'creative';
}

function snapChapterToOfficial(rawChapter: string | undefined, chapters: string[], contentHint = ''): string {
  if (!chapters || chapters.length === 0) {
    return rawChapter?.trim() || 'সাধারণ অধ্যায়';
  }
  if (!rawChapter || !rawChapter.trim()) {
    return chapters[0];
  }
  const cand = rawChapter.trim().normalize('NFC');
  const exact = chapters.find(c => c.normalize('NFC') === cand);
  if (exact) return exact;

  const candLower = cand.toLowerCase();
  const fuzzy = chapters.find(c => {
    const cl = c.normalize('NFC').toLowerCase();
    return cl.includes(candLower) || candLower.includes(cl);
  });
  if (fuzzy) return fuzzy;

  // Match chapter number prefix if present (e.g. "২য়" / "2" / "দ্বিতীয়")
  const ordMap: Record<string, string[]> = {
    '1': ['১ম', 'প্রথম', '1st'],
    '2': ['২য়', 'দ্বিতীয়', 'দ্বিতীয়', '2nd'],
    '3': ['৩য়', 'তৃতীয়', 'তৃতীয়', '3rd'],
    '4': ['৪র্থ', 'চতুর্থ', '4th'],
    '5': ['৫ম', 'পঞ্চম', '5th'],
    '6': ['৬ষ্ঠ', 'ষষ্ঠ', '6th'],
    '7': ['৭ম', 'সপ্তম', '7th'],
    '8': ['৮ম', 'অষ্টম', '8th'],
    '9': ['৯ম', 'নবম', '9th'],
    '10': ['১০ম', 'দশম', '10th'],
    '11': ['১১শ', 'একাদশ', '11th'],
    '12': ['১২শ', 'দ্বাদশ', '12th'],
    '13': ['১৩শ', 'ত্রয়োদশ', 'ত্রয়োদশ', '13th'],
    '14': ['১৪শ', 'চতুর্দশ', '14th'],
    '15': ['১৫শ', 'পঞ্চদশ', '15th'],
    '16': ['১৬শ', 'ষোড়শ', 'ষোড়শ', '16th'],
    '17': ['১৭শ', 'সপ্তদশ', '17th'],
  };
  for (const [, tokens] of Object.entries(ordMap)) {
    if (tokens.some(t => candLower.includes(t))) {
      const matched = chapters.find(c => tokens.some(t => c.toLowerCase().includes(t)));
      if (matched) return matched;
    }
  }

  // Keyword match against question content if chapter string didn't match
  if (contentHint) {
    const hintLower = contentHint.normalize('NFC').toLowerCase();
    let bestChapter = '';
    let bestScore = 0;
    for (const ch of chapters) {
      const chTitle = ch.replace(/^[^:ঃ]+[:ঃ]\s*/, '').trim().normalize('NFC').toLowerCase();
      const words = chTitle.split(/[\s,।:ঃ;()\-–—]+/).filter(w => w.length >= 2 && w !== 'এবং' && w !== 'ও');
      let score = 0;
      for (const w of words) {
        if (hintLower.includes(w)) score += w.length;
      }
      if (score > bestScore) {
        bestScore = score;
        bestChapter = ch;
      }
    }
    if (bestChapter && bestScore >= 3) return bestChapter;
  }

  return chapters[0];
}

function tryParseJsonWithRepair(jsonCandidate: string): any {
  // Always protect single-escaped LaTeX sequences (\frac, \theta, \right, \times, etc.) before JSON.parse
  // so \f, \t, \r, \b inside math strings do not turn into control characters (♠rac, heta, ight).
  const preEscaped = jsonCandidate.replace(
    /(?<!\\)\\(?=(?:frac|forall|theta|times|text|triangle|tau|tan|to(?![a-zA-Z])|rightarrow|right|rho|beta|begin|because|binom|bar|neq|nu|nabla|nless))/g,
    '\\\\'
  );
  try {
    return JSON.parse(preEscaped);
  } catch {
    const repaired = preEscaped.replace(/\\(?!["\\/bfnrtu])/g, '\\\\');
    return JSON.parse(repaired);
  }
}

function extractJsonPayload(rawText: string): { detectedSubject?: string; detectedBoard?: string; detectedYear?: string; questions?: any[] } {
  const cleaned = rawText
    .replace(/^```(?:json)?\s*/i, '')
    .replace(/\s*```$/i, '')
    .trim();

  try {
    const parsed = tryParseJsonWithRepair(cleaned);
    if (Array.isArray(parsed)) return { questions: parsed };
    if (parsed && typeof parsed === 'object') return parsed;
  } catch {}

  const objStart = cleaned.indexOf('{');
  const objEnd = cleaned.lastIndexOf('}');
  if (objStart !== -1 && objEnd > objStart) {
    try {
      const parsed = tryParseJsonWithRepair(cleaned.slice(objStart, objEnd + 1));
      if (parsed && typeof parsed === 'object') return parsed;
    } catch {}
  }

  const arrStart = cleaned.indexOf('[');
  const arrEnd = cleaned.lastIndexOf(']');
  if (arrStart !== -1 && arrEnd > arrStart) {
    try {
      const arr = tryParseJsonWithRepair(cleaned.slice(arrStart, arrEnd + 1));
      if (Array.isArray(arr)) return { questions: arr };
    } catch {}
  }

  // Partial recovery for truncated JSON arrays (prevents losing questions on large/dense pages)
  const qKeyIdx = cleaned.indexOf('"questions"');
  const searchFrom = qKeyIdx !== -1 ? cleaned.indexOf('[', qKeyIdx) : cleaned.indexOf('[');
  if (searchFrom !== -1) {
    const slice = cleaned.slice(searchFrom + 1);
    const recovered: any[] = [];
    let depth = 0;
    let inStr = false;
    let esc = false;
    let objStartIdx = -1;
    for (let k = 0; k < slice.length; k++) {
      const ch = slice[k];
      if (esc) { esc = false; continue; }
      if (ch === '\\') { esc = true; continue; }
      if (ch === '"') { inStr = !inStr; continue; }
      if (inStr) continue;
      if (ch === '{') {
        if (depth === 0) objStartIdx = k;
        depth++;
      } else if (ch === '}') {
        depth--;
        if (depth === 0 && objStartIdx !== -1) {
          try {
            const obj = tryParseJsonWithRepair(slice.slice(objStartIdx, k + 1));
            if (obj && obj.content) recovered.push(obj);
          } catch {}
          objStartIdx = -1;
        }
      }
    }
    if (recovered.length > 0) {
      return { questions: recovered };
    }
  }

  throw new Error('AI থেকে প্রাপ্ত তথ্য JSON ফরম্যাটে পার্স করা যায়নি।');
}

export async function parseBoardPdfBatch(input: ParseBoardPdfBatchInput): Promise<ParseBoardPdfBatchOutput> {
  const { mediaDataUris = [], textPages = [], board, year, classId, subject, chapters, fixedChapter, keyOffset = 0 } = input;
  if ((!mediaDataUris || mediaDataUris.length === 0) && (!textPages || textPages.length === 0)) {
    return { questions: [] };
  }

  const isAutoBoard = !board || board === 'auto' || board === 'বোর্ড পরীক্ষা' || /স্বয়ংক্রিয়|auto/i.test(board);
  const isAutoYear = !year || year === 'auto' || /স্বয়ংক্রিয়|auto/i.test(year);

  const clsSubjectMap = CHAPTERS_DATA[String(classId)] || {};
  const allSubjectsInClass = Object.keys(clsSubjectMap);
  const officialChapters = getChaptersList(classId, subject, chapters);
  const allChaptersSummary = allSubjectsInClass
    .map(subName => `- **${subName}**: ${(clsSubjectMap[subName] || []).join(' | ')}`)
    .join('\n');

  const chaptersInstruction = fixedChapter
    ? `ব্যবহারকারী নির্দিষ্ট অধ্যায় নির্বাচন করেছেন: "${fixedChapter}"। প্রতিটি প্রশ্নের "chapter" ফিল্ডে অবশ্যই হুবহু "${fixedChapter}" বসাবেন।`
    : allSubjectsInClass.length > 0
      ? `প্রথমে ডকুমেন্টের হেডার ও প্রশ্ন দেখে আসল বিষয়টি শনাক্ত করুন ("detectedSubject" ফিল্ডে নিচের বিষয়গুলোর মধ্য থেকে সঠিক নামটি দিন: ${allSubjectsInClass.join(', ')})। এরপর প্রতিটি প্রশ্নের "chapter" ফিল্ডে ঐ বিষয়ের নিচের অফিশিয়াল তালিকা থেকে হুবহু সবচেয়ে উপযুক্ত অধ্যায়ের নাম বসান:\n${allChaptersSummary}`
      : officialChapters.length > 0
        ? `নিচে এই বিষয়ের অফিশিয়াল অধ্যায় তালিকা দেওয়া হলো। প্রতিটি প্রশ্নের "chapter" ফিল্ডে তালিকা থেকে হুবহু সবচেয়ে উপযুক্ত অধ্যায়ের নাম বসাতে হবে:\n${officialChapters.map((c, i) => `${i + 1}. ${c}`).join('\n')}`
        : `প্রতিটি প্রশ্নের বিষয়বস্তু অনুযায়ী সঠিক বাংলা অধ্যায়ের নাম "chapter" ফিল্ডে লিখুন।`;

  const boardYearInstruction = isAutoBoard || isAutoYear
    ? `**বোর্ড / স্কুল / প্রতিষ্ঠান ও সাল সনাক্তকরণ (অত্যন্ত গুরুত্বপূর্ণ)**:
   - ব্যবহারকারী ${isAutoBoard ? 'বোর্ডের/প্রতিষ্ঠানের নাম' : ''}${isAutoBoard && isAutoYear ? ' ও ' : ''}${isAutoYear ? 'পরীক্ষার সাল' : ''} "অটো সনাক্ত" রেখেছেন।
   - প্রতিটি পৃষ্ঠার শীর্ষ শিরোনাম, হেডার, ওয়াটারমার্ক এবং প্রতিটি প্রশ্নের পাশে বা শেষে থাকা ট্যাগ (যেমন: [ঢাকা বোর্ড-২০২৪], [রা. বো. ২৩], অথবা "ভিকারুননিসা নূন স্কুল এন্ড কলেজ - নির্বাচনী পরীক্ষা ২০২৫") নিখুঁতভাবে পড়ুন।
   - একটি ফাইলে একাধিক স্কুল, কলেজ বা বোর্ডের প্রশ্ন থাকলে **প্রতিটি প্রশ্নের** নিজস্ব \`"detectedBoard"\` (বোর্ডের নাম যেমন "ঢাকা বোর্ড" অথবা স্কুল/কলেজের নাম যেমন "রাজউক উত্তরা মডেল কলেজ") এবং \`"detectedYear"\` (বাংলা সংখ্যায় সাল যেমন "২০২৪", "২০২৫") আলাদাভাবে নির্ভুলভাবে লিখুন!`
    : `- বোর্ড (নির্বাচিত): ${board} (তবে প্রশ্নে ভিন্ন বোর্ড/স্কুল ট্যাগ থাকলে \`detectedBoard\`-এ তা দিন)\n- সাল (নির্বাচিত): ${year}`;

  const promptText = `আপনি একজন অভিজ্ঞ NCTB বোর্ড প্রশ্ন বিশ্লেষক, জ্যামিতিক/বৈজ্ঞানিক চিত্র SVG অঙ্কন বিশেষজ্ঞ ও নির্ভুল বাংলা OCR বিশেষজ্ঞ।
প্রদত্ত বোর্ড বা স্কুল/কলেজ প্রশ্নপত্রের ডকুমেন্ট/পৃষ্ঠাসমূহ থেকে **অবশ্যই** সবকটি প্রকৃত পরীক্ষা-প্রশ্ন নিখুঁত ইউনিকোড বাংলা/ইংরেজি টেক্সটে উদ্ধার করুন।

প্রেক্ষাপট:
- শ্রেণি: ${classId}ম/ষ্ঠ শ্রেণি
- বিষয় (ডিফল্ট): ${subject} (ডকুমেন্টে অন্য কোনো বিষয় থাকলে কোনো প্রশ্ন বাদ দিবেন না — \`detectedSubject\`-এ আসল বিষয় দিন!)
${boardYearInstruction}

${chaptersInstruction}

কঠোর নিয়মাবলি (অবশ্যই মানতে হবে):
১. **অপ্রয়োজনীয় লেখা বাদ দিলেও কোনো অবস্থাতেই আসল প্রশ্ন বা প্রশ্নের কোনো অংশ মুছবেন না (সর্বোচ্চ সতর্কতা)**:
   - শুধুমাত্র পরীক্ষার শিরোনাম, বিষয় কোড, সময়, পূর্ণমান, "বিশেষ দ্রষ্টব্য", "যেকোনো ৫টি/৭টি প্রশ্নের উত্তর দাও", পৃষ্ঠা নম্বর, ওয়াটারমার্ক এবং আলাদা উত্তর/সমাধান ("উত্তর: ক", "সমাধান: ...") বাদ দিবেন।
   - **চরম সতর্কতা (ZERO QUESTION LOSS)**: অপ্রয়োজনীয় লেখা বাদ দিতে গিয়ে **কোনোক্রমেই প্রশ্নের মূল বাক্য, উদ্দীপকের কোনো লাইন, কোনো উপ-প্রশ্ন (ক, খ, গ, ঘ), কোনো MCQ অপশন বা নির্দেশনামূলক অংশ (যেমন ইংরেজি প্রশ্নের Passage, Table, Gap text বা "উত্তর" / স্কুল / সাল শব্দযুক্ত কোনো উদ্দীপক লাইন) মুছে ফেলবেন না বা কাটবেন না!** সন্দেহ হলে অংশটি রেখে দিন—কিন্তু কোনো প্রকৃত প্রশ্ন কখনোই বাদ বা অসম্পূর্ণ করবেন না।
   - প্রশ্নের ভেতরে থাকা আলাদা "[ঢাকা বোর্ড-২০২৪]" ট্যাগ ও শুরুর ক্রমিক নম্বর ("১।", "২.") শুধু বাদ দিন (উদ্দীপকের ভেতরে থাকা কোনো নাম বা সাল কখনোই কাটবেন না)।
২. **হাজারো ভিন্ন ফরমেট চিনে কেবল ৩টি ধরনে নিখুঁতভাবে ভাগ করুন (একটি প্রশ্নও বাদ দিবেন না)**:
   - প্রতিটি প্রশ্নে "detectedSubject" (যদি ভিন্ন বিষয়ের হয়), "chapter" (সঠিক অধ্যায়) এবং "type" দিন।
   - \`"creative"\` (সৃজনশীল): উদ্দীপক + \`ক.\`, \`খ.\`, \`গ.\`, \`ঘ.\` (গণিত হলে ক, খ, গ) প্রতিটি উপ-প্রশ্ন নতুন লাইনে লিখুন।
   - \`"mcq"\` (বহুনির্বাচনী): মূল প্রশ্ন \`"content"\`-এ এবং **৪টি অপশনই** \`"options"\` অ্যারেতে ["অপশন ক", "অপশন খ", "অপশন গ", "অপশন ঘ"] আকারে দিন। কোনো উত্তর টিক বা হাইলাইট রাখবেন না।
   - \`"short"\` (সংক্ষিপ্ত): সংক্ষিপ্ত প্রশ্নগুলো \`"content"\`-এ লিখুন।
৩. **বানান, বাংলা ও গাণিতিক প্রতীক**:
   - শুধু খাঁটি বাংলা ইউনিকোড ব্যবহার করুন (কখনো হিন্দি/দেবনাগরী নয়)।
   - ভগ্নাংশ \`$\\frac{a}{b}$\`, বর্গমূল \`$\\sqrt{x}$\`, ঘাত \`$x^2$\`, পাদলিপি \`$x_1$\`, কোণ \`$\\angle ABC$\`, ত্রিভুজ \`$\\triangle ABC$\`, ডিগ্রি \`$^\\circ$\` লিখুন; ব্যাকটিক (\`) ব্যবহার করবেন না।
৪. **চিত্র হুবহু অঙ্কন (\`diagramSvg\`) ও নিখুঁত \`diagramBox\` (সর্বোচ্চ গুরুত্ব — ভুল ক্রপ সম্পূর্ণ নিষিদ্ধ)**:
   - প্রদত্ত পৃষ্ঠাগুলোতে কোনো প্রশ্নের সাথে জ্যামিতিক চিত্র, গ্রাফ, সার্কিট/বর্তনী, বলবিদ্যা/আলোক রশ্মিচিত্র, রসায়ন বা জীববিজ্ঞানের ডায়াগ্রাম থাকলে, মূল চিত্রটি ভালোভাবে পর্যবেক্ষণ করে **হুবহু একই আকৃতি, একই কৌণিক বিন্যাস, একই অক্ষর (A, B, C, O), একই সংখ্যা/পরিমাপ (5 cm, 60°, 10Ω) ও তীরচিহ্নসহ কোনো পরিবর্তন না করে** ঝকঝকে কালো-সাদা ভেক্টর SVG তৈরি করে **অবশ্যই** \`"diagramSvg"\` ফিল্ডে দিন!
   - SVG নিয়ম: \`<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 260 170" width="260" height="170">...</svg>\` — background সাদা (\`#ffffff\`), সব রেখা ও অক্ষ \`stroke="#000000" stroke-width="1.8" fill="none"\` এবং সব টেক্সট \`fill="#000000" font-weight="bold" font-size="13"\` রাখুন।
   - \`"diagramBox"\` (0..1000 স্কেলে) দেওয়ার সময় **কেবলমাত্র চিত্রের আসল গ্রাফিক্স অংশটুকুই** (tight bounding box) নির্ধারণ করবেন — কখনোই প্রশ্নের লেখা, অপশন বা পাশের অন্য কোনো প্রশ্নের অংশ বা পুরো কলাম \`diagramBox\`-এর ভেতরে আনবেন না! প্রশ্নে চিত্র না থাকলে \`diagramSvg\` এবং \`diagramBox\` দুটিই বাদ দিন।
   - প্রতিটি প্রশ্নের কাঠিন্য মান \`"difficulty"\` ফিল্ডে দিন: \`"easy"\` (সহজ/সংজ্ঞা), \`"medium"\` (মধ্যম/বোর্ড আদর্শ), অথবা \`"hard"\` (কঠিন/উচ্চতর বিশ্লেষণ)।
   - প্রতিটি প্রশ্নের \`"chapter"\` অবশ্যই প্রশ্নের মূল বিষয়বস্তু, সূত্র ও টপিক যাচাই করে অফিশিয়াল অধ্যায় তালিকা থেকে শতভাগ নিখুঁতভাবে নির্বাচন করুন (কখনোই অনুমান করে ১ম অধ্যায় বসাবেন না)।
৫. **২-কলাম লেআউট ও প্রতিটি প্রশ্ন আলাদা রাখা**:
   - বাম কলাম থেকে ওপর-নিচে পড়ে ডান কলামে যান। একটি প্রশ্নও বাদ দিবেন না।
৬. **আউটপুট ফরম্যাট (শুধুমাত্র বৈধ JSON)**:
{
  "detectedSubject": "আসল বিষয়ের নাম",
  "detectedBoard": "পৃষ্ঠার মূল বোর্ড বা স্কুল/কলেজের নাম",
  "detectedYear": "২০২৪",
  "questions": [
    {
      "type": "creative",
      "chapter": "তালিকা থেকে হুবহু অধ্যায়ের নাম",
      "detectedBoard": "ঢাকা বোর্ড বা স্কুলের নাম",
      "detectedYear": "২০২৪",
      "content": "উদ্দীপক...\\nক. প্রশ্ন...\\nখ. প্রশ্ন...\\nগ. প্রশ্ন...\\nঘ. প্রশ্ন...",
      "diagramSvg": "<svg xmlns='http://www.w3.org/2000/svg' viewBox='0 0 240 160'>...</svg>",
      "diagramBox": { "pageIndex": 0, "ymin": 120, "xmin": 150, "ymax": 320, "xmax": 460 }
    }
  ]
}
যদি কোনো প্রশ্ন না থাকে তবে \`{"detectedSubject": "${subject}", "questions": []}\` দিন।`;

  const promptParts: Array<{ text: string } | { media: { url: string; contentType?: string } }> = [
    { text: promptText },
  ];

  mediaDataUris.forEach((uri, idx) => {
    if (uri.startsWith('data:application/pdf')) {
      promptParts.push({ media: { url: uri, contentType: 'application/pdf' } });
    } else {
      promptParts.push({ text: `[পৃষ্ঠা ইমেজ pageIndex=${idx}]` });
      promptParts.push({ media: { url: uri } });
    }
  });

  textPages.forEach(tp => {
    promptParts.push({ text: `\n--- পৃষ্ঠা টেক্সট (pageIndex=${tp.pageIndex}) ---\n${tp.text}` });
  });

  const parseDiagramBox = (rawBox: any): DiagramBoundingBox | undefined => {
    if (!rawBox || typeof rawBox !== 'object' || mediaDataUris.length === 0) return undefined;
    const pageIndex = Number(rawBox.pageIndex ?? 0);
    const ymin = Number(rawBox.ymin);
    const xmin = Number(rawBox.xmin);
    const ymax = Number(rawBox.ymax);
    const xmax = Number(rawBox.xmax);
    if (
      !Number.isFinite(pageIndex) ||
      pageIndex < 0 ||
      pageIndex >= mediaDataUris.length ||
      [ymin, xmin, ymax, xmax].some(v => !Number.isFinite(v))
    ) {
      return undefined;
    }
    const clampedYmin = Math.max(0, Math.min(990, ymin));
    const clampedXmin = Math.max(0, Math.min(990, xmin));
    const clampedYmax = Math.max(clampedYmin + 10, Math.min(1000, ymax));
    const clampedXmax = Math.max(clampedXmin + 10, Math.min(1000, xmax));
    if (clampedYmax - clampedYmin < 15 || clampedXmax - clampedXmin < 15) return undefined;
    // Reject overly broad boxes that accidentally wrap entire columns/pages or multiple questions
    if (clampedYmax - clampedYmin > 550 || clampedXmax - clampedXmin > 850) return undefined;
    return {
      pageIndex,
      ymin: clampedYmin,
      xmin: clampedXmin,
      ymax: clampedYmax,
      xmax: clampedXmax,
    };
  };

  const allKeys = getAvailableApiKeys();
  const rotatedKeys = allKeys.length > 1
    ? allKeys.map((_, i) => allKeys[(i + (Math.abs(keyOffset) % allKeys.length)) % allKeys.length])
    : allKeys;

  const isTextOnly = mediaDataUris.length === 0 && textPages.length > 0;
  const modelsToTry = Array.from(
    new Set(
      isTextOnly
        ? [
            'googleai/gemini-3.1-flash-lite',
            'googleai/gemini-flash-lite-latest',
            'googleai/gemini-3-flash-preview',
            ...CANDIDATE_MODELS,
          ]
        : [
            'googleai/gemini-3-flash-preview',
            'googleai/gemini-3.1-flash-lite',
            'googleai/gemini-flash-lite-latest',
            ...CANDIDATE_MODELS,
          ]
    )
  );
  let lastError: any = null;

  for (const key of rotatedKeys) {
    for (const model of modelsToTry) {
      try {
        const client = createAiClient(key, model);
        const resp = await client.generate({
          model,
          prompt: promptParts,
          config: {
            responseMimeType: 'application/json',
            maxOutputTokens: 32768,
            temperature: 0.1,
          },
        });
        const text = resp.text?.trim();
        if (!text) continue;

        const parsedJson = extractJsonPayload(text);
        const resolvedSubject = fixedChapter
          ? subject
          : resolveOfficialSubject(parsedJson?.detectedSubject, classId, subject);
        const batchDetectedBoard = String(parsedJson?.detectedBoard || '').trim();
        const batchDetectedYear = toBnYear(parsedJson?.detectedYear);

        const targetChapters = getChaptersList(classId, resolvedSubject, resolvedSubject === subject ? chapters : undefined);
        const rawList = Array.isArray(parsedJson?.questions) ? parsedJson.questions : [];
        const normalized: ParsedBoardQuestion[] = [];

        for (const item of rawList) {
          if (!item || typeof item !== 'object' || !item.content) continue;
          const rawType = String(item.type || '').toLowerCase().trim();
          const qType = classifyQuestionType(rawType, String(item.content || ''), Array.isArray(item.options) ? item.options : undefined);

          const itemSubject = fixedChapter
            ? resolvedSubject
            : resolveOfficialSubject(item.detectedSubject, classId, resolvedSubject);
          const itemChapters = itemSubject === resolvedSubject
            ? targetChapters
            : getChaptersList(classId, itemSubject);
          const chapter = fixedChapter || snapChapterToOfficial(item.chapter, itemChapters, String(item.content || ''));
          const diagramBox = parseDiagramBox(item.diagramBox);
          const diagramSvgDataUri = sanitizeReplicatedSvgToDataUri(item.diagramSvg);
          const itemBoard = String(item.detectedBoard || batchDetectedBoard || '').trim();
          const itemYear = toBnYear(item.detectedYear || batchDetectedYear);
          const rawDiff = String(item.difficulty || '').toLowerCase().trim();
          const itemDiff: 'easy' | 'medium' | 'hard' | undefined =
            rawDiff === 'easy' || rawDiff === 'medium' || rawDiff === 'hard' ? rawDiff : undefined;

          const metaFields = {
            ...(diagramBox ? { diagramBox } : {}),
            ...(diagramSvgDataUri ? { diagramSvgDataUri } : {}),
            ...(itemBoard ? { detectedBoard: itemBoard } : {}),
            ...(itemYear ? { detectedYear: itemYear } : {}),
            ...(itemDiff ? { difficulty: itemDiff } : {}),
          };

          if (qType === 'mcq') {
            const { stem, options } = extractMcqStemAndOptions(
              String(item.content),
              Array.isArray(item.options) ? item.options.map(String) : undefined
            );
            if (!stem) continue;
            normalized.push({
              type: 'mcq',
              chapter,
              content: stem,
              options,
              ...metaFields,
            });
          } else if (qType === 'creative') {
            const content = normalizeCreativeSubQuestions(String(item.content));
            if (!content) continue;
            normalized.push({
              type: 'creative',
              chapter,
              content,
              ...metaFields,
            });
          } else {
            const content = cleanQuestionBody(String(item.content))
              .replace(/\s*[\[(]\s*[১-৫1-5]\s*[\])]\s*$/, '')
              .trim();
            if (!content) continue;
            normalized.push({
              type: 'short',
              chapter,
              content,
              ...metaFields,
            });
          }
        }

        return {
          detectedSubject: resolvedSubject,
          ...(batchDetectedBoard ? { detectedBoard: batchDetectedBoard } : {}),
          ...(batchDetectedYear ? { detectedYear: batchDetectedYear } : {}),
          questions: normalized,
        };
      } catch (err: any) {
        lastError = err;
        console.warn(`[ParseBoardPDF] Key ...${key.slice(-4)} / ${model} failed:`, err?.message || err);
      }
    }
  }

  throw new Error(lastError?.message || 'PDF থেকে প্রশ্ন বিশ্লেষণ করা যায়নি। অনুগ্রহ করে আবার চেষ্টা করুন।');
}
