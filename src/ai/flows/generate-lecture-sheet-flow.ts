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

import { createAiClient, getAvailableApiKeys, CANDIDATE_MODELS } from '@/ai/genkit';
import { getSubjectCategory } from '@/lib/subject-utils';
import {
  getQuestionStandardsPrompt,
  getSheetStandardsPrompt,
  generateAuthenticExamDiagramSvg,
  isDetailedDiagramSvg,
  svgToDataUri,
  extractInlineSvgFromText,
} from '@/ai/question-standards';

/**
 * Executes an AI generation request with a strict timeout to prevent slow/hanging API models.
 */
async function generateWithTimeout(client: any, options: any, timeoutMs = 12000): Promise<any> {
  return Promise.race([
    client.generate(options),
    new Promise((_, reject) =>
      setTimeout(() => reject(new Error(`AI generation timed out after ${timeoutMs}ms`)), timeoutMs)
    ),
  ]);
}

export interface LectureTopicItem {
  topicNumber: string; // যেমন: "১.১", "১.২" ... "১.২০"
  topicTitle: string; // যেমন: "বাস্তব সংখ্যার ধারণা ও শ্রেণিবিন্যাস"
  detailedExplanation: string; // পাঠ্যবই অনুযায়ী বিস্তারিত ও গভীর ব্যাখ্যা
  examples?: Array<{ question: string; solution: string } | string>; // প্রতিটি টপিকের উদাহরণ ও সমাধান
}

export interface GenerateLectureSheetInput {
  className: string;
  subject: string;
  chapter: string;
  sheetType?: 'lecture_sheet' | 'creative' | 'model_test' | 'mcq' | 'answer_key';
  topic?: string;
  institutionName?: string;
  difficulty?: 'easy' | 'medium' | 'hard' | 'mixed';
}

export interface GenerateLectureSheetOutput {
  title: string;
  summary: string;
  topics?: LectureTopicItem[];
  keyConcepts: Array<{ heading: string; details: string }>;
  formulasOrRules?: string[];
  solvedExamples?: Array<{ question: string; solution: string }>;
  practiceTasks: string[];
  fullFormattedContent: string;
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

  let subjectSpecificRules = `১. পাঠ্যবইয়ের সম্পূর্ণ ও সকল টপিক কাভারেজ (১.১ থেকে ১.২০ বা তদূর্ধ্ব - অত্যন্ত বাধ্যতামূলক):
   - পাঠ্যবইয়ের সংশ্লিষ্ট অধ্যায়ে যতগুলো অনুচ্ছেদ বা টপিক রয়েছে (যেমন ১.১, ১.২, ১.৩, ১.৪ ... ১.১৫, ১.২০ বা তার বেশি যতগুলো টপিক পাঠ্যবইয়ে রয়েছে), তার সবকটি টপিক ক্রমানুসারে শুরু থেকে শেষ পর্যন্ত একে একে প্রতিটি অন্তর্ভুক্ত করতে হবে।
   - কোনো অবস্থাতেই কেবল ৩ থেকে ৫টি টপিক দিয়ে সংক্ষিপ্ত করবে না! যদি অধ্যায়ে ১০টি, ১৫টি বা ২০টি টপিক থাকে, তবে প্রতিটিই বিস্তারিত তালিকাভুক্ত করতে হবে।
   - প্রতিটি টপিকের অধীনে:
     * টপিকের সঠিক ক্রমিক নম্বর ও নাম
     * মূল বিষয়বস্তু, তত্ত্ব ও পুঙ্খানুপুঙ্খ সংজ্ঞা
     * প্রতিটি টপিকের জন্য বাস্তবধর্মী বা গাণিতিক উদাহরণ ও ধাপে ধাপে সমাধান
২. প্রশ্ন তৈরির ক্ষেত্রে নম্বরিং ও বিন্যাস নিয়ম:
   - সৃজনশীল প্রশ্ন: "সৃজনশীল প্রশ্ন ১" বা "উদ্দীপক:" এভাবে বাড়তি কোনো শিরোনাম লিখবে না! সরাসরি ধারাবাহিক নম্বর দিয়ে শুরু করবে (১। ... নিচে আলাদা লাইনে ক., খ., গ., ঘ.)।
   - সংক্ষিপ্ত প্রশ্ন: সরাসরি "১। ", "২। ", "৩। " ধারাবাহিক নম্বরে প্রশ্ন দিবে।
   - বহুনির্বাচনী প্রশ্ন (MCQ): সরাসরি "১। ", "২। " ধারাবাহিক নম্বরে প্রশ্ন ও ৪টি অপশন (ক), (খ), (গ), (ঘ) পাশাপাশি এক লাইনে সাজাবে।`;

