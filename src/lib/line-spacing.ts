/**
 * MS Word-style line spacing & paragraph spacing utilities for `.content-area` editors.
 * Handles caret paragraphs, multi-paragraph selections, question-formatter wrapper blocks,
 * nested inline `line-height` overrides, and whole-page fallback without breaking selection.
 */

const BLOCK_TAG_REGEX = /^(P|DIV|LI|H[1-6]|BLOCKQUOTE|TD|TH)$/i;
const WRAPPER_CONTAINER_CLASS_REGEX = /\b(content-area|cq-item|mcq-item|short-item|cq-sub-questions)\b/;
const NESTED_BLOCK_SELECTOR = 'p, div, li, h1, h2, h3, h4, h5, h6, blockquote, table';

export const LINE_SPACING_PRESETS = [
  { label: '1.0 (একক)', value: '1.0' },
  { label: '1.15 (স্ট্যান্ডার্ড)', value: '1.15' },
  { label: '1.2 (ডিফল্ট)', value: '1.2' },
  { label: '1.5 (দেড় গুণ)', value: '1.5' },
  { label: '2.0 (দ্বিগুণ)', value: '2.0' },
] as const;

/** Walks up the DOM tree from any node to find its enclosing `.content-area` element. */
export function findContentAreaFromNode(node: Node | null): HTMLElement | null {
  let curr: Node | null = node;
  while (curr) {
    if (curr.nodeType === Node.ELEMENT_NODE && (curr as HTMLElement).classList?.contains('content-area')) {
      return curr as HTMLElement;
    }
    curr = curr.parentNode;
  }
  return null;
}

/**
 * Resolves the active Range inside `.content-area` from the live selection first,
 * falling back to the saved toolbar selection range when focus moved to a button/menu.
 */
export function resolveEditorSelection(
  savedRange: Range | null,
  savedArea: HTMLElement | null
): { range: Range; area: HTMLElement } | null {
  if (typeof window === 'undefined') return null;
  const sel = window.getSelection();
  if (sel && sel.rangeCount > 0 && sel.anchorNode) {
    const liveArea = findContentAreaFromNode(sel.anchorNode);
    if (liveArea) {
      return { range: sel.getRangeAt(0), area: liveArea };
    }
  }
  if (savedRange && savedArea && document.body.contains(savedArea)) {
    try {
      if (savedArea.contains(savedRange.commonAncestorContainer)) {
        return { range: savedRange, area: savedArea };
      }
    } catch {
      return null;
    }
  }
  return null;
}

function hasDirectMeaningfulInlineContent(el: HTMLElement): boolean {
  for (let i = 0; i < el.childNodes.length; i++) {
    const child = el.childNodes[i];
    if (child.nodeType === Node.TEXT_NODE && child.textContent && child.textContent.trim().length > 0) {
      return true;
    }
    if (child.nodeType === Node.ELEMENT_NODE) {
      const childEl = child as HTMLElement;
      if (childEl.tagName === 'BR') return true;
      if (!BLOCK_TAG_REGEX.test(childEl.tagName) && childEl.tagName !== 'TABLE') {
        if ((childEl.textContent && childEl.textContent.trim().length > 0) || childEl.querySelector('br, img')) {
          return true;
        }
      }
    }
  }
  return false;
}

function isLeafTextBlock(el: HTMLElement): boolean {
  if (!BLOCK_TAG_REGEX.test(el.tagName)) return false;
  if (el.classList.contains('content-area')) return false;
  // Wrapper containers with nested blocks are skipped unless they hold direct text lines themselves
  if (WRAPPER_CONTAINER_CLASS_REGEX.test(el.className) && el.querySelector(NESTED_BLOCK_SELECTOR)) {
    return false;
  }
  if (!el.querySelector(NESTED_BLOCK_SELECTOR)) return true;
  return hasDirectMeaningfulInlineContent(el);
}

