import { extractInlineSvgFromText } from '@/lib/svg-utils';
import { repairCorruptedLatex } from '@/lib/math-formatter';

function visibleMcqOptionLength(raw: string): number {
  if (!raw) return 0;
  return raw
    .replace(/<[^>]+>/g, '')
    .replace(/\\(?:frac|sqrt|text|dot|vec|log|sin|cos|tan|left|right)\b/g, '')
    .replace(/[{}\[\]$()\\_]/g, '')
    .replace(/\s+/g, ' ')
    .trim().length;
}

function chooseMcqGridCols(opts: string[]): 1 | 2 | 4 {
  const hasNewline = opts.some(o => /\n|<br\s*\/?>/i.test(o));
  if (hasNewline) return 1;
  const lens = opts.map(visibleMcqOptionLength);
  const maxLen = Math.max(...lens);
  const totalLen = lens.reduce((a, b) => a + b, 0);
  // In a 2-column A4 paper each column is ~3.4in wide; only very short options fit 4 across cleanly
  if (maxLen <= 6 && totalLen <= 22) return 4;
  if (maxLen <= 18 && totalLen <= 64) return 2;
  return 1;
}

export function toBengaliNumber(n: number | string | undefined | null): string {
  if (n === undefined || n === null || n === '') return '';
  const bengaliDigits = ['০', '১', '২', '৩', '৪', '৫', '৬', '৭', '৮', '৯'];
  return n.toString().replace(/\d/g, (digit) => bengaliDigits[parseInt(digit)]);
}

export function stripAnswers(text: string): string {
  if (!text) return '';
  return text
    .replace(/\[\s*(?:সঠিক\s*উত্তর|উত্তরঃ?|Answer)\s*[:：\-][^\]]*\]/gi, '')
    .replace(/\(\s*(?:সঠিক\s*উত্তর|উত্তরঃ?|Answer)\s*[:：\-][^)]*\)/gi, '')
    .replace(/(?:^|\n)\s*(?:সঠিক\s*উত্তর|উত্তরঃ?|Answer)\s*[:=：\-]\s*[ক-ঘA-D1-4][^\n]{0,40}/gi, '')
    .replace(/(?:^|\n)\s*(?:সঠিক\s*উত্তর|উত্তর)\s*[:=：]\s*[^\n]+/gi, '')
    .trim();
}

/**
 * Completely strips answer boxes (`question-answer-box`), multi-line answer blocks
 * (`উত্তর: ...`, `সমাধান: ...`, `Answer: ...`), and inline answer markers from a question
 * while preserving the question stem, sub-questions (ক, খ, গ, ঘ), and MCQ options.
 */
export function stripQuestionAnswersComplete(rawTextOrHtml: string): string {
  if (!rawTextOrHtml) return '';
  let text = rawTextOrHtml;

  if (typeof document !== 'undefined' && /<[a-z][\s\S]*>/i.test(text)) {
    const tmp = document.createElement('div');
    tmp.innerHTML = text;
    tmp.querySelectorAll('.question-answer-box, .answer-box, .q-num, .cq-mark, .short-mark').forEach((el) => el.remove());

    const blockEls = Array.from(tmp.querySelectorAll('p, div, li'));
    let inAnswerSection = false;
    for (const el of blockEls) {
      if (el.querySelector('p, div') && !el.classList.contains('mcq-question')) continue;
      const t = (el.textContent || '').trim();
      if (/^(?:সঠিক\s*উত্তর|উত্তরঃ?|উত্তর|সমাধান|Answer)\s*[:=：\-]/i.test(t)) {
        inAnswerSection = true;
        el.remove();
        continue;
      }
      if (inAnswerSection) {
        if (/^(?:\(?[ক-ঘa-d][.)\]]|ক\.|খ\.|গ\.|ঘ\.)/i.test(t)) {
          inAnswerSection = false;
        } else {
          el.remove();
        }
      }
    }

    text = tmp.innerText || tmp.textContent || '';
  }

  const answerStartRegex = /(?:^|\n)\s*(?:সঠিক\s*উত্তর|উত্তরঃ?|উত্তর|সমাধান|Answer)\s*[:=：\-][\s\S]*$/i;
  text = text.replace(answerStartRegex, '');

  return stripAnswers(text)
    .replace(/<\/?[^>]+>/g, '')
    .replace(/\n{3,}/g, '\n\n')
    .trim();
}

export function cleanQuestionNumbering(text: string): string {
  if (!text) return '';
  return text.replace(/^[০-৯\d]+\s*[।.)]\s*(?:[০-৯\d]+\s*[।.)]\s*)?/, '').trim();
}

