import { createAiClient, getAvailableApiKeys, CANDIDATE_MODELS } from '@/ai/genkit';
import { isDetailedDiagramSvg, svgToDataUri, extractInlineSvgFromText } from '@/lib/svg-utils';

export { isDetailedDiagramSvg, svgToDataUri, extractInlineSvgFromText };

/**
 * Shared NCTB / NTRCA / Board Exam Question & Lecture Sheet Quality Standards
 * Enforces authentic diagrams (A, B, C, D labeling only), 40% diagram ratio,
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
  isEnglish?: boolean;
  requestedTypes?: RequestedQuestionBreakdown;
  singleTypeOnly?: 'creative' | 'short' | 'mcq' | 'mixed';
}

function buildStrictCountDirective(opts: QuestionStandardsOptions): string {
  const { requestedTypes, singleTypeOnly, count, isEnglish } = opts;

  if (requestedTypes) {
    const parts: string[] = [];
    const forbidden: string[] = [];

    if ((requestedTypes.creative || 0) > 0) parts.push(`সৃজনশীল (CQ): ঠিক ${requestedTypes.creative}টি`);
    else forbidden.push('সৃজনশীল');

    if ((requestedTypes.short || 0) > 0) parts.push(`সংক্ষিপ্ত প্রশ্ন: ঠিক ${requestedTypes.short}টি`);
    else forbidden.push('সংক্ষিপ্ত');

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
    const labelMap = { creative: 'সৃজনশীল (CQ)', short: 'সংক্ষিপ্ত', mcq: 'বহুনির্বাচনি (MCQ)' };
    return isEnglish
      ? `STRICT EXACT COUNT & TYPE RULE: Generate ONLY ${count} ${singleTypeOnly} question(s). Do NOT mix other question types or add extra items.`
      : `কঠোর সংখ্যা ও ধরন নিয়ম (অলঙ্ঘনীয়): শুধুমাত্র ${count}টি ${labelMap[singleTypeOnly]} প্রশ্ন তৈরি করবে। অন্য কোনো ধরনের প্রশ্ন মেশাবে না এবং ১টিও বাড়তি প্রশ্ন দিবে না।`;
  }

  return '';
}

export function getQuestionStandardsPrompt(opts: QuestionStandardsOptions = {}): string {
  const {
    count,
    difficulty = 'mixed',
    isEnglish = false,
  } = opts;

  const diagramTarget = count && count > 1 ? Math.max(1, Math.round(count * 0.4)) : undefined;
  const diagramCountHint = diagramTarget
    ? ` (মোট ${count}টি প্রশ্নের মধ্যে প্রায় ${diagramTarget}টি চিত্রভিত্তিক ও বাকিগুলো তথ্য, ধারণা ও প্রয়োগভিত্তিক)`
    : '';
  const strictCountRule = buildStrictCountDirective(opts);

  if (isEnglish) {
    return `
MANDATORY NCTB / BOARD / NTRCA QUALITY & DIAGRAM STANDARDS (HIGHEST PRIORITY):
${strictCountRule ? `0. ${strictCountRule}\n` : ''}1. DIAGRAM RATIO (~40% FIGURE-BASED): Make ~40% of the requested questions diagram/figure-based (for subjects/topics that have authentic textbook diagrams, graphs, charts, geometry, maps, or circuits), and build the remaining 60–70% on core textbook facts, concepts, and real-world applications.
2. AUTHENTIC SOURCE DIAGRAMS ONLY (NEVER SIMPLE BOXES OR GENERIC SHAPES):
   - Use ONLY authentic diagrams/figures/graphs from NTRCA, Bangladesh Education Boards (SSC/HSC/JSC), NCTB textbooks, or verified original academic sources.
   - NEVER use lazy placeholders like an empty rectangle [A B] or empty circle (A). Provide a detailed \`"diagramDescription"\` specifying every realistic anatomical/experimental/geometric feature to draw AND which exact parts should be marked A, B, C, D.
   - STRICT LABELING RULE: Inside the diagram, DO NOT write any part names, definitions, or answers — label parts ONLY with A, B, C, D. Frame the question items directly around those labeled parts A, B, C, D.
3. DIFFICULTY DISTRIBUTION (${difficulty === 'mixed' ? 'STRICT 20% EASY / 30% MEDIUM / 50% HARD' : `TARGET: ${difficulty.toUpperCase()} WITHIN BOARD STANDARD`}):
   - Maintain 20% Easy, 30% Medium, and 50% Hard / analytical items.${difficulty !== 'mixed' ? ` (Prioritize "${difficulty}" while keeping board rigor.)` : ''}
4. 100% BOARD EXAM RELEVANCE & STRICT ACCURACY:
   - Ensure high board-exam probability, verifying every fact against reliable NCTB/Board/NTRCA sources.
   - ZERO guesswork, fabrication, or unverified claims. Do not add, omit, or alter irrelevant details.`;
  }

  return `
বাধ্যতামূলক বোর্ড/NTRCA প্রশ্ন ও চিত্র মানদণ্ড (সর্বোচ্চ অগ্রাধিকার — প্রতিটি নির্দেশনা অক্ষরে অক্ষরে পালন করবে):
${strictCountRule ? `০. ${strictCountRule}\n` : ''}১. ৪০% চিত্রভিত্তিক ও ৬০–৭০% ধারণা/প্রয়োগভিত্তিক বণ্টন:
   - অনুরোধকৃত প্রশ্নের মোট সংখ্যার ৪০% প্রশ্ন চিত্রভিত্তিক রাখতে হবে${diagramCountHint} (সংশ্লিষ্ট অধ্যায়ের পাঠ্যবই ও বোর্ডমানের প্রাসঙ্গিক চিত্রসহ)।
   - বাকি ৭০% (ও অ-চিত্রভিত্তিক অংশ) গুরুত্বপূর্ণ তথ্য, মূল ধারণা ও বাস্তব প্রয়োগের ভিত্তিতে তৈরি করতে হবে।
২. আসল ও বাস্তব চিত্র (শুধুমাত্র কয়েকটি রেখা, ফাঁকা বক্স [A B] বা ফাঁকা বৃত্ত (A) সম্পূর্ণ নিষিদ্ধ):
   - শুধুমাত্র NTRCA, শিক্ষা বোর্ড পরীক্ষা, NCTB মূল পাঠ্যবই বা নির্ভরযোগ্য মূল উৎসের আসল ও বিস্তারিত চিত্র ব্যবহার করতে হবে (যেমন: হাইড্রার কর্ষিকা/গহ্বর/পাদচাকতি, ব্যাঙ বা হৃৎপিণ্ড/কোষের গঠন, সরল দোলকের স্ট্যান্ড-সুতা-পিণ্ড-কৌণিক বিস্তার, ব্যাপন বিকার/পটাশিয়াম পারম্যাঙ্গানেট/নল, বোর পরমাণু মডেল বা রাসায়নিক বিক্রিয়া সেটআপ, জ্যামিতিক চিত্র)।
   - কোনো অবস্থাতেই কাল্পনিক, কৃত্রিম, বা শুধু দুটি রেখা/বক্স/বৃত্ত এঁকে A, B বসাবে না।
   - চিত্রভিত্তিক প্রতিটি প্রশ্নে \`"diagramDescription"\` ফিল্ডে বাংলা বা ইংরেজিতে স্পষ্ট করে লিখবে আসল চিত্রটি কী এবং ঠিক কোন কোন অংশে A, B, C, D তীরচিহ্ন বসবে (যেমন: "হাইড্রার লম্বচ্ছেদের বিস্তারিত চিত্র: A=কর্ষিকা, B=মুখছিদ্র, C=সিলেন্টেরন গহ্বর, D=মুকুল বা পাদচাকতি")।
   - **সতর্কতা**: চিত্রের ভেতরে কোনো নাম বা উত্তর লেখা যাবে না — শুধু A, B, C, D দিয়ে অংশ চিহ্নিত থাকবে এবং প্রশ্নগুলো ওই চিহ্নিত A, B, C, D অংশের ভিত্তিতে তৈরি হবে।
৩. কাঠিন্য মান বণ্টন (${difficulty === 'mixed' ? 'বাধ্যতামূলক ২০% সহজ, ৩০% মধ্যম, ৫০% কঠিন' : `নির্বাচিত মান: ${difficulty}`}):
   - প্রশ্ন সবসময় সহজমান ২০%, মধ্যমান ৩০% এবং কঠিনমান ৫০% বজায় রাখতে হবে${difficulty !== 'mixed' ? ` (ব্যবহারকারী নির্দিষ্ট "${difficulty}" মান চাইলে সেই মানকে প্রাধান্য দিয়েও বোর্ড স্ট্যান্ডার্ড বজায় রাখবে)` : ''}।
৪. ১০০% বোর্ড পরীক্ষায় আসার উপযোগিতা ও জিরো-অনুমান নীতি:
   - তৈরিকৃত প্রতিটি প্রশ্ন বোর্ড পরীক্ষায় আসার সর্বোচ্চ সম্ভাবনা ও বোর্ড-মান (১০০%) নিশ্চিত করতে হবে।
   - নির্ভরযোগ্য মূল উৎস (NCTB পাঠ্যবই, বোর্ড ও NTRCA সিলেবাস) থেকে তথ্য যাচাই করে নির্ভুল প্রশ্ন/তথ্য দিবে।
   - অনুমান, মনগড়া বা যাচাইবিহীন কোনো তথ্য দেওয়া যাবে না। অপ্রাসঙ্গিক কিছু যোগ, বাদ বা পরিবর্তন করবে না; নির্ধারিত কাঠামো ও মান বজায় রেখে নির্ভুলভাবে তৈরি করবে।`;
}

export function getSheetStandardsPrompt(): string {
  return `
বাধ্যতামূলক লেকচার শিট ও প্রশ্ন মানদণ্ড (সর্বোচ্চ অগ্রাধিকার):
১. নির্ভরযোগ্য মূল উৎস (NCTB মূল পাঠ্যবই, NTRCA ও শিক্ষা বোর্ড) থেকে যাচাইকৃত ১০০% নির্ভুল তথ্য, সংজ্ঞা, সূত্র ও ব্যাখ্যা ব্যবহার করবে। কোনো অনুমান, মনগড়া বা যাচাইবিহীন তথ্য দেওয়া সম্পূর্ণ নিষিদ্ধ।
২. শিটের অনুশীলন/নমুনা প্রশ্নের মোট সংখ্যার ৪০% চিত্রভিত্তিক রাখতে হবে এবং বাকি ৬০–৭০% গুরুত্বপূর্ণ তথ্য, ধারণা ও প্রয়োগের ভিত্তিতে তৈরি করতে হবে।
৩. চিত্রে NTRCA, বোর্ড বা NCTB পাঠ্যবইয়ের আসল প্রামাণিক ও বিস্তারিত চিত্র (\`<svg viewBox="0 0 380 230" xmlns="http://www.w3.org/2000/svg">...</svg>\` আকারে) ব্যবহার করবে; কখনোই ফাঁকা বক্স বা বৃত্তে A, B বসিয়ে দায়সারা চিত্র দেবে না। চিত্রের ভেতরে কোনো নাম বা উত্তর না লিখে শুধু A, B, C, D দিয়ে অংশ চিহ্নিত করবে এবং চিহ্নিত A, B, C, D অংশের ওপর ভিত্তি করে প্রশ্ন তৈরি করবে।
৪. প্রশ্নের কাঠিন্য মান সহজ ২০%, মধ্যম ৩০% এবং কঠিন ৫০% বজায় রাখবে এবং বোর্ড পরীক্ষায় আসার সর্বোচ্চ উপযোগিতা (১০০%) নিশ্চিত করবে।
৫. অপ্রাসঙ্গিক কিছু যোগ, বাদ বা পরিবর্তন না করে নির্ধারিত কাঠামো ও মান বজায় রেখে সম্পূর্ণ ও সুন্দরভাবে তৈরি করবে।`;
}

/**
 * Generates a realistic, detailed, publication-grade NCTB/Board-standard black-and-white SVG diagram
 * labeled strictly with A, B, C, D pointer arrows (zero text names or answers inside the SVG).
 */
