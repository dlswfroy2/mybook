/**
 * NCTB English For Today (1st Paper) unit lessons for Classes 7–10.
 * (Class 6 already lists individual lessons directly in subject-chapters.ts.)
 * Keyed by curriculum class ('7', '8', '9-10') and unit number.
 */

import type { MathSubChapter } from './math-subchapters';

interface RawEnglishLesson {
  /** Short lesson number, e.g. 1 -> displayed as 'Lesson 1: ...' and code '1.1' */
  num: number;
  /** Official NCTB lesson title */
  title: string;
}

function buildEnglishLessons(
  parentUnit: string,
  unitNum: number,
  raw: RawEnglishLesson[]
): MathSubChapter[] {
  const cleanParent = parentUnit.trim();
  return raw.map((item) => ({
    code: `${unitNum}.${item.num}`,
    topic: item.title,
    label: `Lesson ${item.num}: ${item.title}`,
    fullLabel: `${cleanParent} (Lesson ${item.num}: ${item.title})`,
  }));
}

const ENGLISH_1ST_LESSONS_RAW: Record<string, Record<number, RawEnglishLesson[]>> = {
  '7': {
    1: [
      { num: 1, title: 'In the Classroom' },
      { num: 2, title: 'Outside School' },
      { num: 3, title: 'In the House' },
      { num: 4, title: 'In the Street' },
      { num: 5, title: 'At a Bookshop' },
      { num: 6, title: 'In a Restaurant' },
      { num: 7, title: 'At a Railway Station' },
    ],
    2: [
      { num: 1, title: 'Find Your Word' },
      { num: 2, title: 'Find Your Chapter' },
    ],
    3: [
      { num: 1, title: 'Prize-giving Day at School' },
      { num: 2, title: "Flora's First Day at School (1)" },
      { num: 3, title: "Flora's First Day at School (2)" },
      { num: 4, title: 'A Sad Day for Farabi' },
      { num: 5, title: 'The Best Friend' },
    ],
    4: [
      { num: 1, title: 'A Teacher (1)' },
      { num: 2, title: 'A Teacher (2)' },
      { num: 3, title: 'A New Generation' },
      { num: 4, title: 'Whose Child is This?' },
      { num: 5, title: 'Fixed Price Shop' },
      { num: 6, title: 'Morality Shop' },
      { num: 7, title: 'The Homemaker (1)' },
      { num: 8, title: 'The Homemaker (2)' },
      { num: 9, title: 'Hridoy Gets a Letter from his Cousin' },
      { num: 10, title: 'A Friend of the Poor' },
      { num: 11, title: 'Waiting for a Torch Bearer' },
      { num: 12, title: 'A Hospital Window' },
    ],
    5: [
      { num: 1, title: 'Begum Rokeya (1)' },
      { num: 2, title: 'Begum Rokeya (2)' },
      { num: 3, title: 'Helen Keller' },
      { num: 4, title: 'Two Women' },
    ],
    6: [
      { num: 1, title: "A Day in Zishan's Life" },
      { num: 2, title: 'Leisure' },
      { num: 3, title: 'What are They Doing?' },
      { num: 4, title: 'Travelling by Train (1)' },
      { num: 5, title: 'Travelling by Train (2)' },
      { num: 6, title: 'From a Railway Carriage' },
      { num: 7, title: 'Under the Full Moon' },
      { num: 8, title: 'The Selfish Giant (1)' },
      { num: 9, title: 'The Selfish Giant (2)' },
      { num: 10, title: 'The Selfish Giant (3)' },
      { num: 11, title: 'The Selfish Giant (4)' },
    ],
    7: [
      { num: 1, title: 'Tales of Two Players (1)' },
      { num: 2, title: 'Tales of Two Players (2)' },
      { num: 3, title: 'What Games and Sports Do You Like?' },
      { num: 4, title: 'Sports Personalities' },
      { num: 5, title: 'Our Winners in the Global Arena' },
    ],
    8: [
      { num: 1, title: 'I Like Folk Songs' },
      { num: 2, title: "Kobita's Village" },
      { num: 3, title: 'Paul Visits Sundarpur' },
      { num: 4, title: "Paul Visits Kobita's House" },
      { num: 5, title: 'Paul and His Family' },
    ],
    9: [
      { num: 1, title: 'Planet Earth in Crisis' },
      { num: 2, title: 'What Happens in Bangladesh?' },
      { num: 3, title: 'What Can We Do?' },
    ],
  },
  '8': {
    1: [
      { num: 1, title: 'Folk Song' },
      { num: 2, title: 'Nakshi Kantha' },
      { num: 3, title: 'Our Ethnic Communities' },
      { num: 4, title: 'Bangladeshi Cuisine' },
      { num: 5, title: "The Children's Songs" },
    ],
    2: [
      { num: 1, title: 'Good Food' },
      { num: 2, title: 'Kinds of Food' },
      { num: 3, title: 'Our Daily Diet' },
      { num: 4, title: 'A Delicious Dish' },
      { num: 5, title: 'The Little Plant' },
    ],
    3: [
      { num: 1, title: 'Health' },
      { num: 2, title: 'Ode on Solitude' },
      { num: 3, title: 'Hygiene' },
      { num: 4, title: 'A Dialogue' },
      { num: 5, title: 'A Letter' },
      { num: 6, title: 'Physical Exercise' },
      { num: 7, title: 'A Healthy and Happy Family' },
      { num: 8, title: 'Making a Class Committee' },
    ],
    4: [
      { num: 1, title: 'Introducing a Table of Contents' },
      { num: 2, title: 'Using a Dictionary' },
      { num: 3, title: 'Looking up Words in a Dictionary' },
      { num: 4, title: 'Meanings of Words' },
      { num: 5, title: 'Synonyms and Antonyms' },
    ],
    5: [
      { num: 1, title: 'The Little Bird' },
      { num: 2, title: 'Poems about Nature' },
      { num: 3, title: 'Dancing Bears' },
      { num: 4, title: 'The Farming Teacher' },
      { num: 5, title: 'Beauty of Our Small Ethnic Communities' },
    ],
    6: [
      { num: 1, title: 'At the Airport' },
      { num: 2, title: 'Filling in a Form' },
      { num: 3, title: 'Going Through Immigration' },
      { num: 4, title: 'Boarding the Plane' },
      { num: 5, title: 'Announcements on Board (1)' },
      { num: 6, title: 'Announcements on Board (2)' },
      { num: 7, title: 'Reaching Bangkok' },
      { num: 8, title: 'The Destination' },
      { num: 9, title: 'The Tha Kha Floating Market' },
    ],
    7: [
      { num: 1, title: 'Pearls! Pearls! Pearls!' },
      { num: 2, title: 'The Ama Divers' },
      { num: 3, title: 'River Gypsies in Bangladesh (1)' },
      { num: 4, title: 'River Gypsies in Bangladesh (2)' },
      { num: 5, title: 'Refugees' },
    ],
    8: [
      { num: 1, title: 'What is News?' },
      { num: 2, title: 'The First Newspaper' },
      { num: 3, title: 'TV News Report' },
      { num: 4, title: 'Walk-in Interview!' },
      { num: 5, title: 'A Torch Bearer' },
    ],
    9: [
      { num: 1, title: 'The Wheel' },
      { num: 2, title: 'The History of the Wheel' },
      { num: 3, title: 'The Fastest Wheel on Earth' },
      { num: 4, title: 'Taking Off' },
      { num: 5, title: 'Future Aircraft' },
      { num: 6, title: 'Paper and Wheel' },
      { num: 7, title: 'Contemplation' },
    ],
    10: [
      { num: 1, title: 'The Truthful Dove (1)' },
      { num: 2, title: 'The Truthful Dove (2)' },
      { num: 3, title: 'The Truthful Dove (3)' },
      { num: 4, title: 'A Summer Story' },
    ],
    11: [
      { num: 1, title: "Women's Role in Uprisings" },
    ],
  },
  '9-10': {
    1: [
      { num: 1, title: 'Mr. Moti' },
      { num: 2, title: 'Girl' },
      { num: 3, title: 'O Me! O Life!' },
    ],
    2: [
      { num: 1, title: 'The Greed of the Mighty Rivers' },
      { num: 2, title: 'Environmental Pollution' },
      { num: 3, title: 'Man and Climate' },
      { num: 4, title: 'The Wheel of Cyclone' },
      { num: 5, title: 'A Friend of the Earth' },
    ],
    3: [
      { num: 1, title: 'Have You Any Favourite Pastime?' },
      { num: 2, title: 'Reading Really Helps!' },
      { num: 3, title: 'Change in Pastime' },
      { num: 4, title: 'Change in Pastimes in Bangladesh' },
      { num: 5, title: 'Pastimes Vary' },
    ],
    4: [
      { num: 1, title: "Mother's Day" },
      { num: 2, title: 'May Day' },
      { num: 3, title: 'International Mother Language Day - 1' },
      { num: 4, title: 'International Mother Language Day - 2' },
      { num: 5, title: 'Independence Day' },
      { num: 6, title: 'Pahela Boishakh' },
    ],
    5: [
      { num: 1, title: 'The Ferry Boat' },
      { num: 2, title: 'Are We Too Many?' },
      { num: 3, title: 'Our Food and Shelter' },
      { num: 4, title: 'The Story of Lipi' },
      { num: 5, title: "Let's Become Skilled Workforce" },
    ],
    6: [
      { num: 1, title: 'Nepal, the Land of the Everest' },
      { num: 2, title: 'Sri Lanka: The Pearl of the Indian Ocean' },
      { num: 3, title: 'The Maldives' },
      { num: 4, title: 'India: Unity in Diversity' },
      { num: 5, title: 'Bhutan: The Land of Happiness' },
    ],
    7: [
      { num: 1, title: 'Zainul Abedin, The Great Artist' },
      { num: 2, title: 'The Art of Silence' },
      { num: 3, title: 'The Beginning' },
      { num: 4, title: 'Love for Humanity (Part 1)' },
      { num: 5, title: 'Love for Humanity' },
      { num: 6, title: 'The Wizard of Apple' },
      { num: 7, title: "Jobs' Childhood" },
    ],
    8: [
      { num: 1, title: 'The Shat Gambuj Mosque' },
      { num: 2, title: 'The Somapura Mahavihara' },
      { num: 3, title: 'The Statue of Liberty' },
      { num: 4, title: 'Lake Baikal' },
    ],
    9: [
      { num: 1, title: 'Jobs that People Do' },
      { num: 2, title: 'Weird Jobs Around' },
      { num: 3, title: 'Floral Career' },
    ],
    10: [
      { num: 1, title: 'I Have a Dream' },
      { num: 2, title: 'They Had Dreams (Part 1)' },
      { num: 3, title: 'They Had Dreams (Part 2)' },
    ],
    11: [
      { num: 1, title: 'Books' },
      { num: 2, title: 'Two Mothers Remembered' },
      { num: 3, title: 'The Sands of Dee' },
      { num: 4, title: 'Time, You Old Gipsy Man' },
      { num: 5, title: 'Stopping by Woods on a Snowy Evening' },
      { num: 6, title: 'The Purple Jar (Part 1)' },
      { num: 7, title: 'The Purple Jar (Part 2)' },
      { num: 8, title: 'The Purple Jar (Part 3)' },
      { num: 9, title: 'A Pound of Flesh' },
      { num: 10, title: 'The Three Caskets' },
      { num: 11, title: 'The Trial' },
    ],
    12: [
      { num: 1, title: 'My Roots' },
      { num: 2, title: 'My Roots-2' },
      { num: 3, title: 'The Return of the Native' },
      { num: 4, title: 'In Search of Identity' },
    ],
    13: [
      { num: 1, title: 'Loneliness: Causes, Effects and Prevention' },
      { num: 2, title: 'Solitude' },
      { num: 3, title: 'The Story of an Hour' },
    ],
    14: [
      { num: 1, title: 'Renewable Energy Sources (Part 1)' },
      { num: 2, title: 'Renewable Energy Sources (Part 2)' },
      { num: 3, title: 'Alternative Power Supply (Dialogue)' },
      { num: 4, title: 'Green Energy (Dialogue)' },
    ],
    15: [
      { num: 1, title: 'Media and Modes of E-communication' },
      { num: 2, title: 'Social Network Services' },
      { num: 3, title: 'E-learning' },
    ],
    16: [
      { num: 1, title: 'Graffiti' },
    ],
  },
};

