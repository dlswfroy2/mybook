export interface QuestionLike {
  id: string;
  content?: string;
  imageUrl?: string;
}

export interface DuplicateCheckResult {
  totalChecked: number;
  duplicateCount: number;
  duplicateGroupCount: number;
  extraDuplicateCount: number;
  duplicateLabels: string[];
  firstDuplicateElement: HTMLElement | null;
}

export interface DuplicateListResult {
  totalChecked: number;
  duplicateCount: number;
  duplicateGroupCount: number;
  extraDuplicateCount: number;
  duplicateIds: Set<string>;
  groupById: Map<string, number>;
  duplicateIndices: number[];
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

function extractElementLabel(el: Element, fallbackIdx: number): string {
  const qNumEl = el.querySelector('.q-num');
  if (qNumEl?.textContent?.trim()) {
    return qNumEl.textContent.trim();
  }
  const raw = (el.textContent || '').trim();
  const match = raw.match(/^\s*([০-৯\d]+\s*[।.)])/);
  if (match?.[1]) return match[1].trim();
  return `${toBengaliNum(fallbackIdx + 1)}।`;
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

/**
 * Remove duplicate highlight classes and attributes from an HTML string
 * so highlights never leak into React state, Firestore, or Print View.
 */
export function stripDuplicateHighlightsFromHtml(html: string): string {
  if (!html || !html.includes('duplicate-question')) return html;
  return html
    .replace(/\s+data-duplicate-question="[^"]*"/gi, '')
    .replace(/\s+data-duplicate-group="[^"]*"/gi, '')
    .replace(/\s+data-duplicate-label="[^"]*"/gi, '')
    .replace(/\s*class="([^"]*)"/gi, (match, classes: string) => {
      if (!classes.includes('duplicate-question-highlight')) return match;
      const cleaned = classes
        .replace(/\bduplicate-question-highlight\b/g, '')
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
  container.querySelectorAll('.duplicate-question-highlight, [data-duplicate-question]').forEach((el) => {
    el.classList.remove('duplicate-question-highlight');
    el.removeAttribute('data-duplicate-question');
    el.removeAttribute('data-duplicate-group');
    el.removeAttribute('data-duplicate-label');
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
export function findAndHighlightDuplicatesInDom(container: HTMLElement | null): DuplicateCheckResult {
  if (!container) {
    return {
      totalChecked: 0,
      duplicateCount: 0,
      duplicateGroupCount: 0,
      extraDuplicateCount: 0,
      duplicateLabels: [],
      firstDuplicateElement: null,
    };
  }

  clearDuplicateHighlightsFromDom(container);

  const elements = collectQuestionElementsFromContainer(container);
  const setBHeader = container.querySelector('.set-b-header');

  const keyToElements = new Map<string, Array<{ el: HTMLElement; label: string }>>();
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
    const scopedKey = `${isSetB ? 'B' : 'A'}::${baseKey}`;
    const label = `${isSetB ? 'সেট B ' : ''}${extractElementLabel(el, idx)}`;

    const list = keyToElements.get(scopedKey) || [];
    list.push({ el, label });
    keyToElements.set(scopedKey, list);
  });

  let groupIdx = 0;
  let duplicateCount = 0;
  let extraDuplicateCount = 0;
  const duplicateLabels: string[] = [];
  const duplicateElementsInOrder = new Set<HTMLElement>();

  keyToElements.forEach((entries) => {
    if (entries.length < 2) return;
    groupIdx++;
    duplicateCount += entries.length;
    extraDuplicateCount += entries.length - 1;
    const groupLabel = `ডুপ্লিকেট #${toBengaliNum(groupIdx)}`;
    entries.forEach(({ el, label }) => {
      el.classList.add('duplicate-question-highlight');
      el.setAttribute('data-duplicate-question', 'true');
      el.setAttribute('data-duplicate-group', String(groupIdx));
      el.setAttribute('data-duplicate-label', groupLabel);
      duplicateLabels.push(label);
      duplicateElementsInOrder.add(el);
    });
  });

  const firstDuplicateElement = elements.find((el) => duplicateElementsInOrder.has(el)) || null;

  return {
    totalChecked,
    duplicateCount,
    duplicateGroupCount: groupIdx,
    extraDuplicateCount,
    duplicateLabels,
    firstDuplicateElement,
  };
}

/**
 * Scan a structured list of questions (e.g., Card View Set A / Set B) for duplicates.
 */
export function findDuplicateQuestionsInList<T extends QuestionLike>(items: T[]): DuplicateListResult {
  const keyToEntries = new Map<string, Array<{ id: string; index: number }>>();
  let totalChecked = 0;

  items.forEach((item, index) => {
    const plain = stripHtmlToPlainText(item.content || '');
    const mediaSig = item.imageUrl ? `img:${compactHash(item.imageUrl.trim())}` : '';
    const key = normalizeQuestionKey(plain, mediaSig);
    if (!key) return;
    totalChecked++;
    const list = keyToEntries.get(key) || [];
    list.push({ id: item.id, index });
    keyToEntries.set(key, list);
  });

  const duplicateIds = new Set<string>();
  const groupById = new Map<string, number>();
  const duplicateIndexSet = new Set<number>();
  let groupIdx = 0;
  let extraDuplicateCount = 0;

  keyToEntries.forEach((entries) => {
    if (entries.length < 2) return;
    groupIdx++;
    extraDuplicateCount += entries.length - 1;
    entries.forEach(({ id, index }) => {
      duplicateIds.add(id);
      groupById.set(id, groupIdx);
      duplicateIndexSet.add(index);
    });
  });

  const duplicateIndices = Array.from(duplicateIndexSet).sort((a, b) => a - b);

  return {
    totalChecked,
    duplicateCount: duplicateIds.size,
    duplicateGroupCount: groupIdx,
    extraDuplicateCount,
    duplicateIds,
    groupById,
    duplicateIndices,
  };
}
