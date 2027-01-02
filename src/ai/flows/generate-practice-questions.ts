'use server';

/**
 * @fileOverview Genkit/Gemini failover flow for generating structured NCTB board-style questions.
 */

import { createAiClient, getAvailableApiKeys, CANDIDATE_MODELS, runWithTimeout } from '@/ai/genkit';
import { getSubjectCategory } from '@/lib/subject-utils';
import {
  getQuestionStandardsPrompt,
  svgToDataUri,
  extractInlineSvgFromText,
  isDetailedDiagramSvg,
  generateAuthenticExamDiagramSvg,
  resolveReferenceMediaParts,
  isBiologySubject,
  sanitizeBiologySvg,
} from '@/ai/question-standards';
import { generateBiologyBoardDiagramImage } from '@/ai/biology-diagram-model';
import { buildExternalDiagramImagePrompt } from '@/ai/diagram-prompt-helper';

export interface GeneratedQuestionItem {
  type: 'creative' | 'short' | 'mcq';
  stimulus?: string;
  qA?: string;
  qB?: string;
  qC?: string;
  qD?: string;
  shortText?: string;
  mcqQuestion?: string;
  optA?: string;
  optB?: string;
  optC?: string;
  optD?: string;
  correctOpt?: string;
  diagramDescription?: string;
  diagramSvg?: string;
  imageUrl?: string;
  diagramPrompt?: string;
  answer?: string;
  formattedText: string;
}

export interface SelectedBoardItemInput {
  id: string;
  serial?: string;
  label: string;
  promptDirective: string;
  itemType: 'creative' | 'short' | 'mcq';
  count: number;
}

export interface GeneratePracticeQuestionsInput {
  classId: string;
  subject: string;
  chapter?: string;
  type: 'creative' | 'short' | 'mcq' | 'mixed';
  referencePdfUrls?: string[];
  referenceTitles?: string[];
  count: number;
  institutionName?: string;
  difficulty?: 'easy' | 'medium' | 'hard' | 'mixed';
  includeDiagrams?: boolean;
  diagramPromptOnly?: boolean;
  allQuestionsWithDiagrams?: boolean;
  diagramQuestionTypes?: Array<'creative' | 'short' | 'mcq'>;
  diagramQuestionCounts?: {
    creative?: number;
    short?: number;
    mcq?: number;
  };
  focusInstruction?: string;
  includeAnswers?: boolean;
  importantOnly?: boolean;
  boardReferenceSamples?: string[];
  avoidQuestions?: string[];
  selectedBoardItems?: SelectedBoardItemInput[];
}

export interface GeneratePracticeQuestionsOutput {
  questions: GeneratedQuestionItem[];
}

