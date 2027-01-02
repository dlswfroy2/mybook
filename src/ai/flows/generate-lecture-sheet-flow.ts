'use server';

/**
 * @fileOverview AI Flow for generating professional NCTB Board Standard Lecture Sheets, Creative Questions & Model Tests.
 */

function cleanMarkdownSymbols(text: string): string {
  if (!text) return '';
  const svgTokens: string[] = [];
  let cleaned = text.replace(/<svg[\s\S]*?<\/svg>/gi, (svgMatch) => {
    const cleanSvg = svgMatch
      .replace(/<script[\s\S]*?<\/script>/gi, '')
      .replace(/\r?\n+/g, ' ')
      .trim();
    const idx = svgTokens.length;
    svgTokens.push(cleanSvg);
    return `\uE002SVG${idx}\uE003`;
  });

  cleaned = cleaned
    // Replace markdown headers
    .replace(/^#{1,6}\s*(.+)$/gm, '$1')
    .replace(/(?:<p[^>]*>)\s*#{1,6}\s*/gi, '')
    // Convert **bold** to clean text
    .replace(/\*\*([^*]+?)\*\*/g, '$1')
    .replace(/\*([^*]+?)\*/g, '$1')
    // Convert bullet points starting with * or - to •
    .replace(/^[\*\-]\s+/gm, '• ')
    // Remove any remaining stray * or # symbols
    .replace(/[*#]/g, '');

  // ১. সৃজনশীল প্রশ্নের অপ্রয়োজনীয় বড় হেডিং যেমন "সৃজনশীল প্রশ্ন ১ : উদ্দীপক:" বা "সৃজনশীল প্রশ্ন ১" সরাসরি "১। " দিয়ে রূপান্তর
  cleaned = cleaned.replace(
    /(?:^|\r?\n)\s*(?:সৃজনশীল\s*প্রশ্ন\s*([০-৯0-9]+)\s*[:।-]?\s*(?:\r?\n)?)?\s*(?:উদ্দীপক\s*[:।-]?\s*)/gi,
    (match, p1) => {
      if (p1) return `\n${p1}। `;
      return '\n';
    }
  );
  cleaned = cleaned.replace(
    /(?:^|\r?\n)\s*সৃজনশীল\s*প্রশ্ন\s*([০-৯0-9]+)\s*[:।-]?\s*(?:\r?\n)?/gi,
    '\n$1। '
  );
  // Remove standalone "উদ্দীপক:" or "উদ্দীপক -"
  cleaned = cleaned.replace(/^(?:\s*উদ্দীপক\s*[:।-]\s*)/gmi, '');

  // ২. সৃজনশীল প্রশ্নের উপ-প্রশ্ন ক. খ. গ. ঘ. যদি কোনো কারণে এক লাইনে থাকে, তবে সেগুলোকে নিশ্চিতভাবে আলাদা আলাদা নতুন লাইনে সাজানো
  cleaned = cleaned.replace(/([^\r\n]+?)[ \t]+([খbB]\.[ \t]+[^\r\n]+)/g, '$1\n$2');
  cleaned = cleaned.replace(/([^\r\n]+?)[ \t]+([গcC]\.[ \t]+[^\r\n]+)/g, '$1\n$2');
  cleaned = cleaned.replace(/([^\r\n]+?)[ \t]+([ঘdD]\.[ \t]+[^\r\n]+)/g, '$1\n$2');

  // ৩. বহুনির্বাচনী প্রশ্ন (MCQ)-এর অপশনগুলো যদি আলাদা লাইনে থাকে, তবে এক লাইনে রো (Row) আকারে সাজানো
  // শুধুমাত্র ব্র্যাকেটযুক্ত অপশন যেমন ক), (ক), খ), (খ)... মেলানো হবে; সৃজনশীলের ক. খ. গ. ঘ. কখনোই মেলানো হবে না!
  cleaned = cleaned.replace(
    /(?:^|\r?\n)[ \t]*(\(?[কaA]\)[ \t\:][^\r\n]+?)[ \t]*\r?\n[ \t]*(\(?[খbB]\)[ \t\:][^\r\n]+?)[ \t]*\r?\n[ \t]*(\(?[গcC]\)[ \t\:][^\r\n]+?)[ \t]*\r?\n[ \t]*(\(?[ঘdD]\)[ \t\:][^\r\n]+?)(?=\r?\n|$)/g,
    '\n$1    $2    $3    $4'
  );
  cleaned = cleaned.replace(
    /(?:^|\r?\n)[ \t]*(\(?[কaA]\)[ \t\:][^\r\n]+?[ \t]+[ \t]*\(?[খbB]\)[ \t\:][^\r\n]+?)[ \t]*\r?\n[ \t]*(\(?[গcC]\)[ \t\:][^\r\n]+?[ \t]+[ \t]*\(?[ঘdD]\)[ \t\:][^\r\n]+?)(?=\r?\n|$)/g,
    '\n$1    $2'
  );

  cleaned = cleaned.replace(/\uE002SVG(\d+)\uE003/g, (_, idx) => svgTokens[Number(idx)] ?? '');

  return cleaned.trim();
}

import { createAiClient, getAvailableApiKeys, CANDIDATE_MODELS, runWithTimeout } from '@/ai/genkit';
import { getSubjectCategory } from '@/lib/subject-utils';
import { generateBiologyDiagramBatchWithVision, generateBiologyBoardDiagramImage } from '@/ai/biology-diagram-model';
import { buildExternalDiagramImagePrompt } from '@/ai/diagram-prompt-helper';
import { repairCorruptedLatex } from '@/lib/math-formatter';
import {
  getQuestionStandardsPrompt,
  getSheetStandardsPrompt,
  generateAuthenticExamDiagramSvg,
  isDetailedDiagramSvg,
  svgToDataUri,
  extractInlineSvgFromText,
  resolveReferenceMediaParts,
  isBiologySubject,
  sanitizeBiologySvg,
} from '@/ai/question-standards';

/**
 * Executes an AI generation request with a strict timeout and timer cleanup to prevent slow/hanging API models.
 */
async function generateWithTimeout(client: any, options: any, timeoutMs = 12000): Promise<any> {
  return runWithTimeout(
    client.generate(options),
    timeoutMs,
    `AI generation timed out after ${timeoutMs}ms`
  );
}

export interface LectureTopicItem {
  topicNumber: string; // যেমন: "১.১", "১.২" ... "১.২০"
  topicTitle: string; // যেমন: "বাস্তব সংখ্যার ধারণা ও শ্রেণিবিন্যাস" বা "Present Continuous Tense"
  detailedExplanation: string; // পাঠ্যবই ও বোর্ডমান অনুযায়ী বিস্তারিত, সহজবোধ্য ও স্বয়ংসম্পূর্ণ ব্যাখ্যা (প্যারা আকারে)
  realLifeExample?: string; // বাস্তব জীবনের সহজ ও বিজ্ঞানসম্মত উদাহরণ
  diagramDescription?: string; // পাঠ্যবইয়ের অরিজিনাল চিত্রের বর্ণনা
  diagramSvg?: string; // ইনলাইন SVG চিত্র
  extraDiagramDescriptions?: string[];
  imageUrl?: string; // রেন্ডারযোগ্য চিত্র Data URI
  imageUrls?: string[];
  keyFormulaOrStructure?: string; // সূত্র, একক ও মাত্রা অথবা Grammar Structure (Aff/Neg/Int) ও চেনার উপায়
  examples?: Array<{ question: string; solution: string } | string>; // প্রতিটি টপিকের পর্যাপ্ত উদাহরণ ও ধাপে ধাপে সমাধান
  boardTipsOrExceptions?: string; // ব্যতিক্রম, সাধারণ ভুল ও বোর্ড পরীক্ষার কৌশল
}

export interface GenerateLectureSheetInput {
  className: string;
  subject: string;
  chapter: string;
  sheetType?: 'lecture_sheet' | 'creative' | 'model_test' | 'mcq' | 'answer_key';
  topic?: string;
  institutionName?: string;
  difficulty?: 'easy' | 'medium' | 'hard' | 'mixed';
  difficultyLevels?: Array<'easy' | 'medium' | 'hard'>;
  shortStyle?: 'both' | 'definition' | 'explanatory';
  referencePdfUrls?: string[];
  referenceTitles?: string[];
}

export interface GenerateLectureSheetOutput {
  title: string;
  summary: string;
  topics?: LectureTopicItem[];
  keyConcepts: Array<{ heading: string; details: string }>;
  formulasOrRules?: string[];
  solvedExamples?: Array<{ question: string; solution: string }>;
  commonMistakes?: Array<{ wrong: string; right: string; reason: string }>;
  practiceTasks: string[];
  fullFormattedContent: string;
}

/**
 * Clean AI artifacts into print-ready HTML text while keeping KaTeX math ($...$) and SVGs intact.
 */
function sanitizeRichLectureText(text: string): string {
  if (!text) return '';
  const mathTokens: string[] = [];
  // Protect <svg>...</svg>, <img ...>, and $...$ math from markdown/hash (#) stripping
  let protectedText = text.replace(/<svg\b[\s\S]*?<\/svg>|<img\b[^>]*>|\$\$[\s\S]*?\$\$|\$[^$\n]+?\$/gi, (m) => {
    const idx = mathTokens.length;
    mathTokens.push(m);
    return `\uE004MATH${idx}\uE005`;
  });

  protectedText = protectedText
    .replace(/^#{1,6}\s*(.+)$/gm, '<strong>$1</strong>')
    .replace(/\*\*([^*]+?)\*\*/g, '<strong>$1</strong>')
    .replace(/(^|\s)\*([^*\n]+?)\*(?=\s|[.,।!?]|$)/g, '$1<em>$2</em>')
    .replace(/^[\*\-]\s+/gm, '• ')
    .replace(/[*#]/g, '');

  return protectedText
    .replace(/\uE004MATH(\d+)\uE005/g, (_, idx) => mathTokens[Number(idx)] ?? '')
    .trim();
}

function sanitizeGeneratedSheetOutput(parsed: GenerateLectureSheetOutput): GenerateLectureSheetOutput {
  return {
    ...parsed,
    title: sanitizeRichLectureText(parsed.title || ''),
    summary: sanitizeRichLectureText(parsed.summary || ''),
    topics: Array.isArray(parsed.topics)
      ? parsed.topics.map((t) => ({
          topicNumber: String(t.topicNumber || '').trim(),
          topicTitle: sanitizeRichLectureText(t.topicTitle || ''),
          detailedExplanation: sanitizeRichLectureText(t.detailedExplanation || ''),
          ...(t.realLifeExample ? { realLifeExample: sanitizeRichLectureText(t.realLifeExample) } : {}),
          ...(t.diagramDescription ? { diagramDescription: String(t.diagramDescription).trim() } : {}),
          ...(t.diagramSvg ? { diagramSvg: String(t.diagramSvg).trim() } : {}),
          ...(Array.isArray(t.extraDiagramDescriptions) ? { extraDiagramDescriptions: t.extraDiagramDescriptions.map(d => String(d).trim()).filter(Boolean) } : {}),
          ...(t.imageUrl ? { imageUrl: String(t.imageUrl).trim() } : {}),
          ...(Array.isArray(t.imageUrls) ? { imageUrls: t.imageUrls.map(u => String(u).trim()).filter(Boolean) } : {}),
          ...(t.keyFormulaOrStructure ? { keyFormulaOrStructure: sanitizeRichLectureText(t.keyFormulaOrStructure) } : {}),
          ...(t.boardTipsOrExceptions ? { boardTipsOrExceptions: sanitizeRichLectureText(t.boardTipsOrExceptions) } : {}),
          examples: Array.isArray(t.examples)
            ? t.examples.map((ex) =>
                typeof ex === 'string'
                  ? sanitizeRichLectureText(ex)
                  : {
                      question: sanitizeRichLectureText(ex?.question || ''),
                      solution: sanitizeRichLectureText(ex?.solution || ''),
                    }
              )
            : [],
        }))
      : [],
    keyConcepts: Array.isArray(parsed.keyConcepts)
      ? parsed.keyConcepts.map((c) => ({
          heading: sanitizeRichLectureText(c?.heading || ''),
          details: sanitizeRichLectureText(c?.details || ''),
        }))
      : [],
    formulasOrRules: Array.isArray(parsed.formulasOrRules)
      ? parsed.formulasOrRules.map((f) => sanitizeRichLectureText(String(f || '')))
      : [],
    solvedExamples: Array.isArray(parsed.solvedExamples)
      ? parsed.solvedExamples.map((ex) => ({
          question: sanitizeRichLectureText(ex?.question || ''),
          solution: sanitizeRichLectureText(ex?.solution || ''),
        }))
      : [],
    commonMistakes: Array.isArray(parsed.commonMistakes)
      ? parsed.commonMistakes.map((m) => ({
          wrong: sanitizeRichLectureText(m?.wrong || ''),
          right: sanitizeRichLectureText(m?.right || ''),
          reason: sanitizeRichLectureText(m?.reason || ''),
        }))
      : [],
    practiceTasks: Array.isArray(parsed.practiceTasks)
      ? parsed.practiceTasks.map((t) => sanitizeRichLectureText(String(t || '')))
      : [],
    fullFormattedContent: parsed.fullFormattedContent ? cleanMarkdownSymbols(parsed.fullFormattedContent) : '',
  };
}

const TYPE_NAMES: Record<string, string> = {
  lecture_sheet: 'পূর্ণাঙ্গ লেকচার শিট (পাঠ্যবইয়ের সকল টপিক ১.১ থেকে ১.২০+ পুঙ্খানুপুঙ্খ আলোচনা, উদাহরণ ও সমাধান)',
  creative: 'সৃজনশীল প্রশ্নপত্র (সরাসরি ১। ২। নম্বরে উদ্দীপক + নিচে ক, খ, গ, ঘ উপ-প্রশ্ন আলাদা লাইনে)',
  model_test: 'পূর্ণাঙ্গ মডেল টেস্ট পরীক্ষা প্রশ্নপত্র',
  mcq: 'বহুনির্বাচনী প্রশ্নপত্র (MCQ - রো আকারে পাশাপাশি সাজানো অপশন ক) খ) গ) ঘ))',
  answer_key: 'উত্তরমালা ও বিস্তারিত সমাধান',
};

export async function generateLectureSheet(
  input: GenerateLectureSheetInput
): Promise<GenerateLectureSheetOutput> {
  const school = input.institutionName || 'টপ গ্রেড টিউটোরিয়ালস';
  const topicText = input.topic ? `নির্দিষ্ট টপিক/ফোকাস: "${input.topic}"` : '';
  const selectedType = input.sheetType || 'lecture_sheet';
  const category = getSubjectCategory(input.subject || '');

  const getSubjectTypeDesc = () => {
    if (category === 'bangla_2nd') {
      if (selectedType === 'creative') return 'নির্মিতি ও রচনামূলক শিট (সারাংশ, সারমর্ম, ভাবসম্প্রসারণ, পত্র, প্রতিবেদন, অনুচ্ছেদ বা প্রবন্ধ — কোনো সৃজনশীল CQ নয়)';
      if (selectedType === 'mcq') return 'বাংলা ২য় পত্র ব্যাকরণ বহুনির্বাচনি (MCQ) অনুশীলন শিট';
      if (selectedType === 'model_test') return 'বাংলা ২য় পত্র পূর্ণাঙ্গ বোর্ড মডেল টেস্ট (ব্যাকরণ MCQ + নির্মিতি)';
      if (selectedType === 'answer_key') return 'বাংলা ২য় পত্র ব্যাকরণ ও নির্মিতি সমাধান/উত্তরমালা';
      return 'বাংলা ২য় পত্র পূর্ণাঙ্গ পাঠ্যবই লেকচার শিট (পরিচ্ছেদ অনুযায়ী বিস্তারিত ব্যাকরণিক নিয়ম, শ্রেণিবিভাগ, ব্যতিক্রম, উদাহরণ ও নির্মিতি নির্দেশনা)';
    }
    if (category === 'english_1st') {
      if (selectedType === 'creative') return 'English 1st Paper Reading Comprehension & Writing Practice Sheet (No CQ)';
      if (selectedType === 'mcq') return 'English 1st Paper Reading & Vocabulary MCQ Sheet';
      if (selectedType === 'model_test') return 'English 1st Paper Board Model Test (Part A: Reading + Part B: Writing)';
      return 'English 1st Paper Comprehensive Unit Lecture Sheet (Vocabulary, Summary, Grammar Notes, Q&A & Guided Writing)';
    }
    if (category === 'english_2nd') {
      if (selectedType === 'creative') return 'English 2nd Paper Composition Sheet (CV, Application, Email, Paragraph, Composition — No CQ)';
      if (selectedType === 'mcq') return 'English 2nd Paper Grammar Practice & MCQ Sheet';
      if (selectedType === 'model_test') return 'English 2nd Paper Full Board Model Test (Grammar 1-11 + Composition)';
      return 'English 2nd Paper Comprehensive Grammar & Composition Lecture Sheet (Rules, Structures, Exceptions & Solved Board Examples)';
    }
    return TYPE_NAMES[selectedType] || TYPE_NAMES['lecture_sheet'];
  };

  const typeDescription = getSubjectTypeDesc();

  const isTenseFocus = `${input.chapter} ${input.topic || ''}`.toLowerCase().includes('tense');

  const humanAuthorStandard = `মানব-লিখিত মাস্টারপিস স্ট্যান্ডার্ড ও সম্পূর্ণতা নির্দেশিকা (সবচেয়ে জরুরি — অক্ষরে অক্ষরে মেনে চলবে):
- লেখাটি এমনভাবে সাজাও যেন বাংলাদেশের শীর্ষস্থানীয় অভিজ্ঞ শ্রেণিশিক্ষক ও খ্যাতনামা বোর্ড-গাইড সম্পাদক নিজে হাতে শিক্ষার্থীদের জন্য স্বয়ংসম্পূর্ণ ক্লাস-হ্যান্ডআউট তৈরি করেছেন — কোনোভাবেই যেন যান্ত্রিক/AI-এর তৈরি সাধারণ বা অসম্পূর্ণ লেখা মনে না হয়।
- "নিচে আলোচনা করা হলো", "আশা করি এটি সাহায্য করবে", "এটি একটি অত্যন্ত গুরুত্বপূর্ণ অধ্যায় যা আমাদের জীবনে..." বা "...", "ইত্যাদি অনেক কিছু" ধরনের কোনো কৃত্রিম ভূমিকা, অস্পষ্ট সংক্ষিপ্তকরণ বা দায়সারা কথা সম্পূর্ণ নিষিদ্ধ। সরাসরি নির্ভুল পাঠ্যবস্তু দিয়ে শুরু করবে।
- শিক্ষার্থী বা শিক্ষকের যেন এই বিষয়টি বোঝার জন্য আর কোনো বই বা শিক্ষকের সাহায্য নিতে না হয় — প্রতিটি ধারণা, সংজ্ঞা, সূত্র, ব্যতিক্রম, কারণ ("কেন হয়?"), বাস্তব উদাহরণ ও সমাধান ১০০% স্বয়ংসম্পূর্ণ হতে হবে।
- সংশ্লিষ্ট অধ্যায়ের/টপিকের মূল NCTB পাঠ্যবইয়ের কোনো একটি টপিক বা উপ-টপিকও বাদ দেওয়া যাবে না। অধ্যায়ে যতগুলো অনুচ্ছেদ আছে (যেমন ৪.১, ৪.২, ৪.৩... বা ১ থেকে শেষ পর্যন্ত), শুরু থেকে শেষ পর্যন্ত প্রতিটিই আলাদা topics আইটেমে বিস্তারিত আনতে হবে।`;

  let subjectSpecificRules = `১. পাঠ্যবইয়ের শতভাগ পূর্ণাঙ্গ ও অখণ্ড টপিক কাভারেজ (একটি টপিকও বাদ পড়বে না):
   - NCTB মূল পাঠ্যবইয়ের এই অধ্যায়ের ("${input.chapter}") শুরু থেকে শেষ পর্যন্ত যতগুলো অনুচ্ছেদ ও উপ-টপিক আছে, তার প্রতিটিই ক্রমিক নম্বরসহ (৪.১, ৪.২ বা ১.১, ১.২...) topics অ্যারেতে আনতে হবে — কখনোই ৩–৫টি টপিক দিয়ে সংক্ষিপ্ত করবে না।
   - প্রতিটি টপিকের ভেতরে অবশ্যই থাকবে:
     * detailedExplanation: পাঠ্যবইসম্মত নির্ভুল সংজ্ঞা, মূলনীতি, গাণিতিক প্রতিপাদন/ব্যাখ্যা ও বাস্তব উদাহরণসহ সহজবোধ্য আলোচনা। (প্যারাগ্রাফ/ব্যাখ্যায় গুরুত্বপূর্ণ শব্দগুলোর ওপর <strong>...</strong> ব্যবহার করো; গাণিতিক ও বৈজ্ঞানিক রাশি $...$ বা $$...$$ KaTeX ফরম্যাটে লিখবে)।
     * keyFormulaOrStructure: ওই টপিকের সব সূত্র, প্রতিপাদিত রূপ, এস.আই (SI) একক, মাত্রা ও ধ্রুবকের মান।
     * examples: ওই টপিকের কমপক্ষে ২–৩টি পূর্ণাঙ্গ সমাধানকৃত উদাহরণ/গাণিতিক সমস্যা — প্রতিটিতে question ও solution (দেওয়া আছে → সূত্র → মান বসিয়ে ধাপে ধাপে হিসাব → এককসহ চূড়ান্ত উত্তর) থাকবে।
     * boardTipsOrExceptions: বোর্ড পরীক্ষায় ক/খ নম্বরের অনুধাবনমূলক ব্যাখ্যা, MCQ ফাঁদ ও সাধারণ ভুল এড়ানোর পরামর্শ।
২. অতিরিক্ত স্বয়ংসম্পূর্ণ অংশ:
   - formulasOrRules: অধ্যায়ের সবকটি সূত্র, একক, মাত্রা ও রূপান্তর সম্পর্ক।
   - keyConcepts: বোর্ড পরীক্ষায় বারবার আসা জ্ঞানমূলক [১] ও অনুধাবনমূলক [২] প্রশ্ন ও আদর্শ উত্তর।
   - solvedExamples: বোর্ড স্ট্যান্ডার্ড সমন্বিত গাণিতিক বা সৃজনশীল নমুনা সমস্যা ও ধাপে ধাপে সমাধান (মান-বণ্টন অনুযায়ী)।
   - commonMistakes: শিক্ষার্থীরা সাধারণত কোথায় ভুল করে এবং সঠিক নিয়ম কী।`;

  if (category === 'bangla_2nd') {
    subjectSpecificRules = `১. বাংলা ২য় পত্র (NCTB মূল ব্যাকরণ ও নির্মিতি বই অনুযায়ী) পূর্ণাঙ্গ ও স্বয়ংসম্পূর্ণ লেকচার শিট:
   - নির্বাচিত পরিচ্ছেদ/অধ্যায়ের ("${input.chapter}") মূল পাঠ্যবইয়ে থাকা প্রতিটি সংজ্ঞা, শ্রেণিবিভাগ, প্রতিটি প্রকারভেদের বিস্তারিত বর্ণনা, ব্যাকরণিক সূত্র, শর্ত ও ব্যতিক্রম ধাপে ধাপে সহজ ভাষায় বুঝিয়ে দেবে যাতে অন্য কোনো বই দেখার প্রয়োজন না পড়ে।
   - প্রতিটি নিয়মের অধীনে keyFormulaOrStructure-এ সংক্ষিপ্ত সূত্র/চেনার উপায় এবং examples-এ কমপক্ষে ৪–৫টি বৈচিত্র্যময় পাঠ্যবই ও বোর্ডমানের উদাহরণ (কারণ ও বিশ্লেষণসহ) দেবে।
   - যদি নির্মিতি অংশ হয় (সারাংশ/সারমর্ম, ভাবসম্প্রসারণ, অনুচ্ছেদ, পত্র/আবেদনপত্র, প্রতিবেদন বা প্রবন্ধ): নম্বর বণ্টন, লেখার কৌশল, অংশবিভাগ ও কমপক্ষে ২–৩টি পূর্ণাঙ্গ বোর্ড-স্ট্যান্ডার্ড রচনা/পত্র নমুনা অন্তর্ভুক্ত করবে।
   - commonMistakes-এ সাধারণ বানান/ব্যাকরণগত ভুল ও তার শুদ্ধ রূপ দেখাবে।
২. সতর্কতা: বাংলা ২য় পত্রে কখনোই সৃজনশীল (উদ্দীপক + ক, খ, গ, ঘ) বা বিজ্ঞান/গণিতের সূত্র/SVG দেবে না।
৩. অনুশীলনী (practiceTasks) ও keyConcepts-এ প্রাসঙ্গিক ব্যাকরণিক সংক্ষিপ্ত প্রশ্নোত্তর এবং বোর্ডমানের MCQ অনুশীলনী (৪টি অপশন ক) খ) গ) ঘ) পাশাপাশি) দেবে।`;
  } else if (category === 'bangla_1st') {
    subjectSpecificRules = `১. বাংলা ১ম পত্র (সাহিত্য — গদ্য/পদ্য/সহপাঠ) পূর্ণাঙ্গ ও স্বয়ংসম্পূর্ণ লেকচার শিট:
   - নির্বাচিত রচনার ("${input.chapter}") জন্য লেখক/কবি পরিচিতি (জন্ম, মৃত্যু, উল্লেখযোগ্য রচনা, সাহিত্যিক বৈশিষ্ট্য ও পুরস্কার), পাঠ পরিচিতি ও রচনার উৎস, মূলভাব ও নামকরণের সার্থকতা, এবং পাঠের ধারাবাহিক বিশ্লেষণ প্রতিটি আলাদা টপিকে (topics) সাজাবে।
   - গুরুত্বপূর্ণ ও জটিল শব্দার্থ, টীকা এবং তাৎপর্যপূর্ণ উক্তি/চরণসমূহের পূর্ণাঙ্গ সপ্রসঙ্গ ব্যাখ্যা অন্তর্ভুক্ত করবে।
   - keyConcepts-এ বোর্ড পরীক্ষায় কমন উপযোগী জ্ঞানমূলক [১] ও অনুধাবনমূলক [২] প্রশ্নোত্তর, এবং practiceTasks-এ সাহিত্যিক দৃশ্যকল্পমূলক সৃজনশীল অনুশীলন ও MCQ অনুশীলন দেবে।
   - কোনো বিজ্ঞান বা জ্যামিতির কৃত্রিম চিত্র (SVG) দেবে না।`;
  } else if (category === 'english_1st') {
    subjectSpecificRules = `1. COMPREHENSIVE NCTB ENGLISH 1ST PAPER LECTURE SHEET (ZERO-OMISSION & SELF-CONTAINED):
   - Write cleanly like a top Bangladeshi English board textbook/guide author (clear English explanations + accurate Bengali meanings for key words/expressions where students benefit).
   - Cover every unit/lesson element systematically in topics: Context & Lesson Background, Complete Lesson Summary & Core Theme, Paragraph-by-paragraph Line & Vocabulary Analysis (Word, Parts of Speech, Bengali Meaning, English Synonym, Antonym & Example Sentence), Textual Seen-Passage Comprehension Strategies, Information Transfer / Flow Chart Guidelines, and Guided Writing Models (Paragraph / Story / Dialogue / Letter / Email with full sample answers).
   - Include keyConcepts (Board Q&A models), commonMistakes (typical student grammar/comprehension errors), and practiceTasks (NCTB unseen/writing practice without CQ ক, খ, গ, ঘ).`;
  } else if (category === 'english_2nd') {
    const tenseDirective = isTenseFocus
      ? `\n   - MANDATORY 12-TENSE COMPLETE MASTERY REQUIREMENT: Because this sheet covers TENSE, you MUST cover ALL 12 Tenses systematically without skipping a single one (1. Present Indefinite, 2. Present Continuous, 3. Present Perfect, 4. Present Perfect Continuous, 5. Past Indefinite, 6. Past Continuous, 7. Past Perfect, 8. Past Perfect Continuous, 9. Future Indefinite, 10. Future Continuous, 11. Future Perfect, 12. Future Perfect Continuous) PLUS Tense Comparison/Sequence of Tenses & Board Special Rules (Conditional sentences, Since/For, Before/After, Universal truth/Habitual fact, Stative verbs not used in continuous, It is high time, No sooner had...than, As if/As though)!\n   - For EACH of the 12 Tenses in topics:\n     * detailedExplanation: Clear conceptual explanation in bilingual clarity (English rules + concise Bengali explanation of when it happens & Bengali verb ending recognition clues / চেনার উপায় like করি/করছি/করেছি/করছিলাম).\n     * keyFormulaOrStructure: Exact Affirmative, Negative, Interrogative, and Negative-Interrogative structures + Clue/Marker words (always, right now, already, since, for, yesterday, before, by next month etc.).\n     * examples: At least 4 rich bilingual/English examples covering Affirmative, Negative, Question, and a Board-standard tricky sentence transformation or right-form-of-verbs usage!\n     * boardTipsOrExceptions: Exam-hall traps (e.g., 3rd person singular -s/-es, did + V1, before/after clause rule, since/for duration vs point of time).`
      : '';
    subjectSpecificRules = `1. COMPREHENSIVE NCTB ENGLISH 2ND PAPER (GRAMMAR & COMPOSITION) LECTURE SHEET:
   - Write like a master Bangladeshi English Grammarian so a student mastering this sheet needs NO other guidebook or tutor for "${input.chapter}".
   - Break "${input.chapter}" down into EVERY rule, sub-rule, structure, transformation pattern, and exception as distinct items in topics.
   - Use clear English rules paired with concise Bengali clarifications ("চেনার উপায় / ব্যবহারের ক্ষেত্র") where helpful for Bangladeshi Class 6-10 learners, exact sentence structures (keyFormulaOrStructure), 3-5 varied examples per rule (examples), and Board exam exceptions (boardTipsOrExceptions).${tenseDirective}
   - Include commonMistakes (Incorrect vs Correct with reason), formulasOrRules (quick-revision rule checklist), solvedExamples (board-standard Right Form of Verbs / Changing Sentences / Gap-filling / Narration / Completing Sentences with full explained answers), and practiceTasks (board exercises).
   - NO Creative Questions (CQ ক, খ, গ, ঘ) and NO science diagrams.`;
  }

  const prompt = `তুমি বাংলাদেশের জাতীয় শিক্ষাক্রম ও পাঠ্যপুস্তক বোর্ড (NCTB)-এর একজন শীর্ষস্থানীয় অভিজ্ঞ শ্রেণিশিক্ষক ও খ্যাতনামা পাঠ্যবই/লেকচার-গাইড সম্পাদক।
প্রতিষ্ঠান: "${school}"
শ্রেণি: ${input.className} শ্রেণি
বিষয়: ${input.subject}
অধ্যায়/পরিচ্ছেদ: ${input.chapter}
শিটের ধরণ: ${typeDescription}
${topicText}

${humanAuthorStandard}

বিষয় ও সিলেবাসভিত্তিক বিস্তারিত নির্দেশনা:
${subjectSpecificRules}

${getSheetStandardsPrompt(input.subject)}

Output strictly in valid JSON only (no markdown code fences around the JSON, and inside strings avoid raw markdown like # or ** — use <strong>...</strong> for emphasis and $...$ / $$...$$ for math formulas):
{
  "title": "পাঠ্যবই ও বোর্ডমান অনুযায়ী স্পষ্ট শিরোনাম",
  "summary": "অধ্যায় বা টপিকের পূর্ণাঙ্গ পরিচিতি, গুরুত্ব ও মূল প্রতিপাদ্য (বিস্তারিত ৩-৫ বাক্যে, কোনো কৃত্রিম ভূমিকা ছাড়া)",
  "topics": [
    {
      "topicNumber": "৪.১ / ১",
      "topicTitle": "টপিকের সুনির্দিষ্ট শিরোনাম",
      "detailedExplanation": "শিক্ষার্থী যেন শিক্ষকের সাহায্য ছাড়াই বুঝতে পারে এমন অত্যন্ত সহজ ও তথ্যবহুল ভাষায় একাধিক আলাদা প্যারাগ্রাফে (\\n\\n দিয়ে ভাগ করে) পূর্ণাঙ্গ ব্যাখ্যা",
      "realLifeExample": "আমাদের দৈনন্দিন জীবনের একটি বাস্তব ও বিজ্ঞানসম্মত উদাহরণ (কেন ও কীভাবে ঘটে তা সহজ ভাষায় ব্যাখ্যা)",
      "diagramDescription": "এই টপিকের জন্য NCTB পাঠ্যবইয়ের অরিজিনাল চিত্রের স্পষ্ট বর্ণনা (যেমন: বলের ক্রিয়ার তীর-চিত্র / মুক্তবস্তু চিত্র / গ্রাফ / কোষ / বর্তনী / জ্যামিতিক চিত্র)",
      "diagramSvg": "<svg xmlns='http://www.w3.org/2000/svg' viewBox='0 0 360 210' width='360' height='210'>...${isBiologySubject(input.subject || '') ? 'SSC বোর্ড পরীক্ষার আদলে ধবধবে সাদা (#FFFFFF) পটভূমিতে উচ্চ-বৈপরীত্য সমতল 2D সাদা-কালো জীববিজ্ঞান চিত্র, সরু ও নিখুঁত কালো রেখা, নির্দেশক তীরচিহ্ন ও সংক্ষিপ্ত লেবেল (A, B, C অথবা X, Y, Z); কোনো 3D শেডিং, গ্রেডিয়েন্ট বা আলংকারিক ফ্রেম/বর্ডার নয়' : 'পাঠ্যবইয়ের অরিজিনাল মানসম্মত পরিষ্কার সাদা-কালো ও রঙিন ডায়াগ্রাম এবং বাংলা/গাণিতিক লেবেল'}...</svg>",
      "keyFormulaOrStructure": "মূল সূত্র, একক ও মাত্রা (অথবা Grammar Structure, চেনার উপায় ও Clue Words)",
      "examples": [
        { "question": "সমস্যা বা বাক্যের প্রশ্ন ১", "solution": "ধাপে ধাপে পূর্ণাঙ্গ সমাধান ও যুক্তিসহ ব্যাখ্যা" },
        { "question": "সমস্যা বা বোর্ড নমুনা ২", "solution": "ধাপে ধাপে সমাধান" }
      ],
      "boardTipsOrExceptions": "বোর্ড পরীক্ষার বিশেষ নিয়ম, ব্যতিক্রম ও সাধারণ ভুল এড়ানোর কৌশল"
    }
  ],
  "formulasOrRules": ["গুরুত্বপূর্ণ সূত্র / একক-মাত্রা / ব্যাকরণ নিয়ম ১", "সূত্র বা নিয়ম ২"],
  "keyConcepts": [
    { "heading": "বোর্ডমান জ্ঞানমূলক/অনুধাবন প্রশ্ন বা মূল ধারণা ১", "details": "পূর্ণ নম্বর পাওয়ার উপযোগী নিখুঁত উত্তর ও ব্যাখ্যা" }
  ],
  "solvedExamples": [
    { "question": "বোর্ড স্ট্যান্ডার্ড সমন্বিত/গাণিতিক/ব্যাকরণ সমস্যা ১", "solution": "সম্পূর্ণ ধাপে ধাপে সমাধান (দেওয়া আছে → সূত্র → হিসাব → উত্তর অথবা নিয়মসহ ব্যাখ্যা)" }
  ],
  "commonMistakes": [
    { "wrong": "সাধারণ ভুল উদাহরণ", "right": "সঠিক রূপ", "reason": "কেন এটি সঠিক তার সংক্ষিপ্ত ও স্পষ্ট ব্যাখ্যা" }
  ],
  "practiceTasks": ["বোর্ডমান অনুশীলন প্রশ্ন ১", "অনুশীলন প্রশ্ন ২", "বাড়ির কাজ / অনুশীলন প্রশ্ন ৩"],
  "fullFormattedContent": ""
}`;

  const { mediaParts: sheetRefMedia, referenceNote: sheetRefNote } = await resolveReferenceMediaParts(input.referencePdfUrls, input.referenceTitles);
  const sheetPromptParts: any = sheetRefMedia.length > 0
    ? [{ text: prompt + sheetRefNote }, ...sheetRefMedia]
    : (prompt + sheetRefNote);

  const availableKeys = getAvailableApiKeys();
  const candidateModels = Array.from(
    new Set([
      'googleai/gemini-flash-latest',
      'googleai/gemini-3-flash-preview',
      ...CANDIDATE_MODELS,
    ])
  );

  let rawText = '';

  for (const key of availableKeys) {
    for (const model of candidateModels) {
      try {
        const client = createAiClient(key, model);
        const resp = await generateWithTimeout(
          client,
          {
            model,
            prompt,
            config: { 
              responseMimeType: 'application/json',
              maxOutputTokens: 32768,
              temperature: 0.25,
            },
          },
          55000
        );
        rawText = resp.text?.trim() || '';
        if (rawText) break;
      } catch (err) {}
    }
    if (rawText) break;
  }

  if (!rawText) {
    throw new Error('কন্টেন্ট তৈরি করা সম্ভব হয়নি। অনুগ্রহ করে পুনরায় চেষ্টা করুন।');
  }

  const parseRepairedSheetJson = (raw: string): GenerateLectureSheetOutput | null => {
    let clean = raw.replace(/```json|```/gi, '').trim();
    const firstBrace = clean.indexOf('{');
    if (firstBrace !== -1) clean = clean.slice(firstBrace);

    try {
      return JSON.parse(clean) as GenerateLectureSheetOutput;
    } catch {}

    // Attempt to close truncated JSON cleanly
    let candidate = clean.replace(/,\s*$/, '');
    const stack: string[] = [];
    let inString = false;
    let escaped = false;
    for (let i = 0; i < candidate.length; i++) {
      const ch = candidate[i];
      if (escaped) { escaped = false; continue; }
      if (ch === '\\') { escaped = true; continue; }
      if (ch === '"') { inString = !inString; continue; }
      if (!inString) {
        if (ch === '{') stack.push('}');
        else if (ch === '[') stack.push(']');
        else if ((ch === '}' || ch === ']') && stack.length > 0) stack.pop();
      }
    }
    if (inString) candidate += '"';
    while (stack.length > 0) candidate += stack.pop();
    try {
      return JSON.parse(candidate) as GenerateLectureSheetOutput;
    } catch {}

    // Last-resort regex field extraction so raw JSON NEVER leaks into summary
    const titleMatch = clean.match(/"title"\s*:\s*"((?:[^"\\]|\\.)*)"/);
    const summaryMatch = clean.match(/"summary"\s*:\s*"((?:[^"\\]|\\.)*)"/);
    if (titleMatch || summaryMatch) {
      return {
        title: titleMatch ? titleMatch[1].replace(/\\n/g, ' ') : `${input.subject} - ${input.chapter}`,
        summary: summaryMatch ? summaryMatch[1].replace(/\\n/g, '\n') : '',
        topics: [],
        keyConcepts: [],
        practiceTasks: [],
        fullFormattedContent: '',
      };
    }
    return null;
  };

  const parsedRaw = parseRepairedSheetJson(rawText);
  if (!parsedRaw) {
    const looksLikeJson = rawText.trim().startsWith('{') || rawText.includes('"topics"');
    return {
      title: `${input.subject} - ${input.chapter}`,
      summary: looksLikeJson ? `${input.subject} (${input.chapter}) অধ্যায়ের মূল ধারণা ও আলোচনা:` : sanitizeRichLectureText(rawText),
      keyConcepts: [],
      practiceTasks: [],
      fullFormattedContent: looksLikeJson ? '' : cleanMarkdownSymbols(rawText),
    };
  }

  const sanitized = sanitizeGeneratedSheetOutput(parsedRaw);

  const sheetCategory = getSubjectCategory(input.subject || '');
  const isBanglaOrEnglishSheet = ['bangla_1st', 'bangla_2nd', 'english_1st', 'english_2nd'].includes(sheetCategory);

  // For non-language subjects, ensure every topic has 1+ authentic textbook figures; Bangla & English follow their own syllabus & marks rules
  if (!isBanglaOrEnglishSheet && Array.isArray(sanitized.topics) && sanitized.topics.length > 0) {
    await Promise.all(
      sanitized.topics.map(async (t) => {
        const urls: string[] = [];
        if (t.imageUrl) urls.push(t.imageUrl);
        const rawInlineSvg = typeof t.diagramSvg === 'string' ? (t.diagramSvg.match(/<svg[\s\S]*?<\/svg>/i)?.[0] || '') : '';
        const cleanedInlineSvg = rawInlineSvg && isBiologySubject(input.subject || '')
          ? sanitizeBiologySvg(rawInlineSvg)
          : rawInlineSvg;
        if (!t.imageUrl && cleanedInlineSvg && isDetailedDiagramSvg(cleanedInlineSvg)) {
          const uri = svgToDataUri(cleanedInlineSvg);
          t.imageUrl = uri;
          urls.push(uri);
        }
        if (!t.imageUrl) {
          const desc = (t.diagramDescription || t.topicTitle || '').trim();
          if (desc) {
            try {
              const genSvg = await generateAuthenticExamDiagramSvg(desc, input.subject || '', 'lecture');
              if (genSvg) {
                const uri = svgToDataUri(genSvg);
                t.imageUrl = uri;
                urls.push(uri);
              }
            } catch {}
          }
        }
        // Generate any additional topic diagrams specified in extraDiagramDescriptions
        if (Array.isArray(t.extraDiagramDescriptions) && t.extraDiagramDescriptions.length > 0) {
          for (const extraDesc of t.extraDiagramDescriptions.slice(0, 2)) {
            if (!extraDesc) continue;
            try {
              const extraSvg = await generateAuthenticExamDiagramSvg(extraDesc, input.subject || '', 'lecture');
              if (extraSvg) {
                urls.push(svgToDataUri(extraSvg));
              }
            } catch {}
          }
        }
        if (urls.length > 0) {
          t.imageUrls = Array.from(new Set(urls));
        }
      })
    );
  }

  return sanitized;
}

export interface QuestionTypeCounts {
  creative?: number;
  descriptive?: number;
  short?: number;
  mcq?: number;
  knowledge?: number;
  fillInBlanks?: number;
}

export interface ExpandLectureContentInput {
  topicPrompt?: string;
  className?: string;
  subject?: string;
  chapter?: string;
  difficulty?: 'easy' | 'medium' | 'hard' | 'mixed';
  difficultyLevels?: Array<'easy' | 'medium' | 'hard'>;
  shortStyle?: 'both' | 'definition' | 'explanatory';
  referencePdfUrls?: string[];
  referenceTitles?: string[];
  mode?: 'questions' | 'notes';
  questionCounts?: QuestionTypeCounts;
  totalQuestions?: number;
  type?: 'bullet_points' | 'detailed' | 'qa' | 'formula_examples';
  noteOptions?: {
    focusTopic?: string;
    sheetFocuses?: Array<'easy' | 'medium' | 'hard' | 'mixed'>;
    noteTypes?: Array<'bullet_points' | 'detailed' | 'qa' | 'formula_examples'>;
    length?: 'short' | 'standard' | 'detailed';
    tone?: 'simple' | 'academic';
    includeDiagrams?: boolean;
    includeRealLifeExamples?: boolean;
    includeFormulasBox?: boolean;
    includeComparisonTable?: boolean;
    includeSolvedProblems?: boolean;
    includeBoardMistakes?: boolean;
  };
  includeDiagrams?: boolean;
  diagramPromptOnly?: boolean;
  includeAnswers?: boolean;
  cqSubParts?: 'all' | 'g_only' | 'gh_only' | 'g_gh';
  importantOnly?: boolean;
  includeTopicHeaders?: boolean;
  boardReferenceSamples?: string[];
  avoidQuestions?: string[];
  diagramQuestionTypes?: Array<'creative' | 'short' | 'mcq'>;
  diagramQuestionCounts?: {
    creative?: number;
    short?: number;
    mcq?: number;
  };
  selectedBoardItems?: Array<{
    id: string;
    serial?: string;
    label: string;
    promptDirective: string;
    itemType: 'creative' | 'short' | 'mcq';
    count: number;
  }>;
}

export interface AssistantQuestionItem {
  type: 'creative' | 'short' | 'mcq';
  subCategory: 'creative' | 'descriptive' | 'short' | 'mcq' | 'knowledge' | 'fillInBlanks';
  topicTitle?: string;
  content: string;
  answer?: string;
  imageUrl?: string;
  diagramPrompt?: string;
}

type QuestionSubCategory = 'creative' | 'descriptive' | 'short' | 'mcq' | 'knowledge' | 'fillInBlanks';

function stripAnswersFromText(txt: string): string {
  if (!txt) return '';
  return txt
    .replace(/\[\s*(?:সঠিক\s*উত্তর|উত্তরঃ?|উত্তর)[^\]]*\]/gi, '')
    .replace(/\(\s*(?:সঠিক\s*উত্তর|উত্তরঃ?|উত্তর)[^)]*\)/gi, '')
    .replace(/(?:সঠিক\s*উত্তর|উত্তরঃ?|উত্তর)\s*[:=]\s*[^\n]+/gi, '')
    .replace(/^[০-৯\d]+\s*[।.)]\s*/u, '')
    .trim();
}

