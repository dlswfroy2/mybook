import { createAiClient, getAvailableApiKeys, CANDIDATE_MODELS } from '@/ai/genkit';
import { isDetailedDiagramSvg, svgToDataUri, extractInlineSvgFromText } from '@/lib/svg-utils';
import { getSubjectCategory } from '@/lib/subject-utils';

export { isDetailedDiagramSvg, svgToDataUri, extractInlineSvgFromText };

/**
 * Shared NCTB / NTRCA / Board Exam Question & Lecture Sheet Quality Standards
 * Enforces authentic diagrams (A, B, C, D labeling only), exact user-requested diagram counts,
 * difficulty split (20% easy, 30% medium, 50% hard), exact requested counts,
 * and strict factual accuracy.
 */

export interface RequestedQuestionBreakdown {
  creative?: number;
  short?: number;
  mcq?: number;
  knowledge?: number;
  fillInBlanks?: number;
}

export interface QuestionStandardsOptions {
  subject?: string;
  count?: number;
  difficulty?: 'easy' | 'medium' | 'hard' | 'mixed';
  includeDiagramSvgSchema?: boolean;
  includeDiagrams?: boolean;
  exactDiagramCount?: number;
  allQuestionsWithDiagrams?: boolean;
  diagramQuestionTypes?: Array<'creative' | 'short' | 'mcq'>;
  isEnglish?: boolean;
  requestedTypes?: RequestedQuestionBreakdown;
  singleTypeOnly?: 'creative' | 'short' | 'mcq' | 'mixed';
  focusInstruction?: string;
  includeAnswers?: boolean;
  shortStyle?: 'both' | 'definition' | 'explanatory';
}

function buildStrictCountDirective(opts: QuestionStandardsOptions): string {
  const { requestedTypes, singleTypeOnly, count, isEnglish, subject } = opts;
  const cat = getSubjectCategory(subject || '');

  if (requestedTypes) {
    const parts: string[] = [];
    const forbidden: string[] = [];

    const creativeLabel =
      cat === 'bangla_2nd'
        ? 'নির্মিতি / রচনামূলক প্রশ্ন'
        : cat === 'english_1st'
        ? 'Reading Passage Items'
        : cat === 'english_2nd'
        ? 'Composition Items'
        : 'সৃজনশীল (CQ)';
    const shortLabel =
      cat === 'bangla_2nd'
        ? 'ব্যাকরণিক সংক্ষিপ্ত প্রশ্ন'
        : cat === 'english_1st'
        ? 'Guided Writing Items'
        : cat === 'english_2nd'
        ? 'Grammar Items'
        : 'সংক্ষিপ্ত প্রশ্ন';

    if ((requestedTypes.creative || 0) > 0) parts.push(`${creativeLabel}: ঠিক ${requestedTypes.creative}টি`);
    else forbidden.push(creativeLabel);

    if ((requestedTypes.short || 0) > 0) parts.push(`${shortLabel}: ঠিক ${requestedTypes.short}টি`);
    else forbidden.push(shortLabel);

    if ((requestedTypes.mcq || 0) > 0) parts.push(`বহুনির্বাচনি (MCQ): ঠিক ${requestedTypes.mcq}টি`);
    else forbidden.push('বহুনির্বাচনি (MCQ)');

    if ((requestedTypes.knowledge || 0) > 0) parts.push(`জ্ঞান ও অনুধাবনমূলক: ঠিক ${requestedTypes.knowledge}টি`);
    if ((requestedTypes.fillInBlanks || 0) > 0) parts.push(`শূন্যস্থান পূরণ: ঠিক ${requestedTypes.fillInBlanks}টি`);

    const forbidClause =
      forbidden.length > 0
        ? ` (${forbidden.join(', ')} ধরনের কোনো প্রশ্ন ভুলেও তৈরি করবে না — ১টিও বাড়তি নয়!)`
        : '';

    return isEnglish
      ? `STRICT EXACT COUNT & TYPE RULE: Generate ONLY ${parts.join(', ')}.${forbidClause} Do NOT generate 1 extra question beyond these exact counts.`
      : `কঠোর সংখ্যা ও ধরন নিয়ম (অলঙ্ঘনীয়): শুধুমাত্র ${parts.join(' এবং ')} তৈরি করবে।${forbidClause} নির্ধারিত সংখ্যার বাইরে একটি প্রশ্নও কম বা বেশি তৈরি করবে না।`;
  }

  if (singleTypeOnly && singleTypeOnly !== 'mixed' && count) {
    const labelMap = {
      creative:
        cat === 'bangla_2nd'
          ? 'নির্মিতি / রচনামূলক'
          : cat === 'english_1st'
          ? 'Reading Passage'
          : cat === 'english_2nd'
          ? 'Composition'
          : 'সৃজনশীল (CQ)',
      short:
        cat === 'bangla_2nd'
          ? 'ব্যাকরণ সংক্ষিপ্ত'
          : cat === 'english_2nd'
          ? 'Grammar Item'
          : 'সংক্ষিপ্ত',
      mcq: 'বহুনির্বাচনি (MCQ)',
    };
    return isEnglish
      ? `STRICT EXACT COUNT & TYPE RULE: Generate ONLY ${count} ${labelMap[singleTypeOnly]} item(s). Do NOT mix other question types or add extra items.`
      : `কঠোর সংখ্যা ও ধরন নিয়ম (অলঙ্ঘনীয়): শুধুমাত্র ${count}টি ${labelMap[singleTypeOnly]} প্রশ্ন তৈরি করবে। অন্য কোনো ধরনের প্রশ্ন মেশাবে না এবং ১টিও বাড়তি প্রশ্ন দিবে না।`;
  }

  return '';
}

