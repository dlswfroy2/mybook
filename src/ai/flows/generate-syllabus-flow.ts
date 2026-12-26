'use server';

import { createAiClient, getAvailableApiKeys, CANDIDATE_MODELS } from '@/ai/genkit';
import { resolveReferenceMediaParts } from '@/ai/question-standards';
import { getBoardItemsForSubject } from '@/lib/board-question-items';
import { getSubjectCategory } from '@/lib/subject-utils';
import type { SyllabusMarksItem, SyllabusMonthlyItem, SyllabusTermSection } from '@/lib/syllabus-data';

export interface GenerateNctbSyllabusInput {
  academicYear: string;
  classId: string;
  classLabel: string;
  subject: string;
  examName: string;
  availableChapters: string[];
  selectedChapters?: string[];
  timePeriod?: string;
  referencePdfUrls?: string[];
  referenceTitles?: string[];
  customInstruction?: string;
  calendarContext?: string;
}

export interface GenerateNctbSyllabusOutput {
  chapters: string[];
  chapterTopics: Record<string, string[]>;
  chapterComments: Record<string, string>;
  marksDistribution: SyllabusMarksItem[];
  totalMarks: number;
  questionStructureNote: string;
  monthlyPlan: SyllabusMonthlyItem[];
  termBreakdown: SyllabusTermSection[];
  aiSummary: string;
}

