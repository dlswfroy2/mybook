/**
 * Word-like page-to-page underflow helper for `.content-area` editors.
 * Pulls blocks, sub-blocks (e.g. CQ stimulus/diagram/sub-questions), `<br/>`-lines,
 * or leading words from `nextEl` up into `el` whenever `el` has empty space.
 */

export function isNodeVisuallyEmpty(node: Node | null): boolean {
  if (!node) return true;
  if (node.nodeType === Node.TEXT_NODE) {
    return (node.textContent || '').replace(/[\s\u00A0\u200B\uFEFF]/g, '') === '';
  }
  if (node.nodeType === Node.ELEMENT_NODE) {
    const elem = node as HTMLElement;
    if (elem.tagName === 'IMG' || elem.tagName === 'SVG' || elem.tagName === 'TABLE' || elem.tagName === 'HR') {
      return false;
    }
    if (elem.querySelector('img, svg, table, hr')) return false;
    return (elem.textContent || '').replace(/[\s\u00A0\u200B\uFEFF]/g, '') === '';
  }
  return true;
}

export function trimEmptyTrailingNodes(container: HTMLElement): void {
  while (container.childNodes.length > 1 && isNodeVisuallyEmpty(container.lastChild)) {
    container.removeChild(container.lastChild!);
  }
}

export function trimEmptyLeadingNodes(container: HTMLElement): void {
  while (container.childNodes.length > 1 && isNodeVisuallyEmpty(container.firstChild)) {
    container.removeChild(container.firstChild!);
  }
}

const INDIVISIBLE_CLASS_REGEX =
  /\b(custom-table-container|question-diagram|mcq-options-row|lecture-diagram-card|lecture-example-box)\b/;

function canUnwrapElementForFlow(node: Node | null): node is HTMLElement {
  if (!node || node.nodeType !== Node.ELEMENT_NODE) return false;
  const elem = node as HTMLElement;
  if (!/^(DIV|SECTION|ARTICLE|UL|OL|BLOCKQUOTE)$/i.test(elem.tagName)) return false;
  if (INDIVISIBLE_CLASS_REGEX.test(elem.className)) return false;
  if (elem.tagName === 'TABLE' || elem.querySelector(':scope > table, :scope > svg')) {
    // Allow unwrapping cq-item / short-item / mcq-item even if they contain a diagram sibling,
    // because the diagram stays intact as its own child element!
    const isQuestionWrap =
      elem.classList.contains('cq-item') ||
      elem.classList.contains('short-item') ||
      elem.classList.contains('mcq-item') ||
      elem.classList.contains('question-answer-box');
    if (!isQuestionWrap) return false;
  }
  // Must have at least 1 child element (or 2+ child nodes) to unwrap usefully
  return elem.children.length > 0 && elem.childNodes.length >= 1;
}

function unwrapIntoParentBefore(parent: HTMLElement, wrapper: HTMLElement): void {
  const isSubQuestions = wrapper.classList.contains('cq-sub-questions');
  const isAnswerBox = wrapper.classList.contains('question-answer-box');
  const isList = wrapper.tagName === 'UL' || wrapper.tagName === 'OL';
  const parentPaddingLeft = wrapper.style.paddingLeft || wrapper.style.marginLeft || '';

  const children = Array.from(wrapper.childNodes);
  const frag = document.createDocumentFragment();

  children.forEach((child) => {
    if (child.nodeType === Node.TEXT_NODE) {
      const txt = (child.textContent || '').trim();
      if (!txt) return;
      const p = document.createElement('p');
      p.style.margin = '0';
      if (isAnswerBox) {
        p.style.marginLeft = '12px';
        p.style.padding = '3px 8px';
        p.style.borderLeft = '3px solid #16a34a';
        p.style.background = '#f8fafc';
      }
      p.textContent = child.textContent || '';
      frag.appendChild(p);
      return;
    }

    if (child.nodeType === Node.ELEMENT_NODE) {
      const childEl = child as HTMLElement;
      if (isList && childEl.tagName === 'LI') {
        const p = document.createElement('p');
        p.style.margin = '0';
        p.style.paddingLeft = '18px';
        p.innerHTML = childEl.innerHTML;
        frag.appendChild(p);
        return;
      }
      if (isSubQuestions && parentPaddingLeft && !childEl.style.marginLeft && !childEl.style.paddingLeft) {
        childEl.style.paddingLeft = parentPaddingLeft;
      }
      if (isAnswerBox) {
        if (!childEl.style.borderLeft) childEl.style.borderLeft = '3px solid #16a34a';
        if (!childEl.style.marginLeft) childEl.style.marginLeft = '12px';
        if (!childEl.style.background) childEl.style.background = '#f8fafc';
        if (!childEl.style.padding) childEl.style.padding = '3px 8px';
      }
      frag.appendChild(childEl);
    }
  });

  parent.replaceChild(frag, wrapper);
}