function formatMath(text: string): string {
  if (!text) return '';
  text = repairCorruptedLatex(text);
  const preservedHtml: string[] = [];
  let formatted = text.replace(/<svg[\s\S]*?<\/svg>|<img\b[^>]*>/gi, (m) => {
    const idx = preservedHtml.length;
    preservedHtml.push(m);
    return `\uE004HTML${idx}\uE005`;
  });

  formatted = formatted.replace(/\$|\\\(|\\\)|\\\[|\\\]|###|\*\*/g, '');
  formatted = formatted.replace(/\(\((.*?)\)\)/g, '$1').replace(/\[\[(.*?)\]\]/g, '$1').trim();
  formatted = formatted.replace(/\\text\{([^}]+)\}/g, '<span class="math-text">$1</span>');
  const fracRegex = /\\frac\{((?:[^{}]|\{[^{}]*\})*)\}\s*\{((?:[^{}]|\{[^{}]*\})*)\}/g;
  formatted = formatted.replace(fracRegex, '<span class="math-frac"><span class="math-num">$1</span><span class="math-den">$2</span></span>');
  formatted = formatted.replace(/\\sqrt\[([^\]]+)\]\{([^}]+)\}/g, '<span class="math-sqrt"><sup class="math-root">$1</sup>√<span class="math-sqrt-stem">$2</span></span>');
  formatted = formatted.replace(/\\sqrt\{([^}]+)\}/g, '<span class="math-sqrt">√<span class="math-sqrt-stem">$1</span></span>');
  formatted = formatted.replace(/\^\{([^}]+)\}/g, '<sup class="math-sup">$1</sup>');
  formatted = formatted.replace(/\^(\d+|[a-z]|[A-Z])/g, '<sup class="math-sup">$1</sup>');
  formatted = formatted.replace(/_\{([^}]+)\}/g, '<sub class="math-sub">$1</sub>');
  formatted = formatted.replace(/_(\d+|[a-z]|[A-Z])/g, '<sub class="math-sub">$1</sub>');
  const symbolMap: Record<string, string> = {
    '\\\\log': 'log', '\\\\triangle': '△', '\\\\angle': '∠', '\\\\circ': '°',
    '\\\\theta': 'θ', '\\\\pi': 'π', '\\\\pm': '±', '\\\\times': '×',
    '\\\\neq': '≠', '\\\\ne': '≠', '\\\\leq': '≤', '\\\\geq': '≥',
    '\\\\degree': '°', '\\\\cdot': '·', '\\\\infty': '∞', '\\\\approx': '≈',
    '\\\\sum': '∑', '\\\\prod': '∏', '\\\\alpha': 'α', '\\\\beta': 'β',
    '\\\\gamma': 'γ', '\\\\delta': 'δ', '\\\\sigma': 'σ', '\\\\phi': 'φ', '\\\\omega': 'ω',
    '\\\\eta': 'η', '\\\\rho': 'র', '\\\\lambda': 'λ', '\\\\mu': 'μ',
    '\\\\div': '÷', '\\\\rightarrow': '→', '\\\\to': '→', '\\\\arrow': '→',
    '\\\\in': '∈', '\\\\mathbb\{N\}': 'ℕ', '\\\\mathbb\{R\}': 'ℝ', '\\\\mathbb\{Z\}': 'ℤ',
    '\\\\mathbb\{Q\}': 'ℚ', '\\\\subset': '⊂', '\\\\subseteq': '⊆', '\\\\cup': '∪',
    '\\\\cap': '∩', '\\\\emptyset': '∅', '\\\\forall': '∀', '\\\\exists': '∃', 
    '\\\\Rightarrow': '⇒', '\\\\leftarrow': '←', '\\\\Leftarrow': '⇐', 
    '\\\\leftrightarrow': '↔', '\\\\Leftrightarrow': '⇔',
    '\\\\left': '', '\\\\right': '', '\\\\%': '%', '\\\\setminus': '\\', '\\\\backslash': '\\',
    '\\\\propto': '∝', '\\\\parallel': '∥', '\\\\perp': '⊥'
  };
  Object.entries(symbolMap).forEach(([key, val]) => { formatted = formatted.replace(new RegExp(key, 'g'), val); });
  formatted = formatted.replace(/\\dot\{([^}]+)\}/g, '<span class="math-dot">$1</span>');
  formatted = formatted.replace(/\\/g, '');
  formatted = formatted.replace(/\uE004HTML(\d+)\uE005/g, (_, idx) => preservedHtml[Number(idx)] ?? '');
  return formatted;
}

