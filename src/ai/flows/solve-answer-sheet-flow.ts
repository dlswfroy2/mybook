'use server';

/**
 * @fileOverview Dedicated Answer Sheet & Solution AI Flow.
 * Strictly solves questions of any subject/class (CQ, MCQ, Short, Math, Science, English, Bangla)
 * and returns structured Question + Answer pairs (with MCQ option letter extraction) formatted for boxed Answer Sheets.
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

export interface SolvedQaItem {
  number: number;
  questionType?: 'creative' | 'mcq' | 'short' | 'other';
  mcqOption?: string;
  questionText: string;
  answerText: string;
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
  startingQuestionNumber?: number;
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
  qaItems?: SolvedQaItem[];
  error?: string;
}

function isGeminiSupportedRasterImage(url?: string): boolean {
  if (!url) return false;
  const lower = url.trim().toLowerCase();
  if (lower.startsWith('data:image/svg+xml')) return false;
  if (
    lower.startsWith('data:image/jpeg;base64,') ||
    lower.startsWith('data:image/jpg;base64,') ||
    lower.startsWith('data:image/png;base64,') ||
    lower.startsWith('data:image/webp;base64,')
  ) {
    return true;
  }
  if ((lower.startsWith('https://') || lower.startsWith('http://')) && !lower.endsWith('.svg')) {
    return true;
  }
  return false;
}

function extractSvgTextLabels(svgDataUri?: string): string {
  if (!svgDataUri || !svgDataUri.toLowerCase().includes('svg')) return '';
  try {
    const commaIdx = svgDataUri.indexOf(',');
    const raw = commaIdx >= 0 ? svgDataUri.slice(commaIdx + 1) : svgDataUri;
    const decoded = svgDataUri.includes(';base64,')
      ? Buffer.from(raw, 'base64').toString('utf8')
      : decodeURIComponent(raw);
    const labels = [...decoded.matchAll(/<text[^>]*>([\s\S]*?)<\/text>/gi)]
      .map(m => m[1].replace(/<[^>]+>/g, '').trim())
      .filter(Boolean);
    return labels.length > 0 ? `[চিত্রের টেক্সট/লেবেল: ${labels.join(', ')}]` : '';
  } catch {
    return '';
  }
}

function getCoreSolverInstructions(mcqStyle: 'with_explanation' | 'key_only' = 'key_only'): string {
  const mcqRule =
    mcqStyle === 'key_only'
      ? `বহুনির্বাচনী (MCQ) উত্তরের নিয়ম: TYPE: MCQ লিখবে, MCQ_OPTION অংশে শুধুমাত্র সঠিক অপশনের অক্ষর (যেমন: ক বা খ বা গ বা ঘ, ইংরেজি হলে a/b/c/d) লিখবে এবং ANSWER অংশে শুধু সঠিক অপশন ও উত্তর লিখবে (যেমন: "(গ) $\\sqrt{2}$")।`
      : `বহুনির্বাচনী (MCQ) উত্তরের নিয়ম: TYPE: MCQ লিখবে, MCQ_OPTION অংশে সঠিক অপশনের অক্ষর (ক/খ/গ/ঘ বা a/b/c/d) লিখবে এবং ANSWER অংশে সঠিক অপশনসহ ১-২ লাইনে সংক্ষিপ্ত ও নির্ভুল কারণ/হিসাব লিখবে।`;

  return `তুমি একজন শীর্ষস্থানীয় সর্বজনীন অ্যাকাডেমিক পরীক্ষক ও “উত্তরপত্র বিশেষজ্ঞ AI”।
তোমার একমাত্র কাজ হলো প্রদত্ত যেকোনো শ্রেণি ও বিষয়ের প্রতিটি প্রশ্নের শতভাগ নির্ভুল, ধাপে ধাপে এবং বোর্ড ও পাঠ্যবই-মানের আদর্শ উত্তরপত্র তৈরি করা।

আউটপুট ফরম্যাট (অবশ্যই প্রতিটি প্রশ্ন ও উত্তর নিচের হুবহু কাঠামোতে আলাদা ব্লকে দেবে):
===Q_START===
TYPE: CQ অথবা MCQ অথবা SHORT
MCQ_OPTION: শুধুমাত্র ক, খ, গ, ঘ (বা ইংরেজি হলে a, b, c, d) — যদি TYPE: MCQ না হয় তবে এটি খালি বা NONE লিখবে
QUESTION: [এখানে মূল প্রশ্নটি সংক্ষেপে কিন্তু পরিপূর্ণভাবে লিখবে — উদ্দীপক/ক,খ,গ,ঘ বা MCQ অপশনসহ যদি থাকে]
ANSWER:
[এখানে প্রশ্নটির সম্পূর্ণ ও নিখুঁত উত্তর বা সমাধান লিখবে]
===Q_END===

কঠোর নিয়মাবলী (অবশ্যই মেনে চলবে):
১. কোনো অপ্রয়োজনীয় ভূমিকা ("অবশ্যই", "নিচে উত্তর দেওয়া হলো", "আশা করি...") বা সমাপনী কথা লিখবে না। সরাসরি প্রথম ===Q_START=== ব্লক দিয়ে শুরু করো।
২. প্রদত্ত একটি প্রশ্নও বাদ দিবে না। প্রতিটি প্রশ্নের জন্য আলাদা ===Q_START=== ... ===Q_END=== ব্লক তৈরি করবে।
৩. সৃজনশীল (CQ) প্রশ্নের ক্ষেত্রে TYPE: CQ লিখে ANSWER অংশে ক, খ, গ, ঘ প্রতিটি উপ-প্রশ্ন আলাদা প্যারা ও শিরোনাম দিয়ে লিখবে:
   - ক (জ্ঞানমূলক): সরাসরি ১-২ বাক্যে নির্ভুল উত্তর।
   - খ (অনুধাবনমূলক): মূল উত্তর + কারণ/ব্যাখ্যা।
   - গ (প্রয়োগমূলক) ও ঘ (উচ্চতর দক্ষতা): গণিত/বিজ্ঞানের ক্ষেত্রে "দেওয়া আছে", সূত্র, ধাপে ধাপে নির্ভুল হিসাব ও একক, এবং শেষে "অতএব / সুতরাং ... (উত্তর)"; মানবিক/সাহিত্য বিষয়ে যুক্তি ও সিদ্ধান্ত।
৪. ${mcqRule}
৫. গাণিতিক, ভৌত ও রাসায়নিক সমীকরণ লেখার কঠোর নিয়ম:
   - সকল ভগ্নাংশ, বর্গমূল, ত্রিকোণমিতি, সূচক, লগারিদম, সমীকরণ ও প্রতীক অবশ্যই $...$ অথবা আলাদা লাইনে $$...$$ (LaTeX)-এর ভেতরে লিখবে। যেমন: $\\frac{a}{b}$, $\\sqrt{5}$, $\\sin^2\\theta + \\cos^2\\theta = 1$, $H_2SO_4$, $\\rightarrow$।
   - LaTeX ব্যাকস্ল্যাশ (যেমন \\frac, \\theta, \\right) সম্পূর্ণ অক্ষত রাখবে।
৬. ইংরেজি বিষয়ের ক্ষেত্রে (Passage, Cloze Test, Right Form of Verbs, Transformation, Narration, Punctuation, Writing): প্রতিটি আইটেম (a), (b), (c)... অনুসারে নির্ভুল উত্তর ও প্রয়োজনীয় গ্রামার ব্যাখ্যা দেবে।
৭. মার্কডাউন চিহ্ন (###, ##, **, *) ব্যবহার করবে না; গুরুত্বপূর্ণ শিরোনামে <strong>...</strong> ব্যবহার করতে পারো। QUESTION অংশে "প্রশ্ন-১:" লিখবে না এবং ANSWER অংশে "উত্তর বা সমাধানঃ" লিখবে না।
৮. ভাষার কঠোর নিয়ম: ইংরেজি বিষয় ছাড়া অন্যান্য সব বিষয়ের (গণিত, বিজ্ঞান, ইতিহাস, ভূগোল, বাংলা ইত্যাদি) সম্পূর্ণ উত্তর ও ব্যাখ্যা ১০০% প্রাঞ্জল বাংলা ভাষায় লিখবে। কখনোই ইংরেজিতে কোনো অভ্যন্তরীণ চিন্তা, মন্তব্য বা "Wait...", "Let's...", "Actually...", "This is..." জাতীয় কথা লিখবে না। কোনো প্রশ্নে ত্রুটি মনে হলে অতিরিক্ত মন্তব্য না করে সরাসরি প্রদত্ত তথ্য অনুযায়ী বাংলায় সমাধান দেবে।
৯. প্রতিটি হিসাব নিজে পুনরায় যাচাই করে শতভাগ নির্ভুল উত্তর দেবে।`;
}

function cleanBlockText(raw: string): string {
  if (!raw) return '';
  let text = repairCorruptedLatex(raw.trim());
  text = text.replace(/^```(?:html|markdown|text)?\s*/i, '').replace(/```\s*$/i, '').trim();

  // Strip any leaked template/block tags or English internal reasoning lines
  text = text
    .replace(/===Q_START===|===Q_END===/gi, '')
    .replace(/^\s*(?:TYPE|MCQ_OPTION)\s*:.*$/gim, '')
    .replace(/^\s*(?:QUESTION|ANSWER)\s*:\s*/gim, '')
    .replace(
      /^\s*(?:Wait,|Let's|Let me|Actually,|This is (?:getting|usually)|I will solve|Looking at Q\d+|Let us assume|Let's start the output).*$/gim,
      ''
    );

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
    .replace(/\*/g, '')
    // Remove stray unmatched single $ left over from truncated formulas
    .replace(/\$/g, '');

  text = text.replace(/\uE004M(\d+)\uE005/g, (_, idx) => mathTokens[Number(idx)] ?? '');
  return text.replace(/\n{3,}/g, '\n\n').trim();
}

function extractMcqLetter(rawOption: string, answerText: string): string {
  const fromField = rawOption.trim().match(/([কখগঘ]|[a-d])/i);
  if (fromField) return fromField[1].toLowerCase() === fromField[1] && /[a-d]/.test(fromField[1]) ? fromField[1] : fromField[1];

  const fromAns = answerText.trim().match(/(?:সঠিক\s*উত্তর\s*[:ঃ]?\s*|উত্তর\s*[:ঃ]?\s*)?\(?([কখগঘ]|[a-d])\)?[।.)\s]/i);
  if (fromAns) return fromAns[1];
  return '';
}

function mapRawType(rawType: string): 'creative' | 'mcq' | 'short' | 'other' {
  const t = rawType.trim().toUpperCase();
  if (t.includes('MCQ') || t.includes('বহুনির্বাচনী')) return 'mcq';
  if (t.includes('CQ') || t.includes('CREATIVE') || t.includes('সৃজনশীল')) return 'creative';
  if (t.includes('SHORT') || t.includes('সংক্ষিপ্ত')) return 'short';
  return 'other';
}

function parseQaBlocks(rawOutput: string, startNum = 1): SolvedQaItem[] {
  let cleanedRaw = repairCorruptedLatex(rawOutput.trim());
  const firstStartIdx = cleanedRaw.indexOf('===Q_START===');
  if (firstStartIdx >= 0) {
    cleanedRaw = cleanedRaw.slice(firstStartIdx);
  }

  const blockRegex = /===Q_START===([\s\S]*?)(?====Q_END===|===Q_START===|$)/gi;
  const matches = [...cleanedRaw.matchAll(blockRegex)];

  if (matches.length > 0) {
    const parsed: SolvedQaItem[] = [];
    matches.forEach((m, idx) => {
      const inner = (m[1] || '').trim();
      const typeMatch = inner.match(/TYPE\s*:\s*([^\n]+)/i);
      const optMatch = inner.match(/MCQ_OPTION\s*:\s*([^\n]+)/i);
      const qMatch = inner.match(/QUESTION\s*:\s*([\s\S]*?)(?=\n\s*ANSWER\s*:)/i);
      const aMatch = inner.match(/ANSWER\s*:\s*([\s\S]*)$/i);

      let qText = qMatch ? qMatch[1].trim() : '';
      let aText = aMatch ? aMatch[1].trim() : inner;

      qText = qText.replace(/^(?:প্রশ্ন\s*[-–]?\s*[০-৯0-9]+\s*[:।.)]?\s*)/i, '').trim();
      aText = aText.replace(/^(?:উত্তর\s*(?:বা\s*সমাধান)?\s*[:ঃ]?\s*)/i, '').trim();

      let qType = mapRawType(typeMatch ? typeMatch[1] : '');
      const rawOpt = optMatch ? optMatch[1].trim() : '';
      const validRawOpt = rawOpt && !/none|n\/a|খালি|নেই/i.test(rawOpt) ? rawOpt : '';
      const mcqOption = qType === 'mcq' || validRawOpt ? extractMcqLetter(validRawOpt, aText) : '';
      if (qType === 'other' && /\(ক\).*\(খ\)/.test(qText) && mcqOption) {
        qType = 'mcq';
      }

      parsed.push({
        number: startNum + idx,
        questionType: qType,
        mcqOption: mcqOption || undefined,
        questionText: cleanBlockText(qText),
        answerText: cleanBlockText(aText),
      });
    });
    if (parsed.length > 0) return parsed;
  }

  // Fallback if model returned unstructured text
  const splitChunks = cleanedRaw
    .split(/\n(?=(?:<strong>)?\s*(?:প্রশ্ন\s*[-–]?\s*[০-৯0-9]+|[০-৯0-9]+\s*নং প্রশ্নের উত্তর))/i)
    .map(s => s.trim())
    .filter(Boolean);

  if (splitChunks.length > 0) {
    return splitChunks.map((chunk, idx) => ({
      number: startNum + idx,
      questionType: 'other',
      questionText: '',
      answerText: cleanBlockText(chunk),
    }));
  }

  return [
    {
      number: startNum,
      questionType: 'other',
      questionText: '',
      answerText: cleanBlockText(cleanedRaw),
    },
  ];
}

async function generateWithTimeout(client: any, options: any, timeoutMs = 45000): Promise<any> {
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
              maxOutputTokens: 16384,
            },
          },
          55000
        );

        // Extract only final answer text parts, excluding any model reasoning/thought parts
        const contentParts = response?.message?.content;
        let text = '';
        if (Array.isArray(contentParts)) {
          text = contentParts
            .filter((p: any) => p && typeof p.text === 'string' && !p.reasoning)
            .map((p: any) => p.text)
            .join('');
        }
        if (!text) {
          text = response?.text || '';
        }
        if (text && text.trim().length > 10) {
          return text;
        }
        lastError = 'AI থেকে খালি উত্তর পাওয়া গেছে।';
      } catch (err: any) {
        const msg = String(err?.message || err || '');
        lastError = msg;
        if (msg.includes('404') || msg.includes('not found') || msg.includes('TIMEOUT') || msg.includes('timeout')) {
          continue;
        }
        if (msg.includes('429') || msg.includes('quota') || msg.includes('limit') || msg.includes('API key')) {
          break;
        }
      }
    }
  }

  throw new Error(`সমাধান তৈরি ব্যর্থ হয়েছে: ${lastError}`);
}

function itemsToPlainText(items: SolvedQaItem[]): string {
  return items
    .map(item =>
      item.questionType === 'mcq' && item.mcqOption
        ? `${item.number}। ${item.mcqOption}${item.answerText ? ` (${item.answerText})` : ''}`
        : `প্রশ্ন-${item.number}: ${item.questionText}\nউত্তর বা সমাধানঃ\n${item.answerText}`
    )
    .join('\n\n');
}

export async function solveAnswerSheetQuestions(
  input: SolveAnswerSheetQuestionsInput
): Promise<SolveAnswerSheetResult> {
  try {
    if (!input.questions || input.questions.length === 0) {
      return { success: false, solutionText: '', qaItems: [], error: 'সমাধান করার জন্য কোনো প্রশ্ন পাওয়া যায়নি।' };
    }

    const promptParts: Array<{ text?: string; media?: { url: string } }> = [
      {
        text: `${getCoreSolverInstructions(input.mcqStyle || 'key_only')}

শ্রেণি: ${input.className}
বিষয়: ${input.subject}
${input.chapter ? `অধ্যায় / শিরোনাম: ${input.chapter}\n` : ''}
নিচে মোট ${input.questions.length}টি প্রশ্ন দেওয়া হয়েছে। প্রতিটি প্রশ্নের জন্য হুবহু ===Q_START=== ... ===Q_END=== কাঠামোতে TYPE, MCQ_OPTION (যদি MCQ হয়), QUESTION এবং ANSWER তৈরি করো। মোট ${input.questions.length}টি প্রশ্নের সবকটির উত্তর দিতে হবে—একটিও প্রশ্ন বাদ দেবে না:`,
      },
    ];

    for (const q of input.questions) {
      const typeLabel =
        q.type === 'creative'
          ? 'সৃজনশীল প্রশ্ন (TYPE: CQ)'
          : q.type === 'mcq'
          ? 'বহুনির্বাচনী প্রশ্ন (TYPE: MCQ)'
          : q.type === 'short'
          ? 'সংক্ষিপ্ত/লিখিত প্রশ্ন (TYPE: SHORT)'
          : 'প্রশ্ন';
      const tagStr = q.boardTag ? ` [${q.boardTag}]` : '';
      const svgLabels = !isGeminiSupportedRasterImage(q.imageUrl) ? extractSvgTextLabels(q.imageUrl) : '';

      promptParts.push({
        text: `\n---\nপ্রশ্ন ${q.index} (${typeLabel})${tagStr}:\n${repairCorruptedLatex(q.text)}${svgLabels ? `\n${svgLabels}` : ''}`,
      });
      if (isGeminiSupportedRasterImage(q.imageUrl)) {
        promptParts.push({ media: { url: q.imageUrl! } });
      }
    }

    const raw = await runPromptWithFallback(promptParts);
    const startNum = input.questions[0]?.index || 1;
    const parsed = parseQaBlocks(raw, startNum);

    const mergedItems: SolvedQaItem[] =
      parsed.length === input.questions.length
        ? parsed.map((item, idx) => {
            const orig = input.questions[idx];
            const forcedType = orig.type && orig.type !== 'other' ? orig.type : item.questionType;
            const resolvedOpt =
              forcedType === 'mcq'
                ? item.mcqOption || extractMcqLetter('', item.answerText)
                : item.mcqOption;
            return {
              number: orig.index,
              questionType: forcedType,
              mcqOption: resolvedOpt || undefined,
              questionText: cleanBlockText(orig.text) || item.questionText,
              answerText: item.answerText,
              imageUrl: orig.imageUrl,
            };
          })
        : parsed.map((item, idx) => {
            const orig = input.questions[idx];
            const forcedType = orig?.type && orig.type !== 'other' ? orig.type : item.questionType;
            return {
              ...item,
              questionType: forcedType,
              questionText: item.questionText || cleanBlockText(orig?.text || ''),
              imageUrl: orig?.imageUrl,
            };
          });

    return {
      success: true,
      solutionText: itemsToPlainText(mergedItems),
      qaItems: mergedItems,
    };
  } catch (err: any) {
    return {
      success: false,
      solutionText: '',
      qaItems: [],
      error: err?.message || 'প্রশ্নগুলোর সমাধান তৈরি করা যায়নি।',
    };
  }
}

export async function solveAnswerSheetFromImages(
  input: SolveAnswerSheetFromImagesInput
): Promise<SolveAnswerSheetResult> {
  try {
    if (!input.pageImages || input.pageImages.length === 0) {
      return { success: false, solutionText: '', qaItems: [], error: 'কোনো ছবি বা PDF পৃষ্ঠা পাওয়া যায়নি।' };
    }

    const validImages = input.pageImages.filter(img => isGeminiSupportedRasterImage(img));
    if (validImages.length === 0) {
      return { success: false, solutionText: '', qaItems: [], error: 'সমর্থিত ছবি (JPG/PNG) পাওয়া যায়নি।' };
    }

    const startNo = input.startingQuestionNumber || 1;
    const promptParts: Array<{ text?: string; media?: { url: string } }> = [
      {
        text: `${getCoreSolverInstructions(input.mcqStyle || 'key_only')}

শ্রেণি: ${input.className}
বিষয়: ${input.subject}
${input.chapter ? `অধ্যায়: ${input.chapter}\n` : ''}${input.pageRangeLabel ? `পৃষ্ঠা: ${input.pageRangeLabel}\n` : ''}
নিচে দেওয়া স্ক্যান করা প্রশ্নপত্রের ছবি/পৃষ্ঠাগুলো মনোযোগ দিয়ে পড়ো। ছবিতে থাকা প্রতিটি প্রশ্ন (সৃজনশীল হলে TYPE: CQ, বহুনির্বাচনী হলে TYPE: MCQ এবং MCQ_OPTION-এ সঠিক অক্ষর, সংক্ষিপ্ত হলে TYPE: SHORT) প্রথমে QUESTION অংশে তুলে ধরো এবং ANSWER অংশে নির্ভুল সমাধান দাও। কোনো প্রশ্ন বাদ দেবে না:`,
      },
    ];

    for (const imgUri of validImages) {
      promptParts.push({ media: { url: imgUri } });
    }

    const raw = await runPromptWithFallback(promptParts);
    const parsed = parseQaBlocks(raw, startNo);

    return {
      success: true,
      solutionText: itemsToPlainText(parsed),
      qaItems: parsed,
    };
  } catch (err: any) {
    return {
      success: false,
      solutionText: '',
      qaItems: [],
      error: err?.message || 'স্ক্যান করা ফাইল থেকে সমাধান তৈরি করা যায়নি।',
    };
  }
}

export interface ExtractQuestionsFromImagesInput {
  className: string;
  subject: string;
  chapter?: string;
  pageImages: string[];
  pageRangeLabel?: string;
}

export interface ExtractQuestionsFromTextInput {
  className: string;
  subject: string;
  chapter?: string;
  rawText: string;
}

export interface ExtractedQuestionStub {
  type: 'creative' | 'mcq' | 'short' | 'other';
  text: string;
}

export interface ExtractQuestionsResult {
  success: boolean;
  questions: ExtractedQuestionStub[];
  error?: string;
}

export async function extractQuestionsForAnswerSheetFromImages(
  input: ExtractQuestionsFromImagesInput
): Promise<ExtractQuestionsResult> {
  try {
    const validImages = (input.pageImages || []).filter(img => isGeminiSupportedRasterImage(img));
    if (validImages.length === 0) {
      return { success: false, questions: [], error: 'কোনো সমর্থিত ছবি পাওয়া যায়নি।' };
    }

    const promptParts: Array<{ text?: string; media?: { url: string } }> = [
      {
        text: `তুমি একজন নিখুঁত প্রশ্ন স্ক্যানার ও পরীক্ষক AI।
শ্রেণি: ${input.className} | বিষয়: ${input.subject}${input.chapter ? ` | অধ্যায়: ${input.chapter}` : ''}${input.pageRangeLabel ? ` | ${input.pageRangeLabel}` : ''}

নিচের ছবি/পৃষ্ঠাগুলোতে থাকা **সকল প্রশ্ন** (একটিও বাদ না দিয়ে প্রথম প্রশ্ন থেকে শেষ প্রশ্ন পর্যন্ত প্রতিটি সৃজনশীল, সংক্ষিপ্ত এবং বহুনির্বাচনী প্রশ্ন) বের করে তালিকাভুক্ত করো।
এখন উত্তর লিখবে না—শুধুমাত্র প্রশ্নগুলো হুবহু নিচের কাঠামোতে বের করবে:

===Q_ITEM===
TYPE: CQ অথবা MCQ অথবা SHORT
TEXT: [এখানে প্রশ্নটির সম্পূর্ণ লেখা — সৃজনশীল হলে উদ্দীপক ও ক, খ, গ, ঘ সহ; MCQ হলে প্রশ্ন ও (ক)(খ)(গ)(ঘ) অপশনসহ; গণিত/বিজ্ঞানের সূত্র $...$-এ রাখবে]
===Q_END===

কঠোর নিয়ম:
১. পাতায় যদি ১০টি, ১৫টি বা ৩০টি প্রশ্ন থাকে তবে সবকটি প্রশ্নই আলাদা আলাদা ===Q_ITEM=== ব্লকে দিবে। মাত্র ২-৩টি দিয়ে থামবে না।
২. কোনো প্রশ্ন সংক্ষিপ্ত বা বাদ দিবে না।`,
      },
    ];

    for (const imgUri of validImages) {
      promptParts.push({ media: { url: imgUri } });
    }

    const raw = await runPromptWithFallback(promptParts);
    const cleanedRaw = repairCorruptedLatex(raw.trim());
    const regex = /===Q_ITEM===([\s\S]*?)(?====Q_END===|===Q_ITEM===|$)/gi;
    const matches = [...cleanedRaw.matchAll(regex)];

    const questions: ExtractedQuestionStub[] = [];
    for (const m of matches) {
      const inner = (m[1] || '').trim();
      if (!inner) continue;
      const typeM = inner.match(/TYPE\s*:\s*([^\n]+)/i);
      const textM = inner.match(/TEXT\s*:\s*([\s\S]*)$/i);
      const qType = mapRawType(typeM ? typeM[1] : '');
      const body = cleanBlockText(
        (textM ? textM[1] : inner).replace(/^(?:প্রশ্ন\s*[-–]?\s*[০-৯0-9]+\s*[:।.)]?\s*)/i, '')
      );
      if (body.length > 3) {
        questions.push({ type: qType, text: body });
      }
    }

    return { success: questions.length > 0, questions };
  } catch (err: any) {
    return { success: false, questions: [], error: err?.message || 'প্রশ্ন বের করা যায়নি।' };
  }
}

export async function extractQuestionsForAnswerSheetFromText(
  input: ExtractQuestionsFromTextInput
): Promise<ExtractQuestionsResult> {
  try {
    if (!input.rawText || !input.rawText.trim()) {
      return { success: false, questions: [], error: 'টেক্সট খালি।' };
    }

    const promptParts: Array<{ text?: string; media?: { url: string } }> = [
      {
        text: `নিচের ডকুমেন্ট/টেক্সট থেকে **সকল প্রশ্ন** (সৃজনশীল, সংক্ষিপ্ত, বহুনির্বাচনী — যতগুলো আছে একটিও বাদ না দিয়ে সবগুলো) আলাদা আলাদা ব্লকে বের করো। এখন উত্তর লিখবে না, শুধু প্রতিটি প্রশ্ন সম্পূর্ণ রাখো:

===Q_ITEM===
TYPE: CQ অথবা MCQ অথবা SHORT
TEXT: [প্রশ্নের সম্পূর্ণ লেখা]
===Q_END===

শ্রেণি: ${input.className} | বিষয়: ${input.subject}

মূল লেখা:
${repairCorruptedLatex(input.rawText)}`,
      },
    ];

    const raw = await runPromptWithFallback(promptParts);
    const cleanedRaw = repairCorruptedLatex(raw.trim());
    const regex = /===Q_ITEM===([\s\S]*?)(?====Q_END===|===Q_ITEM===|$)/gi;
    const matches = [...cleanedRaw.matchAll(regex)];

    const questions: ExtractedQuestionStub[] = [];
    for (const m of matches) {
      const inner = (m[1] || '').trim();
      if (!inner) continue;
      const typeM = inner.match(/TYPE\s*:\s*([^\n]+)/i);
      const textM = inner.match(/TEXT\s*:\s*([\s\S]*)$/i);
      const qType = mapRawType(typeM ? typeM[1] : '');
      const body = cleanBlockText(
        (textM ? textM[1] : inner).replace(/^(?:প্রশ্ন\s*[-–]?\s*[০-৯0-9]+\s*[:।.)]?\s*)/i, '')
      );
      if (body.length > 3) {
        questions.push({ type: qType, text: body });
      }
    }

    return { success: questions.length > 0, questions };
  } catch (err: any) {
    return { success: false, questions: [], error: err?.message || 'টেক্সট থেকে প্রশ্ন আলাদা করা যায়নি।' };
  }
}

export async function solveAnswerSheetByChapter(
  input: SolveAnswerSheetByChapterInput
): Promise<SolveAnswerSheetResult> {
  try {
    if (!input.subject || !input.chapter) {
      return { success: false, solutionText: '', qaItems: [], error: 'বিষয় ও অধ্যায় নির্বাচন করুন।' };
    }

    const customFocus = input.customInstruction?.trim()
      ? `\nবিশেষ নির্দেশনা / নির্দিষ্ট প্রশ্ন: ${input.customInstruction.trim()} (উল্লেখিত সবগুলো প্রশ্ন একটিও বাদ না দিয়ে সম্পূর্ণ সমাধান করবে।)`
      : `\nনির্দেশনা: বাংলাদেশের NCTB পাঠ্যবই ও বোর্ড পরীক্ষার সিলেবাস অনুযায়ী এই অধ্যায়ের অনুশীলনীর সকল গুরুত্বপূর্ণ অংক/প্রশ্ন এবং কমপক্ষে ৮-১০টি সৃজনশীল, সংক্ষিপ্ত ও বহুনির্বাচনী প্রশ্নের পূর্ণাঙ্গ আদর্শ উত্তরপত্র তৈরি করো (মাত্র ২-৩টি দিয়ে শেষ করবে না)। প্রতিটি প্রশ্নের পূর্ণ বিবরণ QUESTION অংশে এবং বিস্তারিত সমাধান ANSWER অংশে লিখো।`;

    const promptParts: Array<{ text?: string; media?: { url: string } }> = [
      {
        text: `${getCoreSolverInstructions(input.mcqStyle || 'key_only')}

শ্রেণি: ${input.className}
বিষয়: ${input.subject}
অধ্যায়: ${input.chapter}${customFocus}`,
      },
    ];

    const raw = await runPromptWithFallback(promptParts);
    const parsed = parseQaBlocks(raw, 1);

    return {
      success: true,
      solutionText: itemsToPlainText(parsed),
      qaItems: parsed,
    };
  } catch (err: any) {
    return {
      success: false,
      solutionText: '',
      qaItems: [],
      error: err?.message || 'অধ্যায়ভিত্তিক উত্তরপত্র তৈরি করা যায়নি।',
    };
  }
}