  if (category === 'bangla_2nd') {
    subjectSpecificRules = `১. বাংলা ২য় পত্র (NCTB মূল ব্যাকরণ ও নির্মিতি বই অনুযায়ী) পূর্ণাঙ্গ ও বিস্তারিত কাভারেজ:
   - নির্বাচিত পরিচ্ছেদ/অধ্যায়ের ("${input.chapter}") মূল পাঠ্যবইয়ে থাকা প্রতিটি সংজ্ঞা, শ্রেণিবিভাগ, ব্যাকরণিক সূত্র/নিয়ম, ব্যতিক্রম, উদাহরণ ও প্রয়োগবিধি ধাপে ধাপে বিস্তারিত আলোচনা করবে।
   - যদি ব্যাকরণ অংশ হয় (যেমন: ধ্বনি, সন্ধি, সমাস, উপসর্গ, প্রত্যয়, কারক, বাচ্য, উক্তি, বাক্য, যতিচিহ্ন, বাগধারা, প্রতিশব্দ ইত্যাদি): প্রতিটি প্রকারভেদ, গঠনপ্রক্রিয়া, মনে রাখার কৌশল (Shortcut/Tips), পাঠ্যবইয়ের মূল উদাহরণ এবং বোর্ড পরীক্ষায় আসা নমুনা প্রশ্ন অনুশীলনীর জন্য অন্তর্ভুক্ত করবে।
   - যদি নির্মিতি অংশ হয় (যেমন: সারাংশ, সারমর্ম, ভাবসম্প্রসারণ, অনুচ্ছেদ, পত্র/আবেদনপত্র, সংবাদ প্রতিবেদন বা প্রবন্ধ): লেখার নিয়মাবলী, নম্বর বণ্টন, কাঠামো এবং ২-৩টি বোর্ড স্ট্যান্ডার্ড পূর্ণাঙ্গ নমুনা অন্তর্ভুক্ত করবে।
২. **সতর্কতা**: বাংলা ২য় পত্রে কোনো সৃজনশীল প্রশ্ন (উদ্দীপক + ক, খ, গ, ঘ) তৈরি করবে না!
৩. অনুশীলনী হিসেবে প্রাসঙ্গিক ব্যাকরণ MCQ (৪টি অপশন পাশাপাশি এক লাইনে) ও সংক্ষিপ্ত অনুশীলনী অন্তর্ভুক্ত করবে।`;
  } else if (category === 'bangla_1st') {
    subjectSpecificRules = `১. বাংলা ১ম পত্র (সাহিত্য) পূর্ণাঙ্গ কাভারেজ:
   - নির্বাচিত গদ্য/পদ্য/উপন্যাস/নাটকের ("${input.chapter}") জন্য লেখক/কবি পরিচিতি, পাঠ পরিচিতি, মূলভাব/নামকরণের সার্থকতা, গুরুত্বপূর্ণ শব্দার্থ ও টীকা এবং তাৎপর্যপূর্ণ চরণ/উক্তি বিশ্লেষণ অন্তর্ভুক্ত করবে।
   - বোর্ড মানের জ্ঞানমূলক ও অনুধাবনমূলক প্রশ্নোত্তর, এবং অনুশীলনের জন্য সাহিত্যিক দৃশ্যকল্পমূলক সৃজনশীল (১। উদ্দীপক + ক [১], খ [২], গ [৩], ঘ [৪]) ও MCQ (পাশাপাশি অপশনসহ) দেবে।
   - কোনো বিজ্ঞান বা জ্যামিতির কৃত্রিম চিত্র (SVG) দেবে না।`;
  } else if (category === 'english_1st') {
    subjectSpecificRules = `1. STRICT ENGLISH 1ST PAPER (NCTB) SYLLABUS COVERAGE:
   - Write the lecture sheet content in clear, textbook-accurate English (with concise Bengali word meanings for Vocabulary if helpful).
   - Include: Unit Overview & Summary, Key Vocabulary Table (Word, Meaning, Synonym, Antonym), Important Textual Passages/Themes, Comprehension Q&A, Information Transfer / Flow Chart practice, and Guided Writing tips/models (Paragraph/Story/Dialogue/Email).
   - NO Creative Question (ক, খ, গ, ঘ) format and NO science diagrams.`;
  } else if (category === 'english_2nd') {
    subjectSpecificRules = `1. STRICT ENGLISH 2ND PAPER (NCTB GRAMMAR & COMPOSITION) COVERAGE:
   - Cover every rule, sentence structure, tense/voice/narration/transformation formula, exception, and board exam trick for "${input.chapter}".
   - Provide rich, clear examples in English for each rule (plus brief Bengali rule clarification only where helpful for Class 6-10 students, or clear English explanations), followed by board-standard Practice Exercises (Gap filling, Right form of verbs, Changing sentences, Narration, Tag questions, Connectors, Punctuation, or Composition formats).
   - NO Creative Question (ক, খ, গ, ঘ) format and NO science diagrams.`;
  }

