export interface QuestionLike {
  id: string;
  content?: string;
  imageUrl?: string;
  type?: 'creative' | 'short' | 'mcq' | string;
}

export interface DuplicateItemInfo {
  label: string;
  groupNumber: number;
  set: 'A' | 'B';
  type?: 'creative' | 'short' | 'mcq' | 'other';
  domIndex?: number;
  cardId?: string;
  peerLabels: string[];
}

export interface DuplicateGroup {
  groupNumber: number;
  groupLabel: string;
  preview: string;
  items: DuplicateItemInfo[];
}

export interface DuplicateCheckResult {
  totalChecked: number;
  duplicateCount: number;
  duplicateGroupCount: number;
  extraDuplicateCount: number;
  duplicateLabels: string[];
  duplicateGroups: DuplicateGroup[];
  orderedItems: DuplicateItemInfo[];
  firstDuplicateElement: HTMLElement | null;
}

export interface DuplicateListResult {
  totalChecked: number;
  duplicateCount: number;
  duplicateGroupCount: number;
  extraDuplicateCount: number;
  duplicateIds: Set<string>;
  groupById: Map<string, number>;
  peerLabelsById: Map<string, string[]>;
  duplicateIndices: number[];
  duplicateGroups: DuplicateGroup[];
  orderedItems: DuplicateItemInfo[];
}

const BENGALI_DIGITS = ['০', '১', '২', '৩', '৪', '৫', '৬', '৭', '৮', '৯'];

function toBengaliNum(n: number): string {
  return String(n).replace(/\d/g, (d) => BENGALI_DIGITS[Number(d)] ?? d);
}

function toAsciiDigits(str: string): string {
  return str.replace(/[০-৯]/g, (ch) => {
    const idx = BENGALI_DIGITS.indexOf(ch);
    return idx >= 0 ? String(idx) : ch;
  });
}

function compactHash(str: string): string {
  let h1 = 5381;
  let h2 = 52711;
  for (let i = 0; i < str.length; i++) {
    const c = str.charCodeAt(i);
    h1 = ((h1 << 5) + h1) ^ c;
    h2 = ((h2 << 5) + h2) ^ c;
  }
  return `${str.length}:${(h1 >>> 0).toString(36)}_${(h2 >>> 0).toString(36)}`;
}

/**
 * Normalize question text into a stable comparison key for duplicate detection.
 * Ignores serial numbers, topic tags, answer sections, whitespace, punctuation wrappers,
 * Bengali nukta Unicode form differences, and Bengali vs ASCII digits.
 * Preserves digits and core math operators (+, -, ×, ÷, =, <, >, ^, %) to avoid false matches.
 */
export function normalizeQuestionKey(rawText: string, mediaSignature = ''): string {
  if (!rawText) return '';

  let text = rawText
    .replace(/\u00A0|&nbsp;/gi, ' ')
    .replace(/[\u200B-\u200F\u202A-\u202E\u2060\uFEFF\u00AD]/g, '')
    .replace(/📌\s*(?:টপিক|Topic)\s*[:：][^\n]*/gi, '')
    .replace(/\[\s*(?:সঠিক\s*উত্তর|উত্তরঃ?|Answer)\s*[:：\-][^\]]*\]/gi, '')
    .replace(/\(\s*(?:সঠিক\s*উত্তর|উত্তরঃ?|Answer)\s*[:：\-][^)]*\)/gi, '')
    .replace(/(?:^|\n)\s*(?:সঠিক\s*উত্তর|উত্তরঃ?|উত্তর|সমাধান|Answer)\s*[:=：\-][\s\S]*$/i, '')
    .replace(/^\s*\(?[০-৯\d]+\)?\s*[।.)\]]\s*(?:\(?[০-৯\d]+\)?\s*[।.)\]]\s*)?/, '')
    .replace(/\[\s*[০-৯0-9\s.xX=+\-]+\s*\]\s*$/g, '')
    .normalize('NFC')
    // Canonicalize Bengali nukta variants (precomposed vs decomposed)
    .replace(/\u09DF/g, '\u09AF\u09BC')
    .replace(/\u09DC/g, '\u09A1\u09BC')
    .replace(/\u09DD/g, '\u09A2\u09BC');

  text = toAsciiDigits(text).toLowerCase();

  // Unify dashes to ASCII hyphen and strip punctuation/brackets/whitespace
  // while keeping letters, Bengali characters, digits, and core math operators.
  text = text
    .replace(/[–—]/g, '-')
    .replace(/[^\p{L}\p{N}\p{M}+\-×÷=<>^%]/gu, '');

  if (text.length < 5) return '';
  return mediaSignature ? `${text}::media:${mediaSignature}` : text;
}

