'use server';

/**
 * @fileOverview Dedicated Answer Sheet & Solution AI Flow.
 * Strictly solves questions of any subject/class (CQ, MCQ, Short, Math, Science, English, Bangla)
 * from Question Bank selections, saved project files, chapter specs, pasted text, or scanned PDF/image pages.
 */

import { createAiClient, getAvailableApiKeys, CANDIDATE_MODELS } from '@/ai/genkit';
import { repairCorruptedLatex } from '@/lib/math-formatter';

export interface AnswerSheetQuestionItem {
  index: number;
  type?: 'creative' | 'mcq' | 'short' | 'other';
  text: string;
  boardTag?: string;
  imageUrl?: string;
}

export interface SolveAnswerSheetQuestionsInput {
  className: string;
  subject: string;
  chapter?: string;
  mcqStyle?: 'with_explanation' | 'key_only';
  questions: AnswerSheetQuestionItem[];
}

export interface SolveAnswerSheetFromImagesInput {
  className: string;
  subject: string;
  chapter?: string;
  mcqStyle?: 'with_explanation' | 'key_only';
  pageImages: string[];
  pageRangeLabel?: string;
}

export interface SolveAnswerSheetByChapterInput {
  className: string;
  subject: string;
  chapter: string;
  customInstruction?: string;
  mcqStyle?: 'with_explanation' | 'key_only';
}

export interface SolveAnswerSheetResult {
  success: boolean;
  solutionText: string;
  error?: string;
}

