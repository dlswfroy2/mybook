/**
 * NCTB textbook Math & Higher Math sub-chapters (অনুশীলনী) for Classes 6–10.
 * Keyed by curriculum class ('6', '7', '8', '9-10'), subject ('গণিত' | 'উচ্চতর গণিত'), and chapter number.
 */

export interface MathSubChapter {
  /** Short exercise code, e.g. '২.১' */
  code: string;
  /** Compact chip label, e.g. 'অনুশীলনী ২.১ (সেট)' */
  label: string;
  /** Topic hint shown/passed to AI without commas so splitChapterList keeps it intact */
  topic: string;
  /** Full string stored in chapter list and sent to AI */
  fullLabel: string;
}

interface RawSubChapter {
  code: string;
  topic: string;
}

function buildSubChapters(parentChapter: string, raw: RawSubChapter[]): MathSubChapter[] {
  const cleanParent = parentChapter.trim();
  return raw.map((item) => ({
    code: item.code,
    topic: item.topic,
    label: `অনুশীলনী ${item.code} (${item.topic})`,
    fullLabel: `${cleanParent} (অনুশীলনী ${item.code}: ${item.topic})`,
  }));
}

const GENERAL_MATH_RAW: Record<string, Record<number, RawSubChapter[]>> = {
  '6': {
    1: [
      { code: '১.১', topic: 'অঙ্কপাতন' },
      { code: '১.২', topic: 'বিভাজ্যতা ও মৌলিক সংখ্যা' },
      { code: '১.৩', topic: 'গ.সা.গু ও ল.সা.গু' },
      { code: '১.৪', topic: 'সাধারণ ভগ্নাংশ' },
      { code: '১.৫', topic: 'ভগ্নাংশের গুণ ও ভাগ' },
      { code: '১.৬', topic: 'দশমিক ভগ্নাংশ' },
    ],
    2: [
      { code: '২.১', topic: 'অনুপাত' },
      { code: '২.২', topic: 'শতকরা' },
      { code: '২.৩', topic: 'ঐকিক নিয়ম' },
    ],
    3: [
      { code: '৩.১', topic: 'পূর্ণসংখ্যা ও সংখ্যারেখা' },
      { code: '৩.২', topic: 'পূর্ণসংখ্যার যোগ' },
      { code: '৩.৩', topic: 'পূর্ণসংখ্যার বিয়োগ' },
    ],
    4: [
      { code: '৪.১', topic: 'চলক ও রাশি' },
      { code: '৪.২', topic: 'সূচক ও মান নির্ণয়' },
      { code: '৪.৩', topic: 'যোগ ও বিয়োগ' },
    ],
    6: [
      { code: '৬.১', topic: 'বিন্দু রেখা ও কোণ' },
      { code: '৬.২', topic: 'ত্রিভুজ ও চতুর্ভুজ' },
    ],
  },
  '7': {
    1: [
      { code: '১.১', topic: 'বর্গ ও বর্গমূল' },
      { code: '১.২', topic: 'ভাগ ও দশমিক বর্গমূল' },
    ],
    2: [
      { code: '২.১', topic: 'অনুপাত ও সমানুপাত' },
      { code: '২.২', topic: 'লাভ-ক্ষতি' },
      { code: '২.৩', topic: 'ঐকিক নিয়ম' },
    ],
    4: [
      { code: '৪.১', topic: 'বীজগণিতীয় গুণ' },
      { code: '৪.২', topic: 'বীজগণিতীয় ভাগ' },
      { code: '৪.৩', topic: 'সরলীকরণ ও বন্ধনী' },
    ],
    5: [
      { code: '৫.১', topic: 'বর্গ ও মান নির্ণয়' },
      { code: '৫.২', topic: 'গুণফল নির্ণয়' },
      { code: '৫.৩', topic: 'উৎপাদকে বিশ্লেষণ' },
      { code: '৫.৪', topic: 'গ.সা.গু ও ল.সা.গু' },
    ],
    6: [
      { code: '৬.১', topic: 'লঘিষ্ঠকরণ ও সমহর' },
      { code: '৬.২', topic: 'যোগ বিয়োগ ও সরল' },
    ],
    7: [
      { code: '৭.১', topic: 'সমীকরণ সমাধান' },
      { code: '৭.২', topic: 'বাস্তব সমস্যা' },
      { code: '৭.৩', topic: 'লেখচিত্র' },
    ],
    9: [
      { code: '৯.১', topic: 'কোণ ও বাহু' },
      { code: '৯.২', topic: 'উপপাদ্য ও প্রয়োগ' },
      { code: '৯.৩', topic: 'ত্রিভুজ অঙ্কন' },
    ],
    10: [
      { code: '১০.১', topic: 'সর্বসমতা' },
      { code: '১০.২', topic: 'বৃত্ত ও সদৃশতা' },
    ],
  },
  '8': {
    2: [
      { code: '২.১', topic: 'সরল মুনাফা' },
      { code: '২.২', topic: 'চক্রবৃদ্ধি মুনাফা' },
    ],
    4: [
      { code: '৪.১', topic: 'বর্গ সূত্রাবলি' },
      { code: '৪.২', topic: 'ঘন সূত্রাবলি' },
      { code: '৪.৩', topic: 'উৎপাদকে বিশ্লেষণ' },
      { code: '৪.৪', topic: 'গ.সা.গু ও ল.সা.গু' },
    ],
    5: [
      { code: '৫.১', topic: 'লঘিষ্ঠকরণ ও যোগ-বিয়োগ' },
      { code: '৫.২', topic: 'গুণ ভাগ ও সরল' },
    ],
    6: [
      { code: '৬.১', topic: 'প্রতিস্থাপন ও অপনয়ন' },
      { code: '৬.২', topic: 'লেখচিত্র ও বাস্তব সমস্যা' },
    ],
    8: [
      { code: '৮.১', topic: 'উপপাদ্য ও প্রমাণ' },
      { code: '৮.২', topic: 'সম্পাদ্য ও অঙ্কন' },
    ],
    10: [
      { code: '১০.১', topic: 'জ্যা সম্পর্কিত উপপাদ্য' },
      { code: '১০.২', topic: 'ব্যাস ও স্পর্শক' },
      { code: '১০.৩', topic: 'পরিধি ও ক্ষেত্রফল' },
    ],
  },
  '9-10': {
    2: [
      { code: '২.১', topic: 'সেট' },
      { code: '২.২', topic: 'অন্বয় ও ফাংশন' },
    ],
    3: [
      { code: '৩.১', topic: 'বর্গ সংবলিত সূত্রাবলি' },
      { code: '৩.২', topic: 'ঘন সংবলিত সূত্রাবলি' },
      { code: '৩.৩', topic: 'উৎপাদকে বিশ্লেষণ' },
      { code: '৩.৪', topic: 'ভাগশেষ উপপাদ্য' },
      { code: '৩.৫', topic: 'বীজগাণিতিক সমস্যা' },
    ],
    4: [
      { code: '৪.১', topic: 'সূচক' },
      { code: '৪.২', topic: 'লগারিদম' },
      { code: '৪.৩', topic: 'বৈজ্ঞানিক রূপ ও সাধারণ লগ' },
    ],
    5: [
      { code: '৫.১', topic: 'একঘাত সমীকরণ' },
      { code: '৫.২', topic: 'দ্বিঘাত সমীকরণ' },
    ],
    6: [
      { code: '৬.১', topic: 'রেখা ও কোণ' },
      { code: '৬.২', topic: 'ত্রিভুজ' },
      { code: '৬.৩', topic: 'উপপাদ্য ও প্রয়োগ' },
    ],
    7: [
      { code: '৭.১', topic: 'ত্রিভুজ অঙ্কন' },
      { code: '৭.২', topic: 'চতুর্ভুজ অঙ্কন' },
    ],
    8: [
      { code: '৮.১', topic: 'জ্যা ও ব্যাস' },
      { code: '৮.২', topic: 'বৃত্তস্থ ও কেন্দ্রস্থ কোণ' },
      { code: '৮.৩', topic: 'বৃত্তস্থ চতুর্ভুজ' },
      { code: '৮.৪', topic: 'স্পর্শক' },
      { code: '৮.৫', topic: 'বৃত্ত সম্পর্কিত সম্পাদ্য' },
    ],
    9: [
      { code: '৯.১', topic: 'ত্রিকোণমিতিক অনুপাত ও অভেদ' },
      { code: '৯.২', topic: 'নির্দিষ্ট কোণের অনুপাত ও সমাধান' },
    ],
    11: [
      { code: '১১.১', topic: 'অনুপাত ও সমানুপাত' },
      { code: '১১.২', topic: 'ধারাবাহিক অনুপাত ও বাস্তব সমস্যা' },
    ],
    12: [
      { code: '১২.১', topic: 'সমীকরণের সামঞ্জস্যতা' },
      { code: '১২.২', topic: 'সমাধান পদ্ধতি' },
      { code: '১২.৩', topic: 'লেখচিত্রের সাহায্যে সমাধান' },
      { code: '১২.৪', topic: 'বাস্তবভিত্তিক সমস্যা' },
    ],
    13: [
      { code: '১৩.১', topic: 'সমান্তর ধারা' },
      { code: '১৩.২', topic: 'গুণোত্তর ধারা' },
    ],
    14: [
      { code: '১৪.১', topic: 'রেখাংশের অনুপাত' },
      { code: '১৪.২', topic: 'সদৃশ ত্রিভুজ' },
      { code: '১৪.৩', topic: 'প্রতিসমতা' },
    ],
    16: [
      { code: '১৬.১', topic: 'ত্রিভুজক্ষেত্রের ক্ষেত্রফল' },
      { code: '১৬.২', topic: 'চতুর্ভুজ ও বহুভুজের ক্ষেত্রফল' },
      { code: '১৬.৩', topic: 'বৃত্ত ও বৃত্তকলা' },
      { code: '১৬.৪', topic: 'ঘনবস্তু সিলিন্ডার ও ঘনক' },
    ],
  },
};