  const prompt = `তুমি বাংলাদেশের জাতীয় শিক্ষাক্রম ও পাঠ্যপুস্তক বোর্ড (NCTB)-এর একজন অত্যন্ত অভিজ্ঞ মাস্টার ট্রেইনার ও সেরা শিক্ষক।
প্রতিষ্ঠান: "${school}"
শ্রেণি: ${input.className} শ্রেণি
বিষয়: ${input.subject}
অধ্যায়/পরিচ্ছেদ: ${input.chapter}
শিটের ধরণ: ${typeDescription}
${topicText}

উপরের শ্রেণি, বিষয় ও অধ্যায়ের ওপর ভিত্তি করে শিক্ষার্থীদের জন্য একটি অত্যন্ত সমৃদ্ধ, ১০০% বোর্ড ও মূল পাঠ্যবই স্ট্যান্ডার্ড "${typeDescription}" তৈরি করো।

কঠোর ও অলঙ্ঘনীয় নিয়মাবলী:
${subjectSpecificRules}
৩. ভাষা হবে প্রাঞ্জল, নির্ভুল ও স্ট্যান্ডার্ড। কোনো অপ্রয়োজনীয় মার্কডাউন চিহ্ন (*, **, #, ## ইত্যাদি) ব্যবহার করবে না।

${getSheetStandardsPrompt(input.subject)}

Output must be in JSON format only (no markdown backticks):
{
  "title": "অধ্যায়ের আকর্ষণীয় মূল শিরোনাম",
  "summary": "অধ্যায়ের মূল প্রতিপাদ্য ও সারসংক্ষেপ",
  "topics": [
    {
      "topicNumber": "১.১",
      "topicTitle": "প্রথম টপিকের নাম",
      "detailedExplanation": "পাঠ্যবই অনুযায়ী এই টপিকের পুঙ্খানুপুঙ্খ সহজবোধ্য বিস্তারিত ব্যাখ্যা ও মূল সংজ্ঞা",
      "examples": [
        "উদাহরণ ১: সমস্যা ও ধাপে ধাপে সমাধান",
        "উদাহরণ ২: ব্যবহারিক বা গাণিতিক প্রয়োগ"
      ]
    },
    {
      "topicNumber": "১.২",
      "topicTitle": "দ্বিতীয় টপিকের নাম",
      "detailedExplanation": "পাঠ্যবই অনুযায়ী এই টপিকের বিস্তারিত আলোচনা",
      "examples": [
        "উদাহরণ ১: সমস্যা ও সমাধান"
      ]
    }
  ],
  "formulasOrRules": ["প্রয়োজনীয় সূত্র বা নিয়ম ১", "প্রয়োজনীয় সূত্র বা নিয়ম ২"],
  "practiceTasks": ["অনুশীলন কাজ ১", "অনুশীলন কাজ ২", "বাড়ির পড়া"],
  "fullFormattedContent": "প্রিন্ট করার জন্য সম্পূর্ণ পাঠ্য"
}`;

  const availableKeys = getAvailableApiKeys();
  const candidateModels = Array.from(
    new Set([
      ...CANDIDATE_MODELS,
      'googleai/gemini-flash-lite-latest',
      'googleai/gemini-flash-latest',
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
              maxOutputTokens: 16384,
              temperature: 0.15,
            },
          },
          30000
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

  try {
    const clean = rawText.replace(/```json|```/g, '').trim();
    const parsed = JSON.parse(clean) as GenerateLectureSheetOutput;
    return parsed;
  } catch {
    return {
      title: `${input.subject} - ${input.chapter}`,
      summary: cleanMarkdownSymbols(rawText),
      keyConcepts: [],
      practiceTasks: [],
      fullFormattedContent: cleanMarkdownSymbols(rawText),
    };
  }
}

export interface QuestionTypeCounts {
  creative?: number;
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
  mode?: 'questions' | 'notes';
  questionCounts?: QuestionTypeCounts;
  totalQuestions?: number;
  type?: 'bullet_points' | 'detailed' | 'qa' | 'formula_examples';
}

export interface AssistantQuestionItem {
  type: 'creative' | 'short' | 'mcq';
  subCategory: 'creative' | 'short' | 'mcq' | 'knowledge' | 'fillInBlanks';
  content: string;
  imageUrl?: string;
}

type QuestionSubCategory = 'creative' | 'short' | 'mcq' | 'knowledge' | 'fillInBlanks';

function stripAnswersFromText(txt: string): string {
  if (!txt) return '';
  return txt
    .replace(/\[\s*(?:সঠিক\s*উত্তর|উত্তরঃ?|উত্তর)[^\]]*\]/gi, '')
    .replace(/\(\s*(?:সঠিক\s*উত্তর|উত্তরঃ?|উত্তর)[^)]*\)/gi, '')
    .replace(/(?:সঠিক\s*উত্তর|উত্তরঃ?|উত্তর)\s*[:=]\s*[^\n]+/gi, '')
    .replace(/^[০-৯\d]+\s*[।.)]\s*/u, '')
    .trim();
}