function trySplitBrParagraph(parent: HTMLElement, pEl: HTMLElement): boolean {
  if (pEl.tagName !== 'P' && pEl.tagName !== 'DIV') return false;
  if (!pEl.querySelector('br')) return false;
  if (pEl.querySelector('table, svg, img')) return false;

  const parts = pEl.innerHTML
    .split(/<br\s*\/?>/i)
    .map((x) => x.trim())
    .filter((x) => x.length > 0 && x.replace(/&nbsp;/gi, '').trim().length > 0);
  if (parts.length <= 1) return false;

  const baseCss = pEl.getAttribute('style') || '';
  const frag = document.createDocumentFragment();
  parts.forEach((pt) => {
    const pLine = document.createElement('p');
    if (baseCss) pLine.setAttribute('style', baseCss);
    pLine.style.margin = '0';
    if (pEl.className) pLine.className = pEl.className;
    pLine.innerHTML = pt;
    frag.appendChild(pLine);
  });
  parent.replaceChild(frag, pEl);
  return true;
}

function trySplitPlainTextParagraphIntoCurrent(opts: {
  el: HTMLElement;
  nextEl: HTMLElement;
  pEl: HTMLElement;
  isOverflowing: () => boolean;
}): boolean {
  const { el, nextEl, pEl, isOverflowing } = opts;
  if (pEl.nodeType !== Node.ELEMENT_NODE) return false;
  if (!/^(P|DIV)$/i.test(pEl.tagName)) return false;
  if (pEl.querySelector('table, svg, img, .katex, .math-frac, .mcq-options-row, .cq-mark, .short-mark')) return false;
  // Keep bold label formatting safe: only split simple paragraphs or plain-text nodes
  const rawText = (pEl.innerText || pEl.textContent || '').trim();
  const words = rawText.split(/\s+/).filter(Boolean);
  if (words.length < 4) return false;

  const headEl = pEl.cloneNode(false) as HTMLElement;
  headEl.style.margin = '0';
  el.appendChild(headEl);

  let low = 1;
  let high = words.length - 1;
  let best = 0;

  while (low <= high) {
    const mid = Math.floor((low + high) / 2);
    headEl.textContent = words.slice(0, mid).join(' ');
    if (!isOverflowing()) {
      best = mid;
      low = mid + 1;
    } else {
      high = mid - 1;
    }
  }

  if (best <= 0) {
    el.removeChild(headEl);
    return false;
  }

  headEl.textContent = words.slice(0, best).join(' ');
  const tailEl = pEl.cloneNode(false) as HTMLElement;
  tailEl.style.margin = '0';
  tailEl.textContent = words.slice(best).join(' ');
  nextEl.replaceChild(tailEl, pEl);
  return true;
}

/**
 * Pulls fitting blocks / sub-blocks / lines / words from `nextEl` up into `el`.
 * Returns how many nodes were moved.
 */
export function pullUpContentFromNextPage(opts: {
  el: HTMLElement;
  nextEl: HTMLElement;
  isOverflowing: () => boolean;
  forceSplit?: boolean;
}): number {
  const { el, nextEl, isOverflowing, forceSplit = false } = opts;

  trimEmptyTrailingNodes(el);
  trimEmptyLeadingNodes(nextEl);

  let movedCount = 0;
  let guard = 0;

  while (nextEl.childNodes.length > 0 && guard++ < 220) {
    const firstNode = nextEl.firstChild!;

    if (isNodeVisuallyEmpty(firstNode)) {
      nextEl.removeChild(firstNode);
      continue;
    }

    el.appendChild(firstNode);
    if (!isOverflowing()) {
      movedCount++;
      continue;
    }

    // Putting firstNode back because moving the entire node overflowed `el`
    nextEl.insertBefore(firstNode, nextEl.firstChild);

    if (canUnwrapElementForFlow(firstNode)) {
      unwrapIntoParentForSafeNext(nextEl, firstNode);
      continue;
    }

    if (firstNode.nodeType === Node.ELEMENT_NODE && trySplitBrParagraph(nextEl, firstNode as HTMLElement)) {
      continue;
    }

    if (
      forceSplit &&
      firstNode.nodeType === Node.ELEMENT_NODE &&
      trySplitPlainTextParagraphIntoCurrent({
        el,
        nextEl,
        pEl: firstNode as HTMLElement,
        isOverflowing,
      })
    ) {
      movedCount++;
      break;
    }

    break;
  }

  return movedCount;
}

function unwrapIntoParentForSafeNext(nextEl: HTMLElement, wrapper: HTMLElement): void {
  // If wrapper was a generic multi-child wrapper whose first child wasn't moved yet,
  // convert it cleanly in place so sub-blocks/lines can pull individually.
  unwrapIntoParentBefore(nextEl, wrapper);
}