const HIGHER_MATH_RAW: Record<number, RawSubChapter[]> = {
  1: [
    { code: '১.১', topic: 'সেট' },
    { code: '১.২', topic: 'অন্বয় ও ফাংশন' },
  ],
  3: [
    { code: '৩.১', topic: 'লম্ব অভিক্ষেপ ও উপপাদ্য' },
    { code: '৩.২', topic: 'বৃত্ত পরিকেন্দ্র ও নববিন্দু বৃত্ত' },
  ],
  5: [
    { code: '৫.১', topic: 'এক চলকবিশিষ্ট দ্বিঘাত' },
    { code: '৫.২', topic: 'বর্গমূলীয় সমীকরণ' },
    { code: '৫.৩', topic: 'সূচকীয় সমীকরণ' },
    { code: '৫.৪', topic: 'দ্বিচলক দ্বিঘাত সহসমীকরণ' },
    { code: '৫.৫', topic: 'বাস্তব সমস্যা' },
    { code: '৫.৬', topic: 'সূচকীয় সহসমীকরণ' },
    { code: '৫.৭', topic: 'লেখচিত্রের সাহায্যে সমাধান' },
  ],
  6: [
    { code: '৬.১', topic: 'এক চলকবিশিষ্ট অসমতা' },
    { code: '৬.২', topic: 'দ্বিচলক অসমতা' },
    { code: '৬.৩', topic: 'লেখচিত্রের সাহায্যে অসমতা' },
  ],
  8: [
    { code: '৮.১', topic: 'রেডিয়ান ও বৃত্তীয় পরিমাপ' },
    { code: '৮.২', topic: 'ত্রিকোণমিতিক অনুপাত ও অভেদ' },
    { code: '৮.৩', topic: 'যেকোনো কোণের অনুপাত ও সমীকরণ' },
  ],
  9: [
    { code: '৯.১', topic: 'সূচক' },
    { code: '৯.২', topic: 'লগারিদম ও ফাংশন' },
  ],
  10: [
    { code: '১০.১', topic: 'প্যাসকেলের ত্রিভুজ ও দ্বিপদী' },
    { code: '১০.২', topic: 'দ্বিপদী উপপাদ্যের প্রয়োগ' },
  ],
  11: [
    { code: '১১.১', topic: 'দুই বিন্দুর দূরত্ব' },
    { code: '১১.২', topic: 'ত্রিভুজ ও বহুভুজের ক্ষেত্রফল' },
    { code: '১১.৩', topic: 'সরলরেখার ঢাল' },
    { code: '১১.৪', topic: 'সরলরেখার সমীকরণ' },
  ],
};