function buildCategoryPrompt(
  subCat: QuestionSubCategory,
  batchCount: number,
  batchIndex: number,
  input: ExpandLectureContentInput,
  diffDesc: string
): string {
  const subj = input.subject || 'সাধারণ বিষয়';
  const category = getSubjectCategory(subj);
  const isEng = category === 'english_1st' || category === 'english_2nd';
  const isLanguage = isEng || category === 'bangla_1st' || category === 'bangla_2nd';
  const diagramCount = isLanguage ? 0 : Math.max(1, Math.round(batchCount * 0.4));

  const formatGuideMap: Record<QuestionSubCategory, string> = {
    creative:
      category === 'math'
        ? `শুধুমাত্র গণিত সৃজনশীল প্রশ্ন (CQ) তৈরি করবে। প্রতিটি প্রশ্নে বাস্তবসম্মত উদ্দীপক ও ঠিক ৩টি উপ-প্রশ্ন ক., খ., গ. থাকবে (ক [২], খ [৪], গ [৪], কোনো ঘ থাকবে না)। উদাহরণ content:\n"উদ্দীপকের তথ্য বা সমীকরণ...\\nক. ... [২]\\nখ. ... [৪]\\nগ. ... [৪]"`
        : category === 'bangla_2nd'
          ? `বাংলা ২য় পত্রের নির্মিতি ও রচনামূলক প্রশ্ন তৈরি করবে (যেমন: সারাংশ/সারমর্ম, ভাব-সম্প্রসারণ, অনুচ্ছেদ রচনা, ব্যক্তিগত পত্র / আবেদনপত্র, সংবাদ প্রতিবেদন বা প্রবন্ধ রচনার প্রশ্ন ও পূর্ণমান)। কোনো অবস্থাতেই সৃজনশীল (উদ্দীপক + ক, খ, গ, ঘ) তৈরি করবে না এবং উত্তর লিখবে না!`
          : category === 'bangla_1st'
            ? `বাংলা ১ম পত্রের (সাহিত্য) সৃজনশীল প্রশ্ন (CQ) তৈরি করবে। নির্বাচিত গদ্য/পদ্য/উপন্যাস/নাটকের মূলভাব ও চরিত্র অনুযায়ী সাহিত্যিক দৃশ্যকল্পমূলক উদ্দীপক এবং নিচে ক. [১] (পাঠ্য তথ্য/শব্দার্থ), খ. [২] (চরণ/উক্তি ব্যাখ্যা), গ. [৩] (সাদৃশ্য/বৈসাদৃশ্য প্রয়োগ), ঘ. [৪] (তুলনামূলক বিশ্লেষণ) থাকবে।`
            : category === 'english_1st'
              ? `Generate ONLY NCTB English 1st Paper Seen/Unseen Reading Passage Test items (a 150-220 word passage from the unit followed by MCQ / Comprehension Questions / Gap Filling — 100% in English, NO Bengali, NO answers, NO ক/খ/গ/ঘ).`
              : category === 'english_2nd'
                ? `Generate ONLY NCTB English 2nd Paper Composition items (CV with cover letter, Formal Application, Email, Paragraph, or Composition prompt with marks — 100% in English, NO Bengali, NO answers, NO ক/খ/গ/ঘ).`
                : `শুধুমাত্র সৃজনশীল প্রশ্ন (CQ) তৈরি করবে। প্রতিটি প্রশ্নের "content"-এ সরাসরি উদ্দীপক ("সৃজনশীল প্রশ্ন ১" বা "উদ্দীপক:" শিরোনাম ছাড়া) এবং নিচে আলাদা ৪টি লাইনে ক., খ., গ., ঘ. উপ-প্রশ্ন থাকবে। উদাহরণ content:\n"উদ্দীপকের দৃশ্যকল্প বা তথ্য...\\nক. জ্ঞানমূলক প্রশ্ন? [১]\\nখ. অনুধাবনমূলক প্রশ্ন? [২]\\nগ. প্রয়োগমূলক প্রশ্ন? [৩]\\nঘ. উচ্চতর দক্ষতামূলক প্রশ্ন? [৪]"`,
    short:
      category === 'english_1st'
        ? `Generate ONLY English 1st Paper Guided Writing / Information Transfer / Matching / Rearranging items (100% in English, no answers, no CQ, no MCQ).`
        : category === 'english_2nd'
          ? `Generate ONLY NCTB English 2nd Paper Board-Standard Grammar Items (e.g., Gap filling with/without clues, Right form of verbs, Narration, Transformation of sentences, Completing sentences, Tag questions, Suffix/Prefix, Connectors, Punctuation — 100% in English, NO answers).`
          : category === 'bangla_2nd'
            ? `বাংলা ২য় পত্রের নির্বাচিত পরিচ্ছেদ অনুযায়ী ব্যাকরণিক সংক্ষিপ্ত প্রশ্ন ও অনুশীলনী তৈরি করবে (যেমন: সন্ধি বিচ্ছেদ, ব্যাসবাক্যসহ সমাস নির্ণয়, উপসর্গ/প্রত্যয় নির্ণয়, কারক-বিভক্তি, বাচ্য/উক্তি/বাক্য রূপান্তর, বানান শুদ্ধিকরণ, এককথায় প্রকাশ বা বাগধারা দিয়ে বাক্য রচনা)। কোনো উত্তর নয়।`
            : `শুধুমাত্র সংক্ষিপ্ত প্রশ্ন তৈরি করবে (মান ২)। কোনো সৃজনশীল (ক,খ,গ,ঘ) বা বহুনির্বাচনি অপশন দিবে না এবং কোনো উত্তর লিখবে না।`,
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
    short: 'short',
    mcq: 'mcq',
    knowledge: 'short',
    fillInBlanks: 'short',
  };

  const standards = getQuestionStandardsPrompt({
    subject: subj,
    count: batchCount,
    difficulty: input.difficulty || 'mixed',
    includeDiagramSvgSchema: true,
    isEnglish: isEng,
    singleTypeOnly: singleTypeMap[subCat],
  });

  return `তুমি বাংলাদেশ জাতীয় শিক্ষাক্রম ও পাঠ্যপুস্তক বোর্ড (NCTB) ও NTRCA-এর সিনিয়র প্রশ্নপ্রণেতা।
শ্রেণি: ${input.className || '৯-১০'} শ্রেণি
বিষয়: ${subj}
${input.chapter ? `অধ্যায়: ${input.chapter}` : ''}
${input.topicPrompt ? `টপিক/নির্দেশনা: "${input.topicPrompt}"` : ''}
ব্যাচ নং: ${batchIndex + 1} (আগের ব্যাচের প্রশ্নগুলোর পুনরাবৃত্তি করবে না, নতুন ও বৈচিত্র্যপূর্ণ বোর্ড-মানের প্রশ্ন দিবে)

${diffDesc}

কঠোরতম নির্দেশনা:
- নিচের নির্দিষ্ট ধরনের প্রশ্ন **ঠিক ${batchCount}টি** তৈরি করবে (১টিও কম নয়, ১টিও বেশি নয়):
  ${formatGuideMap[subCat]}
${diagramCount > 0 ? `- এর মধ্যে **প্রায় ${diagramCount}টি প্রশ্ন চিত্রভিত্তিক** রাখবে এবং সেই প্রশ্নগুলোর "diagramDescription" ফিল্ডে পাঠ্যবই/বোর্ডের আসল চিত্রটির বিস্তারিত বিবরণ লিখবে (যেমন: হাইড্রার লম্বচ্ছেদ, ব্যাঙের ব্যবচ্ছেদ, সরল দোলক, ব্যাপন পরীক্ষা, বোর মডেল, তড়িৎ বর্তনী বা জ্যামিতিক চিত্র — কোন অংশে A, B, C, D বসবে তা স্পষ্ট উল্লেখসহ)। চিত্রের ভেতরে কোনো নাম/উত্তর থাকবে না, শুধু A, B, C, D।\n` : ''}- প্রতিটি প্রশ্নের "content"-এর শুরুতে কোনো ক্রমিক নম্বর ("১।", "২।") লিখবে না।
- কোনো অবস্থাতেই প্রশ্নের উত্তর বা উত্তরমালা লিখবে না।

${standards}

Output strictly in valid JSON format (no markdown backticks):
{
  "questions": [
    {
      "content": "প্রশ্নের সম্পূর্ণ পাঠ্য এখানে...",
      "diagramDescription": "যদি চিত্রভিত্তিক হয় তবে আসল চিত্রের বিস্তারিত বিবরণ ও A, B, C, D অংশ নির্দেশনা (নাহলে খালি রাখুন)"
    }
  ]
}`;
}