/**
 * Strip inline HTML tags into plain text while inserting spaces at block/line boundaries.
 */
function stripHtmlToPlainText(raw: string): string {
  if (!raw) return '';
  if (!/<[a-z][\s\S]*>/i.test(raw)) return raw;
  return raw
    .replace(/<br\s*\/?>/gi, '\n')
    .replace(/<\/?(?:p|div|li|tr|td|th|h[1-6])\b[^>]*>/gi, '\n')
    .replace(/<[^>]+>/g, ' ');
}

function getElementMediaSignature(el: Element): string {
  const parts: string[] = [];
  el.querySelectorAll('img').forEach((img) => {
    const src = (img.getAttribute('src') || '').trim();
    if (src) parts.push(`img:${compactHash(src)}`);
  });
  el.querySelectorAll('svg').forEach((svg) => {
    const markup = svg.outerHTML.replace(/\s+/g, ' ').trim();
    if (markup) parts.push(`svg:${compactHash(markup)}`);
  });
  return parts.join('|');
}

function detectElementType(el: Element): 'creative' | 'short' | 'mcq' | 'other' {
  if (el.classList.contains('cq-item')) return 'creative';
  if (el.classList.contains('mcq-item')) return 'mcq';
  if (el.classList.contains('short-item')) return 'short';
  return 'other';
}

function normalizeQuestionType(type?: string): 'creative' | 'short' | 'mcq' | 'other' {
  if (type === 'creative' || type === 'cq') return 'creative';
  if (type === 'short') return 'short';
  if (type === 'mcq') return 'mcq';
  return 'other';
}

function getTypePrefix(type: 'creative' | 'short' | 'mcq' | 'other', isEnglish: boolean): string {
  if (type === 'creative') return isEnglish ? 'CQ ' : 'সৃজনশীল ';
  if (type === 'short') return isEnglish ? 'Short ' : 'সংক্ষিপ্ত ';
  if (type === 'mcq') return 'MCQ ';
  return '';
}

function extractElementLabel(el: Element, fallbackIdx: number, isEnglish: boolean): string {
  const qNumEl = el.querySelector('.q-num');
  if (qNumEl?.textContent?.trim()) {
    return qNumEl.textContent.trim();
  }
  const raw = (el.textContent || '').trim();
  const match = raw.match(/^\s*([০-৯\d]+\s*[।.)])/);
  if (match?.[1]) return match[1].trim();
  return isEnglish ? `${fallbackIdx + 1}.` : `${toBengaliNum(fallbackIdx + 1)}।`;
}

function extractQuestionTextFromElement(el: Element): string {
  const clone = el.cloneNode(true) as Element;
  clone
    .querySelectorAll('.q-num, .cq-mark, .short-mark, .question-answer-box, .answer-box')
    .forEach((node) => node.remove());
  // Preserve line breaks across block elements so answer regexes match line boundaries
  clone.querySelectorAll('br').forEach((br) => br.replaceWith('\n'));
  clone.querySelectorAll('p, div, li').forEach((block) => {
    block.append('\n');
  });
  return clone.textContent || '';
}

function extractQuestionPreview(rawText: string, maxLen = 65): string {
  if (!rawText) return '';
  let text = rawText
    .replace(/\u00A0|&nbsp;/gi, ' ')
    .replace(/[\u200B-\u200F\u202A-\u202E\u2060\uFEFF\u00AD]/g, '')
    .replace(/📌\s*(?:টপিক|Topic)\s*[:：][^\n]*/gi, '')
    .replace(/\[\s*(?:সঠিক\s*উত্তর|উত্তরঃ?|Answer)\s*[:：\-][^\]]*\]/gi, '')
    .replace(/\(\s*(?:সঠিক\s*উত্তর|উত্তরঃ?|Answer)\s*[:：\-][^)]*\)/gi, '')
    .replace(/(?:^|\n)\s*(?:সঠিক\s*উত্তর|উত্তরঃ?|উত্তর|সমাধান|Answer)\s*[:=：\-][\s\S]*$/i, '')
    .replace(/^\s*\(?[০-৯\d]+\)?\s*[।.)\]]\s*(?:\(?[০-৯\d]+\)?\s*[।.)\]]\s*)?/, '')
    .replace(/\[\s*[০-৯0-9\s.xX=+\-]+\s*\]\s*$/g, '')
    .replace(/\s+/g, ' ')
    .trim();

  if (text.length > maxLen) {
    text = `${text.slice(0, maxLen).trim()}…`;
  }
  return text;
}