export function getQuestionStandardsPrompt(opts: QuestionStandardsOptions = {}): string {
  const {
    count,
    difficulty = 'mixed',
    includeDiagrams = true,
    exactDiagramCount,
    allQuestionsWithDiagrams = false,
    diagramQuestionTypes,
    isEnglish = false,
    subject = '',
    focusInstruction = '',
    includeAnswers = false,
  } = opts;

  const category = getSubjectCategory(subject);
  const isLanguageSubject =
    category === 'bangla_1st' ||
    category === 'bangla_2nd' ||
    category === 'english_1st' ||
    category === 'english_2nd';

  const enableDiagrams = (includeDiagrams || allQuestionsWithDiagrams || (exactDiagramCount ?? 0) > 0) && !isLanguageSubject;
  const diagramTypeLabels: Record<string, string> = {
    creative: 'সৃজনশীল (CQ)',
    mcq: 'বহুনির্বাচনি (MCQ)',
    short: 'সংক্ষিপ্ত প্রশ্ন',
  };
  const specificDiagramTypesHint =
    enableDiagrams && !allQuestionsWithDiagrams && Array.isArray(diagramQuestionTypes) && diagramQuestionTypes.length > 0 && diagramQuestionTypes.length < 3
      ? `\n   - **নির্ধারিত ধরন নিয়ম**: শুধুমাত্র ${diagramQuestionTypes.map(t => diagramTypeLabels[t] || t).join(' এবং ')} প্রশ্নগুলোতে চিত্র দিবে; বাকি ধরনের প্রশ্নে কোনো চিত্র বা diagramDescription দিবে না ("diagramDescription": "" রাখবে)।`
      : '';
  const diagramTarget = enableDiagrams
    ? allQuestionsWithDiagrams
      ? count
      : typeof exactDiagramCount === 'number' && exactDiagramCount > 0
      ? (count ? Math.min(count, exactDiagramCount) : exactDiagramCount)
      : undefined
    : undefined;
  const diagramCountHint = allQuestionsWithDiagrams && count
    ? ` (এই ব্যাচের সবকয়টি — ঠিক ${count}টি প্রশ্নই চিত্রভিত্তিক হতে হবে)`
    : diagramTarget
    ? ` (মোট ${count ? `${count}টি প্রশ্নের মধ্যে ` : ''}ঠিক ${diagramTarget}টি চিত্রভিত্তিক)`
    : '';
  const strictCountRule = buildStrictCountDirective(opts);

  const focusBlock = focusInstruction.trim()
    ? (isEnglish
        ? `\nMANDATORY TOPIC / FOCUS INSTRUCTION (STRICT COMPLIANCE REQUIRED): Follow the user's explicit focus/instruction 100%: "${focusInstruction.trim()}". Every generated item MUST strictly match this instruction.\n`
        : `\nবিশেষ টপিক ও নির্দেশনা (সর্বোচ্চ অগ্রাধিকার — শতভাগ পালন করতে হবে): ব্যবহারকারীর প্রদত্ত নির্দেশনা "${focusInstruction.trim()}" হুবহু অনুসরণ করে কেবল এই নির্দিষ্ট বিষয়বস্তুর ওপরই প্রশ্ন তৈরি করবে।\n`)
    : '';

  const getDiffDirective = (langEn: boolean) => {
    if (difficulty === 'easy') {
      return langEn
        ? `STRICT 100% EASY LEVEL: All items MUST be direct textbook knowledge, core definitions, single-step basic facts, or elementary rules. NO tricky distractors, NO multi-step hard problems!`
        : `১০০% খাঁটি সহজ মান (Easy Level - কঠোরভাবে পালনীয়): প্রতিটি প্রশ্ন সরাসরি মূল পাঠ্যবইয়ের সংজ্ঞা, সহজ সাধারণ তথ্য, মৌলিক সূত্র বা এক-ধাপের সহজ হিসাবের ওপর হবে। কোনো প্যাঁচানো বা কঠিন প্রশ্ন রাখা সম্পূর্ণ নিষিদ্ধ!`;
    }
    if (difficulty === 'medium') {
      return langEn
        ? `STRICT 100% MEDIUM LEVEL (BOARD STANDARD): Standard NCTB board exam balance combining comprehension, formula application, and textbook mastery—neither trivial nor overly obscure.`
        : `১০০% বোর্ড স্ট্যান্ডার্ড মধ্যম মান (Medium Level - কঠোরভাবে পালনীয়): NCTB বোর্ড পরীক্ষার আদর্শ মান অনুযায়ী জ্ঞান, অনুধাবন ও মাঝারি মানের প্রয়োগমূলক প্রশ্ন তৈরি করবে।`;
    }
    if (difficulty === 'hard') {
      return langEn
        ? `STRICT 100% HARD LEVEL (HOTS & ANALYTICAL): Every item MUST challenge higher-order thinking (HOTS), multi-step derivations/analysis, comparative judgment, and tricky multiple-statement MCQs.`
        : `১০০% খাঁটি কঠিন মান (Hard Level - কঠোরভাবে পালনীয়): প্রতিটি প্রশ্ন হতে হবে উচ্চতর চিন্তন দক্ষতা (HOTS), বহু-ধাপ বিশ্লেষণ, জটিল গাণিতিক/ধারণাগত প্রয়োগ এবং বহুপদী (i, ii, iii) বিভ্রান্তিকর অপশনসমৃদ্ধ। কোনো সহজ বা সাধারণ প্রশ্ন দেওয়া যাবে না!`;
    }
    return langEn
      ? `MIXED DIFFICULTY: Strict 20% Easy, 30% Medium, 50% Hard distribution.`
      : `মিশ্র মান: কঠোরভাবে সহজমান ২০%, মধ্যমমান ৩০% এবং কঠিনমান ৫০% বজায় রাখবে।`;
  };

  const answerRuleEn = includeAnswers
    ? `INCLUDE SIMPLE FULL-MARK ANSWERS (HIGHEST PRIORITY): For EVERY generated item, include its "answer" field in very simple, clear, natural English—strictly concise (no unnecessary bloat) and strictly matching ONLY that question so a student earns 100% full marks in the board exam.`
    : `ZERO guesswork, fabrication, or answers unless requested.`;

  const answerRuleBn = includeAnswers
    ? `উত্তরসহ তৈরি (সর্বোচ্চ অগ্রাধিকার — সহজ ভাষা ও পূর্ণ-নম্বর মান):
   - ব্যবহারকারী "উত্তরসহ" চেয়েছেন: যে প্রশ্ন তৈরি করবে ঠিক তারই নির্ভুল উত্তর আলাদা "answer" ফিল্ডে দেবে (মূল প্রশ্নের সাথে মেশাবে না)।
   - ভাষা হবে **খুবই সহজ, সরল ও প্রাঞ্জল**; অযথা বড় বা জটিল করবে না—কিন্তু পরীক্ষায় লিখলে যেন ক=১, খ=২, গ=৩, ঘ=৪ (গণিতে ক=২, খ=৪, গ=৪ / সংক্ষিপ্ত=২) পূর্ণ নম্বর পাওয়া যায় সেভাবে সাজাবে (ক: ১-২ বাক্যে, খ: ৩-৪ সহজ বাক্যে, গ ও ঘ: প্রয়োজনীয় মূল পয়েন্ট/গণিতের পরিচ্ছন্ন ধাপসহ সংক্ষিপ্ত, সংক্ষিপ্ত: ২-৪ সহজ বাক্যে, MCQ: সঠিক অপশন ও ১ লাইনে সহজ কারণ)।`
    : `কোনো উত্তর বা সমাধানমালা দিবে না — শুধুমাত্র নির্ভুল প্রশ্ন তৈরি করবে।`;

  if (isEnglish) {
    return `
MANDATORY NCTB / BOARD / NTRCA QUALITY STANDARDS (HIGHEST PRIORITY):
${strictCountRule ? `0. ${strictCountRule}\n` : ''}${focusBlock}1. STRICT NCTB SYLLABUS & EXAM FORMAT: Follow the exact Bangladesh NCTB Board pattern for ${subject || 'English'} (no Creative/CQ ক, খ, গ, ঘ structure!).
2. ${getDiffDirective(true)}
3. 100% BOARD EXAM RELEVANCE & STRICT ACCURACY:
   - Ensure high board-exam probability, verifying every item against reliable NCTB/Board/NTRCA sources.
   - ${answerRuleEn}`;
  }

  if (isLanguageSubject) {
    const reqTypes = opts.requestedTypes;
    const onlyCreative =
      opts.singleTypeOnly === 'creative' ||
      (reqTypes && (reqTypes.creative || 0) > 0 && !(reqTypes.mcq || 0) && !(reqTypes.short || 0));
    const onlyMcq =
      opts.singleTypeOnly === 'mcq' ||
      (reqTypes && (reqTypes.mcq || 0) > 0 && !(reqTypes.creative || 0) && !(reqTypes.short || 0));
    const onlyShort =
      opts.singleTypeOnly === 'short' ||
      (reqTypes && ((reqTypes.short || 0) > 0 || (reqTypes.knowledge || 0) > 0) && !(reqTypes.creative || 0) && !(reqTypes.mcq || 0));
    const bangla1stRule = onlyCreative
      ? 'বাংলা ১ম পত্রে শুধুমাত্র নির্বাচিত সৃজনশীল বা বর্ণনামূলক প্রশ্ন তৈরি করবে — কোনো অবস্থাতেই সংক্ষিপ্ত প্রশ্ন বা বহুনির্বাচনী (MCQ) তৈরি করবে না!'
      : onlyMcq
      ? 'বাংলা ১ম পত্রে শুধুমাত্র পাঠভিত্তিক বহুনির্বাচনী (MCQ) প্রশ্ন তৈরি করবে — কোনো সৃজনশীল বা সংক্ষিপ্ত প্রশ্ন তৈরি করবে না!'
      : onlyShort
      ? 'বাংলা ১ম পত্রে শুধুমাত্র পাঠভিত্তিক সংক্ষিপ্ত প্রশ্ন তৈরি করবে — কোনো সৃজনশীল বা বহুনির্বাচনী (MCQ) তৈরি করবে না!'
      : 'বাংলা ১ম পত্রে শুধুমাত্র নির্ধারিত ও নির্বাচিত ধরনের প্রশ্নই (সৃজনশীল / বর্ণনামূলক / সংক্ষিপ্ত / MCQ) তৈরি করবে — অনির্বাচিত কোনো ধরন যোগ করবে না।';
    return `
বাধ্যতামূলক NCTB বোর্ড ভাষা ও সাহিত্য প্রশ্ন মানদণ্ড (সর্বোচ্চ অগ্রাধিকার):
${strictCountRule ? `০. ${strictCountRule}\n` : ''}${focusBlock}১. সিলেবাস ও প্রশ্নকাঠামো অনুসরণ:
   - ${category === 'bangla_2nd' ? 'বাংলা ২য় পত্রে কোনো সৃজনশীল (উদ্দীপক + ক, খ, গ, ঘ) প্রশ্ন হয় না — কঠোরভাবে ব্যাকরণ MCQ, ব্যাকরণিক সংক্ষিপ্ত প্রশ্ন ও নির্মিতি কাঠামো অনুসরণ করবে।' : bangla1stRule}
   - ভাষা বিষয়ে কোনো বিজ্ঞান বা জ্যামিতির কৃত্রিম চিত্র (SVG) যুক্ত করবে না।
২. ${getDiffDirective(false)}
৩. ১০০% নির্ভুল প্রমিত বাংলা ও NCTB মূল পাঠ্যবই ভিত্তিক তথ্য:
   - মূল পাঠ্যবইয়ের তথ্য, বানান, ব্যাকরণ সূত্র, সংজ্ঞা ও উদ্ধৃতি শতভাগ নির্ভুল রাখবে; কোনো মনগড়া তথ্য দেবে না।
   - ${answerRuleBn}`;
  }

  if (!enableDiagrams) {
    return `
বাধ্যতামূলক বোর্ড/NTRCA প্রশ্ন মানদণ্ড (সর্বোচ্চ অগ্রাধিকার — চিত্রবিহীন সম্পূর্ণ টেক্সট ও তত্ত্বভিত্তিক):
${strictCountRule ? `০. ${strictCountRule}\n` : ''}${focusBlock}১. চিত্র নিষেধাজ্ঞা (ব্যবহারকারী চিত্রসহ অপশন নির্বাচন করেননি):
   - কোনো প্রশ্নেই চিত্র, গ্রাফ বা "diagramDescription" তৈরি করবে না — "diagramDescription" সর্বদা খালি ("") রাখবে। সব প্রশ্ন তথ্য, মূল পাঠ্যবইয়ের সংজ্ঞা, সূত্র, ব্যাখ্যা ও সমস্যা সমাধানভিত্তিক হবে।
২. ${getDiffDirective(false)}
৩. সংক্ষিপ্ত, বহুনির্বাচনী ও সৃজনশীল স্বতন্ত্র কাঠামো:
   ${opts.shortStyle === 'definition' ? '- সংক্ষিপ্ত প্রশ্নের ধরন (কঠোর নির্দেশনা): শুধুমাত্র সংজ্ঞামূলক প্রশ্ন ("... কাকে বলে?", "... কী?", "... বলতে কী বোঝায়?") তৈরি করবে। কোনো ব্যাখ্যামূলক ("কেন/কীভাবে/ব্যাখ্যা কর") প্রশ্ন দেবে না।' : opts.shortStyle === 'explanatory' ? '- সংক্ষিপ্ত প্রশ্নের ধরন (কঠোর নির্দেশনা): শুধুমাত্র ব্যাখ্যামূলক/অনুধাবনমূলক প্রশ্ন ("... কেন হয়?", "... কীভাবে কাজ করে?", "... ব্যাখ্যা কর", "পার্থক্য লেখ") তৈরি করবে। কোনো "কাকে বলে?" বা "কী?" ধরনের সংজ্ঞা প্রশ্ন দেবে না।' : '- সংক্ষিপ্ত প্রশ্নের ধরন: সংজ্ঞামূলক ("কাকে বলে/কী") এবং ব্যাখ্যামূলক ("কেন/কীভাবে/ব্যাখ্যা কর") উভয় ধরনের সংক্ষিপ্ত প্রশ্ন সমান অনুপাতে তৈরি করবে।'}
   - ${answerRuleBn}`;
  }

  const isBio = isBiologySubject(subject);
  const biologyDiagramRule = isBio
    ? `
   - **জীববিজ্ঞান চিত্রের বিশেষ বাধ্যতামূলক নিয়ম (SSC বোর্ড পরীক্ষার আদলে — অক্ষরে অক্ষরে পালন করবে):**
     বাংলাদেশের এসএসসি (SSC) বোর্ড পরীক্ষার প্রশ্নপত্রের আদলে, সম্পূর্ণ সাদা পটভূমিতে একটি পরিচ্ছন্ন, উচ্চ-রেজোলিউশন বিশিষ্ট, সাদা-কালো জীববিজ্ঞান পরীক্ষার চিত্রের বর্ণনা দেবে। এতে থাকবে স্পষ্ট কালো রেখার কাজ—রেখাগুলো হবে সরু ও নিখুঁত। চিত্রটিতে নির্দেশক তীরচিহ্ন এবং সংক্ষিপ্ত লেবেল (যেমন: A, B, C অথবা X, Y, Z) থাকবে। এটি হবে উচ্চ বৈপরীত্য (high contrast) সম্পন্ন, সম্পূর্ণ সমতল দ্বিমাত্রিক (2D) অর্থোগ্রাফিক দৃশ্য; এতে কোনো ত্রিমাত্রিক (3D) শেডিং, ধূসর রঙের গ্রেডিয়েন্ট (grayscale gradient) কিংবা কোনো আলংকারিক ফ্রেম বা বর্ডার থাকবে না। এটি দেখতে অনেকটা কোনো আনুষ্ঠানিক মুদ্রিত প্রশ্নপত্রের চিত্রের মতো হবে। পটভূমি হবে ধবধবে সাদা (#FFFFFF)।`
    : '';

  const diagramSectionRule = allQuestionsWithDiagrams
    ? `১. শতভাগ চিত্রভিত্তিক প্রশ্ন (বাধ্যতামূলক):
   - ব্যবহারকারী আলাদাভাবে চিত্রসহ প্রশ্ন চেয়েছেন। এই ব্যাচের **সবকয়টি প্রশ্নই চিত্রভিত্তিক** হতে হবে${diagramCountHint} (সংশ্লিষ্ট অধ্যায়ের পাঠ্যবই ও বোর্ডমানের আসল ও প্রাসঙ্গিক চিত্রসহ)। কোনো প্রশ্নই চিত্রবিহীন রাখা যাবে না!`
    : `১. নির্ধারিত সংখ্যক চিত্রভিত্তিক প্রশ্ন:
   - ব্যবহারকারী চিত্রসহ প্রশ্ন নির্বাচন করেছেন। ${diagramCountHint ? `অনুরোধকৃত **${diagramCountHint.trim()}** রাখবে` : 'প্রয়োজনীয় ও প্রাসঙ্গিক প্রশ্নগুলোতে চিত্র রাখবে'} (সংশ্লিষ্ট অধ্যায়ের পাঠ্যবই ও বোর্ডমানের প্রাসঙ্গিক চিত্রসহ); বাকি প্রশ্নগুলোতে চিত্র দিবে না।${specificDiagramTypesHint}`;

  const diagramDescRule = allQuestionsWithDiagrams
    ? `   - প্রতিটি প্রশ্নের \`"diagramDescription"\` ফিল্ডে স্পষ্ট লিখবে আসল চিত্রটি কী এবং ঠিক কোন কোন অংশে ${isBio ? 'A, B, C অথবা X, Y, Z' : 'A, B, C, D'} তীরচিহ্ন বসবে (একটিও খালি রাখবে না)।`
    : `   - চিত্রভিত্তিক প্রশ্নগুলোতে \`"diagramDescription"\` ফিল্ডে স্পষ্ট লিখবে আসল চিত্রটি কী এবং ঠিক কোন কোন অংশে ${isBio ? 'A, B, C অথবা X, Y, Z' : 'A, B, C, D'} তীরচিহ্ন বসবে। বাকি প্রশ্নগুলোতে \`"diagramDescription": ""\` রাখবে।`;

  return `
বাধ্যতামূলক বোর্ড/NTRCA প্রশ্ন ও চিত্র মানদণ্ড (সর্বোচ্চ অগ্রাধিকার — প্রতিটি নির্দেশনা অক্ষরে অক্ষরে পালন করবে):
${strictCountRule ? `০. ${strictCountRule}\n` : ''}${focusBlock}${diagramSectionRule}
২. আসল ও বাস্তব চিত্র (শুধুমাত্র কয়েকটি রেখা, ফাঁকা বক্স [A B] বা ফাঁকা বৃত্ত (A) সম্পূর্ণ নিষিদ্ধ):
   - শুধুমাত্র NTRCA, শিক্ষা বোর্ড পরীক্ষা, NCTB মূল পাঠ্যবই বা নির্ভরযোগ্য মূল উৎসের আসল ও বিস্তারিত চিত্র ব্যবহার করতে হবে।
${diagramDescRule}
   - চিত্রের ভেতরে কোনো নাম বা উত্তর লেখা যাবে না — শুধু ${isBio ? 'A, B, C অথবা X, Y, Z' : 'A, B, C, D'} দিয়ে অংশ চিহ্নিত থাকবে।${biologyDiagramRule}
৩. ${getDiffDirective(false)}
৪. সংক্ষিপ্ত, বহুনির্বাচনী ও সৃজনশীল স্বতন্ত্র কাঠামো (গণিতসহ):
   ${opts.shortStyle === 'definition' ? '- সংক্ষিপ্ত প্রশ্নের ধরন (কঠোর নির্দেশনা): শুধুমাত্র সংজ্ঞামূলক প্রশ্ন ("... কাকে বলে?", "... কী?", "... বলতে কী বোঝায়?") তৈরি করবে। কোনো ব্যাখ্যামূলক ("কেন/কীভাবে/ব্যাখ্যা কর") প্রশ্ন দেবে না।' : opts.shortStyle === 'explanatory' ? '- সংক্ষিপ্ত প্রশ্নের ধরন (কঠোর নির্দেশনা): শুধুমাত্র ব্যাখ্যামূলক/অনুধাবনমূলক প্রশ্ন ("... কেন হয়?", "... কীভাবে কাজ করে?", "... ব্যাখ্যা কর", "পার্থক্য লেখ") তৈরি করবে। কোনো "কাকে বলে?" বা "কী?" ধরনের সংজ্ঞা প্রশ্ন দেবে না।' : '- সংক্ষিপ্ত প্রশ্নের ধরন: সংজ্ঞামূলক ("কাকে বলে/কী") এবং ব্যাখ্যামূলক ("কেন/কীভাবে/ব্যাখ্যা কর") উভয় ধরনের সংক্ষিপ্ত প্রশ্ন সমান অনুপাতে তৈরি করবে।'}
   - ${answerRuleBn}`;
}