function getCoreSolverInstructions(mcqStyle: 'with_explanation' | 'key_only' = 'with_explanation'): string {
  const mcqRule =
    mcqStyle === 'key_only'
      ? `বহুনির্বাচনী (MCQ) উত্তরের নিয়ম: প্রতিটি MCQ-এর শুধু সঠিক অপশন ও উত্তর লিখো (যেমন: "উত্তর: (গ) $\\sqrt{2}$") — বাড়তি ব্যাখ্যা দিবে না।`
      : `বহুনির্বাচনী (MCQ) উত্তরের নিয়ম: প্রতিটি MCQ-এর সঠিক অপশন লিখে এক-দুই লাইনে সংক্ষিপ্ত ও নির্ভুল কারণ/হিসাব দেখাও (যেমন: "উত্তর: (গ) $\\frac{3}{4}$ — কারণ: ...")।`;

  return `তুমি একজন শীর্ষস্থানীয় সর্বজনীন অ্যাকাডেমিক পরীক্ষক ও “উত্তরপত্র বিশেষজ্ঞ AI”।
তোমার একমাত্র কাজ হলো প্রদত্ত যেকোনো শ্রেণি ও বিষয়ের প্রতিটি প্রশ্নের শতভাগ নির্ভুল, ধাপে ধাপে এবং বোর্ড ও পাঠ্যবই-মানের আদর্শ উত্তরপত্র তৈরি করা।

কঠোর নিয়মাবলী (অবশ্যই মেনে চলবে):
১. কোনো অপ্রয়োজনীয় ভূমিকা ("অবশ্যই", "নিচে উত্তর দেওয়া হলো", "আশা করি বুঝতে পেরেছেন") বা সমাপনী কথা লিখবে না। সরাসরি ১ম প্রশ্নের উত্তর থেকে শুরু করো।
২. কোনো প্রশ্নের সম্পূর্ণ লেখা নতুন করে কপি করবে না; শুধু প্রশ্নের মূল নম্বর (যেমন: "১ নং প্রশ্নের উত্তর:" বা MCQ-এর জন্য "১।") এবং সংক্ষিপ্ত রেফারেন্স দিয়ে সরাসরি নিখুঁত উত্তর দাও। প্রদত্ত কোনো প্রশ্ন বাদ দিবে না।
৩. সৃজনশীল (CQ) প্রশ্নের ক্ষেত্রে প্রতিটি উপ-প্রশ্ন (ক, খ, গ, ঘ) আলাদাভাবে শিরোনাম দিয়ে লিখবে:
   - ক (জ্ঞানমূলক - ১ নম্বর): এক বা দুই বাক্যে সরাসরি নির্ভুল তথ্য/সংজ্ঞা।
   - খ (অনুধাবনমূলক - ২ নম্বর): ১ম প্যারায় মূল উত্তর/জ্ঞান, ২য় প্যারায় প্রাসঙ্গিক কারণ/ব্যাখ্যা।
   - গ (প্রয়োগমূলক - ৩ নম্বর) ও ঘ (উচ্চতর দক্ষতা - ৪ নম্বর): গণিত/বিজ্ঞানের ক্ষেত্রে "দেওয়া আছে", প্রয়োজনীয় সূত্র/তত্ত্ব, ধাপ-বাই-ধাপ নির্ভুল হিসাব ও একক, এবং শেষে "সুতরাং / অতএব ... (উত্তর)" লিখবে; মানবিক/সাহিত্য বিষয়ে উদ্দীপকের সাথে পাঠ্যবইয়ের সাদৃশ্য-বৈসাদৃশ্য, যুক্তি ও সিদ্ধান্ত স্পষ্টভাবে প্যারা আকারে লিখবে।
৪. ${mcqRule}
৫. গাণিতিক, ভৌত ও রাসায়নিক সমীকরণ লেখার কঠোর নিয়ম:
   - সকল ভগ্নাংশ, বর্গমূল, ত্রিকোণমিতি, সূচক, লগারিদম, সমীকরণ ও প্রতীক অবশ্যই $...$ অথবা আলাদা লাইনে $$...$$ (LaTeX)-এর ভেতরে লিখবে। যেমন: $\\frac{a}{b}$, $\\sqrt{5}$, $\\sin^2\\theta + \\cos^2\\theta = 1$, $H_2SO_4$, $\\rightarrow$।
   - LaTeX ব্যাকস্ল্যাশ (যেমন \\frac, \\theta, \\right) যেন সম্পূর্ণ অক্ষত থাকে; সাধারণ টেক্সট অংশ পরিষ্কার বাংলা বা ইংরেজিতে লিখবে।
৬. ইংরেজি বিষয়ের ক্ষেত্রে (Passage MCQ, Question-Answer, Gap Filling/Cloze Test, Right Form of Verbs, Transformation, Narration, Punctuation, Writing): প্রতিটি আইটেম (a), (b), (c)... অনুসারে গ্রামাটিক্যাল ব্যাখ্যা/কারণসহ নির্ভুল উত্তর দিবে।
৭. মার্কডাউন প্রতীক (যেমন ###, ##, **, *) যথাসম্ভব এড়িয়ে চলো; এর বদলে স্পষ্ট বাংলা শিরোনাম ও <strong>...</strong> বা সাধারণ পরিচ্ছন্ন লাইন ব্যবহার করো।
৮. প্রতিটি হিসাব নিজে পুনরায় যাচাই করে নিশ্চিত হও যেন উত্তর শতভাগ সঠিক হয়।`;
}