const BENGALI_WORD_ORDINAL_MAP: Array<[string, number]> = [
  ['সপ্তদশ', 17],
  ['ষোড়শ', 16],
  ['ষোড়শ', 16],
  ['পঞ্চদশ', 15],
  ['চতুর্দশ', 14],
  ['ত্রয়োদশ', 13],
  ['ত্রয়োদশ', 13],
  ['দ্বাদশ', 12],
  ['একাদশ', 11],
  ['দশম', 10],
  ['নবম', 9],
  ['অষ্টম', 8],
  ['সপ্তম', 7],
  ['ষষ্ঠ', 6],
  ['পঞ্চম', 5],
  ['চতুর্থ', 4],
  ['তৃতীয়', 3],
  ['তৃতীয়', 3],
  ['দ্বিতীয়', 2],
  ['দ্বিতীয়', 2],
  ['প্রথম', 1],
];

const BN_DIGITS = ['০', '১', '২', '৩', '৪', '৫', '৬', '৭', '৮', '৯'];

export function extractMathChapterNumber(chapter: string): number | null {
  const s = String(chapter || '').trim();
  if (!s) return null;

  const digitMatch = s.match(/^([০-৯0-9]+)/);
  if (digitMatch) {
    const ascii = digitMatch[1].replace(/[০-৯]/g, (d) => String(BN_DIGITS.indexOf(d)));
    const num = parseInt(ascii, 10);
    if (!Number.isNaN(num) && num >= 1 && num <= 20) return num;
  }

  for (const [word, num] of BENGALI_WORD_ORDINAL_MAP) {
    if (s.startsWith(word)) return num;
  }
  return null;
}