export async function generateAuthenticExamDiagramSvg(
  description: string,
  subject = ''
): Promise<string> {
  if (!description || description.trim().length < 4) return '';

  const diagramPrompt = `You are a master scientific, biological, physics, chemistry, and mathematical textbook illustrator for Bangladesh NCTB / SSC / NTRCA Board Exams.
Draw a REALISTIC, HIGHLY DETAILED, publication-grade black-on-white vector SVG diagram for this exact specification:
Subject: ${subject || 'Science / Math'}
Diagram Specification: ${description}

CRITICAL ILLUSTRATION RULES (MUST OBEY 100%):
1. Output ONLY raw <svg>...</svg> code. No markdown fences, no explanations.
2. Canvas: <svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 380 230" width="380" height="230">
3. First element MUST be: <rect width="380" height="230" fill="#ffffff"/>
4. Include arrow marker in <defs>:
   <defs><marker id="arr" markerWidth="6" markerHeight="6" refX="5" refY="3" orient="auto"><path d="M0,0 L6,3 L0,6 z" fill="#0f172a"/></marker></defs>
5. REALISTIC MULTI-PART DRAWING (STRICTLY FORBIDDEN: lazy empty rectangles, empty circles, or bare lines with letters inside):
   - Use rich smooth curved <path d="M... C... Q...">, shaded/hatched fills (#f8fafc, #e2e8f0, #cbd5e1, #ffffff with stroke="#0f172a" stroke-width="1.6"), dashed lines, arcs, stippling dots, and apparatus details:
     * Biology (Hydra, Frog, Heart, Cell, Neuron, Nephron, Stomata, Leaf, Flower): Draw realistic organic body outlines with smooth Bezier curves, internal walls/layers/organelles/tentacles/chambers/blood vessels/nuclei — resembling real NCTB Biology textbook figures!
     * Chemistry (Diffusion/Effusion tube, Beaker with liquid meniscus & diffusing solute particles, Electrolysis/Galvanic cell with electrodes, beaker, electrolyte level, salt bridge, wire & voltmeter, Bohr atom with concentric orbital rings & nucleus protons/neutrons, Bunsen burner/test tube): Draw actual glassware, liquid waves, particle dots, electron shells, arrows!
     * Physics (Simple Pendulum with rigid clamp stand, ceiling hook, thread, spherical bob at mean & extreme dotted positions, angular arc; Circuit with battery cells, zigzag resistors, switch, ammeter/voltmeter circles; Convex/Concave lens/mirror with principal axis, F, C/2F, object arrow, refracted/reflected rays with arrowheads; Inclined plane/Pulley): Draw real standard textbook physics apparatus!
     * Math/Geometry (Triangles, Circles with chords/tangents/inscribed angles, Cylinders/Cones): Draw accurate proportional shapes, right-angle square markers, angle arcs, dotted auxiliary lines!
6. STRICT LABELING RULE (ONLY A, B, C, D — ZERO PART NAMES OR ANSWERS):
   - NEVER write any Bengali words, English part names, definitions, or answers inside the SVG.
   - Label ONLY the requested key parts using clean straight pointer lines (<line ... marker-end="url(#arr)"/>) from the outer margin pointing accurately to each specific part, with bold letters A, B, C, D (font-family="sans-serif" font-size="14" font-weight="bold" fill="#0f172a") placed cleanly at the outer end of the pointer lines without overlapping any shapes!
   - Never cross pointer lines. Keep everything inside viewBox 0..380 x 0..230.`;

  const availableKeys = getAvailableApiKeys();
  const preferredModels = Array.from(
    new Set([
      'googleai/gemini-3-flash-preview',
      'googleai/gemini-flash-latest',
      ...CANDIDATE_MODELS,
    ])
  );

  for (const key of availableKeys) {
    for (const model of preferredModels) {
      try {
        const client = createAiClient(key, model);
        const resp: any = await Promise.race([
          client.generate({
            model,
            prompt: diagramPrompt,
            config: {
              maxOutputTokens: 4096,
              temperature: 0.2,
            },
          }),
          new Promise((_, reject) => setTimeout(() => reject(new Error('Diagram timeout')), 18000)),
        ]);
        const text = (resp?.text || '').replace(/```(?:svg|xml)?|```/gi, '').trim();
        if (isDetailedDiagramSvg(text)) {
          return text.match(/<svg[\s\S]*?<\/svg>/i)![0];
        }
      } catch {
        // try next model/key
      }
    }
  }

  return '';
}