export function isBiologySubject(subject = ''): boolean {
  return /জীব\s*বিজ্ঞান|জীববিদ্যা|biology/i.test(String(subject || ''));
}

export function sanitizeBiologySvg(rawSvg: string): string {
  if (!rawSvg) return '';
  let svg = rawSvg
    .replace(/<(linearGradient|radialGradient|filter|pattern)\b[^>]*\/>/gi, '')
    .replace(/<linearGradient[\s\S]*?<\/linearGradient>/gi, '')
    .replace(/<radialGradient[\s\S]*?<\/radialGradient>/gi, '')
    .replace(/<filter[\s\S]*?<\/filter>/gi, '')
    .replace(/<pattern[\s\S]*?<\/pattern>/gi, '')
    .replace(/\sfilter\s*=\s*(?:"[^"]*"|'[^']*')/gi, '')
    .replace(/filter\s*:[^;"]*;?/gi, '')
    // Replace dangling url(#...) gradient/pattern fills (keeps marker-end="url(#arr)" intact)
    .replace(/fill\s*=\s*(['"])url\([^)]+\)\1/gi, 'fill="#FFFFFF"')
    .replace(/fill\s*:\s*url\([^)]+\)/gi, 'fill: #FFFFFF')
    .replace(
      /fill\s*=\s*(['"])(?:#(?:f1f5f9|e2e8f0|f8fafc|e5e7eb|d1d5db|cbd5e1|f3f4f6|eeeeee|eee|dddddd|ddd|cccccc|ccc|9ca3af|6b7280|94a3b8|64748b)|gray|grey|lightgray|lightgrey|silver)\1/gi,
      'fill="#FFFFFF"'
    )
    .replace(
      /fill\s*:\s*(?:#(?:f1f5f9|e2e8f0|f8fafc|e5e7eb|d1d5db|cbd5e1|f3f4f6|eeeeee|eee|dddddd|ddd|cccccc|ccc|9ca3af|6b7280|94a3b8|64748b)|gray|grey|lightgray|lightgrey|silver)/gi,
      'fill: #FFFFFF'
    )
    // Enforce high-contrast pure black ink (#000000) for gray/slate strokes
    .replace(
      /stroke\s*=\s*(['"])(?:#(?:0f172a|1e293b|334155|475569|64748b|94a3b8|9ca3af|6b7280|cbd5e1|d1d5db|e2e8f0)|gray|grey|lightgray|lightgrey|silver|slate)\1/gi,
      'stroke="#000000"'
    )
    .replace(
      /stroke\s*:\s*(?:#(?:0f172a|1e293b|334155|475569|64748b|94a3b8|9ca3af|6b7280|cbd5e1|d1d5db|e2e8f0)|gray|grey|lightgray|lightgrey|silver|slate)/gi,
      'stroke: #000000'
    )
    // Strip outer border style on root <svg>
    .replace(/<svg\b([^>]*?)>/i, (_full, attrs) => {
      const cleaned = String(attrs).replace(/border(?:-color|-width|-style)?\s*:[^;"]*;?/gi, '');
      return `<svg${cleaned}>`;
    });

  // Determine canvas width from viewBox so any full-canvas background rect is pure #FFFFFF with stroke="none"
  const vbMatch = svg.match(/viewBox\s*=\s*['"]\s*[\d.-]+\s+[\d.-]+\s+([\d.]+)\s+([\d.]+)\s*['"]/i);
  const bgWidths = new Set<string>(['100%', '380', '360']);
  if (vbMatch?.[1]) bgWidths.add(vbMatch[1]);

  svg = svg.replace(/<rect\b([^>]*?)(\/?)>/gi, (full, attrs: string, selfClose: string) => {
    const wMatch = attrs.match(/\bwidth\s*=\s*(['"])([^'"]+)\1/i);
    if (!wMatch || !bgWidths.has(wMatch[2].trim())) return full;
    const cleaned = attrs
      .replace(/\sstroke\s*=\s*(?:"[^"]*"|'[^']*')/gi, '')
      .replace(/\sstroke-width\s*=\s*(?:"[^"]*"|'[^']*')/gi, '')
      .replace(/\sfill\s*=\s*(?:"[^"]*"|'[^']*')/gi, '')
      .trim();
    return `<rect ${cleaned} fill="#FFFFFF" stroke="none"${selfClose ? '/>' : '>'}`;
  });

  return svg;
}

export function getSheetStandardsPrompt(subject = ''): string {
  const category = getSubjectCategory(subject);
  const isLanguageSubject =
    category === 'bangla_1st' ||
    category === 'bangla_2nd' ||
    category === 'english_1st' ||
    category === 'english_2nd';

  if (isLanguageSubject) {
    return `
বাধ্যতামূলক NCTB ভাষা/সাহিত্য/ব্যাকরণ লেকচার শিট মানদণ্ড (সর্বোচ্চ অগ্রাধিকার):
১. নির্ভরযোগ্য মূল উৎস (NCTB মূল পাঠ্যবই, বোর্ড ও NTRCA সিলেবাস) থেকে যাচাইকৃত ১০০% নির্ভুল তথ্য, সংজ্ঞা, ব্যাকরণিক নিয়ম ও উদাহরণ ব্যবহার করবে।
২. ${category === 'bangla_2nd' ? 'বাংলা ২য় পত্রে কোনো সৃজনশীল (CQ) থাকবে না; নির্বাচিত পরিচ্ছেদের প্রতিটি ব্যাকরণ নিয়ম, শ্রেণিবিভাগ, ব্যতিক্রম, উদাহরণ ও নির্মিতি নমুনা পাঠ্যবই অনুযায়ী পুঙ্খানুপুঙ্খভাবে সাজাবে।' : category === 'bangla_1st' ? 'বাংলা ১ম পত্রে লেখক/কবি পরিচিতি, পাঠ পরিচিতি, শব্দার্থ, চরণ বিশ্লেষণ, জ্ঞান-অনুধাবন ও সৃজনশীল/MCQ অনুশীলনী অন্তর্ভুক্ত করবে।' : 'English 1st/2nd Paper-এর সিলেবাস অনুযায়ী Grammar rules, structures, exceptions, vocabulary/comprehension এবং board-standard উদাহরণ ও অনুশীলন অন্তর্ভুক্ত করবে (কোনো CQ নয়)।'}
৩. কোনো বিজ্ঞান বা জ্যামিতির কৃত্রিম চিত্র (SVG) দেবে না।
৪. প্রশ্নের কাঠিন্য মান সহজ ২০%, মধ্যম ৩০% এবং কঠিন ৫০% বজায় রেখে সম্পূর্ণ ও পরিচ্ছন্নভাবে তৈরি করবে।`;
  }

  const biologySheetNote = isBiologySubject(subject)
    ? '\n   - জীববিজ্ঞানের প্রতিটি চিত্র বাংলাদেশের এসএসসি (SSC) বোর্ড পরীক্ষার প্রশ্নপত্রের আদলে ধবধবে সাদা পটভূমিতে (#FFFFFF), পরিচ্ছন্ন, উচ্চ-রেজোলিউশন বিশিষ্ট, উচ্চ-বৈপরীত্য (high contrast) সাদা-কালো, সরু ও নিখুঁত কালো রেখার সম্পূর্ণ সমতল দ্বিমাত্রিক (2D) অর্থোগ্রাফিক দৃশ্য হবে—কোনো 3D শেডিং, ধূসর রঙের গ্রেডিয়েন্ট কিংবা কোনো আলংকারিক ফ্রেম বা বর্ডার থাকবে না। এটি দেখতে অনেকটা কোনো আনুষ্ঠানিক মুদ্রিত প্রশ্নপত্রের চিত্রের মতো হবে।'
    : '';

  return `
বাধ্যতামূলক লেকচার শিট ও প্রশ্ন মানদণ্ড (সর্বোচ্চ অগ্রাধিকার):
১. নির্ভরযোগ্য মূল উৎস (NCTB মূল পাঠ্যবই, NTRCA ও শিক্ষা বোর্ড) থেকে যাচাইকৃত ১০০% নির্ভুল তথ্য, সংজ্ঞা, সূত্র ও ব্যাখ্যা ব্যবহার করবে। কোনো অনুমান, মনগড়া বা যাচাইবিহীন তথ্য দেওয়া সম্পূর্ণ নিষিদ্ধ।
২. শিটের অনুশীলন/নমুনা প্রশ্নগুলোতে প্রাসঙ্গিক ও গুরুত্বপূর্ণ চিত্রভিত্তিক প্রশ্ন রাখতে হবে এবং বাকি অংশ গুরুত্বপূর্ণ তথ্য, ধারণা ও প্রয়োগের ভিত্তিতে তৈরি করতে হবে।
৩. চিত্রে NTRCA, বোর্ড বা NCTB পাঠ্যবইয়ের আসল প্রামাণিক ও বিস্তারিত চিত্র (\`<svg viewBox="0 0 380 230" xmlns="http://www.w3.org/2000/svg">...</svg>\` আকারে) ব্যবহার করবে; কখনোই ফাঁকা বক্স বা বৃত্তে A, B বসিয়ে দায়সারা চিত্র দেবে না। চিত্রের ভেতরে কোনো নাম বা উত্তর না লিখে শুধু ${isBiologySubject(subject) ? 'A, B, C অথবা X, Y, Z' : 'A, B, C, D'} দিয়ে অংশ চিহ্নিত করবে এবং চিহ্নিত অংশের ওপর ভিত্তি করে প্রশ্ন তৈরি করবে।${biologySheetNote}
৪. প্রশ্নের কাঠিন্য মান সহজ ২০%, মধ্যম ৩০% এবং কঠিন ৫০% বজায় রাখবে এবং বোর্ড পরীক্ষায় আসার সর্বোচ্চ উপযোগিতা (১০০%) নিশ্চিত করবে।
৫. অপ্রাসঙ্গিক কিছু যোগ, বাদ বা পরিবর্তন না করে নির্ধারিত কাঠামো ও মান বজায় রেখে সম্পূর্ণ ও সুন্দরভাবে তৈরি করবে।`;
}

/**
 * Generates a realistic, detailed, publication-grade NCTB/Board-standard black-and-white SVG diagram
 * labeled strictly with A, B, C, D (or X, Y, Z for Biology) pointer arrows (zero text names or answers in exam mode).
 */
export async function generateAuthenticExamDiagramSvg(
  description: string,
  subject = '',
  mode: 'exam' | 'lecture' = 'exam'
): Promise<string> {
  if (!description || description.trim().length < 4) return '';

  const isBio = isBiologySubject(subject);

  const diagramPrompt = isBio
    ? `You are a master scientific illustrator for official Bangladesh SSC Board Exam Biology question papers.
Create a clean, high-resolution, black-and-white Biology exam diagram in pure vector SVG modeled strictly after official printed Bangladesh SSC Board Exam question papers:
Subject: ${subject || 'জীববিজ্ঞান (Biology)'}
Diagram Specification: ${description}

বাংলাদেশের এসএসসি (SSC) বোর্ড পরীক্ষার প্রশ্নপত্রের আদলে, সম্পূর্ণ সাদা পটভূমিতে একটি পরিচ্ছন্ন, উচ্চ-রেজোলিউশন বিশিষ্ট, সাদা-কালো জীববিজ্ঞান পরীক্ষার চিত্র তৈরি করুন। এতে থাকবে স্পষ্ট কালো রেখার কাজ—রেখাগুলো হবে সরু ও নিখুঁত। চিত্রটিতে নির্দেশক তীরচিহ্ন এবং সংক্ষিপ্ত লেবেল (যেমন: A, B, C অথবা X, Y, Z) থাকবে। এটি হবে উচ্চ বৈপরীত্য (high contrast) সম্পন্ন, সম্পূর্ণ সমতল দ্বিমাত্রিক (2D) অর্থোগ্রাফিক দৃশ্য; এতে কোনো ত্রিমাত্রিক (3D) শেডিং, ধূসর রঙের গ্রেডিয়েন্ট (grayscale gradient) কিংবা কোনো আলংকারিক ফ্রেম বা বর্ডার থাকবে না। এটি দেখতে অনেকটা কোনো আনুষ্ঠানিক মুদ্রিত প্রশ্নপত্রের চিত্রের মতো হবে। পটভূমি হবে ধবধবে সাদা (#FFFFFF)।

STRICT BIOLOGY SSC BOARD EXAM SVG RULES (100% MANDATORY):
1. Output ONLY raw <svg>...</svg> code. No markdown fences, no explanations.
2. Canvas: <svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 380 230" width="380" height="230" fill="none">
3. Background: First element MUST be pure snow-white with NO border or frame:
   <rect width="380" height="230" fill="#FFFFFF" stroke="none"/>
4. Arrowhead marker in <defs>:
   <defs><marker id="arr" markerWidth="6" markerHeight="6" refX="5" refY="3" orient="auto"><path d="M0,0 L6,3 L0,6 z" fill="#000000"/></marker></defs>
5. HIGH-CONTRAST FLAT 2D ORTHOGRAPHIC LINE ART ONLY:
   - Use ONLY pure black ink (#000000) on pure snow-white (#FFFFFF).
   - Lines MUST be crisp, thin, and precise: stroke="#000000" stroke-width="1.15" (range 1.0 to 1.4), stroke-linecap="round", stroke-linejoin="round".
   - All anatomical/biological outlines (cell, mitochondria, nucleus, chloroplast, neuron, nephron, heart, hydra, stomata, leaf cross-section, flower, DNA, amoeba, etc.) must be accurate, authentic NCTB Biology textbook figures drawn with smooth Bezier <path d="M... C... Q..."> curves and crisp internal structural lines.
   - Use fill="none" or fill="#FFFFFF" on all closed shapes (tiny solid black nucleus/dot markers with fill="#000000" are allowed only where anatomically authentic).
6. STRICTLY FORBIDDEN (ZERO TOLERANCE):
   - NO 3D shading, NO drop shadows, NO perspective tilt.
   - NO grayscale gradients (<linearGradient>, <radialGradient>, <filter>, <pattern>).
   - NO gray fills (#f1f5f9, #e2e8f0, #f8fafc, gray, etc.).
   - NO decorative outer frames, boxes, double borders, or corner ornaments.
   - NO thick cartoon outlines (>1.5px stroke-width).
7. POINTER ARROWS & SHORT LABELS:
   - ${mode === 'lecture'
     ? 'Keep the flat 2D drawing centered (x=95..285) with clean left/right label zones (x=5..88 and x=292..375). Draw thin straight pointer arrows (<line ... stroke="#000000" stroke-width="1.05" marker-end="url(#arr)"/>) pointing accurately to each part, with the exact concise Bengali part name (font-size="11" font-weight="bold" fill="#000000") at the outer end with zero overlap.'
     : 'NEVER write Bengali words, English part names, definitions, or answers inside the SVG. Use ONLY short capital letters (such as A, B, C, D or X, Y, Z) matching the diagram specification. Draw thin straight pointer arrows (<line ... stroke="#000000" stroke-width="1.05" marker-end="url(#arr)"/>) from clean outer margins directly to each exact biological part, placing crisp bold letters (font-family="sans-serif" font-size="13" font-weight="bold" fill="#000000") at the outer end.'}
   - Never cross pointer lines. Keep everything cleanly inside viewBox 0..380 x 0..230 with generous white margin.`
    : `You are a master scientific, biological, physics, chemistry, and mathematical textbook illustrator for Bangladesh NCTB / SSC / NTRCA Board Exams.
Draw a REALISTIC, HIGHLY DETAILED, publication-grade black-on-white vector SVG diagram for this exact specification:
Subject: ${subject || 'Science / Math'}
Diagram Specification: ${description}

CRITICAL ILLUSTRATION RULES (MUST OBEY 100%):
1. Output ONLY raw <svg>...</svg> code. No markdown fences, no explanations.
2. Canvas: <svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 380 230" width="380" height="230" fill="none">
3. First element MUST be: <rect width="380" height="230" fill="#ffffff"/>
4. Include arrow marker in <defs>:
   <defs><marker id="arr" markerWidth="6" markerHeight="6" refX="5" refY="3" orient="auto"><path d="M0,0 L6,3 L0,6 z" fill="#000000"/></marker></defs>
5. REALISTIC MULTI-PART DRAWING (STRICTLY FORBIDDEN: lazy empty rectangles, empty circles, or bare lines with letters inside):
   - Use rich smooth curved <path d="M... C... Q...">, crisp shading (#f1f5f9, #e2e8f0, #ffffff with stroke="#000000" stroke-width="1.8"), dashed lines, arcs, stippling dots, and apparatus details:
     * Biology (Hydra, Frog, Heart, Cell, Neuron, Nephron, Stomata, Leaf, Flower): Draw realistic organic body outlines with smooth Bezier curves, internal walls/layers/organelles/tentacles/chambers/blood vessels/nuclei — resembling real NCTB Biology textbook figures!
     * Chemistry (Diffusion/Effusion tube, Beaker with liquid meniscus & diffusing solute particles, Electrolysis/Galvanic cell with electrodes, beaker, electrolyte level, salt bridge, wire & voltmeter, Bohr atom with concentric orbital rings & nucleus protons/neutrons, Bunsen burner/test tube): Draw actual glassware, liquid waves, particle dots, electron shells, arrows!
     * Physics (Simple Pendulum with rigid clamp stand, ceiling hook, thread, spherical bob at mean & extreme dotted positions, angular arc; Circuit with battery cells, zigzag resistors, switch, ammeter/voltmeter circles; Convex/Concave lens/mirror with principal axis, F, C/2F, object arrow, refracted/reflected rays with arrowheads; Inclined plane/Pulley): Draw real standard textbook physics apparatus!
     * Math/Geometry (Triangles, Circles with chords/tangents/inscribed angles, Cylinders/Cones): Draw accurate proportional shapes, right-angle square markers, angle arcs, dotted auxiliary lines!
6. TEXTBOOK AUTHENTICITY & POINTER LINE RULE (100% STRICT):
   - STRICTLY FORBIDDEN: Never invent imaginary, decorative, or abstract diagrams. Draw ONLY the authentic, recognizable NCTB Bangladesh textbook figure for the given topic.
   - Root <svg> MUST include fill="none" so no shape ever fills solid black. Every <rect> (other than the white background) and <path>/<circle>/<polygon> must use fill="none" or light shading (#f8fafc/#e2e8f0) with stroke="#000000" stroke-width="1.8".
   - ${mode === 'lecture'
     ? 'For Lecture Sheets (NCTB Science/Math Textbook Style — MANDATORY): Keep the main drawing centered (x=95..285) and leave clean left/right label zones (x=5..88 and x=292..375). Draw crisp straight pointer lines (<line ... stroke="#000000" stroke-width="1.4" marker-end="url(#arr)"/>) from the outer label zones directly touching each exact part/organ/component, and write the exact Bengali (or standard scientific) part name (NEVER A, B, C, D) cleanly at the outer end of every pointer line (font-size="11" font-weight="bold" fill="#000000") with zero overlap, exactly like Bangladesh NCTB science textbooks.'
     : 'For Exam Questions (ONLY A, B, C, D — ZERO PART NAMES OR ANSWERS): NEVER write Bengali words, English part names, definitions, or answers inside the SVG. Label ONLY the requested key parts using clean straight pointer lines (<line ... stroke="#000000" stroke-width="1.5" marker-end="url(#arr)"/>) from the outer margin pointing accurately to each specific part, with bold letters A, B, C, D (font-family="sans-serif" font-size="14" font-weight="bold" fill="#000000") placed cleanly at the outer end.'}
   - Never cross pointer lines. Keep everything inside viewBox 0..380 x 0..230.`;

  const availableKeys = getAvailableApiKeys();
  const diagramCandidates: Array<{
    model: string;
    timeoutMs: number;
    extraConfig?: Record<string, unknown>;
  }> = [
    {
      model: 'googleai/gemini-3.1-flash-lite',
      timeoutMs: 12000,
    },
    {
      model: 'googleai/gemini-3-flash-preview',
      timeoutMs: 15000,
      extraConfig: { thinkingConfig: { thinkingLevel: 'minimal' } },
    },
    {
      model: 'googleai/gemini-flash-lite-latest',
      timeoutMs: 18000,
    },
  ];

  for (const key of availableKeys) {
    for (const candidate of diagramCandidates) {
      let timer: ReturnType<typeof setTimeout> | undefined;
      try {
        const client = createAiClient(key, candidate.model);
        const resp: any = await Promise.race([
          client.generate({
            model: candidate.model,
            prompt: diagramPrompt,
            config: {
              maxOutputTokens: 4096,
              temperature: 0.2,
              ...(candidate.extraConfig || {}),
            } as any,
          }),
          new Promise((_, reject) => {
            timer = setTimeout(
              () => reject(new Error(`Diagram timeout after ${candidate.timeoutMs}ms`)),
              candidate.timeoutMs
            );
          }),
        ]);
        const text = (resp?.text || '').replace(/```(?:svg|xml)?|```/gi, '').trim();
        if (isDetailedDiagramSvg(text)) {
          const matchedSvg = text.match(/<svg[\s\S]*?<\/svg>/i)![0];
          return isBio ? sanitizeBiologySvg(matchedSvg) : matchedSvg;
        }
        console.warn(`[diagram] Rejected non-detailed SVG from ${candidate.model} (len=${text.length})`);
      } catch (err: any) {
        console.warn(`[diagram] Failed on ${candidate.model}: ${err?.message || err}`);
      } finally {
        if (timer) clearTimeout(timer);
      }
    }
  }

  return '';
}


function normalizeRefUrl(rawUrl: string): string {
  const trimmed = String(rawUrl || '').trim();
  const driveMatch = trimmed.match(/drive\.google\.com\/file\/d\/([^/?#]+)/i)
    || trimmed.match(/drive\.google\.com\/open\?id=([^&#]+)/i);
  if (driveMatch?.[1]) {
    return `https://drive.google.com/uc?export=download&id=${driveMatch[1]}`;
  }
  return trimmed;
}

type CachedMediaPart = { media: { url: string; contentType?: string } };
const MEDIA_CACHE_TTL_MS = 15 * 60 * 1000;
const MAX_MEDIA_CACHE_ENTRIES = 16;
const referenceMediaCache = new Map<string, { part: CachedMediaPart; expiresAt: number }>();

function getCachedMediaPart(key: string): CachedMediaPart | null {
  const entry = referenceMediaCache.get(key);
  if (!entry) return null;
  if (Date.now() > entry.expiresAt) {
    referenceMediaCache.delete(key);
    return null;
  }
  return entry.part;
}

function setCachedMediaPart(key: string, part: CachedMediaPart): void {
  if (referenceMediaCache.size >= MAX_MEDIA_CACHE_ENTRIES) {
    const oldestKey = referenceMediaCache.keys().next().value;
    if (oldestKey) referenceMediaCache.delete(oldestKey);
  }
  referenceMediaCache.set(key, { part, expiresAt: Date.now() + MEDIA_CACHE_TTL_MS });
}

export async function resolveReferenceMediaParts(
  referencePdfUrls?: string[],
  referenceTitles?: string[]
): Promise<{
  mediaParts: Array<{ media: { url: string; contentType?: string } }>;
  referenceNote: string;
}> {
  const urls = Array.isArray(referencePdfUrls) ? referencePdfUrls.filter(Boolean).slice(0, 2) : [];
  const titles = Array.isArray(referenceTitles) ? referenceTitles.filter(Boolean) : [];
  const mediaParts: Array<{ media: { url: string; contentType?: string } }> = [];

  if (urls.length > 0) {
    await Promise.all(
      urls.map(async (rawUrl) => {
        try {
          if (rawUrl.startsWith('data:application/pdf') || rawUrl.startsWith('data:image/')) {
            if (rawUrl.length <= 8_500_000) {
              const mime = rawUrl.slice(5, rawUrl.indexOf(';')) || 'application/pdf';
              mediaParts.push({ media: { url: rawUrl, contentType: mime } });
            }
            return;
          }
          const fetchUrl = normalizeRefUrl(rawUrl);
          if (!/^https?:\/\//i.test(fetchUrl)) return;

          const cached = getCachedMediaPart(fetchUrl);
          if (cached) {
            mediaParts.push(cached);
            return;
          }

          const ctrl = new AbortController();
          const timer = setTimeout(() => ctrl.abort(), 3500);
          try {
            const resp = await fetch(fetchUrl, { signal: ctrl.signal });
            if (!resp.ok) return;
            const contentType = resp.headers.get('content-type') || 'application/pdf';
            if (!/pdf|image\//i.test(contentType)) return;
            const lenHeader = Number(resp.headers.get('content-length') || 0);
            if (lenHeader > 6_000_000) return;
            const buf = Buffer.from(await resp.arrayBuffer());
            if (buf.byteLength === 0 || buf.byteLength > 6_000_000) return;
            const cleanMime = contentType.split(';')[0].trim();
            const part: CachedMediaPart = {
              media: {
                url: `data:${cleanMime};base64,${buf.toString('base64')}`,
                contentType: cleanMime,
              },
            };
            setCachedMediaPart(fetchUrl, part);
            mediaParts.push(part);
          } finally {
            clearTimeout(timer);
          }
        } catch {}
      })
    );
  }

  const referenceNote = (titles.length > 0 || mediaParts.length > 0)
    ? `\n[বোর্ড বই / রেফারেন্স PDF তথ্য]: ${titles.length > 0 ? `সংযুক্ত বই/ফাইল: ${titles.join(', ')}। ` : ''}${mediaParts.length > 0 ? 'সংযুক্ত বোর্ড বইয়ের PDF/ছবি সরাসরি দেখে সেখানকার আসল সংজ্ঞা, অনুচ্ছেদ, উদাহরণ, প্রশ্ন ও চিত্র হুবহু অনুসরণ করো।' : 'উল্লিখিত NCTB বোর্ড বইয়ের অধ্যায় ও টপিক অনুসরণ করে নির্ভুলভাবে তৈরি করো।'}`
    : '';

  return { mediaParts, referenceNote };
}