function shuffleArray<T>(items: T[]): T[] {
  const arr = [...items];
  for (let i = arr.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [arr[i], arr[j]] = [arr[j], arr[i]];
  }
  return arr;
}

const QUESTION_VARIATION_ANGLES = [
  'নতুন বাস্তবজীবনভিত্তিক দৃশ্যকল্প, ভিন্ন চরিত্র ও ভিন্ন সংখ্যা/উপাত্ত ব্যবহার করো।',
  'বোর্ড পরীক্ষার সৃজনশীল তুলনামূলক বিশ্লেষণ ও প্রয়োগধর্মী নতুন কোণ থেকে প্রশ্ন সাজাও।',
  'প্রচলিত মুখস্থ প্রশ্নের বদলে একটু ভিন্ন প্রেক্ষাপট ও ঘুরিয়ে করা গুরুত্বপূর্ণ প্রশ্ন তৈরি করো।',
  'পরীক্ষায় প্রায়ই আসে এমন মূল সূত্র/ধারণাকে নতুন উদাহরণ, সমীকরণ বা ঘটনায় উপস্থাপন করো।',
  'একই অধ্যায়ের দুটি সম্পর্কিত গুরুত্বপূর্ণ ধারণা মিলিয়ে নতুন মানসম্পন্ন প্রশ্ন তৈরি করো।',
  'শিক্ষার্থীদের প্রকৃত ধারণা যাচাই করে এমন নতুন পরীক্ষামূলক, হিসাবমূলক বা বিশ্লেষণাত্মক প্রশ্ন দাও।',
];