function formatPeerBadgeSuffix(peerLabels: string[], isEnglish: boolean): string {
  if (peerLabels.length === 0) return '';
  const shown = peerLabels.slice(0, 3).join(', ');
  const more =
    peerLabels.length > 3
      ? isEnglish
        ? ` +${peerLabels.length - 3}`
        : ` +${toBengaliNum(peerLabels.length - 3)}`
      : '';
  return isEnglish ? ` • Same as: ${shown}${more}` : ` • একই: ${shown}${more}`;
}

/**
 * Remove duplicate highlight classes and attributes from an HTML string
 * so highlights never leak into React state, Firestore, or Print View.
 */
export function stripDuplicateHighlightsFromHtml(html: string): string {
  if (!html || (!html.includes('duplicate-question') && !html.includes('data-duplicate-'))) {
    return html;
  }
  return html
    .replace(/\s+data-duplicate-question="[^"]*"/gi, '')
    .replace(/\s+data-duplicate-group="[^"]*"/gi, '')
    .replace(/\s+data-duplicate-label="[^"]*"/gi, '')
    .replace(/\s+data-duplicate-index="[^"]*"/gi, '')
    .replace(/\s*class="([^"]*)"/gi, (match, classes: string) => {
      if (
        !classes.includes('duplicate-question-highlight') &&
        !classes.includes('duplicate-question-pulse')
      ) {
        return match;
      }
      const cleaned = classes
        .replace(/\bduplicate-question-highlight\b/g, '')
        .replace(/\bduplicate-question-pulse\b/g, '')
        .trim()
        .replace(/\s+/g, ' ');
      return cleaned ? ` class="${cleaned}"` : '';
    });
}

/**
 * Clear any DOM-level duplicate highlights inside the editor container.
 */
export function clearDuplicateHighlightsFromDom(container: HTMLElement | null): void {
  if (!container) return;
  container
    .querySelectorAll('.duplicate-question-highlight, .duplicate-question-pulse, [data-duplicate-question]')
    .forEach((el) => {
      el.classList.remove('duplicate-question-highlight', 'duplicate-question-pulse');
      el.removeAttribute('data-duplicate-question');
      el.removeAttribute('data-duplicate-group');
      el.removeAttribute('data-duplicate-label');
      el.removeAttribute('data-duplicate-index');
    });
}

function collectQuestionElementsFromContainer(container: HTMLElement): HTMLElement[] {
  const structured = Array.from(
    container.querySelectorAll<HTMLElement>('.mcq-item, .cq-item, .short-item')
  );
  if (structured.length > 0) {
    return structured;
  }

  // Fallback for pasted / manually typed plain paragraphs or divs
  const candidates: HTMLElement[] = [];
  const pushDirectBlocks = (parent: Element) => {
    Array.from(parent.children).forEach((child) => {
      if (!(child instanceof HTMLElement)) return;
      if (
        child.classList.contains('set-b-header') ||
        child.classList.contains('qr-container')
      ) {
        return;
      }
      if (child.classList.contains('template-section')) {
        pushDirectBlocks(child);
        return;
      }
      const txt = (child.textContent || '').trim();
      if (!txt || txt.includes('এখানে আপনার প্রশ্নপত্রের কন্টেন্ট সরাসরি লিখুন')) return;
      if (['P', 'DIV', 'LI'].includes(child.tagName)) {
        candidates.push(child);
      }
    });
  };
  pushDirectBlocks(container);
  return candidates;
}

/**
 * Scan the live editor DOM for duplicate questions and highlight all matching
 * occurrences in red using non-destructive CSS classes & data attributes.
 * If `.set-b-header` is present, Set A and Set B are checked independently.
 */