export function parseGeneratedQuestions(rawText: string, defaultType?: 'creative' | 'short' | 'mcq'): { type: 'creative' | 'short' | 'mcq'; content: string; imageUrl?: string }[] {
  const clean = stripAnswers(rawText);
  // Match question numbers at boundary: e.g. "১। ", "১. ", "\n১। "
  const regex = /(?:^|\n)\s*(?:[০-৯\d]+)\s*[।.)]\s*(?:[০-৯\d]+\s*[।.)]\s*)?/g;
  const matches: { index: number; length: number }[] = [];
  let m: RegExpExecArray | null;
  while ((m = regex.exec(clean)) !== null) {
    matches.push({ index: m.index, length: m[0].length });
  }

  const determineType = (text: string): 'creative' | 'short' | 'mcq' => {
    if (defaultType) return defaultType;
    const hasK = /(?:^|\n|\s)(?:\(?ক[.)\]]|\(ক\))/i.test(text);
    const hasKh = /(?:^|\n|\s)(?:\(?খ[.)\]]|\(খ\))/i.test(text);
    const hasG = /(?:^|\n|\s)(?:\(?গ[.)\]]|\(গ\))/i.test(text);
    const hasGh = /(?:^|\n|\s)(?:\(?ঘ[.)\]]|\(ঘ\))/i.test(text);

    if (hasK && hasKh && hasG && hasGh) {
      const isMcqPattern = text.includes('(ক)') || 
                           text.includes('নিচের কোনটি') || 
                           text.includes('কোনটি?') || 
                           text.includes('কত?') || 
                           text.includes('মান কত');
      const isCqPattern = text.includes('উদ্দীপক') || 
                          text.includes('প্রমাণ কর') || 
                          text.includes('বিশ্লেষণ কর') || 
                          text.includes('ব্যাখ্যা কর') || 
                          text.includes('বিবৃত কর');
      if (isMcqPattern && !isCqPattern) return 'mcq';
      if (isCqPattern) return 'creative';
      return 'mcq'; // Default to mcq if 4 options are present
    }
    if (hasK && hasKh) return 'creative';
    return 'short';
  };

  const buildItem = (chunk: string) => {
    const { text, imageUrl } = extractInlineSvgFromText(chunk);
    const cleanedBody = cleanQuestionNumbering(text);
    return {
      type: determineType(cleanedBody),
      content: cleanedBody,
      ...(imageUrl ? { imageUrl } : {}),
    };
  };

  if (matches.length <= 1) {
    const paragraphs = clean.split(/\n\s*\n/).map(p => p.trim()).filter(Boolean);
    if (paragraphs.length <= 1) {
      return [buildItem(clean.trim())];
    }
    return paragraphs.map(p => buildItem(p));
  }

  const items: { type: 'creative' | 'short' | 'mcq'; content: string; imageUrl?: string }[] = [];
  for (let i = 0; i < matches.length; i++) {
    const start = matches[i].index + matches[i].length;
    const end = (i + 1 < matches.length) ? matches[i + 1].index : clean.length;
    const chunk = clean.substring(start, end).trim();
    if (chunk) {
      items.push(buildItem(chunk));
    }
  }

  return items;
}

export function convertMarkdownTablesToHtml(text: string): string {
  if (!text || !text.includes('|')) return text;

  // Clean trailing double-pipes at end of lines ("... | |" -> "... |") and split inline double-pipes ONLY when followed by text on the same line
  const normalizedText = text
    .replace(/\|\s*\|(?=\s*(?:<br\s*\/?>|<\/?(?:p|div)[^>]*>|\r?\n|$))/gi, '|')
    .replace(/\|\s+\|(?=\s*[^\s|<\r\n])/g, '|\n|');

  // Split preserving <br/>, <p>, </p>, <div>, </div>, and newline delimiters so pipe rows inside any HTML wrapper are detected
  const tokenRegex = /(<br\s*\/?>|<\/?(?:p|div)[^>]*>|\r?\n)/gi;
  const tokens = normalizedText.split(tokenRegex);

  const stripTagsForCheck = (s: string) =>
    s.replace(/<[^>]+>/g, '').replace(/&nbsp;|\u00A0/gi, ' ').trim();
  const isEmptyPipeLine = (s: string) => /^\|[\s|]*$/.test(stripTagsForCheck(s));
  const isPipeRow = (s: string, inTableContext = false) => {
    const plain = stripTagsForCheck(s);
    if (!plain || !plain.includes('|') || isEmptyPipeLine(s)) return false;
    if (plain.startsWith('|') && plain.endsWith('|') && plain.split('|').length >= 3) return true;
    const parts = plain.replace(/^\||\|$/g, '').split('|').map(p => p.trim()).filter(Boolean);
    if (plain.split('|').length >= 3 && parts.length >= 2) {
      if (inTableContext || plain.endsWith('|') || plain.startsWith('|')) return true;
    }
    return false;
  };
  const isSepRow = (s: string) => {
    const plain = stripTagsForCheck(s);
    return /^\|(?:\s*:?-{2,}:?\s*\|)+$/.test(plain);
  };
  const isEmptyOrSepToken = (tok: string) =>
    tokenRegex.test(tok) || tok.replace(/&nbsp;|\u00A0/gi, '').trim() === '';

  const out: string[] = [];
  let i = 0;

  while (i < tokens.length) {
    if (i % 2 === 0 && isPipeRow(tokens[i])) {
      // Collect consecutive pipe rows (skipping separator/newline/br/p/div tokens between them)
      const rowContents: string[] = [tokens[i]];
      let j = i + 1;
      let lastRowTokenIdx = i;
      while (j < tokens.length) {
        if (j % 2 === 1) {
          // delimiter token
          j++;
          continue;
        }
        if (isPipeRow(tokens[j], true)) {
          rowContents.push(tokens[j]);
          lastRowTokenIdx = j;
          j++;
        } else if (tokens[j].replace(/&nbsp;|\u00A0/gi, '').trim() === '') {
          j++;
        } else {
          break;
        }
      }

      const dataRows = rowContents.filter(r => !isSepRow(r));
      if (rowContents.length >= 2 && dataRows.length >= 1) {
        const parseCells = (rowStr: string) =>
          rowStr
            .replace(/&nbsp;|\u00A0/gi, ' ')
            .trim()
            .replace(/^\s*\|/, '')
            .replace(/\|\s*$/, '')
            .split('|')
            .map(c => c.trim());

        const headerCells = parseCells(dataRows[0]);
        const bodyRows = dataRows.slice(1).map(parseCells);
        let html = '<table class="question-data-table" style="width:100%;border-collapse:collapse;margin:8px 0;font-size:0.92em;text-align:center;">';
        html += '<thead><tr>' + headerCells.map(c => `<th style="border:1px solid #0f172a;padding:4px 6px;background:#f8fafc;font-weight:bold;">${c}</th>`).join('') + '</tr></thead>';
        if (bodyRows.length > 0) {
          html += '<tbody>' + bodyRows.map(row => '<tr>' + row.map(c => `<td style="border:1px solid #0f172a;padding:4px 6px;">${c}</td>`).join('') + '</tr>').join('') + '</tbody>';
        }
        html += '</table>';
        out.push(html);
        i = lastRowTokenIdx + 1;
        // Skip one immediate trailing </p> or <br/> if we consumed an opening <p> earlier or keep balanced
        if (i < tokens.length && /^<br\s*\/?>/i.test(tokens[i])) {
          i++;
        }
        continue;
      }
    }
    out.push(tokens[i]);
    i++;
  }

  return out.join('');
}

