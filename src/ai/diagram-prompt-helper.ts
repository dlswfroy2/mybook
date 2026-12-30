import { isBiologySubject } from '@/ai/question-standards';

/**
 * Extracts only the single-letter diagram labels (A, B, C, D, X, Y, Z, P, Q, R)
 * that are actually referenced in the question text so unused labels are never drawn.
 */
function extractUsedLabelsFromQuestion(questionText?: string): string[] {
  if (!questionText) return [];
  const matches = questionText.match(/(?:^|[\s"\u2018\u201C(,[\u0964])([ABCDXYZPQR])(?=[\s"\u2019\u201D),.\u0964\-–:]|$)/g) || [];
  const found = new Set<string>();
  for (const m of matches) {
    const ch = m.replace(/[^ABCDXYZPQR]/g, '');
    if (ch) found.add(ch);
  }
  return Array.from(found);
}

/**
 * Builds a ready-to-paste Gemini / ChatGPT image generation prompt for a diagram question
 * matching Bangladesh NCTB / SSC / HSC Board Exam black-and-white 2D line-art standards.
 */
export function buildExternalDiagramImagePrompt(
  description: string,
  subject = '',
  questionText = ''
): string {
  const cleanDesc = String(description || '').replace(/\s+/g, ' ').trim();
  if (!cleanDesc) return '';

  const isBio = isBiologySubject(subject);
  const subjectLabel = subject ? `${subject} ` : '';
  const isMultiFigure = /(?:চিত্র\s*[-–:]?\s*[ABC১২৩PQR]|পাশাপাশি|একাধিক\s*চিত্র|side[-\s]*by[-\s]*side|ও\s*চিত্র)/i.test(cleanDesc);
  const usedLabels = extractUsedLabelsFromQuestion(questionText);
  const hasExplicitLabels = questionText
    ? usedLabels.length > 0
    : /(?:^|[\s,])(?:[ABCDXYZPQR]\s*=|[ABCDXYZPQR]\s*চিহ্নিত)/i.test(cleanDesc);

  const labelInstruction = hasExplicitLabels
    ? usedLabels.length > 0
      ? `কেবল প্রশ্নে ব্যবহৃত অংশগুলোতে সরু কালো তীরচিহ্ন দিয়ে শুধু ${usedLabels.join(', ')} অক্ষরগুলো চিহ্নিত করবে (অতিরিক্ত কোনো অপ্রয়োজনীয় অক্ষর লিখবে না)`
      : `উপরে উল্লিখিত অংশগুলোকে সরু কালো তীরচিহ্ন দিয়ে নির্ধারিত সংক্ষিপ্ত অক্ষর দিয়ে চিহ্নিত করবে`
    : `কোনো A, B, C, D বা X, Y অক্ষর বা তীরচিহ্ন দেওয়ার প্রয়োজন নেই — শুধু পরিষ্কার মূল চিত্রটি আঁকবে`;

  const layoutRule = isMultiFigure
    ? `২. **পাশাপাশি একাধিক চিত্র (একই ছবির ভেতরে)**: উল্লিখিত প্রতিটি চিত্রকে একসাথে একটি প্রশস্ত (horizontal) ছবিতে পরিষ্কারভাবে পাশাপাশি বসাবে এবং প্রতিটি চিত্রের ঠিক নিচে তার নির্ধারিত নাম (যেমন: "চিত্র-A", "চিত্র-B" অথবা "চিত্র-১", "চিত্র-২") স্পষ্টভাবে লিখবে।
৩. চিত্রে কোনো অংশের পূর্ণ নাম বা উত্তর লিখবে না — ${labelInstruction} এবং চিত্রের নিচে বাড়তি কোনো ডবল/দ্বিতীয় লাইনের ক্যাপশন লিখবে না।`
    : `২. চিত্রে কোনো অংশের পূর্ণ নাম বা উত্তর লিখবে না — ${labelInstruction}।
৩. চিত্রের নিচে কেবল একবারই একটি সংক্ষিপ্ত শিরোনাম লিখবে (যেমন: "চিত্র: কোষ চক্র")। কখনোই দ্বিতীয় লাইন বা "চিত্র: A, B, C ও D" লিখবে না।`;

  if (isBio) {
    return `বাংলাদেশের এসএসসি/এইচএসসি বোর্ড পরীক্ষার জীববিজ্ঞান প্রশ্নপত্রের আদলে ধবধবে সাদা পটভূমিতে (#FFFFFF) একটি পরিষ্কার, উচ্চ-রেজোলিউশনের সাদা-কালো 2D বৈজ্ঞানিক লাইন-আর্ট চিত্র তৈরি করো।
চিত্রের বিষয়: ${cleanDesc}
কঠোর নিয়ম (অক্ষরে অক্ষরে পালন করবে):
১. সম্পূর্ণ সমতল দ্বিমাত্রিক (2D) সাদা-কালো কালির রেখাচিত্র হবে; কোনো 3D শেডিং, রঙ, ধূসর গ্রেডিং, ছায়া বা আলংকারিক বর্ডার/ফ্রেম থাকবে না।
${layoutRule}`;
  }

  return `বাংলাদেশের বোর্ড পরীক্ষার ${subjectLabel}প্রশ্নপত্রের আদলে ধবধবে সাদা পটভূমিতে (#FFFFFF) একটি পরিষ্কার, উচ্চ-রেজোলিউশনের সাদা-কালো 2D বৈজ্ঞানিক/জ্যামিতিক লাইন-আর্ট চিত্র তৈরি করো।
চিত্রের বিষয়: ${cleanDesc}
কঠোর নিয়ম (অক্ষরে অক্ষরে পালন করবে):
১. সম্পূর্ণ সমতল দ্বিমাত্রিক (2D) পরিষ্কার কালো কালির রেখাচিত্র হবে; কোনো 3D শেডিং, রঙ, ছায়া বা বাড়তি বর্ডার/ফ্রেম থাকবে না।
${layoutRule}`;
}