export function findAndHighlightDuplicatesInDom(
  container: HTMLElement | null,
  isEnglish = false
): DuplicateCheckResult {
  if (!container) {
    return {
      totalChecked: 0,
      duplicateCount: 0,
      duplicateGroupCount: 0,
      extraDuplicateCount: 0,
      duplicateLabels: [],
      duplicateGroups: [],
      orderedItems: [],
      firstDuplicateElement: null,
    };
  }

  clearDuplicateHighlightsFromDom(container);

  const elements = collectQuestionElementsFromContainer(container);
  const setBHeader = container.querySelector('.set-b-header');

  interface RawDomEntry {
    el: HTMLElement;
    rawLabel: string;
    label: string;
    preview: string;
    set: 'A' | 'B';
    type: 'creative' | 'short' | 'mcq' | 'other';
    docOrder: number;
    scopedKey: string;
  }

  const parsedEntries: RawDomEntry[] = [];
  const seenTypes = new Set<string>();
  let totalChecked = 0;

  elements.forEach((el, idx) => {
    const rawText = extractQuestionTextFromElement(el);
    const mediaSig = getElementMediaSignature(el);
    const baseKey = normalizeQuestionKey(rawText, mediaSig);
    if (!baseKey) return;

    totalChecked++;
    const isSetB = setBHeader
      ? (el.compareDocumentPosition(setBHeader) & Node.DOCUMENT_POSITION_PRECEDING) !== 0
      : false;
    const set: 'A' | 'B' = isSetB ? 'B' : 'A';
    const type = detectElementType(el);
    if (type !== 'other') seenTypes.add(type);

    parsedEntries.push({
      el,
      rawLabel: extractElementLabel(el, idx, isEnglish),
      label: '',
      preview: extractQuestionPreview(rawText),
      set,
      type,
      docOrder: idx,
      scopedKey: `${set}::${baseKey}`,
    });
  });

  const hasMultipleTypes = seenTypes.size > 1;
  const keyToElements = new Map<string, RawDomEntry[]>();

  parsedEntries.forEach((entry) => {
    const setPrefix = entry.set === 'B' ? (isEnglish ? 'Set B ' : 'সেট B ') : '';
    const typePrefix = hasMultipleTypes ? getTypePrefix(entry.type, isEnglish) : '';
    entry.label = `${setPrefix}${typePrefix}${entry.rawLabel}`.trim();

    const list = keyToElements.get(entry.scopedKey) || [];
    list.push(entry);
    keyToElements.set(entry.scopedKey, list);
  });

  let groupIdx = 0;
  let duplicateCount = 0;
  let extraDuplicateCount = 0;
  const duplicateLabels: string[] = [];
  const duplicateGroups: DuplicateGroup[] = [];
  const elementToInfo = new Map<HTMLElement, DuplicateItemInfo>();

  keyToElements.forEach((entries) => {
    if (entries.length < 2) return;
    groupIdx++;
    duplicateCount += entries.length;
    extraDuplicateCount += entries.length - 1;
    const groupLabel = isEnglish
      ? `Duplicate #${groupIdx}`
      : `ডুপ্লিকেট #${toBengaliNum(groupIdx)}`;
    const items: DuplicateItemInfo[] = [];

    entries.forEach((entry, entryIdx) => {
      const peerLabels = entries
        .filter((_, otherIdx) => otherIdx !== entryIdx)
        .map((other) => other.label);
      const badgeText = `${groupLabel}${formatPeerBadgeSuffix(peerLabels, isEnglish)}`;

      entry.el.classList.add('duplicate-question-highlight');
      entry.el.setAttribute('data-duplicate-question', 'true');
      entry.el.setAttribute('data-duplicate-group', String(groupIdx));
      entry.el.setAttribute('data-duplicate-label', badgeText);

      const info: DuplicateItemInfo = {
        label: entry.label,
        groupNumber: groupIdx,
        set: entry.set,
        type: entry.type,
        peerLabels,
      };
      items.push(info);
      duplicateLabels.push(entry.label);
      elementToInfo.set(entry.el, info);
    });

    duplicateGroups.push({
      groupNumber: groupIdx,
      groupLabel,
      preview: entries[0]?.preview || '',
      items,
    });
  });

  // Assign stable DOM jump indices in document order so Prev/Next steps top-to-bottom
  const orderedItems: DuplicateItemInfo[] = [];
  let firstDuplicateElement: HTMLElement | null = null;
  elements.forEach((el) => {
    const info = elementToInfo.get(el);
    if (!info) return;
    const domIndex = orderedItems.length;
    info.domIndex = domIndex;
    el.setAttribute('data-duplicate-index', String(domIndex));
    orderedItems.push(info);
    if (!firstDuplicateElement) firstDuplicateElement = el;
  });

  return {
    totalChecked,
    duplicateCount,
    duplicateGroupCount: groupIdx,
    extraDuplicateCount,
    duplicateLabels,
    duplicateGroups,
    orderedItems,
    firstDuplicateElement,
  };
}