function doesRangeTouchElementContents(range: Range, el: HTMLElement): boolean {
  if (!range.intersectsNode(el)) return false;
  if (range.collapsed) return el.contains(range.startContainer);

  try {
    const elRange = document.createRange();
    elRange.selectNodeContents(el);
    // Range must end strictly after el's start, and start strictly before el's end
    const endsAfterStart = range.compareBoundaryPoints(Range.START_TO_END, elRange) > 0;
    const startsBeforeEnd = range.compareBoundaryPoints(Range.END_TO_START, elRange) < 0;
    return endsAfterStart && startsBeforeEnd;
  } catch {
    return range.intersectsNode(el);
  }
}

/** Finds all leaf paragraph/line blocks touched by a collapsed caret or multi-line selection. */
export function getTargetBlocksForRange(area: HTMLElement, range: Range): HTMLElement[] {
  if (range.collapsed) {
    let curr: Node | null = range.startContainer;
    while (curr && curr !== area) {
      if (curr.nodeType === Node.ELEMENT_NODE) {
        const el = curr as HTMLElement;
        if (BLOCK_TAG_REGEX.test(el.tagName) && !WRAPPER_CONTAINER_CLASS_REGEX.test(el.className)) {
          return [el];
        }
      }
      curr = curr.parentNode;
    }
    return [];
  }

  const candidates = Array.from(area.querySelectorAll<HTMLElement>('p, div, li, h1, h2, h3, h4, h5, h6, blockquote, td, th'));
  const matched: HTMLElement[] = [];
  for (const el of candidates) {
    if (!isLeafTextBlock(el)) continue;
    if (doesRangeTouchElementContents(range, el)) {
      matched.push(el);
    }
  }
  return matched;
}

/** Clears hardcoded inline `line-height` on descendants so the target spacing takes effect immediately. */
function clearDescendantLineHeights(container: HTMLElement, includeBlocks: boolean): void {
  container.querySelectorAll<HTMLElement>('[style]').forEach((desc) => {
    if (!includeBlocks && BLOCK_TAG_REGEX.test(desc.tagName)) return;
    if (desc.style.lineHeight) {
      desc.style.lineHeight = '';
    }
  });
}

/**
 * Applies MS Word-style line spacing (`1.0`, `1.15`, `1.2`, `1.5`, `2.0`, etc.)
 * to selected blocks / caret paragraph, or the full `.content-area` when no text is focused.
 * Returns `'selection'` if applied to an active/saved selection inside `.content-area`,
 * `'area'` if applied to whole `.content-area` elements, or `'none'` if nothing was targeted.
 */
export function applyWordLineSpacing(opts: {
  value: string;
  savedRange?: Range | null;
  savedArea?: HTMLElement | null;
  fallbackAreas?: HTMLElement[];
}): { mode: 'selection' | 'area' | 'none'; updatedAreas: HTMLElement[] } {
  const { value, savedRange = null, savedArea = null, fallbackAreas = [] } = opts;
  const resolved = resolveEditorSelection(savedRange, savedArea);

  if (resolved) {
    const { range, area } = resolved;
    const blocks = getTargetBlocksForRange(area, range);

    if (blocks.length > 0) {
      blocks.forEach((block) => {
        block.style.lineHeight = value;
        clearDescendantLineHeights(block, false);
      });
    } else {
      // Bare text nodes directly under `.content-area` without wrapper blocks
      area.style.lineHeight = value;
      area.querySelectorAll<HTMLElement>('span[style], font[style], b[style], strong[style], i[style], em[style], u[style]').forEach((el) => {
        if (range.collapsed ? el.contains(range.startContainer) : range.intersectsNode(el)) {
          el.style.lineHeight = '';
        }
      });
    }

    // Preserve selection so the user can test multiple spacing presets consecutively like MS Word
    try {
      const sel = window.getSelection();
      if (sel) {
        sel.removeAllRanges();
        sel.addRange(range);
      }
    } catch {
      // Ignore selection restoration edge errors
    }

    area.dispatchEvent(new Event('input', { bubbles: true }));
    return { mode: 'selection', updatedAreas: [area] };
  }

  // Fallback: apply uniformly to whole `.content-area` container(s) & strip conflicting child line-heights
  const validAreas = fallbackAreas.filter((el) => el && document.body.contains(el));
  if (validAreas.length === 0) {
    return { mode: 'none', updatedAreas: [] };
  }

  validAreas.forEach((area) => {
    area.style.lineHeight = value;
    clearDescendantLineHeights(area, true);
    area.dispatchEvent(new Event('input', { bubbles: true }));
  });
  return { mode: 'area', updatedAreas: validAreas };
}