export function formatMultilineText(text: string): string {
  if (!text) return '';
  const withTables = convertMarkdownTablesToHtml(text);
  const paragraphs = withTables.split(/\n\s*\n/);
  return paragraphs.map(p => {
    const lines = p.split('\n').map(l => {
      const trimmed = l.trim();
      if (!trimmed) return '';
      if (/^<table\b/i.test(trimmed)) return trimmed;
      return formatMath(trimmed);
    }).filter(Boolean);
    return lines.join('<br/>');
  }).join('</p><p style="margin: 0; line-height: 1.6; text-align: justify; display: block;">');
}

export function formatQuestionToBoardStandardHtml(
  rawText: string,
  idx: number,
  isEnglish: boolean,
  type?: string,
  imageUrl?: string,
  answerText?: string
): string {
  const clean = cleanQuestionNumbering(stripAnswers(rawText));
  const qNum = isEnglish ? `${idx + 1}.` : `${toBengaliNumber(idx + 1)}।`;
  const diagramHtml = imageUrl
    ? `<div class="question-diagram" style="margin: 4px auto; text-align: center; page-break-inside: avoid;"><img src="${imageUrl}" alt="প্রশ্নের চিত্র" class="print-diagram-img" style="max-width: 240px; max-height: 150px; display: inline-block; object-fit: contain; mix-blend-mode: multiply; filter: brightness(1.14) contrast(1.25);" /></div>`
    : '';
  const answerBoxHtml = answerText && answerText.trim()
    ? `<div class="question-answer-box" style="margin: 0 0 0 12px; padding: 2px 0; font-size: 0.94em; line-height: 1.55; page-break-inside: avoid;"><strong>${isEnglish ? 'Answer:' : 'উত্তর:'}</strong> ${formatMultilineText(answerText.trim())}</div>`
    : '';

  const hasK = /(?:^|[\n\r\s>]|<br\s*\/?>|<p[^>]*>)(?:\(?ক[.)\]]|\(ক\))/i.test(clean);
  const hasKh = /(?:^|[\n\r\s>]|<br\s*\/?>|<p[^>]*>)(?:\(?খ[.)\]]|\(খ\))/i.test(clean);
  const hasG = /(?:^|[\n\r\s>]|<br\s*\/?>|<p[^>]*>)(?:\(?গ[.)\]]|\(গ\))/i.test(clean);
  const hasGh = /(?:^|[\n\r\s>]|<br\s*\/?>|<p[^>]*>)(?:\(?ঘ[.)\]]|\(ঘ\))/i.test(clean);

  // English MCQ options check
  const hasEngA = /(?:^|[\n\r\s>]|<br\s*\/?>|<p[^>]*>)(?:\(?a[.)\]]|\(a\))/i.test(clean);
  const hasEngB = /(?:^|[\n\r\s>]|<br\s*\/?>|<p[^>]*>)(?:\(?b[.)\]]|\(b\))/i.test(clean);
  const hasEngC = /(?:^|[\n\r\s>]|<br\s*\/?>|<p[^>]*>)(?:\(?c[.)\]]|\(c\))/i.test(clean);
  const hasEngD = /(?:^|[\n\r\s>]|<br\s*\/?>|<p[^>]*>)(?:\(?d[.)\]]|\(d\))/i.test(clean);

  // CQ detection: Check explicit type or CQ action verbs
  const hasCqVerbs = clean.includes('উদ্দীপক') || 
                     clean.includes('প্রমাণ কর') || 
                     clean.includes('বিশ্লেষণ কর') || 
                     clean.includes('ব্যাখ্যা কর') || 
                     clean.includes('বিবৃত কর') ||
                     clean.includes('নির্ণয় কর') ||
                     clean.includes('নির্ণয় কর') ||
                     clean.includes('দেখাও যে') ||
                     clean.includes('প্রকাশ কর') ||
                     clean.includes('চিহ্নিত কর');

  const isExplicitMcq = type === 'mcq';
  const isExplicitCq = type === 'creative';
  
  const hasStrictMcqPattern =
    /(?:\(?ক\)|ক[.)])[\s\S]*(?:\(?খ\)|খ[.)])[\s\S]*(?:\(?গ\)|গ[.)])[\s\S]*(?:\(?ঘ\)|ঘ[.)])/.test(clean) &&
    !/\[\s*[১-৪]\s*\]/.test(clean);

  const looksLikeBengaliMcq = !isExplicitCq && hasK && hasKh && (
    isExplicitMcq ||
    hasStrictMcqPattern ||
    ((clean.includes('নিচের কোনটি') || clean.includes('কোনটি?') || clean.includes('কত?')) && !hasCqVerbs)
  );

  const hasEngE = /(?:^|[\n\r\s>]|<br\s*\/?>|<p[^>]*>)(?:\(?e[.)\]]|\(e\))/i.test(clean);
  const hasRomanSubOpts = /(?:^|[\s(])\(?i\)\s*[\s\S]*(?:^|[\s(])\(?ii\)\s*[\s\S]*(?:^|[\s(])\(?iii\)/i.test(clean);
  const looksLikeEnglishMcq = isEnglish && (isExplicitMcq || (hasEngA && hasEngB && hasEngC && hasEngD && !hasEngE && !hasRomanSubOpts && !isExplicitCq));

  // In Bangladesh NCTB, CQ with ক, খ, গ, ঘ is strictly for Bengali medium subjects (Bangla, Math, Science, Religion, BGS).
  // Support full CQ (ক-ঘ) as well as partial CQ (গ only, ঘ only, or গ ও ঘ).
  const isCq = !isEnglish && (isExplicitCq || (!looksLikeBengaliMcq && ((hasK && hasKh) || hasG || hasGh)));

  // 1. MCQ Question Format (Row Grid, ZERO individual marks!)
  if (looksLikeBengaliMcq && !isCq) {
    const firstOptMatch = clean.search(/(?:^|[\n\r\s>]|<br\s*\/?>|<p[^>]*>)(?:\(?ক[.)\]]|\(ক\))/i);
    const qLine = firstOptMatch !== -1 ? clean.substring(0, firstOptMatch).trim() : clean;
    const optionsPart = firstOptMatch !== -1 ? clean.substring(firstOptMatch) : '';

    const extractOpt = (letter: string, nextLetter?: string) => {
      const reg = new RegExp(`(?:^|[\\n\\r\\s>]|<br\\s*\\/?>|<p[^>]*>)(?:\\(?${letter}[.)\\]]|\\(${letter}\\))\\s*([\\s\\S]*?)(?=(?:^|[\\n\\r\\s>]|<br\\s*\\/?>|<p[^>]*>)(?:\\(?${nextLetter || '$'}[.)\\]]|\\(${nextLetter || '$'}\\))|$)`, 'i');
      const m = optionsPart.match(reg);
      if (!m) return '';
      return m[1].replace(/\[\s*[১-৪1-4]\s*\]\s*$/, '').trim();
    };

    const optA = extractOpt('ক', 'খ');
    const optB = extractOpt('খ', 'গ');
    const optC = extractOpt('গ', 'ঘ');
    const optD = extractOpt('ঘ', undefined);

    const gridCols = chooseMcqGridCols([optA, optB, optC, optD]);

    return `<div class="mcq-item font-kalpurush" style="margin: 0; break-inside: avoid; -webkit-column-break-inside: avoid; page-break-inside: avoid; display: block;">
  <p class="mcq-question" style="margin: 0; font-weight: bold; line-height: 1.5; text-align: justify; display: block;">
    <strong class="q-num" style="display: inline; font-weight: bold; margin-right: 6px;">${qNum}</strong>${formatMultilineText(qLine)}
  </p>
  ${diagramHtml}
  ${(optA || optB || optC || optD) ? `
  <div class="mcq-options-row" style="padding-left: 14px; display: grid; grid-template-columns: repeat(${gridCols}, minmax(0, 1fr)); gap: 3px 8px; font-size: 0.96em; line-height: 1.45; text-align: left;">
    <div style="text-align: left; min-width: 0; overflow-wrap: break-word;"><strong>(ক)</strong> ${formatMath(optA)}</div>
    <div style="text-align: left; min-width: 0; overflow-wrap: break-word;"><strong>(খ)</strong> ${formatMath(optB)}</div>
    <div style="text-align: left; min-width: 0; overflow-wrap: break-word;"><strong>(গ)</strong> ${formatMath(optC)}</div>
    <div style="text-align: left; min-width: 0; overflow-wrap: break-word;"><strong>(ঘ)</strong> ${formatMath(optD)}</div>
  </div>` : ''}
  ${answerBoxHtml}
</div>`;
  }

  // 1b. English MCQ Question Format
  if (looksLikeEnglishMcq && !isCq) {
    const firstOptMatch = clean.search(/(?:^|[\n\r\s>]|<br\s*\/?>|<p[^>]*>)(?:\(?a[.)\]]|\(a\))/i);
    const qLine = firstOptMatch !== -1 ? clean.substring(0, firstOptMatch).trim() : clean;
    const optionsPart = firstOptMatch !== -1 ? clean.substring(firstOptMatch) : '';

    const extractOpt = (letter: string, nextLetter?: string) => {
      const reg = new RegExp(`(?:^|[\\n\\r\\s>]|<br\\s*\\/?>|<p[^>]*>)(?:\\(?${letter}[.)\\]]|\\(${letter}\\))\\s*([\\s\\S]*?)(?=(?:^|[\\n\\r\\s>]|<br\\s*\\/?>|<p[^>]*>)(?:\\(?${nextLetter || '$'}[.)\\]]|\\(${nextLetter || '$'}\\))|$)`, 'i');
      const m = optionsPart.match(reg);
      if (!m) return '';
      return m[1].replace(/\[\s*[০-৯0-9\s.xX=+\-]+\s*\]\s*$/, '').trim();
    };

    const optA = extractOpt('a', 'b');
    const optB = extractOpt('b', 'c');
    const optC = extractOpt('c', 'd');
    const optD = extractOpt('d', undefined);

    const gridCols = chooseMcqGridCols([optA, optB, optC, optD]);

    return `<div class="mcq-item font-kalpurush" style="margin: 0; break-inside: avoid; -webkit-column-break-inside: avoid; page-break-inside: avoid; display: block;">
  <p class="mcq-question" style="margin: 0; font-weight: bold; line-height: 1.5; text-align: justify; display: block;">
    <strong class="q-num" style="display: inline; font-weight: bold; margin-right: 6px;">${qNum}</strong>${formatMultilineText(qLine)}
  </p>
  ${diagramHtml}
  ${(optA || optB || optC || optD) ? `
  <div class="mcq-options-row" style="padding-left: 14px; display: grid; grid-template-columns: repeat(${gridCols}, minmax(0, 1fr)); gap: 3px 8px; font-size: 0.96em; line-height: 1.45; text-align: left;">
    <div style="text-align: left; min-width: 0; overflow-wrap: break-word;"><strong>(a)</strong> ${formatMath(optA)}</div>
    <div style="text-align: left; min-width: 0; overflow-wrap: break-word;"><strong>(b)</strong> ${formatMath(optB)}</div>
    <div style="text-align: left; min-width: 0; overflow-wrap: break-word;"><strong>(c)</strong> ${formatMath(optC)}</div>
    <div style="text-align: left; min-width: 0; overflow-wrap: break-word;"><strong>(d)</strong> ${formatMath(optD)}</div>
  </div>` : ''}
  ${answerBoxHtml}
</div>`;
  }

  // 2. Creative Question (CQ): Stimulus + ক, খ, গ, (ঘ) — or partial CQ (গ / ঘ / গ ও ঘ)
  if (isCq) {
    const regFirstSub = /(?:^|[\n\r\s>]|<br\s*\/?>|<p[^>]*>)\s*(?=\(?[কখগঘ][.)\]]|\([কখগঘ]\))/i;
    const matchFirstSub = clean.search(regFirstSub);
    const stimulus = matchFirstSub !== -1 ? clean.substring(0, matchFirstSub).trim() : clean;
    const subPart = matchFirstSub !== -1 ? clean.substring(matchFirstSub) : '';

    const extractPart = (currentM: string, nextLetters: string[] = []) => {
      const presentNext = nextLetters.filter((nl) => {
        if (nl === 'খ') return hasKh;
        if (nl === 'গ') return hasG;
        if (nl === 'ঘ') return hasGh;
        return false;
      });
      const nextPattern = presentNext.length > 0
        ? `(?:^|[\\n\\r\\s>]|<br\\s*\\/?>|<p[^>]*>)\\s*(?:\\(?[${presentNext.join('')}][.)\\]]|\\([${presentNext.join('')}]\\))`
        : '$';
      const reg = new RegExp(
        `(?:^|[\\n\\r\\s>]|<br\\s*\\/?>|<p[^>]*>)\\s*(?:\\(?${currentM}[.)\\]]|\\(${currentM}\\))\\s*([\\s\\S]*?)(?=${nextPattern})`,
        'i'
      );
      const m = subPart.match(reg);
      if (!m) return null;
      const text = m[1]
        .replace(/<\/?p[^>]*>/gi, '')
        .replace(/\[\s*[০-৯0-9\s.xX=+\-]+\s*\]\s*$/, '')
        .trim();
      return { text };
    };

    const partA = hasK ? extractPart('ক', ['খ', 'গ', 'ঘ']) : null;
    const partB = hasKh ? extractPart('খ', ['গ', 'ঘ']) : null;
    const partC = hasG ? extractPart('গ', ['ঘ']) : null;
    const partD = hasGh ? extractPart('ঘ', []) : null;

    return `<div class="cq-item font-kalpurush" style="margin: 0; break-inside: avoid; -webkit-column-break-inside: avoid; page-break-inside: avoid; display: block;">
  <p class="cq-stimulus" style="margin: 0; line-height: 1.6; text-align: justify; display: block;">
    <strong class="q-num" style="display: inline; font-weight: bold; margin-right: 6px;">${qNum}</strong>${formatMultilineText(stimulus)}
  </p>
  ${diagramHtml}
  <div class="cq-sub-questions" style="padding-left: 20px; display: block;">
    ${partA ? `<p class="cq-sub" style="margin: 0; line-height: 1.5; text-align: justify; display: block;">
      <strong>ক.</strong> ${formatMultilineText(partA.text)}
    </p>` : ''}
    ${partB ? `<p class="cq-sub" style="margin: 0; line-height: 1.5; text-align: justify; display: block;">
      <strong>খ.</strong> ${formatMultilineText(partB.text)}
    </p>` : ''}
    ${partC ? `<p class="cq-sub" style="margin: 0; line-height: 1.5; text-align: justify; display: block;">
      <strong>গ.</strong> ${formatMultilineText(partC.text)}
    </p>` : ''}
    ${partD ? `<p class="cq-sub" style="margin: 0; line-height: 1.5; text-align: justify; display: block;">
      <strong>ঘ.</strong> ${formatMultilineText(partD.text)}
    </p>` : ''}
  </div>
  ${answerBoxHtml}
</div>`;
  }

  // 3. Short / English Reading Test / Grammar / Other Question (no auto-injected float marks in editor)
  let bodyText = clean.replace(/\[\s*([০-৯0-9\s.xX=+\-]+)\s*\]\s*$/, '').trim();
  if (isEnglish && hasRomanSubOpts) {
    bodyText = bodyText
      .replace(/([^\n])\s+(\([a-g]\)\s+)/gi, '$1\n$2')
      .replace(/([?:.\-])\s+(\(?i\)\s+)/gi, '$1\n$2');
  }

  return `<div class="short-item font-kalpurush" style="margin: 0; break-inside: avoid; -webkit-column-break-inside: avoid; page-break-inside: avoid; display: block;">
  <p style="margin: 0; line-height: 1.6; text-align: justify; display: block;">
    <strong class="q-num" style="display: inline; font-weight: bold; margin-right: 6px;">${qNum}</strong>${formatMultilineText(bodyText)}
  </p>
  ${diagramHtml}
  ${answerBoxHtml}
</div>`;
}