/**
 * Scan a structured list of questions (e.g., Card View Set A / Set B) for duplicates.
 */
export function findDuplicateQuestionsInList<T extends QuestionLike>(
  items: T[],
  options?: { isEnglish?: boolean; set?: 'A' | 'B' }
): DuplicateListResult {
  const isEnglish = options?.isEnglish ?? false;
  const set: 'A' | 'B' = options?.set ?? 'A';

  interface RawCardEntry {
    id: string;
    index: number;
    label: string;
    preview: string;
    type: 'creative' | 'short' | 'mcq' | 'other';
    key: string;
  }

  const seenTypes = new Set<string>();
  const parsed: RawCardEntry[] = [];
  let totalChecked = 0;

  items.forEach((item, index) => {
    const plain = stripHtmlToPlainText(item.content || '');
    const mediaSig = item.imageUrl ? `img:${compactHash(item.imageUrl.trim())}` : '';
    const key = normalizeQuestionKey(plain, mediaSig);
    if (!key) return;
    totalChecked++;
    const type = normalizeQuestionType(item.type);
    if (type !== 'other') seenTypes.add(type);
    parsed.push({
      id: item.id,
      index,
      label: '',
      preview: extractQuestionPreview(plain),
      type,
      key,
    });
  });

  const hasMultipleTypes = seenTypes.size > 1;
  const keyToEntries = new Map<string, RawCardEntry[]>();

  parsed.forEach((entry) => {
    const typePrefix = hasMultipleTypes ? getTypePrefix(entry.type, isEnglish) : '';
    const numLabel = isEnglish ? `${entry.index + 1}.` : `${toBengaliNum(entry.index + 1)}।`;
    entry.label = `${typePrefix}${numLabel}`.trim();

    const list = keyToEntries.get(entry.key) || [];
    list.push(entry);
    keyToEntries.set(entry.key, list);
  });

  const duplicateIds = new Set<string>();
  const groupById = new Map<string, number>();
  const peerLabelsById = new Map<string, string[]>();
  const duplicateIndexSet = new Set<number>();
  const duplicateGroups: DuplicateGroup[] = [];
  const infoById = new Map<string, DuplicateItemInfo>();
  let groupIdx = 0;
  let extraDuplicateCount = 0;

  keyToEntries.forEach((entries) => {
    if (entries.length < 2) return;
    groupIdx++;
    extraDuplicateCount += entries.length - 1;
    const groupLabel = isEnglish
      ? `Duplicate #${groupIdx}`
      : `ডুপ্লিকেট #${toBengaliNum(groupIdx)}`;
    const groupItems: DuplicateItemInfo[] = [];

    entries.forEach((entry, entryIdx) => {
      const peerLabels = entries
        .filter((_, otherIdx) => otherIdx !== entryIdx)
        .map((other) => other.label);
      duplicateIds.add(entry.id);
      groupById.set(entry.id, groupIdx);
      peerLabelsById.set(entry.id, peerLabels);
      duplicateIndexSet.add(entry.index);

      const info: DuplicateItemInfo = {
        label: entry.label,
        groupNumber: groupIdx,
        set,
        type: entry.type,
        cardId: entry.id,
        peerLabels,
      };
      groupItems.push(info);
      infoById.set(entry.id, info);
    });

    duplicateGroups.push({
      groupNumber: groupIdx,
      groupLabel,
      preview: entries[0]?.preview || '',
      items: groupItems,
    });
  });

  const duplicateIndices = Array.from(duplicateIndexSet).sort((a, b) => a - b);
  const orderedItems = duplicateIndices
    .map((idx) => items[idx])
    .map((item) => (item ? infoById.get(item.id) : undefined))
    .filter((info): info is DuplicateItemInfo => Boolean(info));

  return {
    totalChecked,
    duplicateCount: duplicateIds.size,
    duplicateGroupCount: groupIdx,
    extraDuplicateCount,
    duplicateIds,
    groupById,
    peerLabelsById,
    duplicateIndices,
    duplicateGroups,
    orderedItems,
  };
}