/**
 * Adjusts paragraph bottom spacing (similar to Word's Add/Remove Space After Paragraph)
 * for selected paragraphs or caret paragraph inside `.content-area`.
 */
export function applyParagraphSpacingAfter(opts: {
  marginBottomPx: string;
  savedRange?: Range | null;
  savedArea?: HTMLElement | null;
  fallbackAreas?: HTMLElement[];
}): boolean {
  const { marginBottomPx, savedRange = null, savedArea = null, fallbackAreas = [] } = opts;
  const resolved = resolveEditorSelection(savedRange, savedArea);

  if (resolved) {
    const { range, area } = resolved;
    const blocks = getTargetBlocksForRange(area, range);
    if (blocks.length > 0) {
      blocks.forEach((block) => {
        block.style.marginBottom = marginBottomPx;
      });
      area.dispatchEvent(new Event('input', { bubbles: true }));
      return true;
    }
  }

  const validAreas = fallbackAreas.filter((el) => el && document.body.contains(el));
  if (validAreas.length === 0) return false;
  validAreas.forEach((area) => {
    area.querySelectorAll<HTMLElement>('p, .cq-stimulus, .cq-sub, .mcq-question, .question-answer-box').forEach((el) => {
      el.style.marginBottom = marginBottomPx;
    });
    area.dispatchEvent(new Event('input', { bubbles: true }));
  });
  return true;
}

/**
 * Reads the computed/inline line-height ratio (e.g. "1.0", "1.15", "1.5") at the current selection.
 */
export function detectLineSpacingFromNode(node: Node | null): string | null {
  if (typeof window === 'undefined' || !node) return null;
  let el: HTMLElement | null = node.nodeType === Node.ELEMENT_NODE ? (node as HTMLElement) : node.parentElement;
  while (el && el.classList && !el.classList.contains('content-area')) {
    if (BLOCK_TAG_REGEX.test(el.tagName) && !WRAPPER_CONTAINER_CLASS_REGEX.test(el.className)) {
      break;
    }
    el = el.parentElement;
  }
  if (!el) return null;

  // Prefer explicit unitless inline style if present
  const inlineVal = el.style?.lineHeight?.trim();
  if (inlineVal && /^\d+(\.\d+)?$/.test(inlineVal)) {
    return normalizeLineSpacingValue(parseFloat(inlineVal));
  }

  const computed = window.getComputedStyle(el);
  const lhPx = parseFloat(computed.lineHeight);
  const fsPx = parseFloat(computed.fontSize);
  if (!isNaN(lhPx) && !isNaN(fsPx) && fsPx > 0) {
    return normalizeLineSpacingValue(lhPx / fsPx);
  }
  return null;
}

function normalizeLineSpacingValue(ratio: number): string {
  const presets = [1.0, 1.15, 1.2, 1.5, 2.0, 2.5, 3.0];
  for (const p of presets) {
    if (Math.abs(ratio - p) <= 0.03) {
      return p === 1 ? '1.0' : p === 2 ? '2.0' : p === 3 ? '3.0' : String(p);
    }
  }
  return String(Math.round(ratio * 100) / 100);
}