function cleanSolutionOutput(raw: string): string {
  if (!raw) return '';
  let text = repairCorruptedLatex(raw.trim());

  // Remove accidental markdown code fences
  text = text.replace(/^```(?:html|markdown|text)?\s*/i, '').replace(/```\s*$/i, '').trim();

  // Convert markdown bold **text** safely outside $...$ math expressions
  const mathTokens: string[] = [];
  text = text.replace(/(\$\$[\s\S]+?\$\$|\$[^$\n]+?\$)/g, (m) => {
    const idx = mathTokens.length;
    mathTokens.push(m);
    return `\uE004M${idx}\uE005`;
  });

  text = text
    .replace(/^#{1,6}\s*(.+)$/gm, '<strong>$1</strong>')
    .replace(/\*\*([^*]+?)\*\*/g, '<strong>$1</strong>')
    .replace(/^[\*\-]\s+/gm, '• ')
    .replace(/\*/g, '');

  text = text.replace(/\uE004M(\d+)\uE005/g, (_, idx) => mathTokens[Number(idx)] ?? '');

  return text.trim();
}

async function generateWithTimeout(client: any, options: any, timeoutMs = 42000): Promise<any> {
  return Promise.race([
    client.generate(options),
    new Promise((_, reject) =>
      setTimeout(() => reject(new Error(`AI timeout after ${timeoutMs}ms`)), timeoutMs)
    ),
  ]);
}

async function runPromptWithFallback(promptParts: Array<{ text?: string; media?: { url: string } }>): Promise<string> {
  const keys = getAvailableApiKeys();
  let lastError = 'কোনো API কী পাওয়া যায়নি।';

  for (const key of keys) {
    for (const model of CANDIDATE_MODELS) {
      try {
        const client = createAiClient(key, model);
        const response = await generateWithTimeout(
          client,
          {
            model,
            prompt: promptParts,
            config: {
              temperature: 0.2,
              maxOutputTokens: 8192,
            },
          },
          42000
        );

        const text = response?.text || '';
        if (text && text.trim().length > 10) {
          return cleanSolutionOutput(text);
        }
        lastError = 'AI থেকে খালি উত্তর পাওয়া গেছে।';
      } catch (err: any) {
        const msg = String(err?.message || err || '');
        lastError = msg;
        if (msg.includes('404') || msg.includes('not found') || msg.includes('TIMEOUT') || msg.includes('timeout')) {
          continue;
        }
        if (msg.includes('429') || msg.includes('quota') || msg.includes('limit') || msg.includes('API key')) {
          break; // Try next API key
        }
      }
    }
  }

  throw new Error(`সমাধান তৈরি ব্যর্থ হয়েছে: ${lastError}`);
}

export async function solveAnswerSheetQuestions(
  input: SolveAnswerSheetQuestionsInput
): Promise<SolveAnswerSheetResult> {
  try {
    if (!input.questions || input.questions.length === 0) {
      return { success: false, solutionText: '', error: 'সমাধান করার জন্য কোনো প্রশ্ন পাওয়া যায়নি।' };
    }

    const promptParts: Array<{ text?: string; media?: { url: string } }> = [
      {
        text: `${getCoreSolverInstructions(input.mcqStyle || 'with_explanation')}

শ্রেণি: ${input.className}
বিষয়: ${input.subject}
${input.chapter ? `অধ্যায় / শিরোনাম: ${input.chapter}\n` : ''}
নিচে প্রদত্ত প্রতিটি প্রশ্নের (চিত্রসহ থাকলে চিত্র বিশ্লেষণ করে) ধারাবাহিক ও সম্পূর্ণ নির্ভুল উত্তরপত্র তৈরি করো:`,
      },
    ];

    for (const q of input.questions) {
      const typeLabel =
        q.type === 'creative'
          ? 'সৃজনশীল প্রশ্ন'
          : q.type === 'mcq'
          ? 'বহুনির্বাচনী (MCQ)'
          : q.type === 'short'
          ? 'সংক্ষিপ্ত/লিখিত প্রশ্ন'
          : 'প্রশ্ন';
      const tagStr = q.boardTag ? ` [${q.boardTag}]` : '';
      promptParts.push({
        text: `\n---\nপ্রশ্ন ${q.index} (${typeLabel})${tagStr}:\n${repairCorruptedLatex(q.text)}`,
      });
      if (q.imageUrl && (q.imageUrl.startsWith('data:image') || q.imageUrl.startsWith('http'))) {
        promptParts.push({ media: { url: q.imageUrl } });
      }
    }

    const solutionText = await runPromptWithFallback(promptParts);
    return { success: true, solutionText };
  } catch (err: any) {
    return {
      success: false,
      solutionText: '',
      error: err?.message || 'প্রশ্নগুলোর সমাধান তৈরি করা যায়নি।',
    };
  }
}

export async function solveAnswerSheetFromImages(
  input: SolveAnswerSheetFromImagesInput
): Promise<SolveAnswerSheetResult> {
  try {
    if (!input.pageImages || input.pageImages.length === 0) {
      return { success: false, solutionText: '', error: 'কোনো ছবি বা PDF পৃষ্ঠা পাওয়া যায়নি।' };
    }

    const promptParts: Array<{ text?: string; media?: { url: string } }> = [
      {
        text: `${getCoreSolverInstructions(input.mcqStyle || 'with_explanation')}

শ্রেণি: ${input.className}
বিষয়: ${input.subject}
${input.chapter ? `অধ্যায়: ${input.chapter}\n` : ''}${input.pageRangeLabel ? `পৃষ্ঠা: ${input.pageRangeLabel}\n` : ''}
নিচে দেওয়া স্ক্যান করা প্রশ্নপত্রের ছবি/পৃষ্ঠাগুলো মনোযোগ দিয়ে পড়ো। ছবিতে থাকা প্রতিটি প্রশ্ন (সৃজনশীল ক/খ/গ/ঘ, MCQ, সংক্ষিপ্ত, ইংরেজি বা গণিত/বিজ্ঞানের চিত্র ও সমীকরণসহ) ক্রমিক নম্বর অনুযায়ী একটিও বাদ না দিয়ে ধারাবাহিক ও নির্ভুল উত্তরপত্র তৈরি করো:`,
      },
    ];

    for (const imgUri of input.pageImages) {
      if (imgUri && imgUri.startsWith('data:image')) {
        promptParts.push({ media: { url: imgUri } });
      }
    }

    const solutionText = await runPromptWithFallback(promptParts);
    return { success: true, solutionText };
  } catch (err: any) {
    return {
      success: false,
      solutionText: '',
      error: err?.message || 'স্ক্যান করা ফাইল থেকে সমাধান তৈরি করা যায়নি।',
    };
  }
}

export async function solveAnswerSheetByChapter(
  input: SolveAnswerSheetByChapterInput
): Promise<SolveAnswerSheetResult> {
  try {
    if (!input.subject || !input.chapter) {
      return { success: false, solutionText: '', error: 'বিষয় ও অধ্যায় নির্বাচন করুন।' };
    }

    const customFocus = input.customInstruction?.trim()
      ? `\nবিশেষ নির্দেশনা / নির্দিষ্ট প্রশ্ন: ${input.customInstruction.trim()}`
      : `\nনির্দেশনা: বাংলাদেশের NCTB পাঠ্যবই ও বোর্ড পরীক্ষার সিলেবাস অনুযায়ী এই অধ্যায়ের অনুশীলনীর গুরুত্বপূর্ণ অংক/প্রশ্ন ও বোর্ড-মানের সৃজনশীল-সংক্ষিপ্ত প্রশ্নের আদর্শ উত্তরপত্র সাজিয়ে সমাধান দাও (প্রশ্ন সংক্ষেপে উল্লেখ করে সরাসরি পূর্ণাঙ্গ উত্তর দাও)।`;

    const promptParts: Array<{ text?: string; media?: { url: string } }> = [
      {
        text: `${getCoreSolverInstructions(input.mcqStyle || 'with_explanation')}

শ্রেণি: ${input.className}
বিষয়: ${input.subject}
অধ্যায়: ${input.chapter}${customFocus}`,
      },
    ];

    const solutionText = await runPromptWithFallback(promptParts);
    return { success: true, solutionText };
  } catch (err: any) {
    return {
      success: false,
      solutionText: '',
      error: err?.message || 'অধ্যায়ভিত্তিক উত্তরপত্র তৈরি করা যায়নি।',
    };
  }
}