const ENGLISH_WORD_NUMBER_MAP: Record<string, number> = {
  one: 1,
  two: 2,
  three: 3,
  four: 4,
  five: 5,
  six: 6,
  seven: 7,
  eight: 8,
  nine: 9,
  ten: 10,
  eleven: 11,
  twelve: 12,
  thirteen: 13,
  fourteen: 14,
  fifteen: 15,
  sixteen: 16,
  seventeen: 17,
  eighteen: 18,
  nineteen: 19,
  twenty: 20,
};

export function extractEnglishUnitNumber(unit: string): number | null {
  const s = String(unit || '').trim();
  if (!s) return null;

  const digitMatch = s.match(/^unit\s*[-:]?\s*(\d{1,2})\b/i);
  if (digitMatch) {
    const num = parseInt(digitMatch[1], 10);
    if (!Number.isNaN(num) && num >= 1 && num <= 20) return num;
  }

  const wordMatch = s.match(/^unit\s+([a-z]+)\b/i);
  if (wordMatch) {
    const mapped = ENGLISH_WORD_NUMBER_MAP[wordMatch[1].toLowerCase()];
    if (mapped) return mapped;
  }

  return null;
}

function normalizeEnglishClassKey(classId?: string | number | null): string {
  const s = String(classId || '').trim();
  if (s === '9' || s === '10' || s === '9-10') return '9-10';
  return s;
}

export function getEnglishSubChapters(
  classId?: string | number | null,
  subject?: string | null,
  unit?: string | null
): MathSubChapter[] {
  const sub = String(subject || '').trim().toLowerCase();
  if (!sub || !unit) return [];

  const isSecondPaper =
    sub.includes('দ্বিতীয়') ||
    sub.includes('দ্বিতীয়') ||
    sub.includes('২য়') ||
    sub.includes('২য়') ||
    sub.includes('2nd') ||
    sub.includes('second') ||
    sub.includes('grammar');

  const isEnglishFirst =
    !isSecondPaper &&
    (sub.includes('ইংরেজি') || sub.includes('english'));

  if (!isEnglishFirst) return [];

  const unitNum = extractEnglishUnitNumber(unit);
  if (!unitNum) return [];

  const classKey = normalizeEnglishClassKey(classId);
  const rawList = ENGLISH_1ST_LESSONS_RAW[classKey]?.[unitNum];
  if (!rawList || rawList.length === 0) return [];

  return buildEnglishLessons(unit, unitNum, rawList);
}