export async function generateNctbSyllabus(
  input: GenerateNctbSyllabusInput
): Promise<GenerateNctbSyllabusOutput> {
  const availableKeys = getAvailableApiKeys();
  if (!availableKeys || availableKeys.length === 0) {
    throw new Error('AI API কী পাওয়া যায়নি।');
  }

  const category = getSubjectCategory(input.subject || '');
  const boardItems = getBoardItemsForSubject(input.subject || '') || [];
  const boardPatternHint =
    boardItems.length > 0
      ? `\nবোর্ড প্রশ্নকাঠামো আইটেমসমূহ:\n${boardItems.map((b, i) => `  ${i + 1}. ${b.label} (${b.promptDirective})`).join('\n')}`
      : '';

  const chaptersListText =
    input.availableChapters.length > 0
      ? input.availableChapters.map((c, i) => `  ${i + 1}. ${c}`).join('\n')
      : 'পাঠ্যবইয়ের প্রচলিত অধ্যায়সমূহ (NCTB অনুযায়ী তালিকা তৈরি করুন)';

  const isSsc = input.classId === '10' || /এসএসসি|ssc|নির্বাচনী|টেস্ট/i.test(input.examName);

  const prompt = `তুমি বাংলাদেশ জাতীয় শিক্ষাক্রম ও পাঠ্যপুস্তক বোর্ড (NCTB) এবং শিক্ষা বোর্ডের একজন সিনিয়র কারিকুলাম ও প্রশ্নকাঠামো বিশেষজ্ঞ।

শিক্ষাবর্ষ (Session): ${input.academicYear}
শ্রেণি: ${input.classLabel} (${isSsc ? 'এসএসসি বোর্ড মান' : 'মাধ্যমিক শ্রেণি'})
বিষয়: ${input.subject}
পরীক্ষার নাম: ${input.examName}
${input.timePeriod ? `নির্ধারিত সময়সীমা: ${input.timePeriod}` : ''}
বিষয় ক্যাটাগরি: ${category}
${input.customInstruction?.trim() ? `বিশেষ নির্দেশনা: ${input.customInstruction.trim()}\n` : ''}${input.calendarContext?.trim() ? `\n【শিক্ষাবর্ষ ${input.academicYear} এর সরকারি ছুটি ও পরীক্ষার সময়সূচি — মাসভিত্তিক পাঠ-বিভাজনে অবশ্যই অনুসরণীয়】:\n${input.calendarContext.trim()}\n` : ''}
${Array.isArray(input.selectedChapters) && input.selectedChapters.length > 0
    ? `【বাধ্যতামূলক — শিক্ষক কর্তৃক নির্বাচিত অধ্যায়সমূহ (কঠোর নির্দেশনা)】:
শিক্ষক নিচের অধ্যায়গুলো নিজে সিলেক্ট করে দিয়েছেন। তোমাকে **১০০% শুধুমাত্র এই নির্বাচিত অধ্যায়গুলো নিয়েই** সিলেবাস, টপিক, মানবণ্টন, মাসভিত্তিক পরিকল্পনা এবং পরীক্ষাভিত্তিক বিভাজন (termBreakdown) তৈরি করতে হবে। এর বাইরে কোনো নতুন অধ্যায় যোগ করবে না এবং এই তালিকা থেকে কোনো অধ্যায় বাদও দেবে না:
${input.selectedChapters.map((c, i) => `  ${i + 1}. ${c}`).join('\n')}`
    : `এই বিষয়ের অনুমোদিত অধ্যায় তালিকা:
${chaptersListText}`}
${boardPatternHint}

কাজ:
১. ${input.academicYear} শিক্ষাবর্ষের "${input.examName}" পরীক্ষার জন্য NCTB জাতীয় পাঠ্যক্রম ও বোর্ড প্রশ্নকাঠামো অনুযায়ী একটি পূর্ণাঙ্গ ও বাস্তবসম্মত সিলেবাস তৈরি কর।
   - যদি পরীক্ষাটি "সম্পূর্ণ বছরের" বা "সকল পরীক্ষা" হয়, তবে শিক্ষাবর্ষের শুরু থেকে শেষ পর্যন্ত সবগুলো অধ্যায় অন্তর্ভুক্ত কর এবং "monthlyPlan"-এ পরীক্ষাভিত্তিক (১ম সাময়িক, অর্ধ-বার্ষিক, ২য় সাময়িক, বার্ষিক / প্রাক-নির্বাচনী, নির্বাচনী) পূর্ণাঙ্গ বছরব্যাপী বিভাজন দাও।
   - যদি কোনো সরকারি গেজেট বা সার্কুলার PDF সংযুক্ত থাকে, তবে **শতভাগ সেই গেজেট/PDF-এর নির্দেশনা, অধ্যায় তালিকা ও মানবণ্টন অনুসরণ করে** সিলেবাস তৈরি কর।
   - যদি পরীক্ষাটি "অর্ধ-বার্ষিক" বা "১ম সাময়িক" হয়, তবে বইয়ের প্রথমার্ধের প্রাসঙ্গিক অধ্যায়সমূহ বাছাই কর।
   - যদি "বার্ষিক", "প্রাক-নির্বাচনী", "নির্বাচনী (Test Exam)" বা "পূর্ণাঙ্গ এসএসসি বোর্ড সিলেবাস" হয়, তবে বোর্ড ও NCTB-এর পূর্ণাঙ্গ অধ্যায়সমূহ অন্তর্ভুক্ত কর।
   - "chapters" অ্যারেতে অবশ্যই উপরের অনুমোদিত অধ্যায় তালিকা থেকে হুবহু নাম ব্যবহার কর (যদি তালিকা দেওয়া থাকে)।
২. প্রতিটি নির্বাচিত অধ্যায়ের জন্য মূল টপিকসমূহ ("chapterTopics") এবং সংক্ষিপ্ত পাঠ-নির্দেশনা ("chapterComments") লিখবে।
৩. NCTB ও শিক্ষা বোর্ডের ${input.academicYear} সেশনের প্রশ্নকাঠামো অনুযায়ী "marksDistribution" (যেমন: সৃজনশীল ৭০, বহুনির্বাচনী ৩০ — অথবা ব্যবহারিক থাকলে ৫০+২৫+২৫, অথবা বাংলা ১ম/২য় ও ইংরেজি ১ম/২য়-এর প্রশ্ন নম্বরভিত্তিক পূর্ণাঙ্গ মানবণ্টন) এবং "totalMarks" নির্ধারণ কর।
৪. "questionStructureNote"-এ প্রশ্নের কাঠামো (কয়টি প্রশ্ন থাকবে, কয়টি উত্তর দিতে হবে, সময় কত) স্পষ্ট করে লিখ।
৫. 【সময়সীমা ও পরীক্ষা অনুযায়ী কঠোর নিয়ম — অত্যন্ত গুরুত্বপূর্ণ】:
   - **মাসভিত্তিক পাঠ-বিভাজন ("monthlyPlan") তৈরির কঠোর নিয়ম:**
     * প্রতিটি মাসের জন্য **আলাদা আলাদা সারি** তৈরি করবে (যেমন: "জানুয়ারি", "ফেব্রুয়ারি", "মার্চ" — কখনোই দুই মাস মিলিয়ে এক সারি লিখবে না)।
     * **পরীক্ষার আগেই সিলেবাস শেষ:** যে মাসে কোনো পরীক্ষা (১ম সাময়িক, অর্ধ-বার্ষিক/প্রাক-নির্বাচনী, নির্বাচনী, বার্ষিক) নির্ধারিত আছে, সেই পরীক্ষার সিলেবাস অবশ্যই পরীক্ষার শুরুর তারিখের আগেই (আগের মাসে বা ঐ মাসের পরীক্ষার আগের অংশে) সম্পন্ন করতে হবে।
     * "focus" লেখায় কখনোই "(আনুমানিক ... কর্মদিবস)" বা কর্মদিবসের সংখ্যা লিখবে না।
     * **ছুটির তালিকা ও কর্মদিবস অনুসরণ:** উপরের সরকারি ছুটির তালিকা অনুযায়ী যে মাসে দীর্ঘ ছুটি/অবকাশ (যেমন রমজান/ঈদ/গ্রীষ্মকালীন/দুর্গাপূজা/শীতকালীন ছুটি) বা পরীক্ষা রয়েছে, সে মাসে কম অধ্যায় বা শুধু রিভিশন রাখবে, এবং ডিসেম্বর বা সম্পূর্ণ ছুটির মাসে নতুন অধ্যায় দেবে না।
   - নির্বাচিত পরীক্ষা ("${input.examName}") যদি কোনো **নির্দিষ্ট সাময়িক বা অর্ধ-বার্ষিক পরীক্ষা** হয় (যেমন: "১ম সাময়িক", "অর্ধ-বার্ষিক", "২য় সাময়িক", "প্রাক-নির্বাচনী"):
     * "monthlyPlan" শুধুমাত্র ওই পরীক্ষার শুরুর আগের মাসগুলো পর্যন্ত রাখবে (কখনোই পরীক্ষার পরের মাস বা পুরো ১২ মাসে ছড়িয়ে দেবে না!)।
     * "termBreakdown"-এ শুধুমাত্র এই একটি পরীক্ষার (${input.examName}) তথ্যই রাখবে (অন্য পরীক্ষা বা বার্ষিক পরীক্ষা যোগ করবে না)।
   - শুধুমাত্র যদি "সম্পূর্ণ বছরের সমন্বিত সিলেবাস (সকল পরীক্ষা)", "বার্ষিক পরীক্ষা" বা "পূর্ণাঙ্গ এসএসসি" হয়, তবেই পুরো শিক্ষাবর্ষ (জানুয়ারি–ডিসেম্বর) জুড়ে "monthlyPlan" এবং "termBreakdown"-এ (১ম সাময়িক, ২য় সাময়িক / অর্ধ-বার্ষিক, বার্ষিক / নির্বাচনী) আলাদা আলাদা ভাগ করে দেবে।

Output strictly in valid JSON (no markdown backticks):
{
  "chapters": ["অধ্যায়ের হুবহু নাম ১", "অধ্যায়ের হুবহু নাম ২"],
  "chapterTopics": {
    "অধ্যায়ের হুবহু নাম ১": ["টপিক ১", "টপিক ২", "টপিক ৩"]
  },
  "chapterComments": {
    "অধ্যায়ের হুবহু নাম ১": "এই অধ্যায়ে সূত্র, চিত্র ও অনুশীলনীর ওপর বিশেষ গুরুত্ব দিতে হবে"
  },
  "marksDistribution": [
    { "label": "সৃজনশীল অংশ (CQ)", "marks": 70, "details": "১১টি থেকে ৭টি প্রশ্নের উত্তর (৭ × ১০ = ৭০)" },
    { "label": "বহুনির্বাচনি অংশ (MCQ)", "marks": 30, "details": "৩০টি প্রশ্নের সবগুলোর উত্তর (৩০ × ১ = ৩০)" }
  ],
  "totalMarks": 100,
  "questionStructureNote": "পূর্ণমান ১০০, সময় ৩ ঘণ্টা (MCQ ৩০ মিনিট + CQ ২ ঘণ্টা ৩০ মিনিট)...",
  "monthlyPlan": [
    { "month": "জানুয়ারি", "chapters": ["অধ্যায়ের হুবহু নাম ১"], "focus": "মৌলিক ধারণা ও অনুশীলন" }
  ],
  "termBreakdown": [
    {
      "termName": "১ম সাময়িক পরীক্ষা",
      "chapters": ["অধ্যায়ের হুবহু নাম ১"],
      "topics": "মূল অধ্যায় ও অনুশীলনীর অংশ",
      "marksNote": "সৃজনশীল + বহুনির্বাচনি"
    },
    {
      "termName": "২য় সাময়িক / অর্ধ-বার্ষিক পরীক্ষা",
      "chapters": ["অধ্যায়ের হুবহু নাম ২"],
      "topics": "মূল অধ্যায় ও অনুশীলনীর অংশ",
      "marksNote": "পূর্ণমান ১০০"
    },
    {
      "termName": "বার্ষিক পরীক্ষা",
      "chapters": ["সকল অধ্যায়"],
      "topics": "সম্পূর্ণ বইয়ের পুনরালোচনা",
      "marksNote": "পূর্ণমান ১০০"
    }
  ],
  "aiSummary": "সিলেবাসের সংক্ষিপ্ত সারসংক্ষেপ..."
}`;

  const { mediaParts, referenceNote } = await resolveReferenceMediaParts(
    input.referencePdfUrls,
    input.referenceTitles
  );
  const promptParts: any =
    mediaParts.length > 0 ? [{ text: prompt + referenceNote }, ...mediaParts] : prompt + referenceNote;

  const candidateModels = Array.from(
    new Set([...CANDIDATE_MODELS, 'googleai/gemini-flash-latest', 'googleai/gemini-flash-lite-latest'])
  );

  let rawText = '';
  let lastError: any = null;

  for (const key of availableKeys) {
    const ai = createAiClient(key);
    for (const model of candidateModels) {
      try {
        const res = await ai.generate({ model, prompt: promptParts });
        if (res.text && res.text.trim()) {
          rawText = res.text.trim();
          break;
        }
      } catch (err) {
        lastError = err;
      }
    }
    if (rawText) break;
  }

  if (!rawText) {
    throw new Error(lastError?.message || 'AI সিলেবাস তৈরি করতে পারেনি।');
  }

  const clean = rawText.replace(/```(?:json)?|```/gi, '').trim();
  const s = clean.indexOf('{');
  const e = clean.lastIndexOf('}');
  const jsonSlice = s !== -1 && e > s ? clean.slice(s, e + 1) : clean;
  const parsed = JSON.parse(jsonSlice);

  const parsedChapters: string[] = Array.isArray(parsed?.chapters)
    ? parsed.chapters.map((c: any) => String(c || '').trim()).filter(Boolean)
    : [];
  const validChapters: string[] =
    Array.isArray(input.selectedChapters) && input.selectedChapters.length > 0
      ? input.selectedChapters
      : parsedChapters;

  return {
    chapters: validChapters,
    chapterTopics:
      parsed?.chapterTopics && typeof parsed.chapterTopics === 'object' ? parsed.chapterTopics : {},
    chapterComments:
      parsed?.chapterComments && typeof parsed.chapterComments === 'object' ? parsed.chapterComments : {},
    marksDistribution: Array.isArray(parsed?.marksDistribution) ? parsed.marksDistribution : [],
    totalMarks: Number(parsed?.totalMarks || 100),
    questionStructureNote: String(parsed?.questionStructureNote || ''),
    monthlyPlan: Array.isArray(parsed?.monthlyPlan) ? parsed.monthlyPlan : [],
    termBreakdown: Array.isArray(parsed?.termBreakdown) ? parsed.termBreakdown : [],
    aiSummary: String(parsed?.aiSummary || ''),
  };
}