export interface QuestionIntegrityOffsets {
  cq?: number;
  short?: number;
  mcq?: number;
}

export interface QuestionIntegrityResult {
  cq: number;
  short: number;
  mcq: number;
  hasSetB: boolean;
}

export function ensureQuestionIntegrity(
  container: HTMLElement,
  isEnglish = false,
  startIndex: number | QuestionIntegrityOffsets = 0
): QuestionIntegrityResult {
  const cqStart = typeof startIndex === 'number' ? startIndex : (startIndex?.cq ?? 0);
  const shortStart = typeof startIndex === 'number' ? 0 : (startIndex?.short ?? 0);
  const mcqStart = typeof startIndex === 'number' ? 0 : (startIndex?.mcq ?? 0);

  if (!container || typeof window === 'undefined') {
    return { cq: cqStart, short: shortStart, mcq: mcqStart, hasSetB: false };
  }

  const setBEl = container.querySelector('.set-b-header');
  const isBeforeSetB = (el: Element): boolean => {
    if (!setBEl) return true;
    return (el.compareDocumentPosition(setBEl) & Node.DOCUMENT_POSITION_FOLLOWING) !== 0;
  };

  const applyQNumToElement = (targetEl: Element, qNumStr: string) => {
    (targetEl as HTMLElement).style.textIndent = '';
    (targetEl as HTMLElement).style.paddingLeft = '';
    const numEl = targetEl.querySelector('.q-num, strong[contenteditable="false"]');
    if (!numEl) {
      const firstStrong = targetEl.querySelector('strong');
      if (firstStrong && /^[০-৯\d]+[।.)]/.test(firstStrong.textContent?.trim() || '')) {
        firstStrong.removeAttribute('contenteditable');
        firstStrong.classList.add('q-num');
        firstStrong.textContent = qNumStr;
        (firstStrong as HTMLElement).style.display = 'inline';
        (firstStrong as HTMLElement).style.marginRight = '6px';
        (firstStrong as HTMLElement).style.userSelect = 'text';
      } else {
        targetEl.innerHTML = targetEl.innerHTML.replace(/^[০-৯\d]+\s*[।.)]\s*/, '');
        const strong = document.createElement('strong');
        strong.removeAttribute('contenteditable');
        strong.className = 'q-num';
        strong.style.display = 'inline';
        strong.style.marginRight = '6px';
        strong.style.userSelect = 'text';
        strong.textContent = qNumStr;
        targetEl.insertBefore(strong, targetEl.firstChild);
      }
    } else {
      numEl.textContent = qNumStr;
      numEl.classList.add('q-num');
      numEl.removeAttribute('contenteditable');
      (numEl as HTMLElement).style.display = 'inline';
      (numEl as HTMLElement).style.marginRight = '6px';
      (numEl as HTMLElement).style.userSelect = 'text';
    }
  };

  // ✅ আলাদা ক্রমিক: CQ, Short, MCQ প্রতিটির counter আলাদা, এবং পাতা পরিবর্তনে ধারাবাহিকতা বজায় থাকে
  let nextCq = cqStart;
  let nextShort = shortStart;
  let nextMcq = mcqStart;

  // 1. Process structured CQ items
  const cqItems = Array.from(container.querySelectorAll('.cq-item'));
  if (cqItems.length > 0) {
    let setBCqIdx = 0;
    cqItems.forEach((cq) => {
      const beforeSetB = isBeforeSetB(cq);
      const numVal = beforeSetB ? (++nextCq) : (++setBCqIdx);
      const qNumStr = isEnglish ? `${numVal}.` : `${toBengaliNumber(numVal)}।`;
      const stimulus = cq.querySelector('.cq-stimulus') || cq.firstElementChild;
      if (stimulus) {
        applyQNumToElement(stimulus, qNumStr);
      }

      // Check sub-questions ক, খ, গ, ঘ
      const subParas = Array.from(cq.querySelectorAll('.cq-sub'));
      const isThreePartsCq = subParas.length === 3;
      const marks = isEnglish 
        ? (isThreePartsCq ? ['2', '4', '4'] : ['1', '2', '3', '4'])
        : (isThreePartsCq ? ['২', '৪', '৪'] : ['১', '২', '৩', '৪']);
      subParas.forEach((sub, sIdx) => {
        let markSpan = sub.querySelector('.cq-mark');
        const expectedMark = marks[sIdx] || '১';
        if (!markSpan) {
          markSpan = document.createElement('span');
          markSpan.className = 'cq-mark';
          (markSpan as HTMLElement).style.cssText = 'float: right; font-weight: bold; margin-left: 12px; user-select: text;';
          markSpan.textContent = expectedMark;
          sub.insertBefore(markSpan, sub.firstChild);
        } else {
          markSpan.removeAttribute('contenteditable');
          if (!markSpan.textContent?.trim()) {
            markSpan.textContent = expectedMark;
          }
          (markSpan as HTMLElement).style.cssText = 'float: right; font-weight: bold; margin-left: 12px; user-select: text;';
        }
      });
    });
    if (setBEl) nextCq = setBCqIdx;
  }

  // 2. Process structured Short items (separate counter starting from 1)
  const shortItems = Array.from(container.querySelectorAll('.short-item'));
  if (shortItems.length > 0) {
    let setBShortIdx = 0;
    shortItems.forEach((si) => {
      const beforeSetB = isBeforeSetB(si);
      const numVal = beforeSetB ? (++nextShort) : (++setBShortIdx);
      const qNumStr = isEnglish ? `${numVal}.` : `${toBengaliNumber(numVal)}।`;
      const qPara = si.querySelector('p') || si.firstElementChild;
      if (qPara) {
        applyQNumToElement(qPara, qNumStr);
      }
    });
    if (setBEl) nextShort = setBShortIdx;
  }

  // 3. Process structured MCQ items (separate counter starting from 1)
  const mcqItems = Array.from(container.querySelectorAll('.mcq-item'));
  if (mcqItems.length > 0) {
    let setBMcqIdx = 0;
    mcqItems.forEach((mcq) => {
      const beforeSetB = isBeforeSetB(mcq);
      const numVal = beforeSetB ? (++nextMcq) : (++setBMcqIdx);
      const qNumStr = isEnglish ? `${numVal}.` : `${toBengaliNumber(numVal)}।`;
      const qPara = mcq.querySelector('.mcq-question') || mcq.firstElementChild;
      if (qPara) {
        applyQNumToElement(qPara, qNumStr);
      }
    });
    if (setBEl) nextMcq = setBMcqIdx;
  }

  // 4. Fallback: Loose paragraphs if items were unwrapped
  if (cqItems.length === 0 && mcqItems.length === 0 && shortItems.length === 0) {
    const paras = Array.from(container.querySelectorAll('p'));
    let currentSubIdx = 0;
    const marks = isEnglish ? ['1', '2', '3', '4'] : ['১', '২', '৩', '৪'];

    paras.forEach((p, pIdx) => {
      const text = p.textContent?.trim() || '';
      const isSub = /(?:^|\s)(?:(?:\(?\s*[ক-ঘ]\s*[.)\]]|\(\s*[ক-ঘ]\s*\)))/i.test(text) || p.classList.contains('cq-sub');
      const isMultipleMcqInOneLine = text.includes('(ক)') && text.includes('(খ)');

      if (isSub && !isMultipleMcqInOneLine) {
        p.classList.add('cq-sub');
        let markSpan = p.querySelector('.cq-mark');
        const expectedMark = marks[currentSubIdx] || '১';
        if (!markSpan) {
          markSpan = document.createElement('span');
          markSpan.className = 'cq-mark';
          (markSpan as HTMLElement).style.cssText = 'float: right; font-weight: bold; margin-left: 12px; user-select: text;';
          markSpan.textContent = expectedMark;
          p.insertBefore(markSpan, p.firstChild);
        } else {
          markSpan.removeAttribute('contenteditable');
          if (!markSpan.textContent?.trim()) {
            markSpan.textContent = expectedMark;
          }
          (markSpan as HTMLElement).style.cssText = 'float: right; font-weight: bold; margin-left: 12px; user-select: text;';
        }
        currentSubIdx++;
        if (currentSubIdx >= 4) currentSubIdx = 0;
      } else if (!isMultipleMcqInOneLine && text.length > 5) {
        const nextP = paras[pIdx + 1];
        const nextIsSub = nextP && /(?:^|\s)(?:(?:\(?\s*[ক-ঘ]\s*[.)\]]|\(\s*[ক-ঘ]\s*\)))/i.test(nextP.textContent?.trim() || '');
        if (nextIsSub || p.classList.contains('cq-stimulus') || p.classList.contains('mcq-question')) {
          p.classList.add('cq-stimulus');
          currentSubIdx = 0;
          const numVal = ++nextCq;
          const qNumStr = isEnglish ? `${numVal}.` : `${toBengaliNumber(numVal)}।`;
          applyQNumToElement(p, qNumStr);
        }
      }
    });
  }

  return {
    cq: setBEl && cqItems.length === 0 && shortItems.length === 0 && mcqItems.length === 0 ? 0 : nextCq,
    short: nextShort,
    mcq: nextMcq,
    hasSetB: Boolean(setBEl),
  };
}