function pickVariationInstruction(seedOffset = 0): string {
  const idx = (Math.floor(Math.random() * QUESTION_VARIATION_ANGLES.length) + seedOffset) % QUESTION_VARIATION_ANGLES.length;
  const runCode = `${Date.now().toString(36).slice(-4)}-${Math.random().toString(36).slice(2, 6).toUpperCase()}`;
  return `[নতুন সেট কোড: ${runCode} — বৈচিত্র্য নির্দেশনা]: ${QUESTION_VARIATION_ANGLES[idx]} প্রতিবার সম্পূর্ণ নতুন উদ্দীপক, নতুন সংখ্যা/তথ্য, নতুন প্রশ্নবাক্য ও নতুন অপশন ব্যবহার করবে; আগে কখনো তৈরি করা কোনো প্রশ্ন হুবহু বা সামান্য শব্দ বদলে পুনরাবৃত্তি করবে না।`;
}

function normalizeQuestionForDedup(txt: string): string {
  return String(txt || '')
    .replace(/📌\s*(?:টপিক|Topic)\s*[:：][^\n]*\n?/gi, '')
    .replace(/<[^>]+>/g, ' ')
    .toLowerCase()
    .replace(/^[০-৯\d]+\s*[।.)]\s*/u, '')
    .replace(/[\s\n\r.,।?!;:'"()\[\]{}\-—–•]+/g, '')
    .slice(0, 120);
}

function extractDedupTokens(txt: string): Set<string> {
  const cleaned = String(txt || '')
    .replace(/📌\s*(?:টপিক|Topic)\s*[:：][^\n]*\n?/gi, '')
    .replace(/<[^>]+>/g, ' ')
    .toLowerCase()
    .replace(/[.,।?!;:'"()\[\]{}\-—–•]+/g, ' ');
  const tokens = cleaned
    .split(/\s+/)
    .map(t => t.trim())
    .filter(t => t.length >= 2 || /[\d০-৯]/.test(t));
  return new Set(tokens);
}

function isNearDuplicateQuestion(
  candidate: string,
  seenKeys: Set<string>,
  seenTokenSets: Array<Set<string>>
): boolean {
  const key = normalizeQuestionForDedup(candidate);
  if (!key) return true;
  if (seenKeys.has(key)) return true;

  const prefix = key.slice(0, 56);
  if (prefix.length >= 36) {
    for (const existingKey of seenKeys) {
      if (existingKey.startsWith(prefix) || (existingKey.length >= 36 && key.startsWith(existingKey.slice(0, 56)))) {
        return true;
      }
    }
  }

  const candTokens = extractDedupTokens(candidate);
  if (candTokens.size >= 6) {
    for (const prevTokens of seenTokenSets) {
      if (prevTokens.size < 6) continue;
      let common = 0;
      for (const t of candTokens) {
        if (prevTokens.has(t)) common++;
      }
      const minSize = Math.min(candTokens.size, prevTokens.size);
      const unionSize = candTokens.size + prevTokens.size - common;
      if (common / minSize >= 0.88 || common / unionSize >= 0.75) {
        return true;
      }
    }
  }
  return false;
}

const TOPIC_MAP_CACHE_TTL_MS = 60 * 60 * 1000;
const MAX_TOPIC_MAP_CACHE = 80;
const chapterTopicsCache = new Map<string, { topics: string[]; expiresAt: number }>();

async function extractChapterTopicsMap(input: ExpandLectureContentInput): Promise<string[]> {
  if (!input.chapter || !input.subject) return [];
  const cacheKey = `${input.className || '9-10'}::${input.subject.trim().toLowerCase()}::${input.chapter.trim().toLowerCase()}`;
  const cached = chapterTopicsCache.get(cacheKey);
  if (cached && Date.now() < cached.expiresAt) {
    return shuffleArray(cached.topics);
  }

  const availableKeys = getAvailableApiKeys();
  const isEng = /english|ইংরেজি/i.test(input.subject);
  const prompt = `তুমি বাংলাদেশ NCTB পাঠ্যবই বিশেষজ্ঞ।
শ্রেণি: ${input.className || '৯-১০'} শ্রেণি
বিষয়: ${input.subject}
অধ্যায়: ${input.chapter}

এই অধ্যায়ের পাঠ্যবই অনুযায়ী শুরু থেকে শেষ পর্যন্ত **একটিও গুরুত্বপূর্ণ পয়েন্ট বা সাব-টপিক বাদ না দিয়ে** ৬ থেকে ১৬টি মূল ও পরীক্ষায় গুরুত্বপূর্ণ টপিকের (Topic/Sub-topic) তালিকা তৈরি কর।
${isEng ? 'Write topic titles in English.' : 'টপিকের নাম সংক্ষিপ্ত ও স্পষ্ট বাংলায় লিখবে।'}
Output strictly in valid JSON (no markdown):
{ "topics": ["টপিক ১", "টপিক ২"] }`;

  for (const key of availableKeys) {
    for (const model of ['googleai/gemini-flash-lite-latest', 'googleai/gemini-flash-latest']) {
      try {
        const ai = createAiClient(key, model);
        const res = await generateWithTimeout(
          ai,
          { model, prompt, config: { temperature: 0.3, responseMimeType: 'application/json', maxOutputTokens: 1024 } },
          7000
        );
        const raw = (res.text || '').replace(/```(?:json)?|```/gi, '').trim();
        const s = raw.indexOf('{');
        const e = raw.lastIndexOf('}');
        if (s !== -1 && e > s) {
          const parsed = JSON.parse(raw.slice(s, e + 1));
          if (Array.isArray(parsed?.topics)) {
            const topics = parsed.topics.map((t: any) => String(t || '').trim()).filter(Boolean);
            if (topics.length > 0) {
              if (chapterTopicsCache.size >= MAX_TOPIC_MAP_CACHE) {
                const oldestKey = chapterTopicsCache.keys().next().value;
                if (oldestKey) chapterTopicsCache.delete(oldestKey);
              }
              chapterTopicsCache.set(cacheKey, { topics, expiresAt: Date.now() + TOPIC_MAP_CACHE_TTL_MS });
            }
            return shuffleArray(topics);
          }
        }
      } catch {
        // try next
      }
    }
  }
  return [];
}

function getCachedChapterTopicsOnly(input: ExpandLectureContentInput): string[] {
  if (!input.chapter || !input.subject) return [];
  const cacheKey = `${input.className || '9-10'}::${input.subject.trim().toLowerCase()}::${input.chapter.trim().toLowerCase()}`;
  const cached = chapterTopicsCache.get(cacheKey);
  if (cached && Date.now() < cached.expiresAt) {
    return shuffleArray(cached.topics);
  }
  return [];
}

function buildCategoryPrompt(
  subCat: QuestionSubCategory,
  batchCount: number,
  batchIndex: number,
  input: ExpandLectureContentInput,
  diffDesc: string,
  avoidQuestions: string[] = [],
  assignedTopics: string[] = [],
  diagramMode: 'none' | 'all' | 'auto' = 'auto'
): string {
  const subj = input.subject || 'সাধারণ বিষয়';
  const category = getSubjectCategory(subj);
  const isEng = category === 'english_1st' || category === 'english_2nd';
  const isLanguage = isEng || category === 'bangla_1st' || category === 'bangla_2nd';
  const targetMap: Record<QuestionSubCategory, 'creative' | 'short' | 'mcq'> = {
    creative: 'creative',
    descriptive: 'creative',
    short: 'short',
    mcq: 'mcq',
    knowledge: 'short',
    fillInBlanks: 'short',
  };
  const catType = category === 'bangla_2nd' ? (subCat === 'mcq' ? 'mcq' : 'short') : targetMap[subCat];
  const allowsDiagramForThisBatch = isLanguage
    ? false
    : diagramMode === 'none'
    ? false
    : diagramMode === 'all'
    ? true
    : input.includeDiagrams !== false &&
      (!Array.isArray(input.diagramQuestionTypes) ||
        input.diagramQuestionTypes.length === 0 ||
        input.diagramQuestionTypes.includes(catType));
  const diagramCount = !allowsDiagramForThisBatch
    ? 0
    : diagramMode === 'all'
    ? batchCount
    : 0;

  const cqSubMode = input.cqSubParts || 'all';
  const creativeGuideText = (() => {
    if (category === 'bangla_2nd') {
      return `বাংলা ২য় পত্রের নির্মিতি ও রচনামূলক প্রশ্ন তৈরি করবে (যেমন: সারাংশ/সারমর্ম, ভাব-সম্প্রসারণ, অনুচ্ছেদ রচনা, ব্যক্তিগত পত্র / আবেদনপত্র, সংবাদ প্রতিবেদন বা প্রবন্ধ রচনার প্রশ্ন ও পূর্ণমান)। কোনো অবস্থাতেই সৃজনশীল (উদ্দীপক + ক, খ, গ, ঘ) তৈরি করবে না এবং উত্তর লিখবে না!`;
    }
    if (category === 'english_1st') {
      return `Generate ONLY NCTB English 1st Paper Seen/Unseen Reading Passage Test items (a 150-220 word passage from the unit followed by MCQ / Comprehension Questions / Gap Filling — 100% in English, NO Bengali, NO answers, NO ক/খ/গ/ঘ).`;
    }
    if (category === 'english_2nd') {
      return `Generate ONLY NCTB English 2nd Paper Composition items (CV with cover letter, Formal Application, Email, Paragraph, or Composition prompt with marks — 100% in English, NO Bengali, NO answers, NO ক/খ/গ/ঘ).`;
    }

    if (cqSubMode === 'g_only') {
      return `শুধুমাত্র সৃজনশীল প্রশ্নের উদ্দীপক এবং **শুধুমাত্র "গ." উপ-প্রশ্ন (প্রয়োগমূলক)** তৈরি করবে! ভুলেও "ক.", "খ." বা "ঘ." লিখবে না। প্রতিটি প্রশ্নের "content"-এ প্রথমে অর্থবহ উদ্দীপক এবং তার নিচে একটিমাত্র উপ-প্রশ্ন লাইন "গ. ..." থাকবে।\nউদাহরণ content:\n"উদ্দীপকের দৃশ্যকল্প বা গাণিতিক তথ্য...\\nগ. উদ্দীপকের আলোকে নির্ণয়/প্রয়োগ করো...?"`;
    }
    if (cqSubMode === 'gh_only') {
      return `শুধুমাত্র সৃজনশীল প্রশ্নের উদ্দীপক এবং **শুধুমাত্র "ঘ." উপ-প্রশ্ন (উচ্চতর দক্ষতামূলক)** তৈরি করবে! ভুলেও "ক.", "খ." বা "গ." লিখবে না। প্রতিটি প্রশ্নের "content"-এ প্রথমে অর্থবহ উদ্দীপক এবং তার নিচে একটিমাত্র উপ-প্রশ্ন লাইন "ঘ. ..." থাকবে।\nউদাহরণ content:\n"উদ্দীপকের দৃশ্যকল্প বা গাণিতিক তথ্য...\\nঘ. উদ্দীপকের ঘটনা/মতামতটি বিশ্লেষণ ও মূল্যায়ন করো।"`;
    }
    if (cqSubMode === 'g_gh') {
      return `শুধুমাত্র সৃজনশীল প্রশ্নের উদ্দীপক এবং **শুধুমাত্র "গ." ও "ঘ." উপ-প্রশ্ন দুটি** তৈরি করবে! ভুলেও "ক." বা "খ." লিখবে না। প্রতিটি প্রশ্নের "content"-এ প্রথমে অর্থবহ উদ্দীপক এবং নিচে আলাদা দুটি লাইনে কেবল "গ. ..." এবং "ঘ. ..." থাকবে।\nউদাহরণ content:\n"উদ্দীপকের দৃশ্যকল্প বা গাণিতিক তথ্য...\\nগ. প্রয়োগমূলক প্রশ্ন?\\nঘ. উচ্চতর দক্ষতামূলক প্রশ্ন?"`;
    }

    if (category === 'math') {
      return `শুধুমাত্র গণিত সৃজনশীল প্রশ্ন (CQ) তৈরি করবে। প্রতিটি প্রশ্নে বাস্তবসম্মত উদ্দীপক ও ঠিক ৩টি উপ-প্রশ্ন ক., খ., গ. থাকবে (ক [২], খ [৪], গ [৪], কোনো ঘ থাকবে না)। উদাহরণ content:\n"উদ্দীপকের তথ্য বা সমীকরণ...\\nক. ... [২]\\nখ. ... [৪]\\nগ. ... [৪]"`;
    }
    if (category === 'bangla_1st') {
      return `শুধুমাত্র বাংলা ১ম পত্রের (সাহিত্য) সৃজনশীল প্রশ্ন (CQ) তৈরি করবে! নির্বাচিত গদ্য/পদ্য/উপন্যাস/নাটকের মূলভাব ও চরিত্র অনুযায়ী সাহিত্যিক দৃশ্যকল্পমূলক উদ্দীপক এবং নিচে ঠিক ৪টি উপ-প্রশ্ন ক. [১] (পাঠ্য তথ্য/শব্দার্থ), খ. [২] (চরণ/উক্তি ব্যাখ্যা), গ. [৩] (সাদৃশ্য/বৈসাদৃশ্য প্রয়োগ), ঘ. [৪] (তুলনামূলক বিশ্লেষণ) থাকবে। কঠোর নিষেধাজ্ঞা: কোনো অবস্থাতেই সংক্ষিপ্ত প্রশ্ন বা বহুনির্বাচনি (MCQ) তৈরি করবে না!`;
    }
    return `শুধুমাত্র সৃজনশীল প্রশ্ন (CQ) তৈরি করবে। প্রতিটি প্রশ্নের "content"-এ সরাসরি উদ্দীপক ("সৃজনশীল প্রশ্ন ১" বা "উদ্দীপক:" শিরোনাম ছাড়া) এবং নিচে আলাদা ৪টি লাইনে ক., খ., গ., ঘ. উপ-প্রশ্ন থাকবে। উদাহরণ content:\n"উদ্দীপকের দৃশ্যকল্প বা তথ্য...\\nক. জ্ঞানমূলক প্রশ্ন? [১]\\nখ. অনুধাবনমূলক প্রশ্ন? [২]\\nগ. প্রয়োগমূলক প্রশ্ন? [৩]\\nঘ. উচ্চতর দক্ষতামূলক প্রশ্ন? [৪]"`;
  })();

  const formatGuideMap: Record<QuestionSubCategory, string> = {
    creative: creativeGuideText,
    descriptive: `【সর্বোচ্চ কঠোর নিয়ম — বাংলা ১ম পত্র বর্ণনামূলক প্রশ্ন (ক - ২, খ - ৮ = ১০)】:
- শুধুমাত্র বাংলা ১ম পত্রের নির্বাচিত গদ্য/পদ্য/উপন্যাস/নাটক থেকে **ঠিক ${batchCount}টি বর্ণনামূলক প্রশ্ন** তৈরি করবে।
- প্রতিটি প্রশ্নে প্রাসঙ্গিক মূল প্রসঙ্গ/উদ্দীপক (প্রয়োজনে) এবং নিচে **ঠিক ২টি উপ-প্রশ্ন** আলাদা লাইনে থাকবে:
  * **ক.** [২ নম্বর] — পাঠ্যভিত্তিক সংক্ষিপ্ত জ্ঞান বা অনুধাবনমূলক প্রশ্ন।
  * **খ.** [৮ নম্বর] — গভীর বিশ্লেষণধর্মী, তুলনামূলক ও বিস্তারিত বর্ণনামূলক রচনামূলক প্রশ্ন।
- উদাহরণ content:
  "মূল প্রসঙ্গ বা সাহিত্যিক দৃশ্যকল্প...\\nক. পাঠ্যভিত্তিক সংক্ষিপ্ত প্রশ্ন? [২]\\nখ. বিস্তারিত বিশ্লেষণধর্মী বর্ণনামূলক প্রশ্নটি আলোচনা করো। [৮]"
- **কঠোর নিষেধাজ্ঞা:** কোনো অবস্থাতেই "গ." বা "ঘ." লিখবে না, ৪-অংশের সৃজনশীল (CQ), সাধারণ সংক্ষিপ্ত বা বহুনির্বাচনি (MCQ) প্রশ্ন তৈরি করবে না!`,
    short:
      category === 'english_1st'
        ? `Generate ONLY English 1st Paper Guided Writing / Information Transfer / Matching / Rearranging items (100% in English, no answers, no CQ, no MCQ).`
        : category === 'english_2nd'
          ? `Generate ONLY NCTB English 2nd Paper Board-Standard Grammar Items (e.g., Gap filling with/without clues, Right form of verbs, Narration, Transformation of sentences, Completing sentences, Tag questions, Suffix/Prefix, Connectors, Punctuation — 100% in English, NO answers).`
          : category === 'bangla_2nd'
            ? `বাংলা ২য় পত্রের নির্বাচিত পরিচ্ছেদ অনুযায়ী ব্যাকরণিক সংক্ষিপ্ত প্রশ্ন ও অনুশীলনী তৈরি করবে (যেমন: সন্ধি বিচ্ছেদ, ব্যাসবাক্যসহ সমাস নির্ণয়, উপসর্গ/প্রত্যয় নির্ণয়, কারক-বিভক্তি, বাচ্য/উক্তি/বাক্য রূপান্তর, বানান শুদ্ধিকরণ, এককথায় প্রকাশ বা বাগধারা দিয়ে বাক্য রচনা)। কোনো উত্তর নয়।`
            : input.shortStyle === 'definition'
              ? `【সর্বোচ্চ কঠোর নিয়ম — শুধু সংজ্ঞামূলক】: ঠিক ${batchCount}টি প্রশ্নই শুধুমাত্র সংজ্ঞামূলক হতে হবে। প্রতিটি প্রশ্ন অবশ্যই "... কাকে বলে?", "... কী?", "... বলতে কী বোঝায়?" বা "... এর সংজ্ঞা লেখ" আকারে হবে। একটিও "কেন?", "কীভাবে?", "ব্যাখ্যা কর" বা "পার্থক্য লেখ" ধরনের প্রশ্ন দেওয়া সম্পূর্ণ নিষিদ্ধ। কোনো সৃজনশীল বা MCQ দিবে না।`
              : input.shortStyle === 'explanatory'
                ? `【সর্বোচ্চ কঠোর নিয়ম — শুধু ব্যাখ্যামূলক】: ঠিক ${batchCount}টি প্রশ্নই শুধুমাত্র অনুধাবন ও ব্যাখ্যামূলক হতে হবে। প্রতিটি প্রশ্ন অবশ্যই "... কেন হয়?", "... কীভাবে ঘটে/কাজ করে?", "... ব্যাখ্যা কর", "... বিশ্লেষণ কর" বা "...-এর মধ্যে পার্থক্য লেখ" আকারে হবে। একটিও "... কাকে বলে?" বা "... কী?" ধরনের সংজ্ঞা প্রশ্ন দেওয়া সম্পূর্ণ নিষিদ্ধ। কোনো সৃজনশীল বা MCQ দিবে না।`
                : `【সর্বোচ্চ কঠোর নিয়ম — উভয় মিশ্র (৫০% সংজ্ঞা + ৫০% ব্যাখ্যা)】: মোট ${batchCount}টি প্রশ্নের মধ্যে ঠিক ${Math.ceil(batchCount / 2)}টি সংজ্ঞামূলক ("... কাকে বলে? / কী?") এবং ঠিক ${Math.floor(batchCount / 2)}টি ব্যাখ্যামূলক ("... কেন / কীভাবে / ব্যাখ্যা কর / পার্থক্য") প্রশ্ন তৈরি করবে (কোনোভাবেই সব এক ধরনের করবে না)। কোনো সৃজনশীল বা MCQ দিবে না।`,
    mcq:
      category === 'english_1st' || category === 'english_2nd'
        ? `Generate ONLY English Multiple Choice Questions (MCQ) with 4 options (a), (b), (c), (d) on one horizontal line. 100% in English, no answers.`
        : category === 'bangla_2nd'
          ? `বাংলা ২য় পত্রের নির্বাচিত ব্যাকরণ পরিচ্ছেদ অনুযায়ী বোর্ড মানের বহুনির্বাচনি (MCQ) প্রশ্ন তৈরি করবে। প্রতিটি প্রশ্নে ৪টি অপশন (ক) ... (খ) ... (গ) ... (ঘ) ... পাশাপাশি এক লাইনে রাখবে। কোনো উত্তর লিখবে না।`
          : `শুধুমাত্র বহুনির্বাচনি প্রশ্ন (MCQ) তৈরি করবে। প্রতিটি প্রশ্নের "content"-এ প্রশ্ন (প্রয়োজনে বহুপদী i, ii, iii) এবং পরের লাইনে ৪টি অপশন (ক) ... (খ) ... (গ) ... (ঘ) ... পাশাপাশি রাখবে। কোনো উত্তর লিখবে না।`,
    knowledge:
      category === 'english_1st'
        ? `Generate ONLY English 1st Paper Short Comprehension Q&A / Summary items based on the unit (100% English, no answers).`
        : category === 'english_2nd'
          ? `Generate ONLY English 2nd Paper Completing Sentences / Suffix-Prefix / Connectors / Punctuation items (100% English, no answers).`
          : category === 'bangla_2nd'
            ? `বাংলা ২য় পত্রের ব্যাকরণিক সংজ্ঞা, নিয়ম ও উদাহরণভিত্তিক ১-২ বাক্যের প্রশ্ন তৈরি করবে (কোনো উত্তর নয়)।`
            : `শুধুমাত্র জ্ঞান ও অনুধাবনমূলক ১-২ বাক্যের প্রশ্ন তৈরি করবে (কোনো উত্তর নয়)।`,
    fillInBlanks:
      isEng
        ? `Generate ONLY English Fill-in-the-Blanks / Cloze Test items (with blanks (a)...(e)/(j), 100% English, no answers).`
        : `শুধুমাত্র শূন্যস্থান পূরণ (______) প্রশ্ন তৈরি করবে (কোনো উত্তর নয়)।`,
  };

  const singleTypeMap: Record<QuestionSubCategory, 'creative' | 'short' | 'mcq'> = {
    creative: 'creative',
    descriptive: 'creative',
    short: 'short',
    mcq: 'mcq',
    knowledge: 'short',
    fillInBlanks: 'short',
  };

  const standards = getQuestionStandardsPrompt({
    subject: subj,
    count: batchCount,
    difficulty: input.difficulty || 'mixed',
    includeDiagramSvgSchema: allowsDiagramForThisBatch,
    includeDiagrams: allowsDiagramForThisBatch,
    allQuestionsWithDiagrams: allowsDiagramForThisBatch && diagramMode === 'all',
    diagramQuestionTypes: diagramMode === 'all' ? undefined : input.diagramQuestionTypes,
    isEnglish: isEng,
    singleTypeOnly: singleTypeMap[subCat],
    focusInstruction: input.topicPrompt || '',
    includeAnswers: Boolean(input.includeAnswers),
    shortStyle: subCat === 'short' ? (input.shortStyle || 'both') : undefined,
  });

  const includeAns = Boolean(input.includeAnswers);
  const answerDirectiveText = includeAns
    ? `- **উত্তরসহ তৈরি করুন (বোর্ড-মান হ্যান্ডনোট ও পূর্ণ-নম্বর নীতি — বাধ্যতামূলক)**:
  • যে প্রশ্নটি তৈরি করবে **ঠিক তারই উত্তর** আলাদা \`"answer"\` ফিল্ডে দিবে ("content"-এর ভেতরে উত্তর মেশাবে না)।
  • উত্তরের ভাষা হবে **সহজ, সরল ও প্রাঞ্জল হ্যান্ডনোটের মতো**, তবে **গ ও ঘ নং উত্তর কখনোই শর্টকাট বা ২-৩ লাইনের ছোট করা যাবে না** — যেন পরীক্ষক নির্দ্বিধায় পূর্ণ নম্বর দেন।
  • 【বাধ্যতামূলক ধাপে ধাপে লাইন বিন্যাস — কখনোই এক প্যারায় গাদাগাদি করবে না】:
    - প্রতিটি উপ-প্রশ্ন (ক., খ., গ., ঘ.) অবশ্যই আলাদা নতুন লাইন (\n) দিয়ে শুরু করবে।
    - গণিত বা গাণিতিক সমাধানের **প্রতিটি ধাপ, সমীকরণ, এবং শর্ত যাচাই (যেমন: "দেওয়া আছে, ...", "এখানে, ...", "যখন x = 1, ...", "যখন x = 2, ...", "অতএব, ...") অবশ্যই আলাদা আলাদা নতুন লাইনে (\n) লিখবে** — কখনোই সেমিকোলন (;) বা দাঁড়ি (।) দিয়ে একাধিক সমীকরণ বা শর্ত এক লাইনে পাশাপাশি বসাবে না!
    - বর্ণনামূলক প্রশ্ন (বাংলা ১ম পত্র, ক=২ ও খ=৮):
      * **ক (২ নম্বর):** ৩–৪টি সহজ ও সুনির্দিষ্ট বাক্যে মূল উত্তর ও ব্যাখ্যা।
      * **খ (৮ নম্বর — পূর্ণাঙ্গ রচনামূলক হ্যান্ডনোট):** কখনোই শর্টকাট করবে না — স্পষ্ট ভূমিকা + কমপক্ষে ৪–৬টি সুগঠিত অনুচ্ছেদে (পাঠ্যবইয়ের তথ্য, চরিত্র/মূলভাব, উদ্ধৃতি ও যুক্তিসহ) বিস্তারিত বিশ্লেষণ + উপসংহার লিখবে যেন ৮-এ ৮ পূর্ণ নম্বর পাওয়া যায়।
    - সৃজনশীল (CQ):
      * **ক (১ নম্বর):** ১–২টি সহজ ও সরাসরি বাক্য।
      * **খ (২ নম্বর):** ২ প্যারা বা ৩–৪টি সহজ বাক্যে মূল কথা ও ব্যাখ্যা।
      * **গ (৩ নম্বর — পূর্ণাঙ্গ হ্যান্ডনোট):** কমপক্ষে **৩টি পরিচ্ছন্ন প্যারায় (মোট ৮–১২ সহজ বাক্য)**: (১) মূল উত্তর/সূত্র/সংজ্ঞা, (২) উদ্দীপকের তথ্যের সাথে পাঠ্যবইয়ের বিস্তারিত প্রয়োগ ও যুক্তি, (৩) স্পষ্ট সিদ্ধান্ত। গাণিতিক অঙ্ক হলে শর্টকাট নয় — "দেওয়া আছে (একক রূপান্তরসহ) → সূত্র → মান বসিয়ে ধাপে ধাপে পূর্ণ হিসাব → এককসহ উত্তর" বিস্তারিত দেখাবে।
      * **ঘ (৪ নম্বর — বিস্তারিত হ্যান্ডনোট):** কমপক্ষে **৪টি পরিচ্ছন্ন প্যারায় (মোট ১২–১৬ সহজ বাক্য)**: (১) মূল সিদ্ধান্ত/উত্তর, (২) উদ্দীপকের তথ্যের বিস্তারিত বিশ্লেষণ, (৩) পাঠ্যবইয়ের মূল ধারণা/তত্ত্বের সাথে তুলনামূলক মূল্যায়ন ও পয়েন্টভিত্তিক যুক্তি, (৪) চূড়ান্ত উপসংহার। গাণিতিক সমস্যা হলে সম্পূর্ণ ধাপে ধাপে হিসাব, তুলনা ও বাংলায় ২–৩ বাক্যের স্পষ্ট যৌক্তিক মতামত দেবে।
    - গণিত সৃজনশীল (ক=২, খ=৪, গ=৪): কোনো ধাপ লাফ না দিয়ে পরিপূর্ণ হ্যান্ডনোট স্টাইলে "দেওয়া আছে → আমরা জানি (সূত্র) → প্রতিটি ক্যালকুলেশন ধাপে ধাপে → নির্ণেয় উত্তর"।
    - সংক্ষিপ্ত / জ্ঞানমূলক (মান ২): ২–৪ সহজ বাক্যে মূল সংজ্ঞা/তথ্য ও ১ লাইন উদাহরণ।
    - বহুনির্বাচনি (MCQ): সঠিক অপশন (যেমন "(গ) ...") ও প্রয়োজনে ১ লাইন সহজ ব্যাখ্যা।
    - ইংরেজি হলে সহজ ও নির্ভুল ইংরেজিতে ঠিক পূর্ণ-নম্বর উপযোগী উত্তর।`
    : `- কোনো অবস্থাতেই প্রশ্নের উত্তর বা উত্তরমালা লিখবে না।`;

  const isImportantMode = input.importantOnly !== false;
  const importantDirectiveText = isImportantMode
    ? `\n[★ অতি গুরুত্বপূর্ণ বোর্ড প্রশ্ন বিশ্লেষণ মোড — সর্বদা সক্রিয়]:
• ঢাকা, রাজশাহী, চট্টগ্রাম, কুমিল্লা, যশোর, বরিশাল, সিলেট, দিনাজপুর, ময়মনসিংহ ও মাদ্রাসা বোর্ডের বিগত বছরের (SSC/JSC/HSC/Dakhil ও স্কুল নির্বাচনি পরীক্ষা) বারবার আসা প্রশ্নগুলো বিশ্লেষণ করে **সর্বদা কেবল সবচেয়ে গুরুত্বপূর্ণ ও কমন-উপযোগী (High-Yield / Top Important) বোর্ড-মানের প্রশ্নই** তৈরি করবে।
• কম গুরুত্বপূর্ণ বা অপ্রচলিত প্রশ্ন বাদ দিয়ে অধ্যায়ের মূল সূত্র, উপপাদ্য, মূলভাব, চিত্রভিত্তিক ও সর্বাধিক পরীক্ষিত টপিককে অগ্রাধিকার দেবে।
• গুরুত্বপূর্ণ টপিক থেকে প্রশ্ন করার সময় **হুবহু আগের প্রশ্ন কপি না করে নতুন উদ্দীপক, নতুন সংখ্যা/উপাত্ত, ভিন্ন প্রেক্ষাপট ও নতুন প্রশ্নবাক্যে** সাজাবে যাতে প্রতিবারই নতুন কিন্তু অতি গুরুত্বপূর্ণ প্রশ্ন পাওয়া যায়।${
        Array.isArray(input.boardReferenceSamples) && input.boardReferenceSamples.length > 0
          ? `\n• প্রশ্নব্যাংকে সংরক্ষিত বাস্তব বোর্ড প্রশ্নসমূহের নমুনা (শুধু গুরুত্ব ও মান বিশ্লেষণের জন্য — এগুলো হুবহু কপি করা কঠোরভাবে নিষিদ্ধ!):\n${shuffleArray(input.boardReferenceSamples)
              .slice(0, 8)
              .map((s, idx) => `  [${idx + 1}] ${s}`)
              .join('\n')}`
          : ''
      }`
    : '';

  const variationDirectiveText = pickVariationInstruction(batchIndex);
  const cleanAvoidItems = Array.from(
    new Set(
      avoidQuestions
        .map(q => String(q || '').replace(/📌\s*(?:টপিক|Topic)\s*[:：][^\n]*\n?/gi, '').replace(/\s+/g, ' ').trim())
        .filter(q => q.length >= 10)
    )
  ).slice(-35);

  const cqSubAnswerNote =
    subCat === 'creative' && cqSubMode === 'g_only'
      ? '\n  • যেহেতু প্রশ্নে **শুধুমাত্র গ নং** চাওয়া হয়েছে, তাই উত্তরে শুধু **গ.** অংশের পূর্ণাঙ্গ বোর্ড-মান হ্যান্ডনোট উত্তর লিখবে (ক, খ বা ঘ-এর উত্তর লিখবে না)।'
      : subCat === 'creative' && cqSubMode === 'gh_only'
        ? '\n  • যেহেতু প্রশ্নে **শুধুমাত্র ঘ নং** চাওয়া হয়েছে, তাই উত্তরে শুধু **ঘ.** অংশের পূর্ণাঙ্গ বোর্ড-মান হ্যান্ডনোট উত্তর লিখবে (ক, খ বা গ-এর উত্তর লিখবে না)।'
        : subCat === 'creative' && cqSubMode === 'g_gh'
          ? '\n  • যেহেতু প্রশ্নে **শুধুমাত্র গ ও ঘ নং** চাওয়া হয়েছে, তাই উত্তরে শুধু **গ.** এবং **ঘ.** অংশের পূর্ণাঙ্গ বোর্ড-মান হ্যান্ডনোট উত্তর লিখবে (ক বা খ-এর উত্তর লিখবে না)।'
          : '';

  return `তুমি বাংলাদেশ জাতীয় শিক্ষাক্রম ও পাঠ্যপুস্তক বোর্ড (NCTB) ও NTRCA-এর সিনিয়র প্রশ্নপ্রণেতা।
শ্রেণি: ${input.className || '৯-১০'} শ্রেণি
বিষয়: ${subj}
${input.chapter ? `অধ্যায়: ${input.chapter} (কঠোর অধ্যায়-লক: শুধুমাত্র নির্বাচিত "${input.chapter}" অধ্যায়/অধ্যায়গুলো থেকেই সকল প্রশ্ন তৈরি করবে — অন্য কোনো অনির্বাচিত অধ্যায় থেকে একটি প্রশ্নও তৈরি করা সম্পূর্ণ নিষিদ্ধ!)` : ''}
${input.topicPrompt?.trim() ? `বিশেষ টপিক / নির্দেশনা (শতভাগ অনুসরণ বাধ্যতামূলক): "${input.topicPrompt.trim()}"` : ''}
${assignedTopics.length > 0 ? `[★ ১০০% সিলেবাস কাভারেজ — বাধ্যতামূলক গুরুত্বপূর্ণ টপিক তালিকা]:
নিচের টপিকগুলোর প্রতিটি থেকে বৈচিত্র্যপূর্ণ ও অতি গুরুত্বপূর্ণ প্রশ্ন তৈরি করবে যাতে অধ্যায়ের কোনো গুরুত্বপূর্ণ পয়েন্ট বাদ না পড়ে:
${assignedTopics.map((t, idx) => `  ${idx + 1}. ${t}`).join('\n')}` : `ব্যাচ নং: ${batchIndex + 1} — অধ্যায়ের ${batchIndex % 3 === 0 ? 'প্রথমার্ধ ও মূল গুরুত্বপূর্ণ ধারণা' : batchIndex % 3 === 1 ? 'দ্বিতীয়ার্ধ, গুরুত্বপূর্ণ সূত্র ও প্রয়োগ' : 'বিশেষ উদাহরণ, ব্যতিক্রম ও গভীর বিশ্লেষণ'} অংশ থেকে সম্পূর্ণ নতুন ও বৈচিত্র্যপূর্ণ প্রশ্ন তৈরি করবে।`}
${variationDirectiveText}
${cleanAvoidItems.length > 0 ? `কঠোর নিষেধাজ্ঞা (পুনরাবৃত্তি সম্পূর্ণ নিষিদ্ধ): নিচের ইতিমধ্যে থাকা/তৈরিকৃত প্রশ্নগুলোর কোনোটিই, বা সামান্য শব্দ/সংখ্যা পাল্টে একই ধরনের কোনো প্রশ্ন ভুলেও আর লিখবে না:\n${cleanAvoidItems.map((q, idx) => `${idx + 1}. ${q.slice(0, 110)}`).join('\n')}` : ''}

${diffDesc}${importantDirectiveText}

কঠোরতম নির্দেশনা (১০০% অক্ষরে অক্ষরে পালন বাধ্যতামূলক — কোনো নির্দেশনা ভঙ্গ করা সম্পূর্ণ নিষিদ্ধ):
- প্রতিটি প্রশ্নের JSON অবজেক্টে অবশ্যই "topicTitle" ফিল্ড দিবে যেখানে এই প্রশ্নটি অধ্যায়ের কোন নির্দিষ্ট টপিক থেকে নেওয়া হয়েছে তার সংক্ষিপ্ত নাম থাকবে।
- নিচের নির্দিষ্ট ধরনের প্রশ্ন **ঠিক ${batchCount}টি** তৈরি করবে (১টিও কম নয়, ১টিও বেশি নয়):
  ${formatGuideMap[subCat]}
${diagramCount > 0 ? `- এই ব্যাচের **সবকয়টি (${diagramCount}টি) প্রশ্নই চিত্রভিত্তিক** হতে হবে।\n  • "diagramDescription" ফিল্ডে বোর্ড পরীক্ষার বৈচিত্র্য অনুযায়ী কিছু প্রশ্নে **একক চিত্র** (যেমন: "চিত্র: কোষীয় অঙ্গাণু" এবং ৪টি তীরচিহ্ন A = ..., B = ..., C = ..., D = ...) এবং উল্লেখযোগ্য সংখ্যক প্রশ্নে (বিশেষত তুলনামূলক/সৃজনশীল প্রশ্নে) **একসাথে পাশাপাশি ২ বা ৩টি চিত্র** (যেমন: "পাশাপাশি দুটি চিত্র — চিত্র-A: ... এবং চিত্র-B: ..., যেখানে X = ..., Y = ...") স্পষ্টভাবে লিখবে — একটিও খালি রাখবে না।\n  • **উদ্দীপক ও প্রশ্নে লেবেল ব্যবহারের অলঙ্ঘনীয় নিয়ম**: সৃজনশীল প্রশ্নের উদ্দীপকে কখনোই অঙ্গাণু বা অংশগুলোর নাম/উত্তর বলে দেবে না (শুধু লিখবে: "নিচের চিত্রটি লক্ষ্য করো এবং প্রশ্নগুলোর উত্তর দাও:")। যেসব প্রশ্নে A, B, C, D বা X, Y-এর প্রয়োজন নেই (যেমন: কোষ চক্র, টিস্যু কালচার বা প্রক্রিয়ার চিত্র), সেখানে জোর করে A, B, C, D দেবে না — শুধু শিরোনাম লিখবে; আর যেখানে A, B, C, D বা চিত্র-A, চিত্র-B দেবে, **অবশ্যই সেগুলোর সবগুলো দিয়েই গ ও ঘ প্রশ্ন তৈরি করবে** (যেমন: গ-তে A ও B চিহ্নিত অংশের গঠন/কাজ এবং ঘ-তে C ও D চিহ্নিত অংশের ভূমিকা/তুলনা বা A, B, C, D সবগুলোর সমন্বিত বিশ্লেষণ)। চিত্রে থাকা কোনো লেবেলই যেন গ ও ঘ-তে বাদ না পড়ে!\n` : '- কোন প্রশ্নেই চিত্র বা diagramDescription দিবে না ("diagramDescription": "" রাখবে)।\n'}- প্রতিটি প্রশ্নের "content"-এর শুরুতে কোনো ক্রমিক নম্বর ("১।", "২।") লিখবে না।
${answerDirectiveText}${cqSubAnswerNote}

${standards}

Output strictly in valid JSON format (no markdown backticks):
{
  "questions": [
    {
      "topicTitle": "প্রশ্নটির নির্দিষ্ট টপিকের নাম (সংক্ষেপে)",
      "content": "প্রশ্নের সম্পূর্ণ পাঠ্য এখানে...",
      "diagramDescription": "${diagramCount > 0 ? 'আসল চিত্রের বিস্তারিত বিবরণ ও A, B, C, D অংশ নির্দেশনা (বাধ্যতামূলক)' : ''}"${includeAns ? ',\n      "answer": "ক (১-২ বাক্য), খ (৩-৪ বাক্য) এবং গ ও ঘ নং পূর্ণাঙ্গ বোর্ড-মান হ্যান্ডনোট আকারে ধাপে ধাপে সহজ ভাষায় উত্তর (শর্টকাট নয়, যাতে ৩-এ ৩ ও ৪-এ ৪ পূর্ণ নম্বর পাওয়া যায়)..."' : ''}
    }
  ]
}`;
}

async function generateCategoryBatch(
  subCat: QuestionSubCategory,
  batchCount: number,
  batchIndex: number,
  input: ExpandLectureContentInput,
  diffDesc: string,
  avoidQuestions: string[] = [],
  assignedTopics: string[] = [],
  preResolvedRef?: { mediaParts: Array<{ media: { url: string; contentType?: string } }>; referenceNote: string },
  diagramMode: 'none' | 'all' | 'auto' = 'auto',
  sharedUsedDiagramIds?: Set<string>,
  sharedUsedDataUris?: Set<string>
): Promise<AssistantQuestionItem[]> {
  const catCheck = getSubjectCategory(input.subject || '');
  if (
    !input.diagramPromptOnly &&
    diagramMode === 'all' &&
    isBiologySubject(input.subject || '') &&
    (subCat === 'creative' || subCat === 'mcq' || subCat === 'short')
  ) {
    try {
      const bioItems = await generateBiologyDiagramBatchWithVision({
        className: input.className || '৯ম-১০ম',
        subject: input.subject || 'জীববিজ্ঞান',
        chapter: input.chapter || '',
        subCat,
        count: batchCount,
        difficulty: input.difficulty || 'mixed',
        focusInstruction: input.topicPrompt || '',
        includeAnswers: Boolean(input.includeAnswers),
        cqSubParts: input.cqSubParts || 'all',
        assignedTopics,
        avoidQuestions,
        sharedUsedDiagramIds,
        sharedUsedDataUris,
      });
      if (bioItems.length > 0) {
        return bioItems.map((item) => ({
          type: subCat === 'creative' ? 'creative' : subCat === 'mcq' ? 'mcq' : 'short',
          subCategory: subCat,
          ...(item.topicTitle ? { topicTitle: item.topicTitle } : {}),
          content: item.content,
          ...(item.answer ? { answer: item.answer } : {}),
          ...(item.imageUrl ? { imageUrl: item.imageUrl } : {}),
        }));
      }
    } catch (err) {
      console.warn('[BiologyDiagramModel] Fallback to standard batch:', err);
    }
  }
  void catCheck;
  const prompt = buildCategoryPrompt(
    subCat,
    batchCount,
    batchIndex,
    input,
    diffDesc,
    avoidQuestions,
    assignedTopics,
    diagramMode
  );
  const { mediaParts: batchRefMedia, referenceNote: batchRefNote } =
    preResolvedRef ?? (await resolveReferenceMediaParts(input.referencePdfUrls, input.referenceTitles));
  const batchPromptParts: any = batchRefMedia.length > 0
    ? [{ text: prompt + batchRefNote }, ...batchRefMedia]
    : (prompt + batchRefNote);
  const availableKeys = getAvailableApiKeys();
  const candidateModels = [...CANDIDATE_MODELS];

  const catForMap = getSubjectCategory(input.subject || '');
  const mappedType: 'creative' | 'short' | 'mcq' =
    catForMap === 'bangla_2nd'
      ? (subCat === 'mcq' ? 'mcq' : 'short')
      : subCat === 'creative'
        ? 'creative'
        : subCat === 'mcq'
          ? 'mcq'
          : 'short';

  const outputTokenCap = !input.includeAnswers
    ? (batchCount <= 5 ? 4096 : 8192)
    : (batchCount <= 5 ? 8192 : 12288);
  const requestTimeoutMs = input.includeAnswers ? 20000 : 15000;
  let rawText = '';
  for (const key of availableKeys) {
    for (const model of candidateModels) {
      try {
        const client = createAiClient(key, model);
        const resp = await generateWithTimeout(
          client,
          {
            model,
            prompt: batchPromptParts,
            config: {
              responseMimeType: 'application/json',
              maxOutputTokens: outputTokenCap,
              temperature: batchIndex > 0 ? 0.88 : 0.78,
              topP: 0.95,
            },
          },
          requestTimeoutMs
        );
        rawText = resp.text?.trim() || '';
        if (rawText) break;
      } catch {
        // try next model/key
      }
    }
    if (rawText) break;
  }

  if (!rawText) return [];

  let parsedItems: any[] = [];
  try {
    const clean = rawText.replace(/```(?:json)?|```/gi, '').trim();
    const objStart = clean.indexOf('{');
    const objEnd = clean.lastIndexOf('}');
    const jsonSlice = objStart !== -1 && objEnd > objStart ? clean.slice(objStart, objEnd + 1) : clean;
    const parsed = JSON.parse(jsonSlice);
    if (Array.isArray(parsed?.questions)) parsedItems = parsed.questions;
  } catch {
    return [];
  }

  const isLangSubj =
    catForMap === 'bangla_1st' ||
    catForMap === 'bangla_2nd' ||
    catForMap === 'english_1st' ||
    catForMap === 'english_2nd';
  const shouldIncludeDiagrams = isLangSubj
    ? false
    : diagramMode === 'none'
    ? false
    : diagramMode === 'all'
    ? true
    : input.includeDiagrams !== false &&
      (!Array.isArray(input.diagramQuestionTypes) ||
        input.diagramQuestionTypes.length === 0 ||
        input.diagramQuestionTypes.includes(mappedType));

  const sliced = parsedItems.filter(q => q && q.content).slice(0, batchCount);
  const results: Array<AssistantQuestionItem & { _diagDesc?: string }> = sliced.map((q: any) => {
    const rawContent = String(q.content || '');
    const extracted = extractInlineSvgFromText(rawContent);
    const isPromptOnly = Boolean(input.diagramPromptOnly);
    const rawInlineSvg = shouldIncludeDiagrams && !isPromptOnly
      ? (typeof q.diagramSvg === 'string' ? q.diagramSvg : (rawContent.match(/<svg[\s\S]*?<\/svg>/i)?.[0] || ''))
      : '';
    const cleanedInlineSvg = shouldIncludeDiagrams && !isPromptOnly && rawInlineSvg && isBiologySubject(input.subject || '')
      ? sanitizeBiologySvg(rawInlineSvg)
      : rawInlineSvg;
    const validInlineUri = shouldIncludeDiagrams && !isPromptOnly && isDetailedDiagramSvg(cleanedInlineSvg) ? svgToDataUri(cleanedInlineSvg) : '';

    const rawAns = input.includeAnswers && typeof q.answer === 'string'
      ? cleanMarkdownSymbols(repairCorruptedLatex(q.answer.trim())).replace(/^\s*(?:উত্তর|সমাধান|Answer)\s*[:：\-]?\s*/i, '').trim()
      : undefined;

    const rawDiagDesc = shouldIncludeDiagrams && typeof q.diagramDescription === 'string' ? q.diagramDescription.trim() : '';
    const fallbackDiagDesc = shouldIncludeDiagrams && diagramMode === 'all' && rawDiagDesc.length < 4
      ? String(q.topicTitle || extracted.text || '').replace(/\s+/g, ' ').trim().slice(0, 180)
      : '';
    const finalDiagDesc = rawDiagDesc.length >= 4 ? rawDiagDesc : fallbackDiagDesc;
    const externalPrompt = isPromptOnly && shouldIncludeDiagrams && finalDiagDesc
      ? buildExternalDiagramImagePrompt(finalDiagDesc, input.subject || '', extracted.text)
      : undefined;

    return {
      type: mappedType,
      subCategory: subCat,
      ...(typeof q.topicTitle === 'string' && q.topicTitle.trim() ? { topicTitle: cleanMarkdownSymbols(q.topicTitle.trim()) } : {}),
      content: cleanMarkdownSymbols(stripAnswersFromText(extracted.text)),
      ...(rawAns ? { answer: rawAns } : {}),
      imageUrl: validInlineUri || undefined,
      ...(externalPrompt ? { diagramPrompt: externalPrompt } : {}),
      _diagDesc: finalDiagDesc,
    };
  });

  // Generate ALL needed textbook SVGs in parallel (only when diagrams are enabled and NOT prompt-only mode)
  const needSvgIndices = (!shouldIncludeDiagrams || input.diagramPromptOnly)
    ? []
    : results
        .map((item, idx) => ({ item, idx }))
        .filter(({ item }) => !item.imageUrl && item._diagDesc && item._diagDesc.length >= 4);

  if (needSvgIndices.length > 0) {
    if (isBiologySubject(input.subject || '')) {
      const usedIds = sharedUsedDiagramIds || new Set<string>();
      const usedUris = sharedUsedDataUris || new Set<string>();
      for (const { item, idx } of needSvgIndices) {
        const asset = await generateBiologyBoardDiagramImage(item._diagDesc!, 'exam', usedIds);
        if (asset?.dataUri && !usedUris.has(asset.dataUri)) {
          usedUris.add(asset.dataUri);
          results[idx].imageUrl = asset.dataUri;
        } else {
          const svg = await generateAuthenticExamDiagramSvg(item._diagDesc!, input.subject || '');
          if (svg) {
            const uri = svgToDataUri(svg);
            usedUris.add(uri);
            results[idx].imageUrl = uri;
          }
        }
      }
    } else {
      await Promise.all(
        needSvgIndices.map(async ({ item, idx }) => {
          const svg = await generateAuthenticExamDiagramSvg(item._diagDesc!, input.subject || '');
          if (svg) {
            results[idx].imageUrl = svgToDataUri(svg);
          }
        })
      );
    }
  }

  return results.map(({ _diagDesc, ...rest }) => rest);
}

export async function generateAssistantQuestionsStructured(
  input: ExpandLectureContentInput
): Promise<{ questions: AssistantQuestionItem[] }> {
  const difficultyInstructions: Record<string, string> = {
    easy: `[১০০% বাধ্যতামূলক সহজ মান (Easy Level) — ভঙ্গ করা সম্পূর্ণ নিষিদ্ধ]:
• সকল প্রশ্ন অবশ্যই সরাসরি পাঠ্যবই ভিত্তিক, মৌলিক সংজ্ঞা, সহজ সূত্র ও সরাসরি তথ্যের ওপর হতে হবে।
• কোনো জটিল প্যাঁচানো ভাষা, কঠিন বিশ্লেষণ বা বহু-ধাপের কঠিন অঙ্ক রাখা যাবে না। ১০০% প্রশ্নই যেন সহজ মানের হয়।`,
    medium: `[১০০% বাধ্যতামূলক মধ্যম মান (Medium Level) — ভঙ্গ করা সম্পূর্ণ নিষিদ্ধ]:
• সকল প্রশ্ন অবশ্যই NCTB বোর্ড ফাইনাল পরীক্ষার স্বাভাবিক আদর্শ মান (জ্ঞান, অনুধাবন ও সাধারণ প্রয়োগের সমন্বয়) অনুযায়ী হতে হবে।
• অতিরিক্ত সহজ সংজ্ঞা বা অযথা অতি-কঠিন অলিম্পিয়াড ধাঁচের প্রশ্ন পরিহার করে ১০০% বোর্ড স্ট্যান্ডার্ড মধ্যম মান বজায় রাখবে।`,
    hard: `[১০০% বাধ্যতামূলক কঠিন মান (Hard Level) — ভঙ্গ করা সম্পূর্ণ নিষিদ্ধ]:
• সকল প্রশ্ন অবশ্যই উচ্চতর চিন্তন দক্ষতা (HOTS), গভীর বিশ্লেষণধর্মী, জটিল বহু-ধাপ প্রয়োগ ও সূক্ষ্ম তুলনামূলক মূল্যায়নভিত্তিক হতে হবে।
• কোনো সরাসরি সহজ সংজ্ঞা বা সাধারণ সহজ প্রশ্ন রাখা সম্পূর্ণ নিষিদ্ধ। বহুনির্বাচনীতে বহুপদী (i, ii, iii) ও বিশ্লেষণধর্মী প্রশ্ন প্রাধান্য পাবে।`,
    mixed: `[১০০% বাধ্যতামূলক বোর্ড স্ট্যান্ডার্ড মিশ্র মান (Mixed Level)]:
• প্রশ্নগুলো বোর্ড পরীক্ষার আদর্শ অনুপাত অনুযায়ী সহজ মান ২০%, মধ্যম মান ৩০% এবং কঠিন মান ৫০% বজায় রেখে তৈরি করা বাধ্যতামূলক।`,
  };
  const activeLevels = Array.isArray(input.difficultyLevels) && input.difficultyLevels.length > 0
    ? Array.from(new Set(input.difficultyLevels))
    : null;
  let diffDesc = difficultyInstructions[input.difficulty || 'mixed'] || difficultyInstructions.mixed;
  if (activeLevels && activeLevels.length > 1) {
    const levelLabels = activeLevels.map(lv =>
      lv === 'easy' ? 'সহজ মান (Easy)' : lv === 'medium' ? 'মধ্যম মান (Medium)' : 'কঠিন মান (Hard)'
    );
    const forbiddenLabels = (['easy', 'medium', 'hard'] as const)
      .filter(lv => !activeLevels.includes(lv))
      .map(lv => lv === 'easy' ? 'সহজ মান' : lv === 'medium' ? 'মধ্যম মান' : 'কঠিন মান');
    diffDesc = `[১০০% বাধ্যতামূলক নির্বাচিত কাঠিন্য মান — ${levelLabels.join(' + ')}]:\n• প্রশ্নগুলো সমান অনুপাতে শুধুমাত্র ${levelLabels.join(' এবং ')} মানের সমন্বয়ে তৈরি করা বাধ্যতামূলক।${forbiddenLabels.length > 0 ? `\n• কোনো অবস্থাতেই ${forbiddenLabels.join(' বা ')} মানের প্রশ্ন যুক্ত করবে না।` : ''}`;
  } else if (activeLevels && activeLevels.length === 1) {
    diffDesc = difficultyInstructions[activeLevels[0]] || diffDesc;
  }

  // Board-specific multi-item generation (Bangla 1st, Bangla 2nd, English 1st Q.1..11, English 2nd Q.1..14)
  // Chunk into small parallel batches (max 3 items per LLM call) so large papers like all 11 English 1st items never hit token/timeout limits!
  if (Array.isArray(input.selectedBoardItems) && input.selectedBoardItems.length > 0) {
    const { generatePracticeQuestions } = await import('@/ai/flows/generate-practice-questions');
    type BoardItemT = NonNullable<typeof input.selectedBoardItems>[number];

    const MAX_BOARD_BATCH = 2;
    const SEEN_GROUP_IDS = new Set(['e1_q1_seen_mcq', 'e1_q2_seen_qa', 'e1_q3_gap']);
    const UNSEEN_GROUP_IDS = new Set(['e1_q4_info_table', 'e1_q5_summary']);
    const expandedUnits: BoardItemT[] = [];
    for (const it of input.selectedBoardItems) {
      let rem = Math.max(1, Number(it.count) || 1);
      while (rem > 0) {
        const take = Math.min(rem, MAX_BOARD_BATCH);
        expandedUnits.push({ ...it, count: take });
        rem -= take;
      }
    }

    const batches: BoardItemT[][] = [];
    let currentBatch: BoardItemT[] = [];
    let currentBatchCount = 0;
    for (const unit of expandedUnits) {
      const unitCount = Math.max(1, Number(unit.count) || 1);
      const isSameSeenGroup =
        SEEN_GROUP_IDS.has(unit.id) &&
        currentBatch.length > 0 &&
        currentBatch.every(b => SEEN_GROUP_IDS.has(b.id)) &&
        currentBatchCount + unitCount <= 3;
      const isSameUnseenGroup =
        UNSEEN_GROUP_IDS.has(unit.id) &&
        currentBatch.length > 0 &&
        currentBatch.every(b => UNSEEN_GROUP_IDS.has(b.id)) &&
        currentBatchCount + unitCount <= 2;
      const currentIsLinkedGroup =
        currentBatch.length > 0 &&
        (currentBatch.every(b => SEEN_GROUP_IDS.has(b.id)) || currentBatch.every(b => UNSEEN_GROUP_IDS.has(b.id)));

      if (currentBatch.length > 0 && !isSameSeenGroup && !isSameUnseenGroup) {
        if (currentIsLinkedGroup || currentBatchCount + unitCount > MAX_BOARD_BATCH || SEEN_GROUP_IDS.has(unit.id) || UNSEEN_GROUP_IDS.has(unit.id)) {
          batches.push(currentBatch);
          currentBatch = [];
          currentBatchCount = 0;
        }
      }
      currentBatch.push(unit);
      currentBatchCount += unitCount;
    }
    if (currentBatch.length > 0) batches.push(currentBatch);

    const runBoardBatch = async (batch: BoardItemT[]) => {
      const batchTotal = batch.reduce((s, it) => s + Math.max(1, Number(it.count) || 1), 0);
      const uniqueTypes = Array.from(new Set(batch.map(it => it.itemType)));
      const allowedSet = new Set(uniqueTypes);

      const invoke = async () => {
        const res = await generatePracticeQuestions({
          classId: input.className || '9',
          subject: input.subject || 'বাংলা প্রথম',
          chapter: input.chapter || '',
          type: uniqueTypes.length === 1 ? uniqueTypes[0] : 'mixed',
          count: batchTotal,
          difficulty: input.difficulty || 'mixed',
          referencePdfUrls: input.referencePdfUrls,
          referenceTitles: input.referenceTitles,
          includeDiagrams: input.includeDiagrams,
          includeAnswers: Boolean(input.includeAnswers),
          diagramQuestionTypes: input.diagramQuestionTypes,
          focusInstruction: input.topicPrompt || '',
          importantOnly: input.importantOnly !== false,
          boardReferenceSamples: input.boardReferenceSamples,
          avoidQuestions: input.avoidQuestions,
          selectedBoardItems: batch,
        });
        return (res.questions || []).filter(q => allowedSet.has(q.type)).slice(0, batchTotal);
      };

      try {
        const first = await invoke();
        if (first.length >= batchTotal) return first;
        // Top-up if LLM returned fewer items than requested in this batch
        const retry = await invoke();
        const merged = [...first];
        for (const r of retry) {
          if (merged.length >= batchTotal) break;
          const isDup = merged.some(m => m.formattedText.slice(0, 60) === r.formattedText.slice(0, 60));
          if (!isDup) merged.push(r);
        }
        return merged.length > 0 ? merged.slice(0, batchTotal) : retry.slice(0, batchTotal);
      } catch {
        try {
          return await invoke();
        } catch {
          return [];
        }
      }
    };

    const batchResults = await Promise.all(batches.map(b => runBoardBatch(b)));
    const combined = batchResults.flat();
    return {
      questions: combined.map(q => ({
        type: q.type,
        subCategory: q.type,
        content: q.formattedText,
        ...(q.answer ? { answer: q.answer } : {}),
        ...(q.imageUrl ? { imageUrl: q.imageUrl } : {}),
      })),
    };
  }

  const subjCat = getSubjectCategory(input.subject || '');
  const isLangForDiag =
    subjCat === 'bangla_1st' ||
    subjCat === 'bangla_2nd' ||
    subjCat === 'english_1st' ||
    subjCat === 'english_2nd';

  const counts = input.questionCounts || {};
  const diagCounts = !isLangForDiag && input.includeDiagrams !== false ? (input.diagramQuestionCounts || {}) : {};
  const hasExplicitDiagCounts =
    (Number(diagCounts.creative) || 0) > 0 ||
    (Number(diagCounts.short) || 0) > 0 ||
    (Number(diagCounts.mcq) || 0) > 0;

  interface GenTask {
    subCat: QuestionSubCategory;
    targetCount: number;
    batchSize: number;
    diagramMode: 'none' | 'all';
  }
  const tasks: GenTask[] = [];

  // Normal (non-diagram) tasks — split into fast parallel chunks so large counts never stall in one stream
  if ((counts.creative || 0) > 0) tasks.push({ subCat: 'creative', targetCount: Number(counts.creative), batchSize: 5, diagramMode: 'none' });
  if ((counts.descriptive || 0) > 0) tasks.push({ subCat: 'descriptive', targetCount: Number(counts.descriptive), batchSize: 3, diagramMode: 'none' });
  if ((counts.short || 0) > 0) tasks.push({ subCat: 'short', targetCount: Number(counts.short), batchSize: 12, diagramMode: 'none' });
  if ((counts.mcq || 0) > 0) tasks.push({ subCat: 'mcq', targetCount: Number(counts.mcq), batchSize: 12, diagramMode: 'none' });
  if ((counts.knowledge || 0) > 0) tasks.push({ subCat: 'knowledge', targetCount: Number(counts.knowledge), batchSize: 12, diagramMode: 'none' });
  if ((counts.fillInBlanks || 0) > 0) tasks.push({ subCat: 'fillInBlanks', targetCount: Number(counts.fillInBlanks), batchSize: 12, diagramMode: 'none' });

  // Additive diagram-only tasks (e.g., 10 normal CQ + 3 diagram CQ = 13 total) running in parallel!
  if (hasExplicitDiagCounts) {
    if ((Number(diagCounts.creative) || 0) > 0) {
      tasks.push({ subCat: 'creative', targetCount: Number(diagCounts.creative), batchSize: 4, diagramMode: 'all' });
    }
    if ((Number(diagCounts.short) || 0) > 0) {
      tasks.push({ subCat: 'short', targetCount: Number(diagCounts.short), batchSize: 6, diagramMode: 'all' });
    }
    if ((Number(diagCounts.mcq) || 0) > 0) {
      tasks.push({ subCat: 'mcq', targetCount: Number(diagCounts.mcq), batchSize: 6, diagramMode: 'all' });
    }
  }

  if (tasks.length === 0 && (input.totalQuestions || 0) > 0) {
    tasks.push({
      subCat: 'creative',
      targetCount: Number(input.totalQuestions),
      batchSize: 5,
      diagramMode: !isLangForDiag && input.includeDiagrams ? 'all' : 'none',
    });
  }

  const priorAvoidList = Array.isArray(input.avoidQuestions)
    ? input.avoidQuestions.map(q => String(q || '').replace(/\s+/g, ' ').trim()).filter(q => q.length >= 10)
    : [];

  // Use cached topics immediately (0ms) — never block question generation waiting for an extra topic-map LLM call!
  const [preResolvedRef, chapterTopics] = await Promise.all([
    resolveReferenceMediaParts(input.referencePdfUrls, input.referenceTitles),
    Promise.resolve(getCachedChapterTopicsOnly(input)),
  ]);

  const splitIntoChunks = (total: number, maxChunk: number): number[] => {
    const chunks: number[] = [];
    let rem = total;
    while (rem > 0) {
      const take = Math.min(rem, maxChunk);
      chunks.push(take);
      rem -= take;
    }
    return chunks;
  };

  const requestUsedDiagramIds = new Set<string>();
  const requestUsedDataUris = new Set<string>();

  // Run ALL normal & diagram categories AND their sub-chunks concurrently for massive speedup!
  const taskResults = await Promise.all(
    tasks.map(async (task, taskIdx) => {
      const localSeenStems = new Set<string>();
      const localSeenTokenSets: Array<Set<string>> = [];
      for (const prevQ of priorAvoidList) {
        const key = normalizeQuestionForDedup(prevQ);
        if (key) localSeenStems.add(key);
        const toks = extractDedupTokens(prevQ);
        if (toks.size >= 4) localSeenTokenSets.push(toks);
      }

      const shuffledTopics = shuffleArray(chapterTopics);
      const chunks = splitIntoChunks(task.targetCount, task.batchSize);

      const getChunkTopics = (cIdx: number, take: number): string[] => {
        if (shuffledTopics.length === 0) return [];
        const start = ((cIdx + taskIdx) * Math.max(1, Math.min(take, shuffledTopics.length))) % shuffledTopics.length;
        const rotated = [...shuffledTopics.slice(start), ...shuffledTopics.slice(0, start)];
        return rotated.slice(0, Math.min(rotated.length, Math.max(take, 5)));
      };

      const chunkOutputs = await Promise.all(
        chunks.map((take, cIdx) =>
          generateCategoryBatch(
            task.subCat,
            take,
            cIdx + taskIdx,
            input,
            diffDesc,
            priorAvoidList.slice(-25),
            getChunkTopics(cIdx, take),
            preResolvedRef,
            task.diagramMode,
            requestUsedDiagramIds,
            requestUsedDataUris
          )
        )
      );

      const taskQuestions: AssistantQuestionItem[] = [];
      const fallbackUniqueCandidates: AssistantQuestionItem[] = [];
      const taskSeenKeys = new Set<string>();

      const ingestItems = (items: AssistantQuestionItem[]) => {
        for (const it of items) {
          const key = normalizeQuestionForDedup(it.content);
          if (!key) continue;
          if (!taskSeenKeys.has(key)) {
            taskSeenKeys.add(key);
            fallbackUniqueCandidates.push(it);
          }
          if (isNearDuplicateQuestion(it.content, localSeenStems, localSeenTokenSets)) continue;
          localSeenStems.add(key);
          const toks = extractDedupTokens(it.content);
          if (toks.size >= 4) localSeenTokenSets.push(toks);
          taskQuestions.push(it);
          if (taskQuestions.length >= task.targetCount) break;
        }
      };

      for (const batchItems of chunkOutputs) {
        ingestItems(batchItems);
        if (taskQuestions.length >= task.targetCount) break;
      }

      // At most 1 fast top-up batch if dedup/timeout left this task short
      if (taskQuestions.length < task.targetCount && taskQuestions.length > 0) {
        const missing = Math.min(task.targetCount - taskQuestions.length, task.batchSize);
        const topUpAvoid = [
          ...priorAvoidList.slice(-20),
          ...taskQuestions.map(q => q.content.replace(/\s+/g, ' ').trim()),
        ];
        const topUpItems = await generateCategoryBatch(
          task.subCat,
          missing,
          chunks.length + taskIdx + 1,
          input,
          diffDesc,
          topUpAvoid,
          getChunkTopics(chunks.length, missing),
          preResolvedRef,
          task.diagramMode
        );
        ingestItems(topUpItems);
      }

      // If a tiny chapter already has almost all questions in the bank, still return fresh unique-in-batch items rather than failing completely
      if (taskQuestions.length === 0 && fallbackUniqueCandidates.length > 0) {
        return fallbackUniqueCandidates.slice(0, task.targetCount);
      }
      return taskQuestions;
    })
  );

  // Merge in original task order with cross-task deduplication
  const seenStems = new Set<string>();
  const seenTokenSets: Array<Set<string>> = [];
  for (const prevQ of priorAvoidList) {
    const key = normalizeQuestionForDedup(prevQ);
    if (key) seenStems.add(key);
    const toks = extractDedupTokens(prevQ);
    if (toks.size >= 4) seenTokenSets.push(toks);
  }
  const allQuestions: AssistantQuestionItem[] = [];
  for (const list of taskResults) {
    for (const it of list) {
      const key = normalizeQuestionForDedup(it.content);
      if (!key) continue;
      if (isNearDuplicateQuestion(it.content, seenStems, seenTokenSets) && allQuestions.length > 0) continue;
      seenStems.add(key);
      const toks = extractDedupTokens(it.content);
      if (toks.size >= 4) seenTokenSets.push(toks);
      allQuestions.push(it);
    }
  }

  if (allQuestions.length === 0) {
    throw new Error('প্রশ্ন তৈরি করা সম্ভব হয়নি। অনুগ্রহ করে আবার চেষ্টা করুন।');
  }

  return { questions: allQuestions };
}

export async function expandLectureContent(
  input: ExpandLectureContentInput
): Promise<string> {
  const typeDescriptions: Record<string, string> = {
    bullet_points: 'গুরুত্বপূর্ণ বুলেট পয়েন্ট ও সারসংক্ষেপ',
    detailed: 'পাঠ্যবইয়ের সকল টপিকভিত্তিক (১.১ থেকে ১.২০+) বিস্তারিত প্রাঞ্জল আলোচনা ও সমাধানকৃত উদাহরণ',
    qa: 'জ্ঞানমূলক ও অনুধাবনমূলক প্রশ্ন এবং নির্ভুল উত্তর',
    formula_examples: 'গাণিতিক সূত্র, একক ও সমাধানকৃত সমস্যা'
  };

  const difficultyInstructions: Record<string, string> = {
    easy: `[১০০% খাঁটি সহজ মান (Easy Level) - কঠোরভাবে পালনীয়]:
• সকল প্রশ্ন সম্পূর্ণ সরাসরি পাঠ্যবই ভিত্তিক, মৌলিক সংজ্ঞা ও সরাসরি তথ্যের ওপর হতে হবে।
• কোনো প্যাঁচানো ভাষা, বিভ্রান্তিকর অপশন বা একাধিক ধাপের জটিল হিসাব রাখা যাবে না।
• শিক্ষার্থীরা যাতে সরাসরি সাধারণ ধারণা বা পাঠ্যবই মনে করে সহজে উত্তর দিতে পারে এমন জ্ঞান ও সহজ অনুধাবন স্তরের প্রশ্ন হবে।
• কোনোক্রমেই মধ্যম বা কঠিন মানের প্রশ্ন তৈরি করবে না; এটি যেন ১০০% খাঁটি সহজ মান বজায় রাখে।`,

    medium: `[বোর্ড স্ট্যান্ডার্ড মধ্যম মান (Medium Level)]:
• NCTB বোর্ড ফাইনাল পরীক্ষার স্বাভাবিক আদর্শ মান অনুযায়ী প্রশ্ন তৈরি করো।
• জ্ঞান, অনুধাবন ও সাধারণ প্রয়োগের সুষম সমন্বয় থাকবে।`,

    hard: `[১০০% খাঁটি কঠিন মান (Hard Level) - কঠোরভাবে পালনীয়]:
• সকল প্রশ্ন অত্যন্ত মানসম্মত, চ্যালেঞ্জিং ও উচ্চতর চিন্তন দক্ষতা (Higher Order Thinking Skills) সমৃদ্ধ হতে হবে।
• সৃজনশীল প্রশ্নের উদ্দীপক হবে বাস্তবসম্মত কিন্তু জটিল ও গভীর বিশ্লেষণধর্মী; এবং উপ-প্রশ্ন (বিশেষ করে গ ও ঘ) হবে বহু-ধাপ বিশিষ্ট জটিল প্রয়োগ, সূক্ষ্ম গাণিতিক সমস্যা বা উচ্চতর তুলনামূলক মূল্যায়নভিত্তিক।
• কোনো সরাসরি সহজ প্রশ্ন বা সাধারণ তথ্যভিত্তিক সহজ প্রশ্ন রাখা যাবে না।
• বহুনির্বাচনী প্রশ্নের ক্ষেত্রে অপশনগুলো সূক্ষ্ম বিভ্রান্তিকর এবং বহুপদী সমাপ্তিসূচক (i, ii, iii সমন্বিত) বা বিশ্লেষণধর্মী হবে।
• কোনোক্রমেই যেন সহজ বা সাধারণ মানের প্রশ্ন না হয়; এটি ১০০% খাঁটি কঠিন মান বজায় রাখতে হবে।`,

    mixed: `[বোর্ড স্ট্যান্ডার্ড মিশ্র মান (Mixed Level - কঠোরভাবে পালনীয়)]:
• প্রশ্ন সবসময় সহজমান ২০%, মধ্যমান ৩০% এবং কঠিনমান ৫০% বজায় রাখতে হবে এবং তৈরিকৃত প্রশ্ন বোর্ড পরীক্ষায় আসার সম্ভাবনা ১০০% নিশ্চিত করতে হবে।`,
  };

  const selectedNoteTypes = (input.noteOptions?.noteTypes && input.noteOptions.noteTypes.length > 0)
    ? input.noteOptions.noteTypes
    : [input.type || 'bullet_points'];
  const styleDesc = selectedNoteTypes.map(t => typeDescriptions[t]).filter(Boolean).join(' + ') || 'সংক্ষিপ্ত ও সাজানো পয়েন্ট';
  const diffDesc = difficultyInstructions[input.difficulty || 'medium'] || difficultyInstructions.medium;

  const category = getSubjectCategory(input.subject || '');

  let questionsRequirement = '';
  if (input.questionCounts) {
    const list: string[] = [];
    if (input.questionCounts.creative && input.questionCounts.creative > 0) {
      if (category === 'math') {
        list.push(`• গণিত সৃজনশীল প্রশ্ন (CQ): ${input.questionCounts.creative}টি
  - নম্বরিং ও ফরম্যাট নিয়ম (বাধ্যতামূলক): সরাসরি ধারাবাহিক নম্বর ১। ২। দিয়ে শুরু করবে।
  - গণিতে ঠিক ৩টি উপ-প্রশ্ন থাকবে: ক, খ এবং গ (কোনো অবস্থাতেই ঘ থাকবে না! গণিতে উপ-প্রশ্ন ৩টি: ক, খ, গ):
    ১। [বীজগাণিতিক সমীকরণ / জ্যামিতিক উদ্দীপক / তথ্য]
    ক. [জ্ঞানমূলক বা সংক্ষিপ্ত মান নির্ণয় - ২ নম্বর]
    খ. [প্রয়োগমূলক প্রমাণ বা সমাধান - ৪ নম্বর]
    গ. [উচ্চতর দক্ষতামূলক প্রমাণ বা সমাধান - ৪ নম্বর]
    (মোট মান: ২ + ৪ + ৪ = ১০)`);
      } else if (category === 'english_1st') {
        list.push(`• English 1st Paper Reading Test (Passage & Questions): ${input.questionCounts.creative} items
  - Format: Rich Seen Passage (150-250 words) followed by:
    1. Multiple Choice Questions (MCQ) [1 x 5 = 5]
    2. Answering Questions (a to e) [2 x 5 = 10]
    3. Fill in the blanks with suitable words [1 x 5 = 5]
  - 100% in English.`);
      } else if (category === 'english_2nd') {
        list.push(`• English 2nd Paper Grammar & Composition: ${input.questionCounts.creative} items
  - Format: Board standard Grammar items (e.g., Right forms of verbs, Transformation of sentences, Narration, Tag questions) and Composition items. 100% in English.`);
      } else {
        list.push(`• সৃজনশীল প্রশ্ন (CQ): ${input.questionCounts.creative}টি
  - নম্বরিং ও ফরম্যাট নিয়ম (বাধ্যতামূলক): "সৃজনশীল প্রশ্ন ১" বা "উদ্দীপক:" এভাবে আলাদা কোনো হেডিং দিবে না! সরাসরি ধারাবাহিক নম্বর দিয়ে শুরু করবে এবং ক, খ, গ, ঘ প্রতিটি উপ-প্রশ্ন অবশ্যই আলাদা আলাদা নতুন লাইনে সাজাবে (এক লাইনে পাশাপাশি নয়):
    ১। [এখানে বাস্তবধর্মী উদ্দীপক / তথ্য / সমীকরণ সরাসরি শুরু হবে]
    ক. [জ্ঞানমূলক প্রশ্ন - ১ নম্বর]
    খ. [অনুধাবনমূলক প্রশ্ন - ২ নম্বর]
    গ. [প্রয়োগমূলক প্রশ্ন - ৩ নম্বর]
    ঘ. [উচ্চতর দক্ষতামূলক প্রশ্ন - ৪ নম্বর]

    ২। [পরবর্তী উদ্দীপক সরাসরি শুরু হবে]
    ক. [জ্ঞানমূলক প্রশ্ন - ১ নম্বর]
    খ. [অনুধাবনমূলক প্রশ্ন - ২ নম্বর]
    গ. [প্রয়োগমূলক প্রশ্ন - ৩ নম্বর]
    ঘ. [উচ্চতর দক্ষতামূলক প্রশ্ন - ৪ নম্বর]`);
      }
    }
    if (input.questionCounts.short && input.questionCounts.short > 0) {
      if (category === 'english_1st' || category === 'english_2nd') {
        list.push(`• Short Questions / Grammar Items: ${input.questionCounts.short} items
  - Format: Numbered items 1. 2. strictly in English without solutions.`);
      } else {
        list.push(`• সংক্ষিপ্ত প্রশ্ন: ${input.questionCounts.short}টি
  - নম্বরিং ও ফরম্যাট নিয়ম: সরাসরি ১। ২। ৩। এভাবে ধারাবাহিক নম্বরে প্রশ্ন দিবে (কোনো উত্তর লিখবে না!):
    ১। [প্রশ্ন বাক্য]? [২]
    ২। [প্রশ্ন বাক্য]? [২]`);
      }
    }
    if (input.questionCounts.mcq && input.questionCounts.mcq > 0) {
      if (category === 'english_1st' || category === 'english_2nd') {
        list.push(`• Multiple Choice Questions (MCQ): ${input.questionCounts.mcq} items
  - Format: 1. 2. 3. with options (a), (b), (c), (d) arranged horizontally in one row. In English.`);
      } else {
        list.push(`• বহুনির্বাচনী প্রশ্ন (MCQ): ${input.questionCounts.mcq}টি
  - নম্বরিং ও অপশন বিন্যাস নিয়ম (অত্যন্ত গুরুত্বপূর্ণ): সরাসরি ১। ২। ৩। নম্বরে প্রশ্ন লিখবে। প্রতিটি প্রশ্নের ৪টি অপশন ক) খ) গ) ঘ) অবশ্যই এক লাইনে রো (Row / অনুভূমিক / পাশাপাশি) আকারে সাজানো থাকবে, কলাম আকারে খাড়াখাড়ি সাজানো যাবে না!
  - উদাহরণ ফরম্যাট:
    ১। [প্রশ্ন বাক্য]?
    ক) [অপশন ১]      খ) [অপশন ২]      গ) [অপশন ৩]      ঘ) [অপশন ৪]
    (কঠোর সতর্কতা: কোনো অবস্থাতেই সঠিক উত্তর বা কোনো উত্তরমালা প্রদান করবে না! শুধুমাত্র প্রশ্ন ও ৪টি অপশন থাকবে)`);
      }
    }
    if (input.questionCounts.knowledge && input.questionCounts.knowledge > 0) {
      list.push(`• জ্ঞান ও অনুধাবনমূলক প্রশ্ন: ${input.questionCounts.knowledge}টি
  - সরাসরি ১। ২। ৩। ধারাবাহিক নম্বরে প্রশ্ন সাজাবে।`);
    }
    if (input.questionCounts.descriptive && input.questionCounts.descriptive > 0) {
      list.push(`• বর্ণনামূলক প্রশ্ন (বাংলা ১ম পত্র, ক - ২, খ - ৮): ${input.questionCounts.descriptive}টি
  - প্রতিটি প্রশ্নে ঠিক ২টি উপ-প্রশ্ন ক. [২] ও খ. [৮] থাকবে (গ বা ঘ নয়)।`);
    }
    if (input.questionCounts.fillInBlanks && input.questionCounts.fillInBlanks > 0) {
      list.push(`• শূন্যস্থান পূরণ: ${input.questionCounts.fillInBlanks}টি
  - সরাসরি ১। ২। ৩। ধারাবাহিক নম্বরে বাক্যের নির্দিষ্ট স্থানে শূন্যস্থান সাজাবে।`);
    }
    if (list.length > 0) {
      questionsRequirement = `\nতৈরি করতে হবে নিচের নির্দিষ্ট ধরনের প্রশ্নসমূহ:\n${list.join('\n')}\n`;
    }
  }

  const isQuestionsMode = input.mode === 'questions' || !!questionsRequirement;

  if (isQuestionsMode) {
    const { questions } = await generateAssistantQuestionsStructured(input);
    const toBn = (n: number) => String(n).replace(/\d/g, d => ['০', '১', '২', '৩', '৪', '৫', '৬', '৭', '৮', '৯'][Number(d)]);
    const isEngSubj = category === 'english_1st' || category === 'english_2nd';
    const categoryOrder: Array<{ key: QuestionSubCategory; title: string }> =
      category === 'bangla_2nd'
        ? [
            { key: 'mcq', title: 'ব্যাকরণ অংশ: বহুনির্বাচনি প্রশ্ন' },
            { key: 'short', title: 'ব্যাকরণিক সংক্ষিপ্ত ও অনুশীলন প্রশ্ন' },
            { key: 'knowledge', title: 'ব্যাকরণিক সংজ্ঞা ও নিয়ম' },
            { key: 'fillInBlanks', title: 'শূন্যস্থান পূরণ' },
            { key: 'creative', title: 'নির্মিতি ও রচনামূলক অংশ' },
          ]
        : category === 'english_1st'
          ? [
              { key: 'creative', title: 'Part A: Reading Test' },
              { key: 'mcq', title: 'Multiple Choice / Passage Items' },
              { key: 'knowledge', title: 'Short Comprehension / Summary' },
              { key: 'fillInBlanks', title: 'Fill in the Blanks' },
              { key: 'short', title: 'Part B: Guided Writing' },
            ]
          : category === 'english_2nd'
            ? [
                { key: 'short', title: 'Part A: Grammar Items' },
                { key: 'mcq', title: 'Grammar Multiple Choice' },
                { key: 'knowledge', title: 'Grammar Practice & Rules' },
                { key: 'fillInBlanks', title: 'Cloze Test / Gap Filling' },
                { key: 'creative', title: 'Part B: Composition' },
              ]
            : [
                { key: 'creative', title: 'সৃজনশীল প্রশ্ন' },
                { key: 'descriptive', title: 'বর্ণনামূলক প্রশ্ন (ক - ২, খ - ৮)' },
                { key: 'short', title: 'সংক্ষিপ্ত প্রশ্ন' },
                { key: 'mcq', title: 'বহুনির্বাচনি প্রশ্ন' },
                { key: 'knowledge', title: 'জ্ঞান ও অনুধাবনমূলক প্রশ্ন' },
                { key: 'fillInBlanks', title: 'শূন্যস্থান পূরণ' },
              ];
    const activeCats = categoryOrder.filter(c => questions.some(q => q.subCategory === c.key));
    const showHeaders = activeCats.length > 1;

    const sections = activeCats.map(cat => {
      const items = questions.filter(q => q.subCategory === cat.key);
      const formattedItems = items.map((q, idx) => {
        const num = isEngSubj ? `${idx + 1}.` : `${toBn(idx + 1)}।`;
        const topicPrefix = (input.includeTopicHeaders !== false && q.topicTitle)
          ? `<div class="q-topic-tag" style="font-size:0.85em;font-weight:700;color:#4338ca;margin-bottom:2px;">📌 ${isEngSubj ? 'Topic' : 'টপিক'}: ${q.topicTitle}</div>\n`
          : '';
        const imgTag = q.imageUrl
          ? `\n<img src="${q.imageUrl}" alt="চিত্র" style="display:block;max-width:260px;max-height:170px;margin:6px auto;" />`
          : '';
        const ansHtml = input.includeAnswers && q.answer
          ? `\n<div class="question-answer-box" style="margin: 4px 0 6px 12px; padding: 2px 0; font-size: 0.94em;"><strong>${isEngSubj ? 'Answer:' : 'উত্তর:'}</strong> ${q.answer.replace(/\n/g, '<br/>')}</div>`
          : '';
        if (q.type === 'creative' && imgTag) {
          const subIdx = q.content.search(/\n\s*(?:ক|a)\s*[.)।]/i);
          if (subIdx > 0) {
            return `${topicPrefix}${num} ${q.content.slice(0, subIdx).trim()}${imgTag}\n${q.content.slice(subIdx).trim()}${ansHtml}`;
          }
        }
        return `${topicPrefix}${num} ${q.content}${imgTag}${ansHtml}`;
      });
      return showHeaders ? `${cat.title}:\n${formattedItems.join('\n\n')}` : formattedItems.join('\n\n');
    });

    return sections.join('\n\n');
  }

  let prompt = '';
  if (isQuestionsMode) {
    if (category === 'english_1st') {
      prompt = `You are an expert Question Setter and Chief Examiner for Bangladesh National Curriculum and Textbook Board (NCTB) for English First Paper (Classes 6-10 / SSC).
Institution: "Top Grade Tutorials"
Class: Class ${input.className || '9-10'}
Subject: English 1st Paper
${input.chapter ? `Unit / Chapter: ${input.chapter}` : ''}
${input.topicPrompt ? `Topic / Focus: "${input.topicPrompt}"` : ''}

${diffDesc}

${questionsRequirement}
Total Items: ${input.totalQuestions || 'As required'}

STRICT NCTB BOARD GUIDELINES:
1. 100% IN STANDARD ENGLISH. Absolutely no Bengali text or scripts!
2. Generate authentic NCTB Board Question pattern:
   - Seen Passage (150-250 words) from the textbook unit.
   - 1. MCQ (a to e/g) with options (i), (ii), (iii), (iv)
   - 2. Open-ended comprehension questions (a to e) [2 x 5 = 10]
   - 3. Fill in the blanks with clues/without clues based on text [1 x 5 = 5]
   - Unseen Passage, Information transfer, Summary, Matching, Rearrange, Guided writing as appropriate.
3. ABSOLUTE PROHIBITION: DO NOT PROVIDE ANY ANSWERS, SOLUTIONS, OR ANSWER KEYS. ONLY the question paper text.
4. Clean formatting, no markdown symbols like *, **, #, etc. Ready for test paper print.`;
    } else if (category === 'english_2nd') {
      prompt = `You are an expert Question Setter and Chief Examiner for Bangladesh National Curriculum and Textbook Board (NCTB) for English Second Paper (Grammar & Composition - Classes 6-10 / SSC).
Institution: "Top Grade Tutorials"
Class: Class ${input.className || '9-10'}
Subject: English 2nd Paper (Grammar & Composition)
${input.chapter ? `Topic / Chapter: ${input.chapter}` : ''}
${input.topicPrompt ? `Focus Instructions: "${input.topicPrompt}"` : ''}

${diffDesc}

${questionsRequirement}
Total Items: ${input.totalQuestions || 'As required'}

STRICT NCTB BOARD GUIDELINES:
1. 100% IN PROPER ENGLISH. Absolutely no Bengali text!
2. Authentic NCTB Board Exam Grammar items:
   - Gap filling with clues (box) [0.5 x 10 = 5]
   - Gap filling without clues (prepositions, articles) [0.5 x 10 = 5]
   - Substitution Table [1 x 5 = 5]
   - Right forms of verbs [0.5 x 10 = 5 or 10 marks]
   - Narration / Speech change (Direct to Indirect) [5 marks]
   - Transformation of sentences (Voice, Degree, Complex, Compound, Simple) [1 x 10 = 10]
   - Completing sentences (Conditionals, phrases) [1 x 5 = 5]
   - Suffix and Prefix [0.5 x 10 = 5]
   - Tag questions [1 x 5 = 5]
   - Sentence connectors [1 x 5 = 5]
   - Punctuation and Capitalisation [5 marks]
   - Composition: CV with cover letter, Application, Paragraph, or Composition.
3. ABSOLUTE PROHIBITION: DO NOT PROVIDE ANY ANSWERS, SOLUTIONS, OR ANSWER KEYS. ONLY the question items.
4. Clean formatting, no markdown asterisks (*, **), ready to print.`;
    } else if (category === 'math') {
      prompt = `তুমি বাংলাদেশের জাতীয় শিক্ষাক্রম ও পাঠ্যপুস্তক বোর্ড (NCTB)-এর গণিত বিষয়ের একজন সিনিয়র প্রশ্নপ্রণেতা ও প্রধান পরীক্ষক।
প্রতিষ্ঠান: "টপ গ্রেড টিউটোরিয়ালস"
শ্রেণি: ${input.className ? input.className + ' শ্রেণি' : 'বিদ্যালয় শ্রেণি'}
বিষয়: ${input.subject || 'গণিত'}
${input.chapter ? `অধ্যায়: ${input.chapter}` : ''}
${input.topicPrompt ? `টপিক বা বিশেষ নির্দেশনা: "${input.topicPrompt}"` : ''}

${diffDesc}

${questionsRequirement}
মোট প্রশ্ন সংখ্যা: ${input.totalQuestions || 'প্রয়োজন অনুযায়ী'}টি

কঠোর ও অলঙ্ঘনীয় NCTB গণিত প্রশ্ন প্রণয়ন নিয়মাবলী:
১. গণিত সৃজনশীল প্রশ্ন (CQ) কাঠামো (বাধ্যতামূলক):
   - উদ্দীপক: বীজগাণিতিক রাশি, জ্যামিতিক চিত্র/উপপাদ্যের শর্ত, ত্রিকোণমিতি বা পরিসংখ্যানের বাস্তবভিত্তিক তথ্য।
   - উপ-প্রশ্ন হবে ঠিক ৩টি: ক, খ এবং গ (কোনো অবস্থাতেই ঘ বা ৪টি উপ-প্রশ্ন হবে না! গণিতে ৩টি উপ-প্রশ্ন ক, খ, গ থাকে)।
   - মান বণ্টন হবে কঠোরভাবে:
     * ক. [জ্ঞানমূলক / সংক্ষিপ্ত সমাধান - ২ নম্বর]
     * খ. [প্রয়োগমূলক প্রমাণ বা সমাধান - ৪ নম্বর]
     * গ. [উচ্চতর দক্ষতামূলক বিকল্প সমাধান বা দ্বিতীয় প্রমাণ - ৪ নম্বর]
     * মোট মান: [২ + ৪ + ৪ = ১০]
   - উদাহরণ ফরম্যাট:
     ১। $x^2 - 3x + 1 = 0$ একটি বীজগাণিতিক সমীকরণ।
     ক. $x + \\frac{1}{x}$ এর মান নির্ণয় কর। [২]
     খ. প্রমাণ কর যে, $x^3 + \\frac{1}{x^3} = 18$। [৪]
     গ. উদ্দীপকের সাহায্য নিয়ে প্রমাণ কর যে, $x^5 - \\frac{1}{x^5} = 123\\sqrt{5}$। [৪]
২. বহুনির্বাচনী (MCQ) প্রশ্নের ফরম্যাট:
   - সরাসরি ১। ২। নম্বরে প্রশ্ন লিখবে। অপশনগুলো ক) খ) গ) ঘ) অবশ্যই এক লাইনে রো (Row) আকারে সাজাবে।
   - বহুপদী সমাপ্তিসূচক (i, ii, iii) সমন্বিত প্রশ্ন অন্তর্ভুক্ত করবে।
৩. গাণিতিক চিহ্নের ক্ষেত্রে KaTeX সামঞ্জস্যপূর্ণ ফরম্যাট ব্যবহার করবে ($x^2$, $\\frac{a}{b}$, $\\sqrt{x}$)।
৪. কঠোর নিষেধাজ্ঞা: কোনো অবস্থাতেই সঠিক উত্তর বা সমাধানমালা লেখা যাবে না! শুধুমাত্র প্রশ্ন থাকবে।
৫. কোনো অপ্রয়োজনীয় মার্কডাউন চিহ্ন (*, **, #) ব্যবহার করবে না।`;
    } else {
      prompt = `তুমি বাংলাদেশের জাতীয় শিক্ষাক্রম ও পাঠ্যপুস্তক বোর্ড (NCTB)-এর একজন অভিজ্ঞ মাস্টার ট্রেইনার ও সেরা প্রশ্ন প্রণেতা।
প্রতিষ্ঠান: "টপ গ্রেড টিউটোরিয়ালস"
শ্রেণি: ${input.className ? input.className + ' শ্রেণি' : 'বিদ্যালয় শ্রেণি'}
বিষয়: ${input.subject || 'সাধারণ বিষয়'}
${input.chapter ? `অধ্যায়: ${input.chapter}` : ''}
${input.topicPrompt ? `টপিক বা বিশেষ নির্দেশনা: "${input.topicPrompt}"` : ''}

${diffDesc}

${questionsRequirement}
মোট প্রশ্ন সংখ্যা: ${input.totalQuestions || 'প্রয়োজন অনুযায়ী'}টি

কঠোর ও অলঙ্ঘনীয় নিয়মাবলী:
১. প্রশ্নের মানের শতভাগ নির্ভুলতা: যে কাঠিন্য মান (সহজ/কঠিন/মধ্যম) নির্ধারণ করা হয়েছে, প্রতিটি প্রশ্ন ১০০% সেই মান বজায় রেখে তৈরি করতে হবে। কঠিন বললে অবশ্যই খাঁটি কঠিন ও বিশ্লেষণধর্মী হতে হবে; সহজ বললে অবশ্যই খাঁটি সহজ ও সরাসরি পাঠ্যবই নির্ভর হতে হবে। কোনোক্রমেই মানের ভুল বা হেরফের করা যাবে না।
২. সৃজনশীল প্রশ্নের ফরম্যাট: "সৃজনশীল প্রশ্ন ১" বা "উদ্দীপক:" ইত্যাদি কোনো বাড়তি হেডিং দিবে না! সরাসরি "১। ", "২। " দিয়ে উদ্দীপকের পাঠ্য শুরু করবে।
   সতর্কবাণী: প্রতিটি উদ্দীপকের নিচে ক., খ., গ., ঘ. চারটি উপ-প্রশ্ন অবশ্যই আলাদা আলাদা লাইনে (একটার নিচে একটা) সাজাবে, কোনোভাবেই ক. খ. গ. ঘ. এক লাইনে পাশাপাশি দিবে না!
   উদাহরণ:
   ১। [উদ্দীপকের মূল পাঠ্য/দৃশ্যকল্প...]
   ক. [জ্ঞানমূলক প্রশ্ন - ১]
   খ. [অনুধাবনমূলক প্রশ্ন - ২]
   গ. [প্রয়োগমূলক প্রশ্ন - ৩]
   ঘ. [উচ্চতর দক্ষতামূলক প্রশ্ন - ৪]
৩. সংক্ষিপ্ত প্রশ্নের ফরম্যাট: সরাসরি "১। ", "২। " দিয়ে শুধুমাত্র প্রশ্ন লিখবে [মান: ২]। কোনো অবস্থাতেই উত্তর বা সমাধান লিখবে না!
৪. বহুনির্বাচনী (MCQ) প্রশ্নের ফরম্যাট (বাধ্যতামূলক): প্রতিটি প্রশ্নের নম্বর "১। ", "২। " দিয়ে শুরু করবে। অপশনগুলো ক) খ) গ) ঘ) অবশ্যই এক লাইনে রো (Row) আকারে পাশাপাশি সাজানো থাকবে, কোনো অবস্থাতেই কলাম আকারে একটার নিচে একটা অপশন দিবে না!
   যেমন:
   ১। প্রশ্ন বাক্য?
   ক) অপশন ১      খ) অপশন ২      গ) অপশন ৩      ঘ) অপশন ৪
   সঠিক উত্তর: ক
৫. NCTB বোর্ডের সর্বশেষ প্রশ্ন প্রণয়ন নির্দেশিকা ও মান বণ্টন সম্পূর্ণ বজায় রেখে প্রশ্ন তৈরি করো।
৬. ভাষা হবে প্রাঞ্জল, নির্ভুল প্রমিত বাংলা। কোনো অপ্রয়োজনীয় ভূমিকা বা সম্ভাষণ রাখবে না, সরাসরি পাঠ্য প্রশ্নাবলী শুরু করবে যাতে এটি লেকচার শিট বা প্রশ্নপত্রে প্রিন্ট করার উপযোগী হয়।
৭. কোনো অপ্রয়োজনীয় মার্কডাউন চিহ্ন যেমন *, **, #, ## ইত্যাদি ব্যবহার করবে না। সম্পূর্ণ লেখাটি সরাসরি পরিষ্কার বাংলা টেক্সট ও প্যারাগ্রাফ আকারে সাজাবে।
৮. গাণিতিক বা বৈজ্ঞানিক সমীকরণের ক্ষেত্রে KaTeX সামঞ্জস্যপূর্ণ ফরম্যাট ব্যবহার করবে যেমন $x^2 + y^2 = r^2$, $\\frac{a}{b}$, $\\sqrt{x}$।`;
    }
  } else {
    const isTenseAssistant = `${input.chapter || ''} ${input.topicPrompt || ''}`.toLowerCase().includes('tense');
    const notesRuleBySubject =
      category === 'bangla_2nd'
        ? `১. বাংলা ২য় পত্র (NCTB মূল ব্যাকরণ ও নির্মিতি বই অনুযায়ী) পূর্ণাঙ্গ ও স্বয়ংসম্পূর্ণ আলোচনা:
   - নির্বাচিত পরিচ্ছেদ/অধ্যায়ের ("${input.chapter || ''}") মূল পাঠ্যবইয়ে থাকা প্রতিটি সংজ্ঞা, শ্রেণিবিভাগ, প্রতিটি প্রকারভেদের বিস্তারিত বর্ণনা, ব্যাকরণিক নিয়ম, শর্ত ও ব্যতিক্রম, মনে রাখার সহজ কৌশল এবং প্রতিটির সাথে ৩–৫টি পর্যাপ্ত উদাহরণ ও বিশ্লেষণ ক্রমানুসারে সাজাও।
   - যদি নির্মিতি অংশ হয়, তবে লেখার নিয়ম, কাঠামো ও পূর্ণাঙ্গ বোর্ড-মানের নমুনা দাও। কোনো সৃজনশীল (CQ) বা বিজ্ঞান/গণিতের সূত্র দেবে না।`
        : category === 'bangla_1st'
          ? `১. বাংলা ১ম পত্র (সাহিত্য) পূর্ণাঙ্গ স্বয়ংসম্পূর্ণ লেকচার নোট:
   - নির্বাচিত গদ্য/পদ্য/সহপাঠের লেখক/কবি পরিচিতি, পাঠ পরিচিতি, মূলভাব ও নামকরণের সার্থকতা, গুরুত্বপূর্ণ শব্দার্থ ও টীকা, তাৎপর্যপূর্ণ উক্তি/চরণের সপ্রসঙ্গ বিশ্লেষণ এবং বোর্ড মানের জ্ঞান ও অনুধাবনমূলক প্রশ্নোত্তর বিস্তারিত সাজাও।`
          : category === 'english_1st'
            ? `1. English 1st Paper (NCTB) Self-Contained Master Lecture Notes:
   - Cover Unit overview & full summary, comprehensive key vocabulary (Meaning in English & Bengali, Synonym, Antonym, Example sentence), core textual themes, board-standard Comprehension Q&A with answers, and Guided Writing model solutions in natural teacher-authored quality.`
            : category === 'english_2nd'
              ? `1. English 2nd Paper (NCTB Grammar & Composition) Complete Self-Contained Lecture Notes:
   - Cover EVERY grammar rule, sentence structure (Affirmative/Negative/Interrogative), usage context, Bengali recognition cues (চেনার উপায়) where helpful, exceptions, common mistakes vs corrections, and 3-5 varied examples per rule + board-standard solved exercises.${isTenseAssistant ? '\n   - Since this focuses on TENSE: cover ALL 12 Tenses systematically (Present/Past/Future x Indefinite/Continuous/Perfect/Perfect Continuous) with Bengali recognition cues, exact structures, time markers, 3-4 examples each, PLUS Sequence of Tenses, Conditionals, Stative verbs, and Board Exceptions so the student needs no external teacher or book.' : ''}`
              : `১. পাঠ্যবইয়ের শতভাগ পূর্ণাঙ্গ ও সকল টপিক কাভারেজ (একটি টপিকও বাদ পড়বে না):
   - নির্বাচিত অধ্যায়ের মূল NCTB পাঠ্যবইয়ে যতগুলো ক্রমিক টপিক রয়েছে (যেমন ৪.১, ৪.২, ৪.৩... শুরু থেকে শেষ পর্যন্ত সবকটি), প্রতিটি টপিক শুরু থেকে শেষ পর্যন্ত ক্রমানুসারে বিস্তারিত আলোচনা করবে। কখনোই ৩–৫টি টপিক দিয়ে সংক্ষিপ্ত করবে না।
   - প্রতিটি টপিকের অধীনে:
     * টপিকের ক্রমিক নম্বর ও স্পষ্ট শিরোনাম
     * মূল সংজ্ঞা, তত্ত্ব, প্রতিপাদন/নিয়ম, এস.আই একক ও মাত্রা (প্রযোজ্য ক্ষেত্রে) এবং কেন/কীভাবে কাজ করে তার সহজবোধ্য বিশ্লেষণ
     * প্রতিটি টপিকের সাথে পর্যাপ্ত বাস্তব বা গাণিতিক উদাহরণ ও ধাপে ধাপে পূর্ণাঙ্গ সমাধান (দেওয়া আছে → সূত্র → হিসাব → এককসহ উত্তর)
     * বোর্ড পরীক্ষায় আসা অনুধাবন প্রশ্ন, ব্যতিক্রম ও সাধারণ ভুল এড়ানোর পরামর্শ।`;

    const nOpts = input.noteOptions;
    const focusLine = nOpts?.focusTopic?.trim() ? `নির্দিষ্ট ফোকাস টপিক (শুধু এই অংশের ওপর গভীর নোট তৈরি করো): "${nOpts.focusTopic.trim()}"` : '';
    const lengthMap: Record<string, string> = {
      short: 'সংক্ষিপ্ত রিভিশন নোট (১–২ পাতার উপযোগী, শুধু মূল পয়েন্ট, সংজ্ঞা ও সূত্র)।',
      standard: 'আদর্শ পূর্ণাঙ্গ লেকচার শিট (৩–৫ পাতার উপযোগী, পরিপাটি প্যারা ও উদাহরণসহ)।',
      detailed: 'বিস্তারিত সেলফ-স্টাডি গাইড (৬+ পাতার উপযোগী, অধ্যায়ের শুরু থেকে শেষ পর্যন্ত প্রতিটি উপ-টপিকের গভীর ব্যাখ্যা)।',
    };
    const lengthLine = lengthMap[nOpts?.length || 'standard'];
    const sheetFocusMap: Record<string, string> = {
      easy: 'লেকচার শিটের লক্ষ্য (প্রাথমিক ও মৌলিক ধারণা): একদম সহজ ও প্রাঞ্জল ভাষায় অধ্যায়ের মৌলিক সংজ্ঞা, সূত্র ও বাস্তব উদাহরণ বোঝাও, যাতে দুর্বল শিক্ষার্থীও শিক্ষকের সাহায্য ছাড়াই সহজে বুঝতে পারে।',
      medium: 'লেকচার শিটের লক্ষ্য (ক্লাস ও বোর্ড স্ট্যান্ডার্ড): NCTB পাঠ্যবইয়ের সব গুরুত্বপূর্ণ টপিক, সংজ্ঞা, নিয়ম, একক-মাত্রা ও বোর্ড-মানের উদাহরণগুলো ধারাবাহিকভাবে সাজাও।',
      hard: 'লেকচার শিটের লক্ষ্য (গভীর বিশ্লেষণ ও সৃজনশীল দক্ষতা): প্রতিটি তত্ত্বের গভীর কারণ, গাণিতিক প্রতিপাদন, জটিল অনুধাবন ও সৃজনশীল-উপযোগী বিশ্লেষণধর্মী উদাহরণসহ ব্যাখ্যা করো।',
      mixed: 'লেকচার শিটের লক্ষ্য (পূর্ণাঙ্গ বোর্ড প্রস্তুতি): সহজবোধ্য ব্যাখ্যা, পাঠ্যবইয়ের অরিজিনাল চিত্র, বোর্ডের গুরুত্বপূর্ণ টপিক ও প্রশ্ন এবং পরীক্ষায় নম্বর বাড়ানোর বিশেষ টিপস—সবকিছুর সুষম সমন্বয়ে পূর্ণাঙ্গ শিট তৈরি করো।',
    };
    const selectedFocusKeys = (nOpts?.sheetFocuses && nOpts.sheetFocuses.length > 0)
      ? nOpts.sheetFocuses
      : [input.difficulty || 'mixed'];
    const sheetFocusLine = selectedFocusKeys.map(k => sheetFocusMap[k]).filter(Boolean).join('\n') || sheetFocusMap.mixed;
    const toneLine = nOpts?.tone === 'academic'
      ? 'ভাষার ধরন: প্রমিত একাডেমিক ও বোর্ড পরীক্ষার সৃজনশীল/অনুধাবনমূলক উত্তরের উপযোগী মানসম্মত ভাষা।'
      : 'ভাষার ধরন: একদম সহজ, প্রাঞ্জল ও শিক্ষার্থী-বান্ধব ভাষা, যেন দুর্বল শিক্ষার্থীও শিক্ষকের সাহায্য ছাড়াই সহজে বুঝতে পারে।';

    const includedSections: string[] = [];
    const isStemOrDiagramSubject = !['bangla_1st', 'bangla_2nd', 'english_1st', 'english_2nd'].includes(category);
    if (!isStemOrDiagramSubject) {
      includedSections.push('• বাংলা ও ইংরেজি বিষয়ের ক্ষেত্রে তাদের নিজস্ব NCTB সিলেবাস, গদ্য/পদ্য/ব্যাকরণ/Grammar কাঠামো ও বোর্ড মানবন্টন শতভাগ অনুসরণ করে লেকচার শিট তৈরি করবে (অপ্রয়োজনীয় বিজ্ঞান চিত্র দেবে না)।');
    } else if (!nOpts || nOpts.includeDiagrams !== false) {
      includedSections.push('• প্রতিটি টপিক, শিরোনাম বা আলাদা মূল প্যারায় অবশ্যই একটি করে পাঠ্যবইয়ের অরিজিনাল সাদা ব্যাকগ্রাউন্ডযুক্ত SVG চিত্র (<svg viewBox="0 0 380 230" width="320" fill="none" style="background:#ffffff;">...</svg>) অথবা [চিত্র: পাঠ্যবইয়ের চিত্রের স্পষ্ট বিবরণ] যুক্ত করবে। বিশেষ করে বিজ্ঞান ও গণিতের প্রতিটি চিত্রে পাঠ্যবইয়ের মতো বিভিন্ন অংশে সোজা দাগ/রেখা (pointer line) টেনে প্রতিটি অংশের প্রকৃত বাংলা নাম স্পষ্টভাবে লিখে দেখাবে (শুধু A, B, C, D নয়) এবং নিচে ক্যাপশন দেবে। কোনো কাল্পনিক ডায়াগ্রাম আঁকবে না; প্রথম এলিমেন্ট অবশ্যই <rect x="0" y="0" width="380" height="230" fill="#ffffff"/> হবে।');
    }
    if (!nOpts || nOpts.includeRealLifeExamples !== false) {
      includedSections.push('• প্রতিটি মূল ধারণার সাথে বাস্তব জীবনের ও বিজ্ঞানসম্মত উদাহরণ পরিষ্কার অনুচ্ছেদ বা সবুজ বর্ডার বক্সে যুক্ত করবে।');
    }
    if (!nOpts || nOpts.includeFormulasBox !== false) {
      includedSections.push('• মূল সূত্র, এস.আই একক, মাত্রা ও মনে রাখার শর্টকাট টিপস আলাদা হাইলাইটেড বক্সে দেবে।');
    }
    if (!nOpts || nOpts.includeComparisonTable !== false) {
      includedSections.push('• গুরুত্বপূর্ণ পার্থক্য বা শ্রেণিবিভাগ পরিচ্ছন্ন HTML <table> ছক আকারে উপস্থাপন করবে।');
    }
    if (!nOpts || nOpts.includeSolvedProblems !== false) {
      includedSections.push('• বোর্ড মানের সমাধানকৃত গাণিতিক/প্রয়োগমূলক সমস্যা (দেওয়া আছে → সূত্র → হিসাব → উত্তর) এবং শেষে অনুশীলনের জন্য ২–৩টি বাড়ির কাজ যুক্ত করবে।');
    }
    if (!nOpts || nOpts.includeBoardMistakes !== false) {
      includedSections.push('• বোর্ড পরীক্ষায় শিক্ষার্থীরা যে সাধারণ ভুলগুলো করে ও তা এড়ানোর সতর্কতা আলাদা অনুচ্ছেদে উল্লেখ করবে।');
    }

    prompt = `তুমি বাংলাদেশের জাতীয় শিক্ষাক্রম ও পাঠ্যপুস্তক বোর্ড (NCTB)-এর একজন শীর্ষস্থানীয় অভিজ্ঞ শ্রেণিশিক্ষক ও খ্যাতনামা পাঠ্যবই সম্পাদক।
শিক্ষার্থীরা যেন এই লেকচার শিট পড়েই সম্পূর্ণ বিষয়টি স্পষ্টভাবে বুঝে যায় এবং আর কোনো বই বা শিক্ষকের দ্বারস্থ হতে না হয়—সেভাবে বোর্ড পরীক্ষার সবচেয়ে গুরুত্বপূর্ণ টপিক, প্রশ্ন ও পাঠ্যবইয়ের অরিজিনাল চিত্রকে সর্বোচ্চ গুরুত্ব দিয়ে একটি মানব-লিখিত মানসম্পন্ন, স্বয়ংসম্পূর্ণ ও প্রিন্ট-উপযোগী লেকচার শিট রচনা করো।
প্রতিষ্ঠান: "টপ গ্রেড টিউটোরিয়ালস"
শ্রেণি: ${input.className || 'সাধারণ'} শ্রেণি
বিষয়: ${input.subject || 'সাধারণ'}
${input.chapter ? `অধ্যায়/পরিচ্ছেদ: ${input.chapter}` : ''}
${focusLine}
${input.topicPrompt ? `শিক্ষকের বিশেষ নির্দেশনা: "${input.topicPrompt}"` : ''}
কন্টেন্টের ধরণ: ${styleDesc}
নোটের ব্যাপ্তি: ${lengthLine}
${sheetFocusLine}
${toneLine}

অবশ্যই অন্তর্ভুক্ত করতে হবে:
${includedSections.join('\n')}

কঠোর ও অলঙ্ঘনীয় নিয়মাবলী (১০০% বাধ্যতামূলক):
${notesRuleBySubject}
২. AI-এর মতো কোনো কৃত্রিম ভূমিকা বা সম্ভাষণ ("অবশ্যই", "নিচে দেওয়া হলো", "আশা করি...") বা দায়সারা সংক্ষেপণ ("ইত্যাদি অনেক কিছু", "...") রাখবে না—সরাসরি প্রিন্ট-যোগ্য পরিচ্ছন্ন পাঠ্য শুরু করো।
৩. প্রতিটি টপিক অবশ্যই আলাদা আলাদা পরিচ্ছন্ন প্যারাগ্রাফে (<p>...</p>) সাজাবে (টপিক শিরোনাম আলাদা <p>, সংজ্ঞা ও ব্যাখ্যা আলাদা <p>, উদাহরণ ও সমাধান আলাদা <p>, টিপস আলাদা <p>)—কখনোই একাধিক টপিক বা সব তথ্য একসাথে এক প্যারায় গাদাগাদি করবে না। কাঁচা মার্কডাউন শিরোনাম (#, ##) বা * ব্যবহার করবে না; গুরুত্বপূর্ণ শিরোনাম হাইলাইট করতে <strong>...</strong> ও পরিষ্কার HTML <p>, <table> ব্যবহার করবে।
৪. প্রমিত বাংলা এবং বৈজ্ঞানিক/গাণিতিক চিহ্নের সঠিক রূপ ($...$ এবং $...$ KaTeX সহ) ব্যবহার করো।`;
  }

  const isEngMode = category === 'english_1st' || category === 'english_2nd';
  const appendedStandards = isQuestionsMode
    ? getQuestionStandardsPrompt({
        subject: input.subject,
        count: input.totalQuestions,
        difficulty: input.difficulty || 'mixed',
        includeDiagramSvgSchema: false,
        isEnglish: isEngMode,
      })
    : getSheetStandardsPrompt(input.subject);

  const { mediaParts: expandRefMedia, referenceNote: expandRefNote } = await resolveReferenceMediaParts(input.referencePdfUrls, input.referenceTitles);
  prompt = `${prompt}${expandRefNote}\n\n${appendedStandards}`;
  const expandPromptParts: any = expandRefMedia.length > 0
    ? [{ text: prompt }, ...expandRefMedia]
    : prompt;

  const availableKeys = getAvailableApiKeys();
  const candidateModels = Array.from(
    new Set(
      isQuestionsMode
        ? ['googleai/gemini-flash-latest', 'googleai/gemini-3-flash-preview', ...CANDIDATE_MODELS]
        : ['googleai/gemini-flash-latest', 'googleai/gemini-3-flash-preview', ...CANDIDATE_MODELS]
    )
  );

  let rawText = '';
  for (const key of availableKeys) {
    for (const model of candidateModels) {
      try {
        const client = createAiClient(key, model);
        const resp = await generateWithTimeout(
          client,
          {
            model,
            prompt: expandPromptParts,
            config: {
              maxOutputTokens: isQuestionsMode ? 12288 : 24576,
              temperature: isQuestionsMode ? 0.78 : 0.25,
              ...(isQuestionsMode ? { topP: 0.95 } : {}),
            },
          },
          isQuestionsMode ? 25000 : 45000
        );
        rawText = resp.text?.trim() || '';
        if (rawText) break;
      } catch (err) {}
    }
    if (rawText) break;
  }

  if (!rawText) {
    throw new Error('কন্টেন্ট জেনারেট করা সম্ভব হয়নি। পুনরায় চেষ্টা করুন।');
  }

  if (!isQuestionsMode) {
    let cleanedNotes = sanitizeRichLectureText(rawText);
    const fixInlineSvg = (svgBlock: string): string => {
      let fixedSvg = svgBlock;
      if (!/viewBox=/i.test(fixedSvg)) {
        fixedSvg = fixedSvg.replace(/<svg\b/i, '<svg viewBox="0 0 380 230"');
      }
      if (/\bfill\s*=/i.test(fixedSvg.match(/<svg[^>]*>/i)?.[0] || '')) {
        fixedSvg = fixedSvg.replace(/(<svg[^>]*?)\bfill\s*=\s*["'][^"']*["']/i, '$1fill="none"');
      } else {
        fixedSvg = fixedSvg.replace(/<svg\b/i, '<svg fill="none"');
      }
      fixedSvg = fixedSvg.replace(/<rect\b([^>]*?)(\/?>)/gi, (m, attrs, close) => {
        let nextAttrs = attrs;
        if (/\bfill\s*=\s*["']\s*(?:#000|#000000|#111|#0f172a|black|currentColor)\s*["']/i.test(nextAttrs)) {
          nextAttrs = nextAttrs.replace(/\bfill\s*=\s*["'][^"']*["']/i, 'fill="#ffffff"');
        } else if (!/\bfill\s*=/i.test(nextAttrs)) {
          nextAttrs += ' fill="#ffffff"';
        }
        if (!/\bstroke\s*=/i.test(nextAttrs) && !/width\s*=\s*["']100%["']/i.test(nextAttrs)) {
          nextAttrs += ' stroke="#1e293b" stroke-width="1.5"';
        }
        return `<rect${nextAttrs}${close}`;
      });
      fixedSvg = fixedSvg.replace(/<(path|polygon|ellipse|circle)\b([^>]*?)(\/?>)/gi, (m, tag, attrs, close) => {
        let nextAttrs = attrs;
        const isSmallDot = tag.toLowerCase() === 'circle' && /\br\s*=\s*["']?[1-5](?:\.\d+)?["']?/i.test(nextAttrs);
        if (!isSmallDot) {
          if (/\bfill\s*=\s*["']\s*(?:#000|#000000|black|currentColor)\s*["']/i.test(nextAttrs)) {
            nextAttrs = nextAttrs.replace(/\bfill\s*=\s*["'][^"']*["']/i, 'fill="none"');
          } else if (!/\bfill\s*=/i.test(nextAttrs)) {
            nextAttrs += ' fill="none"';
          }
          if (!/\bstroke\s*=/i.test(nextAttrs)) {
            nextAttrs += ' stroke="#1e293b" stroke-width="1.6"';
          }
        }
        return `<${tag}${nextAttrs}${close}`;
      });
      fixedSvg = fixedSvg.replace(/<text\b([^>]*?)>/gi, (m, attrs) => {
        if (!/\bfill\s*=/i.test(attrs)) {
          return `<text${attrs} fill="#0f172a">`;
        }
        return m;
      });
      if (!/<rect[^>]*width=["'](?:100%|380|360)["'][^>]*fill=["']#ffffff["']/i.test(fixedSvg)) {
        fixedSvg = fixedSvg.replace(/(<svg[^>]*>)/i, '$1<rect x="0" y="0" width="100%" height="100%" fill="#ffffff"/>');
      }
      return fixedSvg;
    };

    // Replace inline SVGs; if an inline SVG is trivial/empty, regenerate via dedicated textbook illustrator
    const regenJobs: Array<{ placeholder: string; desc: string }> = [];
    let jobIdx = 0;

    const isBioSubject = isBiologySubject(input.subject || '');
    const diagramImgStyle = isBioSubject
      ? 'max-width: 340px; width: 100%; height: auto; display: inline-block; border: none; padding: 0; background: #FFFFFF;'
      : 'max-width: 340px; width: 100%; height: auto; display: inline-block; border: 1px solid #cbd5e1; border-radius: 6px; padding: 4px; background: #ffffff;';

    cleanedNotes = cleanedNotes.replace(/<svg\b[\s\S]*?<\/svg>/gi, (svgBlock, offset) => {
      const fixedRaw = fixInlineSvg(svgBlock);
      const fixedSvg = isBioSubject ? sanitizeBiologySvg(fixedRaw) : fixedRaw;
      if (isDetailedDiagramSvg(fixedSvg)) {
        const dataUri = svgToDataUri(fixedSvg);
        return `<div class="lecture-diagram-card" style="margin: 8px auto; text-align: center;"><img src="${dataUri}" alt="পাঠ্যবইয়ের চিত্র" style="${diagramImgStyle}" /></div>`;
      }
      const afterText = cleanedNotes.slice(offset + svgBlock.length, offset + svgBlock.length + 220).replace(/<[^>]+>/g, ' ');
      const capMatch = afterText.match(/চিত্র[^:\n]*:\s*([^\n।]+)/i);
      const desc = (capMatch?.[1] || input.chapter || input.subject || '').trim();
      if (!desc) return '';
      const placeholder = `__DIAG_REGEN_${jobIdx++}__`;
      regenJobs.push({ placeholder, desc });
      return placeholder;
    });

    const allowDiagramSubject = !['bangla_1st', 'bangla_2nd', 'english_1st', 'english_2nd'].includes(category);
    if (allowDiagramSubject && (!input.noteOptions || input.noteOptions.includeDiagrams !== false)) {
      cleanedNotes = cleanedNotes.replace(/\[\s*চিত্র\s*[:ঃ-]\s*([^\]]+)\]/gi, (_, desc) => {
        const cleanDesc = String(desc || '').trim();
        if (!cleanDesc) return '';
        const placeholder = `__DIAG_REGEN_${jobIdx++}__`;
        regenJobs.push({ placeholder, desc: cleanDesc });
        return placeholder;
      });
    }

    // Ensure every topic heading in Science/Math/non-language lecture notes has a textbook diagram
    if (allowDiagramSubject && (!input.noteOptions || input.noteOptions.includeDiagrams !== false)) {
      const headingRegex = /<(?:p|h[2-5])[^>]*>\s*<strong>\s*([০-৯0-9]+\.[০-৯0-9]+[^<]{3,80}|[০-৯0-9]+\s*[।.)]\s*[^<]{4,80})\s*<\/strong>\s*<\/(?:p|h[2-5])>/gi;
      const insertions: Array<{ pos: number; desc: string }> = [];
      let hm: RegExpExecArray | null;
      while ((hm = headingRegex.exec(cleanedNotes)) !== null) {
        if (regenJobs.length + insertions.length >= 8) break;
        const afterPos = hm.index + hm[0].length;
        const nextHeadingOffset = cleanedNotes.slice(afterPos).search(/<(?:p|h[2-5])[^>]*>\s*<strong>\s*[০-৯0-9]+/i);
        const sectionSlice = nextHeadingOffset !== -1
          ? cleanedNotes.slice(afterPos, afterPos + nextHeadingOffset)
          : cleanedNotes.slice(afterPos, afterPos + 900);
        const alreadyHasDiagram = /lecture-diagram-card|__DIAG_REGEN_|<img\b/i.test(sectionSlice);
        if (!alreadyHasDiagram) {
          const insertPos = afterPos + Math.min(sectionSlice.length, 450);
          const nextCloseP = cleanedNotes.indexOf('</p>', afterPos);
          const safePos = (nextCloseP !== -1 && nextCloseP < afterPos + 900) ? nextCloseP + 4 : afterPos;
          insertions.push({ pos: safePos, desc: hm[1].trim() });
        }
      }
      // Apply insertions from back to front so indices stay valid
      for (let k = insertions.length - 1; k >= 0; k--) {
        const ins = insertions[k];
        const placeholder = `__DIAG_REGEN_${jobIdx++}__`;
        regenJobs.push({ placeholder, desc: ins.desc });
        cleanedNotes = cleanedNotes.slice(0, ins.pos) + `\n${placeholder}\n` + cleanedNotes.slice(ins.pos);
      }
    }

    if (regenJobs.length > 0 && (!input.noteOptions || input.noteOptions.includeDiagrams !== false)) {
      await Promise.all(
        regenJobs.slice(0, 8).map(async (job) => {
          try {
            const genSvg = await generateAuthenticExamDiagramSvg(job.desc, input.subject || '', 'lecture');
            if (genSvg && isDetailedDiagramSvg(genSvg)) {
              const dataUri = svgToDataUri(genSvg);
              cleanedNotes = cleanedNotes.replace(
                job.placeholder,
                `<div class="lecture-diagram-card" style="margin: 8px auto; text-align: center;"><img src="${dataUri}" alt="${job.desc}" style="${diagramImgStyle}" /></div>`
              );
            } else {
              cleanedNotes = cleanedNotes.replace(job.placeholder, '');
            }
          } catch {
            cleanedNotes = cleanedNotes.replace(job.placeholder, '');
          }
        })
      );
    }
    regenJobs.forEach((job) => {
      cleanedNotes = cleanedNotes.replace(job.placeholder, '');
    });

    return cleanedNotes;
  }

  return cleanMarkdownSymbols(rawText);
}