async function generateCategoryBatch(
  subCat: QuestionSubCategory,
  batchCount: number,
  batchIndex: number,
  input: ExpandLectureContentInput,
  diffDesc: string
): Promise<AssistantQuestionItem[]> {
  const prompt = buildCategoryPrompt(subCat, batchCount, batchIndex, input, diffDesc);
  const availableKeys = getAvailableApiKeys();
  const candidateModels = Array.from(
    new Set([
      ...CANDIDATE_MODELS,
      'googleai/gemini-flash-latest',
      'googleai/gemini-flash-lite-latest',
    ])
  );

  const catForMap = getSubjectCategory(input.subject || '');
  const mappedType: 'creative' | 'short' | 'mcq' =
    catForMap === 'bangla_2nd'
      ? (subCat === 'mcq' ? 'mcq' : 'short')
      : subCat === 'creative'
        ? 'creative'
        : subCat === 'mcq'
          ? 'mcq'
          : 'short';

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
              maxOutputTokens: 16384,
              temperature: 0.2,
            },
          },
          35000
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

  const sliced = parsedItems.filter(q => q && q.content).slice(0, batchCount);
  const results: Array<AssistantQuestionItem & { _diagDesc?: string }> = sliced.map((q: any) => {
    const rawContent = String(q.content || '');
    const extracted = extractInlineSvgFromText(rawContent);
    const rawInlineSvg = typeof q.diagramSvg === 'string' ? q.diagramSvg : (rawContent.match(/<svg[\s\S]*?<\/svg>/i)?.[0] || '');
    const validInlineUri = isDetailedDiagramSvg(rawInlineSvg) ? svgToDataUri(rawInlineSvg) : '';

    return {
      type: mappedType,
      subCategory: subCat,
      content: cleanMarkdownSymbols(stripAnswersFromText(extracted.text)),
      imageUrl: validInlineUri || undefined,
      _diagDesc: typeof q.diagramDescription === 'string' ? q.diagramDescription.trim() : '',
    };
  });

  // Generate real detailed textbook SVGs in parallel for diagram-based items (skip for language/literature subjects)
  const isLangSubj = catForMap === 'bangla_1st' || catForMap === 'bangla_2nd' || catForMap === 'english_1st' || catForMap === 'english_2nd';
  const needSvgIndices = isLangSubj
    ? []
    : results
        .map((item, idx) => ({ item, idx }))
        .filter(({ item }) => !item.imageUrl && item._diagDesc && item._diagDesc.length >= 4);

  for (let i = 0; i < needSvgIndices.length; i += 4) {
    const chunk = needSvgIndices.slice(i, i + 4);
    await Promise.all(
      chunk.map(async ({ item, idx }) => {
        const svg = await generateAuthenticExamDiagramSvg(item._diagDesc!, input.subject || '');
        if (svg) {
          results[idx].imageUrl = svgToDataUri(svg);
        }
      })
    );
  }

  return results.map(({ _diagDesc, ...rest }) => rest);
}

