import { createAiClient, getAvailableApiKeys, CANDIDATE_MODELS } from '@/ai/genkit';
import { CHAPTERS_DATA } from '@/lib/subject-chapters';
import { repairCorruptedLatex } from '@/lib/math-formatter';

export interface ParseBoardPdfBatchInput {
  mediaDataUris: string[];
  board: string;
  year: string;
  classId: string;
  subject: string;
  chapters?: string[];
  fixedChapter?: string;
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
}

export interface ParseBoardPdfBatchOutput {
  detectedSubject?: string;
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
    // Remove leading serial numbers like "১। ", "১. ", "1) ", "প্রশ্ন ১:"
    .replace(/^(?:প্রশ্ন\s*(?:নং\s*)?)?[০-৯0-9]+[।.):\-]\s*/u, '')
    // Remove inline board-year citations like [ঢাকা বোর্ড-২০২৪] or (দিনাজপুর বোর্ড ২০২৩)
    .replace(/[\[(]\s*[^\]\n)]*(?:বোর্ড|Board|সাল)[^\]\n)]*[\])]/gi, '')
    .replace(/\r\n/g, '\n')
    .trim();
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

function snapChapterToOfficial(rawChapter: string | undefined, chapters: string[]): string {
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

function extractJsonPayload(rawText: string): { detectedSubject?: string; questions?: any[] } {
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

  throw new Error('AI থেকে প্রাপ্ত তথ্য JSON ফরম্যাটে পার্স করা যায়নি।');
}

export async function parseBoardPdfBatch(input: ParseBoardPdfBatchInput): Promise<ParseBoardPdfBatchOutput> {
  const { mediaDataUris, board, year, classId, subject, chapters, fixedChapter } = input;
  if (!mediaDataUris || mediaDataUris.length === 0) {
    return { questions: [] };
  }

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

  const promptText = `আপনি একজন অভিজ্ঞ NCTB বোর্ড প্রশ্ন বিশ্লেষক ও নির্ভুল বাংলা OCR বিশেষজ্ঞ।
প্রদত্ত বোর্ড প্রশ্নপত্রের ডকুমেন্ট/পৃষ্ঠাসমূহ থেকে **অবশ্যই** সবকটি প্রকৃত পরীক্ষা-প্রশ্ন নিখুঁত ইউনিকোড বাংলা/ইংরেজি টেক্সটে উদ্ধার করুন।

প্রেক্ষাপট (ব্যবহারকারীর নির্বাচিত ডিফল্ট):
- শ্রেণি: ${classId}ম/ষ্ঠ শ্রেণি
- বিষয় (ডিফল্ট): ${subject} (সতর্কতা: যদি ডকুমেন্টে অন্য কোনো বিষয় যেমন পদার্থবিজ্ঞান, রসায়ন, গণিত, জীববিজ্ঞান ইত্যাদি থাকে, তবুও কোনো প্রশ্ন বাদ দিবেন না — ডকুমেন্টের আসল সব প্রশ্ন উদ্ধার করবেন এবং \`detectedSubject\`-এ আসল বিষয়টির নাম লিখবেন!)
- বোর্ড: ${board}
- সাল: ${year}

${chaptersInstruction}

কঠোর নিয়মাবলি (অবশ্যই মানতে হবে):
১. **অপ্রয়োজনীয় লেখা সম্পূর্ণ বাদ দিন**:
   - প্রতিষ্ঠানের/বোর্ডের নাম, পরীক্ষার শিরোনাম, বিষয় কোড, সময়, পূর্ণমান, "বিশেষ দ্রষ্টব্য", "যেকোনো ৫টি/৭টি প্রশ্নের উত্তর দাও", বিভাগীয় নির্দেশনা, উত্তরপত্রের ইঙ্গিত, পৃষ্ঠা নম্বর বা ওয়াটারমার্ক লেখা বাদ দিন।
   - প্রশ্নের ভেতরে থাকা অতিরিক্ত বোর্ড-সাল ট্যাগ যেমন "[ঢাকা বোর্ড-২০২৪]" এবং শুরুর নম্বর ("১।", "২.") বাদ দিন।
২. **কেবল ৩টি ধরনে ভাগ করুন**:
   - \`"creative"\` (সৃজনশীল): উদ্দীপক (যদি কোনো ছক/সারণি থাকে তবে সুন্দর টেক্সট আকারে রাখুন) + \`ক.\`, \`খ.\`, \`গ.\`, \`ঘ.\` (গণিত হলে ক, খ, গ) প্রতিটি উপ-প্রশ্ন নতুন লাইনে লিখুন।
   - \`"mcq"\` (বহুনির্বাচনী): মূল প্রশ্নটি \`"content"\`-এ এবং **অবশ্যই ৪টি অপশনই** (ক, খ, গ, ঘ — কোনোটিই বাদ না দিয়ে) \`"options"\` অ্যারেতে ["অপশন ক", "অপশন খ", "অপশন গ", "অপশন ঘ"] আকারে দিন (অপশনের শুরুতে "(ক)" বা "ক." লিখবেন না)। সতর্কতা: প্রশ্নপত্রে অপশনগুলো অনেক সময় এক লাইনে পাশাপাশি \`(ক) ... (খ) ... (গ) ... (ঘ) ...\` অথবা ২×২ গ্রিডে (\`(ক) ... (খ) ...\` নিচে \`(গ) ... (ঘ) ...\`) থাকে — ডানদিকের (খ) ও (ঘ) অপশন কখনোই বাদ দিবেন না। বহুপদী সমাপ্তিসূচক (i, ii, iii) বা অভিন্ন তথ্যভিত্তিক উদ্দীপক থাকলে \`"content"\`-এ রাখুন।
   - \`"short"\` (সংক্ষিপ্ত): সংক্ষিপ্ত প্রশ্নগুলো \`"content"\`-এ লিখুন।
৩. **বানান, বাংলা ও গাণিতিক প্রতীক (অত্যন্ত সতর্কতা)**:
   - কখনোই হিন্দি/দেবনাগরী অক্ষর (যেমন बि) ব্যবহার করবেন না; শুধু খাঁটি বাংলা ইউনিকোড ব্যবহার করুন। ওয়াটারমার্কের কারণে বাংলা বানান বিকৃত করবেন না (যেমন: "হুকের সূত্র", "বিভব শক্তি", "সরণের অনুপাত", "1 C", "2য় মোটর")।
   - ভগ্নাংশ \`$\\frac{a}{b}$\`, বর্গমূল \`$\\sqrt{x}$\`, ঘাত \`$x^2$\`, পাদলিপি \`$x_1$\`, কোণ \`$\\angle ABC$\`, ত্রিভুজ \`$\\triangle ABC$\`, ডিগ্রি \`$^\\circ$\` লিখুন; সাধারণ একক ও সংখ্যা (যেমন \`15 cm\`, \`220 Volt\`, \`30°C\`, \`10 kg\`) পরিষ্কারভাবে লিখুন এবং কখনোই ব্যাকটিক (\`) চিহ্ন ব্যবহার করবেন না।
৪. **প্রশ্নের চিত্র / ডায়াগ্রাম**:
   - প্রদত্ত ইমেজগুলোর \`pageIndex\` হলো \`0\` থেকে \`${mediaDataUris.length - 1}\` পর্যন্ত।
   - কোনো প্রশ্নে জ্যামিতিক চিত্র, গ্রাফ, বর্তনী, আলোক রশ্মিচিত্র, রসায়ন বা জীববিজ্ঞানের ডায়াগ্রাম থাকলে, চিত্রটির চারপাশের নিখুঁত স্থানাঙ্ক (\`0\` থেকে \`1000\` স্কেলে) \`"diagramBox": { "pageIndex": 0, "ymin": 120, "xmin": 150, "ymax": 380, "xmax": 480 }\` আকারে দিন (সব লেবেল যেন ভেতরে থাকে; পুরো প্রশ্ন নয়, শুধু চিত্রটুকু)। যে প্রশ্নে চিত্র নেই সেখানে \`"diagramBox"\` দিবেন না।
৫. **২-কলাম লেআউট ও প্রতিটি প্রশ্ন আলাদা রাখা (অত্যন্ত গুরুত্বপূর্ণ)**:
   - বোর্ড প্রশ্নপত্রে প্রায়ই বাম কলামে (যেমন ১, ২, ৩, ৪) ও ডান কলামে (যেমন ৫, ৬, ৭, ৮) প্রশ্ন থাকে।
   - আগে বাম কলামের প্রতিটি প্রশ্ন ওপর থেকে নিচে, এরপর ডান কলামের প্রতিটি প্রশ্ন ওপর থেকে নিচে পড়ুন। প্রতিটি নম্বরযুক্ত প্রশ্ন (\`১।\`, \`২।\` ... \`৮।\`) অবশ্যই আলাদা অবজেক্ট হিসেবে রাখুন — কোনো দুটি প্রশ্ন কখনোই একসাথে জোড়া লাগাবেন না এবং একটি প্রশ্নও বাদ দিবেন না।
৬. **আউটপুট ফরম্যাট (শুধুমাত্র বৈধ JSON)**:
{
  "detectedSubject": "ডকুমেন্টের আসল বিষয়ের নাম",
  "questions": [
    {
      "type": "creative",
      "chapter": "উপরের তালিকা থেকে হুবহু অধ্যায়ের নাম",
      "content": "উদ্দীপক এখানে...\\nক. প্রশ্ন...\\nখ. প্রশ্ন...\\nগ. প্রশ্ন...\\nঘ. প্রশ্ন...",
      "diagramBox": { "pageIndex": 0, "ymin": 120, "xmin": 150, "ymax": 320, "xmax": 460 }
    }
  ]
}
যদি প্রদত্ত পৃষ্ঠাগুলোতে কোনো প্রশ্নই না থাকে তবে \`{"detectedSubject": "${subject}", "questions": []}\` দিন।`;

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

  const parseDiagramBox = (rawBox: any): DiagramBoundingBox | undefined => {
    if (!rawBox || typeof rawBox !== 'object') return undefined;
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
    return {
      pageIndex,
      ymin: clampedYmin,
      xmin: clampedXmin,
      ymax: clampedYmax,
      xmax: clampedXmax,
    };
  };

  const availableKeys = getAvailableApiKeys();
  const modelsToTry = Array.from(
    new Set([
      'googleai/gemini-3-flash-preview',
      'googleai/gemini-3.1-flash-lite',
      'googleai/gemini-flash-lite-latest',
      'googleai/gemini-flash-latest',
      ...CANDIDATE_MODELS,
    ])
  );
  let lastError: any = null;

  for (const key of availableKeys) {
    for (const model of modelsToTry) {
      try {
        const client = createAiClient(key, model);
        const resp = await client.generate({
          model,
          prompt: promptParts,
          config: {
            responseMimeType: 'application/json',
            maxOutputTokens: 16384,
            temperature: 0.1,
          },
        });
        const text = resp.text?.trim();
        if (!text) continue;

        const parsedJson = extractJsonPayload(text);
        const resolvedSubject = fixedChapter
          ? subject
          : resolveOfficialSubject(parsedJson?.detectedSubject, classId, subject);
        const targetChapters = getChaptersList(classId, resolvedSubject, resolvedSubject === subject ? chapters : undefined);
        const rawList = Array.isArray(parsedJson?.questions) ? parsedJson.questions : [];
        const normalized: ParsedBoardQuestion[] = [];

        for (const item of rawList) {
          if (!item || typeof item !== 'object' || !item.content) continue;
          const rawType = String(item.type || '').toLowerCase().trim();
          const qType: 'creative' | 'mcq' | 'short' =
            rawType === 'mcq'
              ? 'mcq'
              : rawType === 'short'
              ? 'short'
              : 'creative';

          const chapter = fixedChapter || snapChapterToOfficial(item.chapter, targetChapters);
          const diagramBox = parseDiagramBox(item.diagramBox);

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
              ...(diagramBox ? { diagramBox } : {}),
            });
          } else if (qType === 'creative') {
            const content = normalizeCreativeSubQuestions(String(item.content));
            if (!content) continue;
            normalized.push({
              type: 'creative',
              chapter,
              content,
              ...(diagramBox ? { diagramBox } : {}),
            });
          } else {
            const content = cleanQuestionBody(String(item.content))
              .replace(/\s*[\[(]?[১-৫1-5][\]\)]?\s*$/, '')
              .trim();
            if (!content) continue;
            normalized.push({
              type: 'short',
              chapter,
              content,
              ...(diagramBox ? { diagramBox } : {}),
            });
          }
        }

        return {
          detectedSubject: resolvedSubject,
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