export async function generatePracticeQuestions(
  input: GeneratePracticeQuestionsInput
): Promise<GeneratePracticeQuestionsOutput> {
  const category = getSubjectCategory(input.subject);
  const isLangCategory =
    category === 'bangla_1st' ||
    category === 'bangla_2nd' ||
    category === 'english_1st' ||
    category === 'english_2nd';

  // Run normal questions and additive diagram questions concurrently for exact counts (e.g., 10 + 3 = 13) and fast speed!
  const diagCounts = !isLangCategory && input.includeDiagrams !== false && !input.allQuestionsWithDiagrams
    ? input.diagramQuestionCounts
    : undefined;
  const diagEntries = diagCounts
    ? (['creative', 'short', 'mcq'] as const)
        .map((t) => ({ type: t, count: Math.max(0, Number(diagCounts[t]) || 0) }))
        .filter((e) => e.count > 0)
    : [];

  if (diagEntries.length > 0 && (!Array.isArray(input.selectedBoardItems) || input.selectedBoardItems.length === 0)) {
    const jobs: Array<Promise<GeneratePracticeQuestionsOutput>> = [];
    if ((Number(input.count) || 0) > 0) {
      jobs.push(
        generatePracticeQuestions({
          ...input,
          includeDiagrams: false,
          diagramQuestionCounts: undefined,
          diagramQuestionTypes: undefined,
          allQuestionsWithDiagrams: false,
        })
      );
    }
    for (const entry of diagEntries) {
      jobs.push(
        generatePracticeQuestions({
          ...input,
          type: entry.type,
          count: entry.count,
          includeDiagrams: true,
          diagramQuestionCounts: undefined,
          diagramQuestionTypes: [entry.type],
          allQuestionsWithDiagrams: true,
        })
      );
    }
    const results = await Promise.all(jobs);
    return {
      questions: results.flatMap((r) => r.questions || []),
    };
  }

  const isEnglishPaper = category === 'english_1st' || category === 'english_2nd';
  const chapterText = input.chapter
    ? isEnglishPaper
      ? `Selected Unit/Topic: "${input.chapter}" (STRICT TOPIC/UNIT LOCK: Generate all textbook/Seen items strictly from "${input.chapter}" — never from any unselected unit!)`
      : `অধ্যায়/টপিক: "${input.chapter}" (STRICT CHAPTER LOCK: শুধুমাত্র নির্বাচিত "${input.chapter}" অধ্যায় থেকেই সকল প্রশ্ন তৈরি করবে — অন্য কোনো অনির্বাচিত অধ্যায় থেকে প্রশ্ন দেওয়া সম্পূর্ণ নিষিদ্ধ!)`
    : '';
  const focusText = input.focusInstruction?.trim()
    ? `\nবিশেষ নির্দেশনা / ফোকাস এরিয়া (অবশ্যই শতভাগ পালন করবে): "${input.focusInstruction.trim()}"\n`
    : '';
  const boardItems = Array.isArray(input.selectedBoardItems) && input.selectedBoardItems.length > 0
    ? input.selectedBoardItems
    : null;
  const totalExpectedCount = boardItems
    ? boardItems.reduce((sum, it) => sum + Math.max(1, Number(it.count) || 1), 0)
    : input.count;
  const shouldIncludeDiagrams = Boolean(input.allQuestionsWithDiagrams) || input.includeDiagrams !== false;
  const shouldIncludeAnswers = Boolean(input.includeAnswers);
  const answerRuleEnPrompt = shouldIncludeAnswers
    ? '3. HANDNOTE FULL-MARK ANSWERS REQUIRED: For EVERY item, include an `"answer"` field in simple, clear English; short answers stay brief (1-4 sentences), while analytical/long/3-4 mark items MUST be written in complete, well-structured step-by-step handnote form so students earn 100% full marks.'
    : '3. STRICT PROHIBITION: DO NOT WRITE ANY ANSWERS, SOLUTIONS, OR ANSWER KEYS. ONLY the question paper items!';
  const answerRuleBnPrompt = shouldIncludeAnswers
    ? '৪. হ্যান্ডনোট-মানের পূর্ণ-নম্বর উত্তরসহ: যে প্রশ্নটি তৈরি করবে ঠিক তারই উত্তর `"answer"` ফিল্ডে দেবে। সহজ ও প্রাঞ্জল ভাষায় লিখবে: ক (১ নম্বর) ১-২ বাক্যে, খ (২ নম্বর) ৩-৪ বাক্যে; কিন্তু **গ (৩ নম্বর) ও ঘ (৪ নম্বর) বা গণিতের বড় অঙ্ক কখনোই ২-৩ লাইনের শর্টকাট করবে না** — ৩ প্যারা/৪ প্যারা ও পূর্ণ ধাপে ("দেওয়া আছে → একক রূপান্তর → সূত্র → ধাপে ধাপে প্রতিটি হিসাব/বিশ্লেষণ → সিদ্ধান্ত") সুন্দর হ্যান্ডনোট আকারে লিখবে যেন ৩-এ ৩ ও ৪-এ ৪ পূর্ণ নম্বর পাওয়া যায়!'
    : '৪. কোনো অবস্থাতেই প্রশ্নের উত্তর বা উত্তরমালা লিখবে না!';
  const answerJsonField = shouldIncludeAnswers ? ',\n      "answer": "সহজ সরল ও পূর্ণাঙ্গ হ্যান্ডনোট মানের উত্তর (গ ও ঘ শর্টকাট নয়, পূর্ণ ধাপে যাতে ৩-এ ৩ ও ৪-এ ৪ পাওয়া যায়)..."' : '';
  const diagramJsonField = shouldIncludeDiagrams && !isLangCategory
    ? `,\n      "diagramDescription": "${input.allQuestionsWithDiagrams ? 'আসল চিত্রের বিস্তারিত বিবরণ ও কোন অংশে A, B, C, D বসবে তার স্পষ্ট নির্দেশনা (বাধ্যতামূলক — খালি রাখা যাবে না)' : 'চিত্রভিত্তিক প্রশ্ন হলে আসল চিত্রের বিস্তারিত বিবরণ ও A, B, C, D অংশ নির্দেশনা, অন্যথায় খালি স্ট্রিং'}"`
    : '';

  let prompt = '';

  const allowedBoardTypes = boardItems
    ? Array.from(new Set(boardItems.map(it => it.itemType)))
    : [];
  const requestedBoardCounts = boardItems
    ? {
        creative: boardItems.filter(it => it.itemType === 'creative').reduce((s, it) => s + Math.max(1, Number(it.count) || 1), 0),
        short: boardItems.filter(it => it.itemType === 'short').reduce((s, it) => s + Math.max(1, Number(it.count) || 1), 0),
        mcq: boardItems.filter(it => it.itemType === 'mcq').reduce((s, it) => s + Math.max(1, Number(it.count) || 1), 0),
      }
    : undefined;
  const hasDescriptiveBoardItem = Boolean(boardItems?.some(it => it.id === 'b1_descriptive'));
  const allBoardCreativeAreDescriptive = Boolean(
    boardItems &&
      hasDescriptiveBoardItem &&
      boardItems.filter(it => it.itemType === 'creative').every(it => it.id === 'b1_descriptive')
  );

  if (boardItems) {
    const isEngSubj = category === 'english_1st' || category === 'english_2nd';
    const hasCreative = allowedBoardTypes.includes('creative');
    const hasMcq = allowedBoardTypes.includes('mcq');
    const hasShort = allowedBoardTypes.includes('short');
    const forbiddenTypeLabels = [
      !hasCreative ? 'সৃজনশীল (CQ)' : '',
      !hasMcq ? 'বহুনির্বাচনি (MCQ)' : '',
      !hasShort ? 'সংক্ষিপ্ত প্রশ্ন' : '',
    ].filter(Boolean);

    const itemsSpecText = boardItems
      .map(
        (it, idx) =>
          `${idx + 1}. [${it.serial || it.label}] — Count: ${it.count} item(s), JSON "type": "${it.itemType}" -> ${it.promptDirective}`
      )
      .join('\n');

    const dynamicRules: string[] = [];
    if (hasCreative) {
      if (allBoardCreativeAreDescriptive) {
        dynamicRules.push('বর্ণনামূলক প্রশ্ন (type: "creative") হলে উদ্দীপক/মূল প্রসঙ্গ + ঠিক ২টি উপ-প্রশ্ন ক. [২] ও খ. [৮] রাখবে (কোনো গ., ঘ. বা ৪-অংশের সৃজনশীল লিখবে না!)।');
      } else if (hasDescriptiveBoardItem) {
        dynamicRules.push('সৃজনশীল প্রশ্ন হলে উদ্দীপক + আলাদা লাইনে ক, খ, গ, ঘ (গণিতে ক, খ, গ) রাখবে; এবং বর্ণনামূলক প্রশ্ন হলে ঠিক ২টি উপ-প্রশ্ন ক. [২] ও খ. [৮] রাখবে (গ, ঘ নয়)।');
      } else {
        dynamicRules.push('সৃজনশীল (type: "creative") হলে উদ্দীপক + আলাদা লাইনে ক, খ, গ, ঘ (গণিতে ক, খ, গ) রাখবে।');
      }
    }
    if (hasMcq) {
      dynamicRules.push('বহুনির্বাচনি (type: "mcq") হলে স্পষ্ট প্রশ্ন + ৪টি অপশন (ক), (খ), (গ), (ঘ) রাখবে।');
    }
    if (hasShort) {
      dynamicRules.push('নির্মিতি / সংক্ষিপ্ত (type: "short") হলে বোর্ডমানের নির্মিতি নির্দেশনা বা পাঠ্যবইভিত্তিক সংজ্ঞা ও সংক্ষিপ্ত প্রশ্ন রাখবে।');
    }
    if (forbiddenTypeLabels.length > 0) {
      dynamicRules.push(`কঠোরতম নিষেধাজ্ঞা: ${forbiddenTypeLabels.join(' এবং ')} ধরনের কোনো প্রশ্ন ভুলেও ১টিও তৈরি করবে না! শুধুমাত্র নির্বাচিত ধরনের প্রশ্নই (মোট ঠিক ${totalExpectedCount}টি) দেবে।`);
    }
    const descriptiveAnswerRule = hasDescriptiveBoardItem && shouldIncludeAnswers
      ? 'বর্ণনামূলক প্রশ্নের উত্তর (ক=২, খ=৮): ক (২ নম্বর) ৩–৪ সহজ ও সুনির্দিষ্ট বাক্যে; খ (৮ নম্বর) কখনোই ছোট করবে না — ভূমিকা + ৪–৬টি সুগঠিত অনুচ্ছেদে মূল বিশ্লেষণ (পাঠ্যবইয়ের তথ্য, যুক্তি ও উদাহরণসহ) + উপসংহার দিয়ে পূর্ণাঙ্গ ৮-এ ৮ মানের হ্যান্ডনোট আকারে লিখবে! '
      : '';
    const effectiveBnAnswerRule = shouldIncludeAnswers
      ? `${answerRuleBnPrompt}${descriptiveAnswerRule ? `\n   - ${descriptiveAnswerRule}` : ''}`
      : answerRuleBnPrompt;
    dynamicRules.push(effectiveBnAnswerRule.replace(/^৪\.\s*/, ''));

    const schemaTypeUnion = allowedBoardTypes.join(' | ');
    const schemaFields: string[] = [`"type": "${schemaTypeUnion}"`];
    if (hasCreative) {
      schemaFields.push('"stimulus": "..."');
      schemaFields.push(allBoardCreativeAreDescriptive ? '"qA": "... [২]", "qB": "... [৮]"' : '"qA": "...", "qB": "...", "qC": "...", "qD": "..."');
    }
    if (hasMcq) {
      schemaFields.push('"mcqQuestion": "...", "optA": "...", "optB": "...", "optC": "...", "optD": "..."');
    }
    if (hasShort) {
      schemaFields.push('"shortText": "..."');
    }
    schemaFields.push(`"formattedText": "পূর্ণাঙ্গ সাজানো প্রশ্ন এখানে..."${answerJsonField}`);

    prompt = isEngSubj
      ? `You are a Chief Examiner and official Question Setter for Bangladesh NCTB Board Exams for ${input.subject} (Class ${input.classId}).
Institution: "${input.institutionName || 'Top Grade Tutorials'}"
${chapterText}
${input.focusInstruction?.trim() ? `MANDATORY FOCUS / USER INSTRUCTION: "${input.focusInstruction.trim()}"` : ''}

GENERATE EXACTLY THESE SELECTED BOARD QUESTION ITEMS (Total ${totalExpectedCount} JSON objects in "questions" array):
${itemsSpecText}

STRICT RULES:
1. 100% authentic NCTB English Board format & flawless English. ZERO BENGALI CHARACTERS IN QUESTIONS: NEVER write any Bengali words, Bengali numerals (০-৯), Bengali punctuation (।), or Bengali headers anywhere in "shortText", "formattedText", or "topicTitle"${category === 'english_2nd' && shouldIncludeAnswers ? ' (Bengali is ONLY allowed for grammar rules inside `"answer"`).' : ' or "answer".'} Include question numbers/headers in English digits (like "1. ...", "4. ...") only when appropriate.
2. ${shouldIncludeAnswers
  ? (category === 'english_2nd'
      ? 'MANDATORY GRAMMAR ANSWERS + BENGALI RULES: In the `"answer"` field, for EVERY Grammar item and EVERY sub-question (a), (b), (c)... inside it (Suffixes/Prefixes, Articles, Prepositions, Verbs, Narration, Transformation, Completing Sentences, Tag Questions, Connectors, Punctuation, Voice, Tense, Parts of Speech, Cloze Test), you MUST write BOTH the exact English answer AND the specific grammar rule/reason in simple, clear Bengali (বাংলায় নিয়ম/রুলস) on separate lines — e.g. "(a) Globalization — নিয়ম: বাক্যের Subject হিসেবে Noun বসে, তাই Global থেকে Globalization হয়েছে।\\n(b) causes — নিয়ম: Subject Singular হওয়ায় Present Indefinite Tense-এ verb-এর সাথে s যুক্ত হয়েছে।" Never skip the Bengali rule for any grammar sub-item! For Composition items (CV, Application, Email, Paragraph, Dialogue, Composition), write a clean full-mark English model answer.'
      : 'For every item, include a simple, concise, full-mark `"answer"` field strictly answering that question only.')
  : 'NEVER write any answers, hints, or solutions!'}
3. Produce the EXACT requested count (${totalExpectedCount} items in order) and set each item's JSON "type" to the EXACT "type" specified for that item above (${allowedBoardTypes.map(t => `"${t}"`).join(', ')}).
4. STRICT BOARD STANDARD & COHESION:${category === 'english_1st' ? ' For Seen Comprehension (Q.1, Q.2, Q.3): when Q.1 is included with Q.2/Q.3, write ONE authentic NCTB textbook Seen Passage (180-230 words) inside Q.1 and base Q.1 (7 MCQs a-g), Q.2 (5 questions a-e), and Q.3 (a 70-90 word gap-filling text with blanks (a)_____ to (e)_____) strictly on that SAME Seen Passage (do NOT repeat the full Seen Passage inside Q.2 or Q.3). For Unseen Passage (Q.4, Q.5): when both are included, write ONE Unseen Passage in Q.4 with a clean Markdown Information Transfer Table (| ... | ... |) having blanks (i)-(v), and make Q.5 summarize that SAME Unseen Passage. For Q.6 Matching, use a clean 3-column Markdown table (| Column A | Column B | Column C |).' : ''} If any item has Count > 1, EVERY duplicate item MUST use a 100% unique passage, topic, and sentences — NEVER repeat the same passage or sentences!

Output strictly in valid JSON format (no markdown code fences around the JSON):
{
  "questions": [
    {
      "type": "exact item type from the list above (e.g. ${allowedBoardTypes.join(' or ')})",
      "formattedText": "Complete board-format question text ready to print (use \\n for line breaks)..."${shouldIncludeAnswers ? ',\n      "answer": "Concise simple full-mark answer..."' : ''}
    }
  ]
}`
      : `তুমি বাংলাদেশের জাতীয় শিক্ষাক্রম ও পাঠ্যপুস্তক বোর্ড (NCTB)-এর ${input.subject} বিষয়ের প্রধান পরীক্ষক ও প্রশ্নপ্রণেতা।
প্রতিষ্ঠান: "${input.institutionName || 'টপ গ্রেড টিউটোরিয়ালস'}" | শ্রেণি: ${input.classId} শ্রেণি
${chapterText}
${focusText}

ব্যবহারকারীর নির্বাচিত নিচের প্রতিটি বোর্ড আইটেম ও সংখ্যা অনুযায়ী (মোট ঠিক ${totalExpectedCount}টি প্রশ্ন অবজেক্ট) তৈরি করো:
${itemsSpecText}

কঠোর নিয়মাবলি:
${dynamicRules.map((r, i) => `${i + 1}. ${r}`).join('\n')}

Output strictly in valid JSON format:
{
  "questions": [
    {
      ${schemaFields.join(',\n      ')}
    }
  ]
}`;
  } else if (category === 'english_1st') {
    prompt = `You are a Chief Examiner and official Question Setter for Bangladesh National Curriculum and Textbook Board (NCTB) for English First Paper (Classes 6-10 / SSC).
Institution: "${input.institutionName || 'Top Grade Tutorials'}"
Class: Class ${input.classId}
Subject: English 1st Paper
${chapterText}
Number of Items to generate: ${input.count} item(s)

CRITICAL NCTB BOARD QUESTION GUIDELINES (100% STRICT COMPLIANCE):
1. LANGUAGE: 100% IN PROPER, FLAWLESS ENGLISH. No Bengali words or scripts!
2. QUESTION PATTERNS (Generate authentic NCTB English 1st items based on the lesson/unit):
   - SEEN PASSAGE READING TEST:
     * A rich, textbook-grade passage (150-250 words) from the Unit/Lesson.
     * Item 1: Multiple Choice Questions (MCQ) [1 mark each] - Choose the correct answer from the following alternatives: 5 to 7 questions with options (a), (b), (c), (d).
     * Item 2: Answering Questions [2 marks each: 2 x 5 = 10] - 5 inferential & comprehension questions (a, b, c, d, e).
     * Item 3: Fill in the blanks with suitable words based on the passage [1 x 5 = 5] - with blanks (a) to (e).
   - UNSEEN PASSAGE:
     * An informative biographical or factual unseen passage.
     * Item 4: Information Transfer Table [1 x 5 = 5] with columns (Who/What, Event/Activity, Where/Place, When/Year).
     * Item 5: Write a summary of the passage in 5-6 sentences [10 marks].
   - VOCABULARY & SYNTAX:
     * Item 6: Matching parts of sentences (Table with Column A, Column B, Column C) to make 5 complete sentences [1 x 5 = 5].
     * Item 7: Put the following jumbled sentences (a to h) in correct order (Rearranging) [8 or 10 marks].
   - GUIDED WRITING:
     * Item 8: Write a paragraph answering 5 questions [10 marks].
     * Item 9: Complete the story following the beginning lines [10 marks].
     * Item 10: Describing a graph/chart OR writing an informal letter/email [10 marks].
     * Item 11: Dialogue writing between two friends [10 marks].
${answerRuleEnPrompt}

Output strictly in JSON format (no markdown backticks):
{
  "questions": [
    {
      "type": "creative",
      "stimulus": "Read the following passage carefully and answer the questions following it:\\n\\n[Passage text here...]",
      "qA": "1. Choose the correct answer from the following alternatives:\\n(a) ... (i) ... (ii) ... (iii) ... (iv) ...\\n(b) ... (i) ... (ii) ... (iii) ... (iv) ...\\n(c) ...",
      "qB": "2. Answer the following questions in 2-3 sentences each:\\n(a) ... [2]\\n(b) ... [2]\\n(c) ... [2]\\n(d) ... [2]\\n(e) ... [2]",
      "qC": "3. Fill in the blanks with suitable words based on the passage: [1 x 5 = 5]\\nPassage with (a) ... (b) ... (c) ... (d) ... (e) ...",
      "formattedText": "Read the following passage carefully and answer the questions following it:\\n\\n[Passage text]\\n\\n1. Choose the correct answer from the following alternatives:\\n(a) ...\\n(b) ...\\n\\n2. Answer the following questions:\\n(a) ... [2]\\n(b) ... [2]\\n(c) ... [2]\\n(d) ... [2]\\n(e) ... [2]"${shouldIncludeAnswers ? ',\n      "answer": "Simple full-mark answers for 1, 2, 3..."' : ''}
    }
  ]
}`;
  } else if (category === 'english_2nd') {
    prompt = `You are a Chief Examiner and official Question Setter for Bangladesh National Curriculum and Textbook Board (NCTB) for English Second Paper (Grammar & Composition - Classes 6-10 / SSC).
Institution: "${input.institutionName || 'Top Grade Tutorials'}"
Class: Class ${input.classId}
Subject: English 2nd Paper (Grammar & Composition)
${chapterText}
Number of Items to generate: ${input.count} item(s)

CRITICAL NCTB BOARD QUESTION GUIDELINES (100% STRICT COMPLIANCE):
1. LANGUAGE: 100% IN STANDARD ENGLISH. No Bengali text!
2. QUESTION PATTERNS (Authentic NCTB Board Exam Grammar & Composition items):
   - Item 1: Fill in the blanks with the words from the box. You may need to change the forms of some words. [0.5 x 10 = 5]
     (Provide a clue box with 10 words, followed by an interesting text with blanks (a) to (j))
   - Item 2: Fill in the blanks with suitable words (without clues) [0.5 x 10 = 5] (Blanks (a) to (j) focusing on prepositions, articles, parts of speech)
   - Item 3: Make 5 meaningful sentences using parts of sentences from each column of the substitution table [1 x 5 = 5] (Table with 3 columns: Column A, B, C)
   - Item 4: Complete the text with right forms of the verbs given in the box [0.5 x 10 = 5 or 1 x 10 = 10] (Box with 10 base verbs, passage with blanks (a) to (j))
   - Item 5: Change the narrative style of the following text (Direct to Indirect Speech) [5 marks] (A passage with direct dialogue between two characters)
   - Item 6: Change the sentences according to directions [1 x 10 = 10]
     (10 distinct sentences with bracketed instructions: (a) ... (Passive), (b) ... (Complex), (c) ... (Negative), (d) ... (Simple), (e) ... (Comparative), (f) ... (Compound), (g) ... (Exclamatory), (h) ... (Interrogative), (i) ... (Positive), (j) ... (Active))
   - Item 7: Complete the sentences [1 x 5 = 5]
     (5 incomplete sentences testing conditionals and connectors: (a) If you ..., (b) It is high time ..., (c) Walk fast lest ..., (d) Unless you ..., (e) Though he ...)
   - Item 8: Complete the text adding suffixes, prefixes or both with the root words given in the parenthesis [0.5 x 10 = 5] (Passage with 10 bracketed root words (a) to (j))
   - Item 9: Make tag questions of these statements [1 x 5 = 5] (5 distinct statements (a) to (e))
   - Item 10: Complete the passage using suitable sentence connectors / linkers [1 x 5 = 5] (Passage with blanks (a) to (e))
   - Item 11: Use capitals and punctuation marks where necessary in the following text [5 marks] (Unpunctuated text)
   - Item 12: Write a CV with cover letter for the post of ... OR a formal application to the Headmaster/Principal [8 or 10 marks]
   - Item 13: Write a Paragraph on ... [10 marks]
   - Item 14: Write a Composition on ... [12 marks]
${answerRuleEnPrompt}

Output strictly in JSON format (no markdown backticks):
{
  "questions": [
    {
      "type": "short",
      "shortText": "1. Complete the following text with right forms of the verbs given in the box: [0.5 x 10 = 5]\\n\\n[ box: take | be | work | succeed | call | do | follow | see | know | rise ]\\n\\nText with (a) ---- (b) ---- (c) ---- (d) ---- (e) ---- (f) ---- (g) ---- (h) ---- (i) ---- (j) ----",
      "formattedText": "1. Complete the following text with right forms of the verbs given in the box: [0.5 x 10 = 5]\\n\\n[ box: take | be | work | succeed | call | do | follow | see | know | rise ]\\n\\nText with (a) ---- (b) ---- (c) ---- (d) ---- (e) ---- (f) ---- (g) ---- (h) ---- (i) ---- (j) ----"${shouldIncludeAnswers ? ',\n      "answer": "Simple full-mark answers (a) to (j)..."' : ''}
    }
  ]
}`;
  } else if (category === 'math') {
    prompt = `তুমি বাংলাদেশের জাতীয় শিক্ষাক্রম ও পাঠ্যপুস্তক বোর্ড (NCTB)-এর গণিত বিষয়ের একজন সিনিয়র প্রশ্নপ্রণেতা ও প্রধান পরীক্ষক।
প্রতিষ্ঠান: "${input.institutionName || 'টপ গ্রেড টিউটোরিয়ালস'}"
শ্রেণি: ${input.classId} শ্রেণি
বিষয়: ${input.subject}
${chapterText}
প্রশ্নের ধরণ: ${input.type === 'mcq' ? 'বহুনির্বাচনি (MCQ)' : 'সৃজনশীল প্রশ্ন (CQ [২+৪+৪=১০])'}
মোট প্রশ্নের সংখ্যা: ${input.count} টি

কঠোর ও অলঙ্ঘনীয় NCTB বোর্ড পরীক্ষার নিয়মাবলী:
১. গণিত সৃজনশীল প্রশ্ন (CQ) কাঠামো:
   - প্রতিটি সৃজনশীল প্রশ্নে বাস্তবসম্মত উদ্দীপক (বীজগাণিতিক সমীকরণ, জ্যামিতিক চিত্র বা তথ্যের বিবরণ) থাকবে।
   - উপ-প্রশ্ন হবে ঠিক ৩টি: ক, খ এবং গ (কোনো অবস্থাতেই ঘ বা ৪টি উপ-প্রশ্ন হবে না! গণিতে ৩টি উপ-প্রশ্ন ক, খ, গ থাকবে)।
   - মান বণ্টন হবে কঠোরভাবে:
     * ক. [জ্ঞানমূলক / সংক্ষিপ্ত সমাধান - ২ নম্বর]
     * খ. [প্রয়োগমূলক প্রমাণ বা সমস্যা সমাধান - ৪ নম্বর]
     * গ. [উচ্চতর দক্ষতামূলক বিকল্প সমাধান বা দ্বিতীয় প্রমাণ - ৪ নম্বর]
     * মোট মান: [২ + ৪ + ৪ = ১০]
   - সমীকরণ ও প্রতীক KaTeX ফরম্যাটে লিখবে (যেমন $A \\cup B$, $f(x) = \\frac{3x+1}{3x-1}$, $\\sqrt{6} + \\sqrt{5}$, $x^2 - 3x + 1 = 0$, $\\sin \\theta$, ইত্যাদি)।
২. গণিত বহুনির্বাচনি (MCQ) কাঠামো:
   - সাধারণ বহুনির্বাচনি: স্পষ্ট প্রশ্ন + ৪টি অপশন ক), খ), গ), ঘ)
   - বহুপদী সমাপ্তিসূচক:
     i. ...
     ii. ...
     iii. ...
     নিচের কোনটি সঠিক?
     (ক) i ও ii   (খ) i ও iii   (গ) ii ও iii   (ঘ) i, ii ও iii
   - অভিন্ন তথ্যভিত্তিক বহুনির্বাচনি (একটি উদ্দীপকের ভিত্তিতে দুটি প্রশ্ন)।
${shouldIncludeAnswers ? '৩. হ্যান্ডনোট-মানের পূর্ণাঙ্গ সমাধান: প্রতিটি প্রশ্নের উত্তর `"answer"` ফিল্ডে সহজ বাংলায় কোনোরূপ ধাপ লাফ না দিয়ে পূর্ণাঙ্গ বোর্ড-খাতার হ্যান্ডনোট ধাপে (`দেওয়া আছে (একক ও শর্তসহ) → আমরা জানি / সূত্র → প্রতিটি গাণিতিক ধাপ বিস্তারিতভাবে → প্রমাণিত/নির্ণেয় উত্তর`) লিখবে যেন ক=২, খ=৪, গ=৪ পূর্ণ নম্বর পাওয়া যায় (কখনো ২-৩ লাইনে শর্টকাট করবে না!)। MCQ হলে শুধু সঠিক অপশন ও ১-২ লাইন পরিষ্কার হিসাব।' : '৩. কঠোর নিষেধাজ্ঞা: কোনো অবস্থাতেই সঠিক উত্তর বা সমাধানমালা লেখা যাবে না!'}

Output strictly in JSON format (no markdown backticks):
{
  "questions": [
    {
      "type": "creative",
      "stimulus": "উদ্দীপকের গাণিতিক রাশি বা সমীকরণ...",
      "qA": "ক. জ্ঞানমূলক বা সংক্ষিপ্ত মান নির্ণয় করো। [২]",
      "qB": "খ. প্রমাণ করো যে, ...। [৪]",
      "qC": "গ. উচ্চতর গাণিতিক বিশ্লেষণ বা মান নির্ণয় করো। [৪]",
      "formattedText": "উদ্দীপকের গাণিতিক রাশি বা সমীকরণ...\\nক. জ্ঞানমূলক বা সংক্ষিপ্ত মান নির্ণয় করো। [২]\\nখ. প্রমাণ করো যে, ...। [৪]\\nগ. উচ্চতর গাণিতিক বিশ্লেষণ বা মান নির্ণয় করো। [৪]"${diagramJsonField}${answerJsonField}
    },
    {
      "type": "mcq",
      "mcqQuestion": "প্রশ্ন বাক্য?",
      "optA": "অপশন ১",
      "optB": "অপশন ২",
      "optC": "অপশন ৩",
      "optD": "অপশন ৪",
      "formattedText": "প্রশ্ন বাক্য?\\n(ক) অপশন ১  (খ) অপশন ২\\n(গ) অপশন ৩  (ঘ) অপশন ৪"${diagramJsonField}${answerJsonField}
    }
  ]
}`;
  } else if (category === 'bangla_2nd') {
    const modeDesc =
      input.type === 'mcq'
        ? 'ব্যাকরণ বহুনির্বাচনি (MCQ)'
        : input.type === 'creative'
        ? 'নির্মিতি ও রচনামূলক (সারাংশ, সারমর্ম, ভাবসম্প্রসারণ, অনুচ্ছেদ, পত্র/আবেদনপত্র, সংবাদ প্রতিবেদন বা প্রবন্ধ)'
        : input.type === 'short'
        ? 'ব্যাকরণিক সংক্ষিপ্ত প্রশ্ন ও অনুশীলনী'
        : 'মিশ্রিত বাংলা ২য় পত্র প্রশ্ন (ব্যাকরণ MCQ + সংক্ষিপ্ত + নির্মিতি)';

    prompt = `তুমি বাংলাদেশের জাতীয় শিক্ষাক্রম ও পাঠ্যপুস্তক বোর্ড (NCTB)-এর বাংলা ২য় পত্র (বাংলা ভাষার ব্যাকরণ ও নির্মিতি) বিষয়ের একজন প্রধান পরীক্ষক ও সিনিয়র প্রশ্নপ্রণেতা।
প্রতিষ্ঠান: "${input.institutionName || 'টপ গ্রেড টিউটোরিয়ালস'}"
শ্রেণি: ${input.classId} শ্রেণি
বিষয়: ${input.subject} (বাংলা দ্বিতীয় পত্র)
${chapterText}
প্রশ্নের ধরণ: ${modeDesc}
মোট প্রশ্নের সংখ্যা: ${input.count} টি

কঠোর ও অলঙ্ঘনীয় NCTB বাংলা ২য় পত্র নিয়মাবলী:
১. **সতর্কতা — বাংলা ২য় পত্রে কোনো সৃজনশীল প্রশ্ন (উদ্দীপক + ক, খ, গ, ঘ) হয় না!** ভুলেও উদ্দীপক বা ক, খ, গ, ঘ কাঠামোতে প্রশ্ন তৈরি করবে না।
২. প্রশ্নের ধরণ অনুযায়ী কাঠামো:
   - বহুনির্বাচনি (MCQ) হলে: নির্বাচিত পরিচ্ছেদ/অধ্যায়ের (যেমন ধ্বনি, সন্ধি, সমাস, উপসর্গ, প্রত্যয়, কারক, বাচ্য, উক্তি, যতিচিহ্ন, বাগধারা, প্রতিশব্দ, বিপরীত শব্দ ইত্যাদি) ব্যাকরণিক নিয়ম ও উদাহরণ থেকে স্পষ্ট MCQ প্রশ্ন ও ৪টি অপশন (ক), (খ), (গ), (ঘ) দেবে। ("type": "mcq")
   - নির্মিতি / রচনামূলক হলে: নির্বাচিত অধ্যায়ের সিলেবাস অনুযায়ী সারাংশ, সারমর্ম, ভাব-সম্প্রসারণ, অনুচ্ছেদ, ব্যক্তিগত পত্র / আবেদনপত্র, সংবাদ প্রতিবেদন বা প্রবন্ধ রচনার বোর্ড-মানের প্রশ্ন দেবে (পূর্ণমান উল্লেখসহ)। কোনো উত্তর বা রচনা লিখে দেবে না, শুধু প্রশ্ন দেবে! ("type": "short")
   - ব্যাকরণিক সংক্ষিপ্ত প্রশ্ন হলে: সংজ্ঞা, শ্রেণিবিভাগ, ব্যাসবাক্যসহ সমাস নির্ণয়, সন্ধি বিচ্ছেদ, বাক্য রূপান্তর, বানান শুদ্ধিকরণ, এককথায় প্রকাশ বা বাগধারার প্রয়োগমূলক প্রশ্ন দেবে। ("type": "short")
${shouldIncludeAnswers ? '৩. হ্যান্ডনোট-মানের পূর্ণ-নম্বর উত্তরসহ: শুধু তৈরি করা প্রশ্নের উত্তর `"answer"` ফিল্ডে খুব সহজ, প্রাঞ্জল বাংলায় বোর্ডমানের হ্যান্ডনোট আকারে লিখবে (যাতে সম্পূর্ণ নম্বর পাওয়া যায়)।' : '৩. কঠোর নিষেধাজ্ঞা: কোনো অবস্থাতেই প্রশ্নের উত্তর, সঠিক উত্তর বা সমাধানমালা লেখা যাবে না!'}
৪. ভাষা হবে শতভাগ নির্ভুল প্রমিত বাংলা। কোনো চিত্র বা SVG দেবে না।

Output strictly in JSON format (no markdown backticks):
{
  "questions": [
    ${input.type === 'mcq' ? `{
      "type": "mcq",
      "mcqQuestion": "ব্যাকরণ বিষয়ক প্রশ্ন বাক্য?",
      "optA": "অপশন ক",
      "optB": "অপশন খ",
      "optC": "অপশন গ",
      "optD": "অপশন ঘ",
      "formattedText": "ব্যাকরণ বিষয়ক প্রশ্ন বাক্য?\\n(ক) অপশন ক  (খ) অপশন খ\\n(গ) অপশন গ  (ঘ) অপশন ঘ"${answerJsonField}
    }` : `{
      "type": "short",
      "shortText": "প্রশ্ন বা নির্মিতি নির্দেশনা... [মান]",
      "formattedText": "প্রশ্ন বা নির্মিতি নির্দেশনা... [মান]"${answerJsonField}
    }`}
  ]
}`;
  } else if (category === 'bangla_1st') {
    const isOnlyCreative = input.type === 'creative';
    const isOnlyMcq = input.type === 'mcq';
    const isOnlyShort = input.type === 'short';
    const modeLabel = isOnlyCreative
      ? 'সৃজনশীল প্রশ্ন (CQ - গদ্য/পদ্য/উপন্যাস/নাটক)'
      : isOnlyMcq
      ? 'বহুনির্বাচনি প্রশ্ন (MCQ)'
      : isOnlyShort
      ? 'জ্ঞান ও অনুধাবনমূলক সংক্ষিপ্ত প্রশ্ন'
      : 'মিশ্রিত প্রশ্ন (সৃজনশীল ও MCQ)';
    const typeRules: string[] = [];
    if (isOnlyCreative || input.type === 'mixed') {
      typeRules.push(`সৃজনশীল প্রশ্ন (CQ) কাঠামো (সাহিত্য মান):
   - উদ্দীপক: নির্বাচিত গদ্য, পদ্য (কবিতা), উপন্যাস বা নাটকের মূলভাব ও চরিত্রের সাথে সাদৃশ্য/বৈসাদৃশ্যপূর্ণ একটি জীবনঘনিষ্ঠ, সাহিত্যিক ও অর্থবহ দৃশ্যকল্প বা ঘটনা হবে (কোনো বৈজ্ঞানিক যন্ত্র বা গাণিতিক সমস্যা নয়!)।
   - ঠিক ৪টি উপ-প্রশ্ন আলাদা লাইনে:
     * ক. [১]: সরাসরি পাঠ্য গদ্য/পদ্য/সহপাঠ থেকে ১ নম্বরের জ্ঞানমূলক প্রশ্ন (কবি/লেখক পরিচিতি, শব্দার্থ, চরিত্র বা তথ্য)।
     * খ. [২]: পাঠ্যরচনার কোনো তাৎপর্যপূর্ণ চরণ/উক্তি উদ্ধৃত করে অনুধাবনমূলক ব্যাখ্যা (যেমন: "‘...’ — কথাটি কেন বলা হয়েছে? ব্যাখ্যা করো।")।
     * গ. [৩]: উদ্দীপকের ঘটনা/চরিত্রের সাথে পাঠ্য রচনার সাদৃশ্য বা বৈসাদৃশ্য ব্যাখ্যাকারী প্রয়োগমূলক প্রশ্ন।
     * ঘ. [৪]: উদ্দীপক ও পাঠ্য রচনার মূল চেতনার তুলনামূলক বিশ্লেষণ ও যথার্থতা মূল্যায়নমূলক প্রশ্ন।`);
    }
    if (isOnlyMcq || input.type === 'mixed') {
      typeRules.push(`বহুনির্বাচনি (MCQ) কাঠামো:
   - পাঠ্যবইয়ের গদ্য, পদ্য, লেখক/কবি পরিচিতি, শব্দার্থ-টীকা ও পাঠ-পরিচিতি থেকে সাধারণ MCQ, বহুপদী সমাপ্তিসূচক (i, ii, iii) ও অভিন্ন তথ্যভিত্তিক প্রশ্ন তৈরি করবে। ৪টি অপশন (ক), (খ), (গ), (ঘ) সহ।`);
    }
    if (isOnlyShort) {
      typeRules.push(`সংক্ষিপ্ত প্রশ্ন কাঠামো:
   - পাঠ্যবইয়ের গদ্য, পদ্য, সহপাঠ, লেখক/কবি পরিচিতি ও শব্দার্থ থেকে ১–২ নম্বরের জ্ঞান ও অনুধাবনমূলক সংক্ষিপ্ত প্রশ্ন তৈরি করবে। কোনো উদ্দীপক (ক–ঘ) বা MCQ দেবে না।`);
    }
    if (isOnlyCreative) {
      typeRules.push('কঠোর নিষেধাজ্ঞা: শুধুমাত্র সৃজনশীল (CQ) প্রশ্ন তৈরি করবে — কোনো সংক্ষিপ্ত প্রশ্ন বা বহুনির্বাচনি (MCQ) ভুলেও দেবে না!');
    } else if (isOnlyMcq) {
      typeRules.push('কঠোর নিষেধাজ্ঞা: শুধুমাত্র বহুনির্বাচনি (MCQ) প্রশ্ন তৈরি করবে — কোনো সৃজনশীল (CQ) বা সংক্ষিপ্ত প্রশ্ন ভুলেও দেবে না!');
    } else if (isOnlyShort) {
      typeRules.push('কঠোর নিষেধাজ্ঞা: শুধুমাত্র সংক্ষিপ্ত প্রশ্ন তৈরি করবে — কোনো সৃজনশীল (CQ) বা বহুনির্বাচনি (MCQ) ভুলেও দেবে না!');
    }
    typeRules.push(
      `কোনো বিজ্ঞান/গণিতের চিত্র বা SVG তৈরি করবে না। ${shouldIncludeAnswers ? 'উত্তরসহ তৈরি: প্রতিটি প্রশ্নের সহজ, প্রাঞ্জল ও পূর্ণ-নম্বর হ্যান্ডনোট উত্তর `"answer"` ফিল্ডে দেবে — ক: ১-২ বাক্য, খ: ৩-৪ বাক্য, গ (৩ নম্বর): ৩টি স্পষ্ট অনুচ্ছেদে উদ্দীপক ও পাঠ্যবই মিলিয়ে পূর্ণাঙ্গ প্রয়োগ (৮-১২ বাক্য), ঘ (৪ নম্বর): ৪টি স্পষ্ট অনুচ্ছেদে তুলনামূলক মূল্যায়ন, যুক্তি ও সিদ্ধান্তসহ পূর্ণাঙ্গ বিশ্লেষণ (১২-১৬ বাক্য — শর্টকাট নয়)।' : 'কোনো প্রশ্নের উত্তর বা উত্তরমালা লিখবে না।'}`
    );

    const exampleItem = isOnlyMcq
      ? `{
      "type": "mcq",
      "mcqQuestion": "পাঠ্যবই ভিত্তিক প্রশ্ন?",
      "optA": "অপশন ক",
      "optB": "অপশন খ",
      "optC": "অপশন গ",
      "optD": "অপশন ঘ",
      "formattedText": "পাঠ্যবই ভিত্তিক প্রশ্ন?\\n(ক) অপশন ক  (খ) অপশন খ\\n(গ) অপশন গ  (ঘ) অপশন ঘ"${answerJsonField}
    }`
      : isOnlyShort
      ? `{
      "type": "short",
      "shortText": "জ্ঞান বা অনুধাবনমূলক সংক্ষিপ্ত প্রশ্ন? [২]",
      "formattedText": "জ্ঞান বা অনুধাবনমূলক সংক্ষিপ্ত প্রশ্ন? [২]"${answerJsonField}
    }`
      : `{
      "type": "creative",
      "stimulus": "সাহিত্যিক দৃশ্যকল্প বা উদ্দীপক...",
      "qA": "জ্ঞানমূলক প্রশ্ন?",
      "qB": "‘উদ্ধৃত চরণ/উক্তি’ — ব্যাখ্যা করো।",
      "qC": "উদ্দীপকের সাথে পাঠ্য রচনার সাদৃশ্য ব্যাখ্যা করো।",
      "qD": "উদ্দীপক ও পাঠ্য রচনার আলোকে মন্তব্যটি বিশ্লেষণ করো।",
      "formattedText": "উদ্দীপকের দৃশ্যকল্প...\\nক. জ্ঞানমূলক প্রশ্ন? [১]\\nখ. ‘উদ্ধৃত চরণ’ — ব্যাখ্যা করো। [২]\\nগ. সাদৃশ্য ব্যাখ্যা করো। [৩]\\nঘ. বিশ্লেষণ করো। [৪]"${answerJsonField}
    }`;

    prompt = `তুমি বাংলাদেশের জাতীয় শিক্ষাক্রম ও পাঠ্যপুস্তক বোর্ড (NCTB)-এর বাংলা ১ম পত্র (সাহিত্য) বিষয়ের একজন প্রধান পরীক্ষক ও সিনিয়র প্রশ্নপ্রণেতা।
প্রতিষ্ঠান: "${input.institutionName || 'টপ গ্রেড টিউটোরিয়ালস'}"
শ্রেণি: ${input.classId} শ্রেণি
বিষয়: ${input.subject} (বাংলা প্রথম পত্র)
${chapterText}
প্রশ্নের ধরণ: ${modeLabel}
মোট প্রশ্নের সংখ্যা: ${input.count} টি

কঠোর ও অলঙ্ঘনীয় NCTB বাংলা ১ম পত্র নিয়মাবলী:
${typeRules.map((r, i) => `${i + 1}. ${r}`).join('\n')}

Output strictly in JSON format (no markdown backticks):
{
  "questions": [
    ${exampleItem}
  ]
}`;
  } else {
    // Science or General subjects
    prompt = `তুমি বাংলাদেশের জাতীয় শিক্ষাক্রম (NCTB)-এর একজন অভিজ্ঞ প্রশ্নপ্রণেতা ও বোর্ড পরীক্ষক।
প্রতিষ্ঠান: "${input.institutionName || 'টপ গ্রেড টিউটোরিয়ালস'}"
শ্রেণি: ${input.classId} শ্রেণি
বিষয়: ${input.subject}
${chapterText}
${focusText}
প্রশ্নের ধরণ: ${input.type === 'creative' ? 'সৃজনশীল প্রশ্ন' : input.type === 'mcq' ? 'বহুনির্বাচনি প্রশ্ন' : 'সংক্ষিপ্ত প্রশ্ন'}
মোট প্রশ্নের সংখ্যা: ${input.count} টি

কঠোর ও অলঙ্ঘনীয় নিয়মাবলী:
১. ${shouldIncludeAnswers ? 'বোর্ড-মান হ্যান্ডনোট ও পূর্ণ-নম্বর উত্তরসহ: প্রতিটি প্রশ্নের উত্তর `"answer"` ফিল্ডে খুব সহজ ও সরল ভাষায় লিখবে যেন পরীক্ষক পূর্ণ নম্বর দেন: ক (১ নম্বর) ১–২ বাক্য, খ (২ নম্বর) ২ প্যারা / ৩–৪ বাক্য; কিন্তু **গ (৩ নম্বর) ও ঘ (৪ নম্বর) কখনোই ২–৩ লাইনের শর্টকাট করবে না** — তত্ত্বীয় প্রশ্নে যথাক্রমে ৩ প্যারা (৮–১২ বাক্য) ও ৪ প্যারা (১২–১৬ বাক্য) এবং গাণিতিক/বিজ্ঞান অঙ্কে শর্টকাট বাদ দিয়ে "দেওয়া আছে (একক রূপান্তরসহ) → সূত্র → মান বসিয়ে ধাপে ধাপে পূর্ণ হিসাব → তুলনা ও স্পষ্ট বাংলা সিদ্ধান্ত (ঘ নং-এ)" হ্যান্ডনোট আকারে লিখবে যেন ৩-এ ৩ ও ৪-এ ৪ পাওয়া যায়!' : 'কোনো অবস্থাতেই প্রশ্নের উত্তর বা সমাধান দেওয়া যাবে না!'}
২. সৃজনশীল প্রশ্নের ক্ষেত্রে উদ্দীপক এবং ৪টি উপ-প্রশ্ন আলাদা আলাদা লাইনে থাকবে: ক. [১], খ. [২], গ. [৩], ঘ. [৪]।
৩. বহুনির্বাচনির ক্ষেত্রে ৪টি স্পষ্ট অপশন (ক, খ, গ, ঘ) এবং প্রয়োজনে বহুপদী (i, ii, iii) প্রশ্ন থাকবে।
৪. সংক্ষিপ্ত প্রশ্ন হলে অবশ্যই মূল পাঠ্যবই অনুসরণ করে সংজ্ঞা, সূত্র, একক-মাত্রা, বৈশিষ্ট্য, কারণ-ব্যাখ্যা ও অনুশীলনীর ধরণ (গণিত হলে ছোট মান নির্ণয়/সূত্র প্রয়োগ) বজায় রাখবে।
৫. ভাষা হবে শতভাগ নির্ভুল ও প্রমিত বাংলা।
${shouldIncludeDiagrams && !isLangCategory ? `৬. ${input.allQuestionsWithDiagrams ? 'এই ব্যাচের সবকয়টি প্রশ্নই চিত্রভিত্তিক হতে হবে এবং প্রতিটি প্রশ্নের "diagramDescription" ফিল্ডে কিছু প্রশ্নে একক চিত্র (শিরোনামসহ A, B, C, D চিহ্নিত অংশ) এবং তুলনামূলক প্রশ্নে **একসাথে পাশাপাশি ২-৩টি চিত্র** (যেমন: পাশাপাশি চিত্র-A: ... এবং চিত্র-B: ...) স্পষ্টভাবে লিখবে। উদ্দীপকে উত্তর বা অংশের নাম ফাঁস করবে না (শুধু লিখবে: নিচের চিত্রটি লক্ষ্য করো এবং প্রশ্নগুলোর উত্তর দাও:) এবং যেসব চিত্রে A, B, C, D-এর প্রয়োজন নেই সেখানে শুধু শিরোনাম লিখবে; আর যেখানে A, B, C, D বা চিত্র-A, চিত্র-B থাকবে সেগুলোর সবগুলোই গ ও ঘ প্রশ্নে ব্যবহার করবে!' : 'চিত্রভিত্তিক প্রশ্নগুলোতে "diagramDescription" ফিল্ডে আসল চিত্রের শিরোনাম ও A, B, C, D নির্দেশনা লিখবে এবং চিত্রে থাকা চারটি লেবেলই গ ও ঘ প্রশ্নে ব্যবহার করবে; বাকিগুলোতে খালি "" রাখবে।'}\n` : ''}
Output strictly in JSON format (no markdown backticks):
{
  "questions": [
    {
      "type": "${input.type === 'mcq' ? 'mcq' : input.type === 'short' ? 'short' : 'creative'}",
      "stimulus": "উদ্দীপকের দৃশ্যকল্প...",
      "qA": "জ্ঞানমূলক প্রশ্ন...",
      "qB": "অনুধাবনমূলক প্রশ্ন...",
      "qC": "প্রয়োগমূলক প্রশ্ন...",
      "qD": "উচ্চতর দক্ষতামূলক প্রশ্ন...",
      "shortText": "সংক্ষিপ্ত প্রশ্ন (যদি সংক্ষিপ্ত হয়)...",
      "formattedText": "উদ্দীপক...\\nক. জ্ঞানমূলক প্রশ্ন... [১]\\nখ. অনুধাবনমূলক প্রশ্ন... [২]\\nগ. প্রয়োগমূলক প্রশ্ন... [৩]\\nঘ. উচ্চতর দক্ষতামূলক প্রশ্ন... [৪]"${diagramJsonField}${answerJsonField}
    }
  ]
}`;
  }

  const isEng = category === 'english_1st' || category === 'english_2nd';
  const standardsBlock = getQuestionStandardsPrompt({
    subject: input.subject,
    count: totalExpectedCount,
    difficulty: input.difficulty || 'mixed',
    includeDiagramSvgSchema: shouldIncludeDiagrams,
    includeDiagrams: shouldIncludeDiagrams,
    allQuestionsWithDiagrams: Boolean(input.allQuestionsWithDiagrams),
    diagramQuestionTypes: input.allQuestionsWithDiagrams ? undefined : input.diagramQuestionTypes,
    isEnglish: isEng,
    requestedTypes: requestedBoardCounts,
    singleTypeOnly: boardItems
      ? (allowedBoardTypes.length === 1 ? allowedBoardTypes[0] : 'mixed')
      : input.type,
    focusInstruction: input.focusInstruction || '',
    includeAnswers: shouldIncludeAnswers,
  });

  const shuffleList = <T,>(arr: T[]): T[] => {
    const out = [...arr];
    for (let i = out.length - 1; i > 0; i--) {
      const j = Math.floor(Math.random() * (i + 1));
      [out[i], out[j]] = [out[j], out[i]];
    }
    return out;
  };

  const isImportantMode = input.importantOnly !== false;
  const importantPromptBlock = isImportantMode
    ? `\n\n[★ অতি গুরুত্বপূর্ণ বোর্ড প্রশ্ন বিশ্লেষণ মোড — সর্বদা সক্রিয়]:
- সকল শিক্ষা বোর্ডে (ঢাকা, রাজশাহী, চট্টগ্রাম, কুমিল্লা, যশোর, বরিশাল, সিলেট, দিনাজপুর, ময়মনসিংহ ও মাদ্রাসা বোর্ড) বারবার আসা ও নির্বাচনি পরীক্ষায় সর্বাধিক কমনযোগ্য প্রশ্নগুলো বিশ্লেষণ করে **সর্বদা কেবল অতি গুরুত্বপূর্ণ বোর্ড-মানের প্রশ্নগুলোই** তৈরি করবে।
- কম গুরুত্বপূর্ণ অংশ এড়িয়ে সবচেয়ে বেশি নম্বর-উপযোগী ও কমন-সম্ভাবনাময় টপিক থেকে প্রশ্ন দিবে।
- গুরুত্বপূর্ণ টপিক থেকে প্রশ্ন করার সময় হুবহু আগের প্রশ্ন কপি না করে সম্পূর্ণ নতুন উদ্দীপক, নতুন সংখ্যা/উপাত্ত, ভিন্ন প্রেক্ষাপট ও নতুন প্রশ্নবাক্যে সাজাবে।${
        Array.isArray(input.boardReferenceSamples) && input.boardReferenceSamples.length > 0
          ? `\n- প্রশ্নব্যাংকের বোর্ড নমুনা (শুধু গুরুত্ব ও মান বিশ্লেষণের জন্য — হুবহু কপি নিষিদ্ধ):\n${shuffleList(input.boardReferenceSamples)
              .slice(0, 8)
              .map((s, idx) => `  [${idx + 1}] ${s}`)
              .join('\n')}`
          : ''
      }`
    : '';

  const runCode = `${Date.now().toString(36).slice(-4)}-${Math.random().toString(36).slice(2, 6).toUpperCase()}`;
  const variationAngles = [
    'নতুন বাস্তবজীবনভিত্তিক দৃশ্যকল্প, ভিন্ন চরিত্র ও ভিন্ন সংখ্যা/উপাত্ত ব্যবহার করো।',
    'বোর্ড পরীক্ষার সৃজনশীল তুলনামূলক বিশ্লেষণ ও প্রয়োগধর্মী নতুন কোণ থেকে প্রশ্ন সাজাও।',
    'প্রচলিত মুখস্থ প্রশ্নের বদলে ভিন্ন প্রেক্ষাপট ও ঘুরিয়ে করা গুরুত্বপূর্ণ প্রশ্ন তৈরি করো।',
    'মূল সূত্র/ধারণাকে নতুন উদাহরণ, সমীকরণ বা ঘটনায় উপস্থাপন করো।',
  ];
  const pickedAngle = variationAngles[Math.floor(Math.random() * variationAngles.length)];
  const variationBlock = `\n\n[নতুন সেট কোড: ${runCode} — বৈচিত্র্য নির্দেশনা]: ${pickedAngle} প্রতিবার সম্পূর্ণ নতুন প্রশ্ন, নতুন উদ্দীপক ও নতুন অপশন তৈরি করবে।`;

  const cleanAvoidList = Array.isArray(input.avoidQuestions)
    ? Array.from(
        new Set(
          input.avoidQuestions
            .map(q => String(q || '').replace(/📌\s*(?:টপিক|Topic)\s*[:：][^\n]*\n?/gi, '').replace(/\s+/g, ' ').trim())
            .filter(q => q.length >= 10)
        )
      ).slice(-35)
    : [];
  const avoidBlock = cleanAvoidList.length > 0
    ? `\n\nকঠোর নিষেধাজ্ঞা (পুনরাবৃত্তি সম্পূর্ণ নিষিদ্ধ): নিচের ইতিমধ্যে থাকা/তৈরিকৃত প্রশ্নগুলোর কোনোটিই বা সামান্য শব্দ/সংখ্যা পাল্টে একই ধরনের কোনো প্রশ্ন ভুলেও আর লিখবে না:\n${cleanAvoidList.map((q, idx) => `${idx + 1}. ${q.slice(0, 110)}`).join('\n')}`
    : '';

  prompt = `${prompt}${importantPromptBlock}${variationBlock}${avoidBlock}\n\n${standardsBlock}`;

  const availableKeys = getAvailableApiKeys();
  const candidateModels = [...CANDIDATE_MODELS];

  const { mediaParts: refMedia, referenceNote: refNote } = await resolveReferenceMediaParts(input.referencePdfUrls, input.referenceTitles);
  const promptWithRef: any = refMedia.length > 0
    ? [{ text: prompt + refNote }, ...refMedia]
    : (prompt + refNote);

  const outputTokenCap = !shouldIncludeAnswers
    ? (totalExpectedCount <= 5 ? 4096 : 8192)
    : (totalExpectedCount <= 5 ? 8192 : 12288);
  const timeoutMs = shouldIncludeAnswers ? 26000 : (isEnglishPaper && totalExpectedCount >= 3 ? 24000 : 18000);
  let rawText = '';

  for (const key of availableKeys) {
    for (const model of candidateModels) {
      try {
        const client = createAiClient(key, model);
        const resp = await runWithTimeout(
          client.generate({
            model,
            prompt: promptWithRef,
            config: {
              responseMimeType: 'application/json',
              maxOutputTokens: outputTokenCap,
              temperature: 0.75,
              topP: 0.95,
            },
          }),
          timeoutMs,
          `Practice question request timed out after ${timeoutMs}ms`
        );
        rawText = resp.text?.trim() || '';
        if (rawText) break;
      } catch (err) {}
    }
    if (rawText) break;
  }

  if (!rawText) {
    throw new Error('প্রশ্ন তৈরি করা সম্ভব হয়নি। অনুগ্রহ করে আবার চেষ্টা করুন।');
  }

  const stripAnswers = (txt: string) => {
    if (!txt) return '';
    return txt
      .replace(/\[\s*(?:সঠিক উত্তর|উত্তরঃ?|উত্তর)[^\]]*\]/gi, '')
      .replace(/\(\s*(?:সঠিক উত্তর|উত্তরঃ?|উত্তর)[^)]*\)/gi, '')
      .replace(/(?:সঠিক উত্তর|উত্তরঃ?|উত্তর)\s*:\s*[^\n]+/gi, '')
      .trim();
  };

  const parseQuestionsJsonSafe = (raw: string): any => {
    const stripped = raw.replace(/```(?:json)?|```/gi, '').trim();
    try {
      return JSON.parse(stripped);
    } catch {}
    const startIdx = stripped.indexOf('{');
    const endIdx = stripped.lastIndexOf('}');
    const sliced = startIdx !== -1 ? (endIdx > startIdx ? stripped.slice(startIdx, endIdx + 1) : stripped.slice(startIdx)) : stripped;
    try {
      return JSON.parse(sliced);
    } catch {}
    // Escape raw newlines/tabs inside JSON strings
    let fixed = '';
    let inStr = false;
    let esc = false;
    for (let i = 0; i < sliced.length; i++) {
      const ch = sliced[i];
      if (esc) { fixed += ch; esc = false; continue; }
      if (ch === '\\') { fixed += ch; esc = true; continue; }
      if (ch === '"') { fixed += ch; inStr = !inStr; continue; }
      if (inStr) {
        if (ch === '\n') { fixed += '\\n'; continue; }
        if (ch === '\r') { continue; }
        if (ch === '\t') { fixed += '\\t'; continue; }
      }
      fixed += ch;
    }
    try {
      return JSON.parse(fixed);
    } catch {}
    // Salvage complete objects inside "questions": [ ... ] if truncated
    const qArrIdx = fixed.indexOf('"questions"');
    const arrStart = qArrIdx !== -1 ? fixed.indexOf('[', qArrIdx) : fixed.indexOf('[');
    if (arrStart !== -1) {
      const salvaged: any[] = [];
      let depth = 0;
      let objStart = -1;
      let sIn = false;
      let sEsc = false;
      for (let i = arrStart + 1; i < fixed.length; i++) {
        const ch = fixed[i];
        if (sEsc) { sEsc = false; continue; }
        if (ch === '\\') { sEsc = true; continue; }
        if (ch === '"') { sIn = !sIn; continue; }
        if (sIn) continue;
        if (ch === '{') { if (depth === 0) objStart = i; depth++; }
        else if (ch === '}') {
          depth--;
          if (depth === 0 && objStart !== -1) {
            try { salvaged.push(JSON.parse(fixed.slice(objStart, i + 1))); } catch {}
            objStart = -1;
          }
        }
      }
      if (salvaged.length > 0) return { questions: salvaged };
    }
    throw new Error('Invalid JSON response from AI');
  };

  try {
    const parsed = parseQuestionsJsonSafe(rawText);
    const rawItems: any[] = Array.isArray(parsed?.questions) ? parsed.questions : [];

    // Filter strictly to requested type(s) and exact requested counts (including boardItems!)
    const allowedBoardTypeSet = boardItems ? new Set(allowedBoardTypes) : null;
    const typeFiltered = (!boardItems && input.type !== 'mixed'
      ? rawItems.filter(q => q && (q.type === input.type || !q.type)).map(q => ({ ...q, type: input.type }))
      : boardItems && allowedBoardTypeSet
      ? rawItems
          .filter(Boolean)
          .filter(q => !q.type || allowedBoardTypeSet.has(q.type))
          .map(q => ({
            ...q,
            type: q.type || (allowedBoardTypes.length === 1 ? allowedBoardTypes[0] : 'creative'),
          }))
      : rawItems.filter(Boolean)
    );

    const normStem = (t: string) => {
      const stripped = String(t || '')
        .replace(/📌\s*(?:টপিক|Topic)\s*[:：][^\n]*\n?/gi, '')
        .replace(/<[^>]+>/g, ' ')
        .replace(/^\s*(?:Q\.?\s*\d+|\d+[.)])\s*/i, '')
        .replace(/^[^\n]{10,120}(?:given in the box|without clues|from the box|root words|tag questions|narrative style|changing sentences|completing sentences|connectors|punctuation)[^\n]*\n?/i, '')
        .toLowerCase()
        .replace(/[\s\n\r.,।?!;:'"()\[\]{}\-—–•]+/g, '');
      return stripped.slice(0, 120);
    };
    const avoidKeySet = new Set(cleanAvoidList.map(normStem).filter(Boolean));
    const dedupedItems = typeFiltered.filter(q => {
      const text = q.formattedText || q.stimulus || q.mcqQuestion || q.shortText || '';
      const k = normStem(text);
      if (!k) return true;
      if (avoidKeySet.has(k)) return false;
      const p = k.slice(0, 48);
      if (p.length >= 28) {
        for (const ex of avoidKeySet) {
          if (ex.startsWith(p) || (ex.length >= 28 && k.startsWith(ex.slice(0, 48)))) return false;
        }
      }
      avoidKeySet.add(k);
      return true;
    });

    const candidateItems = dedupedItems.length > 0 ? dedupedItems : typeFiltered;
    const filteredItems = boardItems && requestedBoardCounts
      ? (() => {
          const remaining = { ...requestedBoardCounts };
          const out: any[] = [];
          for (const item of candidateItems) {
            const t: 'creative' | 'short' | 'mcq' =
              allowedBoardTypes.length === 1
                ? allowedBoardTypes[0]
                : item.type === 'mcq'
                ? 'mcq'
                : item.type === 'short'
                ? 'short'
                : 'creative';
            if ((remaining[t] || 0) <= 0) continue;
            remaining[t] = (remaining[t] || 0) - 1;
            out.push({ ...item, type: t });
            if (out.length >= totalExpectedCount) break;
          }
          return out.length > 0 ? out : candidateItems.slice(0, totalExpectedCount);
        })()
      : candidateItems.slice(0, totalExpectedCount);

    const mappedItems: GeneratedQuestionItem[] = filteredItems.map((q: any) => {
      const normalizedType: 'creative' | 'short' | 'mcq' =
        boardItems && allowedBoardTypes.length === 1
          ? allowedBoardTypes[0]
          : !boardItems && category === 'bangla_2nd'
          ? (q.type === 'mcq' || input.type === 'mcq' ? 'mcq' : 'short')
          : !boardItems && input.type !== 'mixed'
          ? input.type
          : q.type === 'mcq'
          ? 'mcq'
          : q.type === 'short'
          ? 'short'
          : 'creative';

      let fText = q.formattedText || '';
      if (!fText) {
        if (normalizedType === 'creative') {
          if (isEnglishPaper) {
            fText = [q.stimulus || '', q.qA || '', q.qB || '', q.qC || '', q.qD || '', q.shortText || ''].filter(Boolean).join('\n\n').trim();
          } else {
            const isDescriptiveOnly = allBoardCreativeAreDescriptive || (hasDescriptiveBoardItem && !q.qC && !q.qD);
            const subLines: string[] = [];
            if (q.qA) subLines.push(`ক. ${q.qA.includes('[') ? q.qA : `${q.qA} [${isDescriptiveOnly ? '২' : '১'}]`}`);
            if (q.qB) subLines.push(`খ. ${q.qB.includes('[') ? q.qB : `${q.qB} [${isDescriptiveOnly ? '৮' : '২'}]`}`);
            if (!isDescriptiveOnly && q.qC) subLines.push(`গ. ${q.qC.includes('[') ? q.qC : `${q.qC} [৩]`}`);
            if (!isDescriptiveOnly && q.qD) subLines.push(`ঘ. ${q.qD.includes('[') ? q.qD : `${q.qD} [৪]`}`);
            fText = [q.stimulus || '', ...subLines].filter(Boolean).join('\n').trim();
          }
        } else if (normalizedType === 'mcq') {
          fText = isEnglishPaper
            ? `${q.mcqQuestion || ''}\n(a) ${q.optA || ''}  (b) ${q.optB || ''}\n(c) ${q.optC || ''}  (d) ${q.optD || ''}`.trim()
            : `${q.mcqQuestion || ''}\n(ক) ${q.optA || ''}  (খ) ${q.optB || ''}\n(গ) ${q.optC || ''}  (ঘ) ${q.optD || ''}`.trim();
        } else {
          fText = q.shortText || '';
        }
      }

      const allowsDiagForType =
        shouldIncludeDiagrams &&
        (!Array.isArray(input.diagramQuestionTypes) ||
          input.diagramQuestionTypes.length === 0 ||
          input.diagramQuestionTypes.includes(normalizedType));

      const extractedFromText = extractInlineSvgFromText(fText);
      const isPromptOnly = Boolean(input.diagramPromptOnly);
      const rawInlineSvg = allowsDiagForType && !isPromptOnly
        ? (q.diagramSvg || (fText.match(/<svg[\s\S]*?<\/svg>/i)?.[0] || ''))
        : '';
      const cleanedInlineSvg = allowsDiagForType && !isPromptOnly && rawInlineSvg && isBiologySubject(input.subject)
        ? sanitizeBiologySvg(rawInlineSvg)
        : rawInlineSvg;
      const validInlineUri = allowsDiagForType && !isPromptOnly && isDetailedDiagramSvg(cleanedInlineSvg) ? svgToDataUri(cleanedInlineSvg) : '';

      const cleanAns = shouldIncludeAnswers && typeof q.answer === 'string'
        ? q.answer.replace(/```(?:html|json|markdown)?|```/gi, '').replace(/\*\*/g, '').replace(/^\s*(?:উত্তর|সমাধান|Answer)\s*[:：\-]?\s*/i, '').trim()
        : undefined;

      const rawDiagDesc = allowsDiagForType && typeof q.diagramDescription === 'string' ? q.diagramDescription.trim() : '';
      const fallbackDiagDesc = allowsDiagForType && input.allQuestionsWithDiagrams && rawDiagDesc.length < 4
        ? String(q.stimulus || q.mcqQuestion || q.shortText || extractedFromText.text || '').replace(/\s+/g, ' ').trim().slice(0, 180)
        : '';
      const finalDiagDesc = rawDiagDesc.length >= 4 ? rawDiagDesc : fallbackDiagDesc;
      const externalPrompt = isPromptOnly && allowsDiagForType && finalDiagDesc
        ? buildExternalDiagramImagePrompt(finalDiagDesc, input.subject || '', extractedFromText.text)
        : undefined;

      return {
        ...q,
        type: normalizedType,
        correctOpt: undefined,
        imageUrl: validInlineUri,
        ...(externalPrompt ? { diagramPrompt: externalPrompt } : {}),
        diagramDescription: finalDiagDesc,
        ...(cleanAns ? { answer: cleanAns } : {}),
        formattedText: stripAnswers(extractedFromText.text),
        stimulus: stripAnswers(q.stimulus || '').replace(/<svg[\s\S]*?<\/svg>/gi, '').trim(),
        mcqQuestion: stripAnswers(q.mcqQuestion || '').replace(/<svg[\s\S]*?<\/svg>/gi, '').trim(),
        shortText: stripAnswers(q.shortText || '').replace(/<svg[\s\S]*?<\/svg>/gi, '').trim(),
      };
    });

    const isLanguageSubject =
      category === 'bangla_1st' ||
      category === 'bangla_2nd' ||
      category === 'english_1st' ||
      category === 'english_2nd';

    // Generate authentic detailed textbook SVGs ONLY when user enabled includeDiagrams (and non-language subject)
    const diagramIndices = (!shouldIncludeDiagrams || isLanguageSubject || input.diagramPromptOnly)
      ? []
      : mappedItems
          .map((item, idx) => ({ item, idx }))
          .filter(({ item }) => !item.imageUrl && item.diagramDescription && item.diagramDescription.length >= 4);

    if (diagramIndices.length > 0) {
      if (isBiologySubject(input.subject || '')) {
        const usedIds = new Set<string>();
        const usedUris = new Set<string>();
        for (const { item, idx } of diagramIndices) {
          const asset = await generateBiologyBoardDiagramImage(item.diagramDescription!, 'exam', usedIds);
          if (asset?.dataUri && !usedUris.has(asset.dataUri)) {
            usedUris.add(asset.dataUri);
            mappedItems[idx].imageUrl = asset.dataUri;
          } else {
            const svg = await generateAuthenticExamDiagramSvg(item.diagramDescription!, input.subject);
            if (svg) {
              const uri = svgToDataUri(svg);
              usedUris.add(uri);
              mappedItems[idx].imageUrl = uri;
            }
          }
        }
      } else {
        await Promise.all(
          diagramIndices.map(async ({ item, idx }) => {
            const svg = await generateAuthenticExamDiagramSvg(item.diagramDescription!, input.subject);
            if (svg) {
              mappedItems[idx].imageUrl = svgToDataUri(svg);
            }
          })
        );
      }
    }

    return { questions: mappedItems };
  } catch {
    const trimmedRaw = rawText.replace(/```(?:json)?|```/gi, '').trim();
    if (/^\{/.test(trimmedRaw) && trimmedRaw.includes('"questions"')) {
      throw new Error('AI returned malformed JSON; please retry.');
    }
    return {
      questions: [
        {
          type: input.type === 'mixed' ? 'creative' : input.type,
          shortText: stripAnswers(trimmedRaw),
          formattedText: stripAnswers(trimmedRaw),
        },
      ],
    };
  }
}