export async function generateAssistantQuestionsStructured(
  input: ExpandLectureContentInput
): Promise<{ questions: AssistantQuestionItem[] }> {
  const difficultyInstructions: Record<string, string> = {
    easy: `[সহজ মান (Easy Level)]: সকল প্রশ্ন সরাসরি পাঠ্যবই ভিত্তিক, মৌলিক সংজ্ঞা ও সরাসরি তথ্যের ওপর হতে হবে।`,
    medium: `[বোর্ড স্ট্যান্ডার্ড মধ্যম মান (Medium Level)]: NCTB বোর্ড ফাইনাল পরীক্ষার আদর্শ মান অনুযায়ী জ্ঞান, অনুধাবন ও প্রয়োগের সমন্বয়।`,
    hard: `[কঠিন মান (Hard Level)]: উচ্চতর চিন্তন দক্ষতা (HOTS), জটিল ও বিশ্লেষণধর্মী প্রশ্ন।`,
    mixed: `[বোর্ড স্ট্যান্ডার্ড মিশ্র মান (Mixed Level - কঠোরভাবে পালনীয়)]:
• প্রশ্ন সবসময় সহজমান ২০%, মধ্যমান ৩০% এবং কঠিনমান ৫০% বজায় রাখতে হবে এবং তৈরিকৃত প্রশ্ন বোর্ড পরীক্ষায় আসার সম্ভাবনা ১০০% নিশ্চিত করতে হবে।`,
  };
  const diffDesc = difficultyInstructions[input.difficulty || 'mixed'] || difficultyInstructions.mixed;

  const counts = input.questionCounts || {};
  const tasks: Array<{ subCat: QuestionSubCategory; targetCount: number; batchSize: number }> = [];

  if ((counts.creative || 0) > 0) tasks.push({ subCat: 'creative', targetCount: Number(counts.creative), batchSize: 8 });
  if ((counts.short || 0) > 0) tasks.push({ subCat: 'short', targetCount: Number(counts.short), batchSize: 15 });
  if ((counts.mcq || 0) > 0) tasks.push({ subCat: 'mcq', targetCount: Number(counts.mcq), batchSize: 15 });
  if ((counts.knowledge || 0) > 0) tasks.push({ subCat: 'knowledge', targetCount: Number(counts.knowledge), batchSize: 15 });
  if ((counts.fillInBlanks || 0) > 0) tasks.push({ subCat: 'fillInBlanks', targetCount: Number(counts.fillInBlanks), batchSize: 15 });

  if (tasks.length === 0 && (input.totalQuestions || 0) > 0) {
    tasks.push({ subCat: 'creative', targetCount: Number(input.totalQuestions), batchSize: 8 });
  }

  const allQuestions: AssistantQuestionItem[] = [];

  for (const task of tasks) {
    const batches: Array<{ batchCount: number; batchIndex: number }> = [];
    let remaining = task.targetCount;
    let bIdx = 0;
    while (remaining > 0) {
      const take = Math.min(remaining, task.batchSize);
      batches.push({ batchCount: take, batchIndex: bIdx++ });
      remaining -= take;
    }

    const batchResults: AssistantQuestionItem[][] = [];
    for (let i = 0; i < batches.length; i += 2) {
      const slice = batches.slice(i, i + 2);
      const res = await Promise.all(
        slice.map(b => generateCategoryBatch(task.subCat, b.batchCount, b.batchIndex, input, diffDesc))
      );
      batchResults.push(...res);
    }

    const combinedForCat = batchResults.flat().slice(0, task.targetCount);
    allQuestions.push(...combinedForCat);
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

  const styleDesc = typeDescriptions[input.type || 'bullet_points'] || 'সংক্ষিপ্ত ও সাজানো পয়েন্ট';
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
        const imgTag = q.imageUrl
          ? `\n<img src="${q.imageUrl}" alt="চিত্র" style="display:block;max-width:260px;max-height:170px;margin:6px auto;" />`
          : '';
        if (q.type === 'creative' && imgTag) {
          const subIdx = q.content.search(/\n\s*(?:ক|a)\s*[.)।]/i);
          if (subIdx > 0) {
            return `${num} ${q.content.slice(0, subIdx).trim()}${imgTag}\n${q.content.slice(subIdx).trim()}`;
          }
        }
        return `${num} ${q.content}${imgTag}`;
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
    const notesRuleBySubject =
      category === 'bangla_2nd'
        ? `১. বাংলা ২য় পত্র (NCTB মূল ব্যাকরণ ও নির্মিতি বই অনুযায়ী) পূর্ণাঙ্গ আলোচনা:
   - নির্বাচিত পরিচ্ছেদ/অধ্যায়ের ("${input.chapter || ''}") মূল পাঠ্যবইয়ে থাকা প্রতিটি সংজ্ঞা, শ্রেণিবিভাগ, ব্যাকরণিক নিয়ম, শর্ত ও ব্যতিক্রম, মনে রাখার সহজ কৌশল এবং বইয়ের মূল উদাহরণসমূহ ক্রমানুসারে বিস্তারিত আলোচনা করো।
   - যদি নির্মিতি অংশ হয় (অনুচ্ছেদ, সারাংশ/সারমর্ম, ভাবসম্প্রসারণ, পত্র, প্রতিবেদন, প্রবন্ধ), তবে লেখার নিয়ম ও কাঠামোসহ পূর্ণাঙ্গ বোর্ড-মানের নমুনা দাও।
   - কোনো সৃজনশীল (CQ) প্রশ্ন বা বিজ্ঞান/গণিতের সূত্র দেবে না।`
        : category === 'bangla_1st'
          ? `১. বাংলা ১ম পত্র (সাহিত্য) পূর্ণাঙ্গ লেকচার নোট:
   - নির্বাচিত গদ্য/পদ্য/সহপাঠের লেখক/কবি পরিচিতি, পাঠ পরিচিতি, মূলভাব, গুরুত্বপূর্ণ শব্দার্থ ও টীকা, তাৎপর্যপূর্ণ উক্তি/চরণের ব্যাখ্যা এবং বোর্ড মানের জ্ঞান ও অনুধাবনমূলক প্রশ্নোত্তর বিস্তারিত সাজাও।`
          : category === 'english_1st'
            ? `1. English 1st Paper (NCTB) Unit Lecture Notes:
   - Cover Unit summary, key vocabulary with meanings/synonyms/antonyms, important lines & theme analysis, and model Q&A in clear English.`
            : category === 'english_2nd'
              ? `1. English 2nd Paper (NCTB Grammar & Composition) Lecture Notes:
   - Cover every grammar rule, sentence structure, exception, shortcut tips, and plenty of board-standard examples & solved exercises for the selected topic.`
              : `১. পাঠ্যবইয়ের সম্পূর্ণ ও সকল টপিক কাভারেজ (১.১ থেকে ১.২০ বা তদূর্ধ্ব):
   - নির্বাচিত অধ্যায়ের জন্য NCTB মূল পাঠ্যবইয়ে যতগুলো ক্রমিক টপিক রয়েছে (যেমন অধ্যায় ১ হলে: ১.১, ১.২, ১.৩, ১.৪ ... ১.১৫, ১.২০ বা তার বেশি যতগুলো টপিক পাঠ্যবইয়ে রয়েছে), পাঠ্যবইয়ের ঠিক সেই ক্রমিক নম্বর ধরে প্রতিটি টপিক শুরু থেকে শেষ পর্যন্ত ক্রমানুসারে পুঙ্খানুপুঙ্খভাবে আলোচনা করতে হবে।
   - কোনো অবস্থাতেই কেবল ৩-৫টি টপিক দিয়ে সংক্ষিপ্ত করবে না। অধ্যায়ের সম্পূর্ণ সিলেবাসের প্রতিটি টপিক (১.১ থেকে ১.২০ বা তদূর্ধ্ব সবকটি) অবশ্যই অন্তর্ভুক্ত করতে হবে।
   - প্রতিটি টপিকের অধীনে:
     * টপিকের ক্রমিক নম্বর ও স্পষ্ট শিরোনাম (যেমন: ১.১ ...)
     * মূল তত্ত্ব, বিশদ আলোচনা ও সংজ্ঞা।
     * প্রতিটি টপিকের জন্য পর্যাপ্ত বাস্তবধর্মী বা গাণিতিক উদাহরণ ও তার সুস্পষ্ট সমাধান।`;

    prompt = `তুমি বাংলাদেশের জাতীয় শিক্ষাক্রম ও পাঠ্যপুস্তক বোর্ড (NCTB)-এর একজন অভিজ্ঞ মাস্টার ট্রেইনার ও সেরা শিক্ষক।
নিচের বিষয়ের ওপর ভিত্তি করে শিক্ষার্থীদের জন্য পাঠ্যবই স্ট্যান্ডার্ড পূর্ণাঙ্গ লেকচার শিট তৈরি করো।
প্রতিষ্ঠান: "টপ গ্রেড টিউটোরিয়ালস"
শ্রেণি: ${input.className || 'সাধারণ'} শ্রেণি
বিষয়: ${input.subject || 'সাধারণ'}
${input.chapter ? `অধ্যায়/পরিচ্ছেদ: ${input.chapter}` : ''}
টপিক/নির্দেশনা: "${input.topicPrompt || ''}"
কন্টেন্টের ধরণ: ${styleDesc}

কঠোর ও অলঙ্ঘনীয় নিয়মাবলী (১০০% বাধ্যতামূলক):
${notesRuleBySubject}
২. সরাসরি লেকচার শিটে বসানোর উপযোগী পরিচ্ছন্ন টেক্সট প্রদান করো। কোনো অপ্রয়োজনীয় ভূমিকা বা সম্ভাষণ রাখবে না, সরাসরি পাঠ্য বিষয় শুরু করো।
৩. কোনো অপ্রয়োজনীয় মার্কডাউন চিহ্ন (*, **, #, ## ইত্যাদি) ব্যবহার করবে না।
৪. প্রমিত বাংলা এবং বৈজ্ঞানিক/গাণিতিক চিহ্নের সঠিক রূপ ($ KaTeX $ সহ) ব্যবহার করো।`;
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

  prompt = `${prompt}\n\n${appendedStandards}`;

  const availableKeys = getAvailableApiKeys();
  const candidateModels = Array.from(
    new Set([
      ...CANDIDATE_MODELS,
      'googleai/gemini-flash-lite-latest',
      'googleai/gemini-flash-latest',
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
              maxOutputTokens: 12288,
              temperature: 0.15,
            },
          },
          25000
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

  return cleanMarkdownSymbols(rawText);
}