function normalizeMathClassKey(classId?: string | number | null): string {
  const s = String(classId || '').trim();
  if (s === '9' || s === '10' || s === '9-10') return '9-10';
  return s;
}

export function getMathSubChapters(
  classId?: string | number | null,
  subject?: string | null,
  chapter?: string | null
): MathSubChapter[] {
  const sub = String(subject || '').trim().toLowerCase();
  if (!sub || !chapter) return [];

  const isHigherMath =
    sub.includes('উচ্চতর') || sub.includes('higher math');
  const isGeneralMath =
    !isHigherMath && (sub.includes('গণিত') || sub.includes('math'));

  if (!isHigherMath && !isGeneralMath) return [];

  const chNum = extractMathChapterNumber(chapter);
  if (!chNum) return [];

  const classKey = normalizeMathClassKey(classId);
  const rawList = isHigherMath
    ? (classKey === '9-10' ? HIGHER_MATH_RAW[chNum] : undefined)
    : GENERAL_MATH_RAW[classKey]?.[chNum];

  if (!rawList || rawList.length === 0) return [];
  return buildSubChapters(chapter, rawList);
}

/**
 * Returns the chapter/sub-chapter selection state for a parent Math chapter row.
 */
export function getParentChapterSelectionState(
  chapter: string,
  subChapters: MathSubChapter[],
  selectedList: string[]
): {
  isParentSelected: boolean;
  selectedSubs: MathSubChapter[];
  anySelected: boolean;
} {
  const isParentSelected = selectedList.includes(chapter);
  const selectedSubs =
    subChapters.length > 0
      ? subChapters.filter((sub) => isParentSelected || selectedList.includes(sub.fullLabel))
      : [];
  return {
    isParentSelected,
    selectedSubs,
    anySelected: isParentSelected || selectedSubs.length > 0,
  };
}

/**
 * Toggles a parent chapter:
 * - When turning ON: selects the parent chapter itself (meaning all its sub-chapters) and removes redundant individual sub labels.
 * - When turning OFF: removes the parent chapter AND any of its selected sub-chapters.
 */
export function toggleParentChapterWithSubs(
  chapter: string,
  subChapters: MathSubChapter[],
  selectedList: string[]
): string[] {
  const subSet = new Set(subChapters.map((s) => s.fullLabel));
  const { anySelected } = getParentChapterSelectionState(chapter, subChapters, selectedList);

  const withoutThisChapter = selectedList.filter((item) => item !== chapter && !subSet.has(item));
  if (anySelected) {
    return withoutThisChapter;
  }
  return [...withoutThisChapter, chapter];
}

/**
 * Toggles an individual sub-chapter (e.g. ২.১):
 * - If the whole parent chapter is currently selected, expands it into its sub-chapters and removes the toggled one.
 * - If turning ON the last missing sub-chapter, collapses neatly back to all selected sub-chapters (or individual entries).
 */
export function toggleSubChapterItem(
  chapter: string,
  subChapters: MathSubChapter[],
  targetSub: MathSubChapter,
  selectedList: string[]
): string[] {
  const subSet = new Set(subChapters.map((s) => s.fullLabel));
  const withoutThisChapter = selectedList.filter((item) => item !== chapter && !subSet.has(item));
  const currentSelected = new Set(
    selectedList.includes(chapter)
      ? subChapters.map((s) => s.fullLabel)
      : selectedList.filter((item) => subSet.has(item))
  );

  if (currentSelected.has(targetSub.fullLabel)) {
    currentSelected.delete(targetSub.fullLabel);
  } else {
    currentSelected.add(targetSub.fullLabel);
  }

  const orderedSelected = subChapters
    .map((s) => s.fullLabel)
    .filter((lbl) => currentSelected.has(lbl));

  return [...withoutThisChapter, ...orderedSelected];
}
