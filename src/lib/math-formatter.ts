import katex from 'katex';

export function isMarkdownTableLine(line: string): boolean {
  const t = line.trim();
  return t.startsWith('|') && t.endsWith('|') && t.length >= 3 && (t.match(/\|/g)?.length || 0) >= 3;
}

export function isMarkdownSeparatorLine(line: string): boolean {
  return /^\s*\|?\s*:?-{2,}:?\s*(\|\s*:?-{2,}:?\s*)+\|?\s*$/.test(line);
}

function splitMarkdownTableCells(line: string): string[] {
  const inner = line.trim().replace(/^\|/, '').replace(/\|$/, '');
  const cells: string[] = [];
  let current = '';
  let inMath = false;
  for (let i = 0; i < inner.length; i++) {
    const ch = inner[i];
    if (ch === '$' && inner[i - 1] !== '\\') {
      inMath = !inMath;
      current += ch;
    } else if (ch === '|' && !inMath) {
      cells.push(current.trim());
      current = '';
    } else {
      current += ch;
    }
  }
  cells.push(current.trim());
  return cells;
}

export function renderMarkdownTableBlock(tableLines: string[]): string {
  const hasHeaderSeparator = tableLines.length >= 2 && isMarkdownSeparatorLine(tableLines[1]);
  const dataRows = tableLines
    .filter(l => !isMarkdownSeparatorLine(l))
    .map(splitMarkdownTableCells);

  if (dataRows.length === 0) {
    return tableLines.map(l => formatMathToHtml(l)).join('<br/>');
  }

  const colCount = Math.max(...dataRows.map(r => r.length));
  const normalizeRow = (row: string[]) => {
    const padded = [...row];
    while (padded.length < colCount) padded.push('');
    return padded;
  };

  let theadHtml = '';
  let bodyRows = dataRows;
  if (hasHeaderSeparator && dataRows.length > 0) {
    const headerCells = normalizeRow(dataRows[0])
      .map(cell => `<th class="border border-slate-800 print:border-black bg-slate-100 print:bg-transparent px-1.5 py-1 font-bold text-center">${formatMathToHtml(cell)}</th>`)
      .join('');
    theadHtml = `<thead><tr>${headerCells}</tr></thead>`;
    bodyRows = dataRows.slice(1);
  }

  const tbodyRowsHtml = bodyRows
    .map(row => {
      const tds = normalizeRow(row)
        .map(cell => `<td class="border border-slate-800 print:border-black px-1.5 py-1 text-center">${formatMathToHtml(cell)}</td>`)
        .join('');
      return `<tr>${tds}</tr>`;
    })
    .join('');

  return `<div class="my-1.5 overflow-x-auto max-w-full"><table class="w-full border-collapse border border-slate-800 print:border-black text-center text-[11px] sm:text-xs">${theadHtml}<tbody>${tbodyRowsHtml}</tbody></table></div>`;
}

/**
 * Universal math, physics, and chemistry formatter that transforms LaTeX,
 * math equations, and scientific symbols into HTML rendered with KaTeX and standard Unicode.
 */
/**
 * Repair LaTeX strings corrupted when JSON.parse or HTML transforms turn
 * `\frac` -> `\x0c + rac` (`♠rac` / `rac`), `\theta` -> `\t + heta` (` heta`),
 * `\right` -> `\r + ight` (` ight`), `\times` -> `\t + imes`, `\text` -> `\t + ext`,
 * `\beta` -> `\x08 + eta`, etc.
 */
export function repairCorruptedLatex(input: string): string {
  if (!input) return '';
  return input
    // Control chars from single-escaped JSON: \f (0x0C / ♠), \t (0x09), \r (0x0D), \b (0x08)
    .replace(/[\x0c\u2660]rac\b/g, '\\frac')
    .replace(/[\x0c\u2660]orall\b/g, '\\forall')
    .replace(/[\x0c\u2660]/g, '')
    .replace(/\x09(heta|imes|ext|riangle|au|an)\b/g, '\\t$1')
    .replace(/\x09o(?![a-zA-Z])/g, '\\to')
    .replace(/[\x0d](ightarrow|ight|ho)\b/g, '\\r$1')
    .replace(/\x08(egin|eta|ecause|inom|ar)\b/g, '\\b$1')
    // When HTML/whitespace normalization converted \t or \r into space or stripped \f completely:
    .replace(/(?<![a-zA-Z\\])rac\s*(?=\{)/g, '\\frac')
    .replace(/(?<![a-zA-Z\\])rac([A-Z])([A-Z])(?![a-zA-Z])/g, '\\frac{$1}{$2}')
    .replace(/(?<![a-zA-Z\\])heta(?![a-zA-Z])/g, '\\theta')
    .replace(/(?<![a-zA-Z\\])imes(?![a-zA-Z])/g, '\\times')
    .replace(/(?<![a-zA-Z\\])ight(?=[)\]}\\|.\s,]|$)/g, '\\right');
}

const MATH_HTML_CACHE = new Map<string, string>();
const MAX_MATH_CACHE_SIZE = 4000;

export function formatMathToHtml(text: string): string {
  if (!text) return '';
  const cached = MATH_HTML_CACHE.get(text);
  if (cached !== undefined) return cached;
  const rawKey = text;

  text = repairCorruptedLatex(text);

  const tokens: string[] = [];
  const stashToken = (html: string) => {
    const idx = tokens.length;
    tokens.push(html);
    return `\uE000${idx}\uE001`;
  };

  // 0. Render multi-line Markdown tables before line-level / math transforms
  if (text.includes('|') && text.includes('\n')) {
    const lines = text.split(/\r?\n/);
    const outLines: string[] = [];
    for (let i = 0; i < lines.length; i++) {
      if (isMarkdownTableLine(lines[i])) {
        const block: string[] = [lines[i]];
        let j = i + 1;
        while (j < lines.length && isMarkdownTableLine(lines[j])) {
          block.push(lines[j]);
          j++;
        }
        if (block.length >= 2) {
          outLines.push(stashToken(renderMarkdownTableBlock(block)));
          i = j - 1;
          continue;
        }
      }
      outLines.push(lines[i]);
    }
    text = outLines.join('\n');
  }

  // 1. Clean markdown headers and bold
  text = text.replace(/\*\*([^*]+?)\*\*/g, '<strong>$1</strong>');
  text = text.replace(/(^|[^\*])\*([^\*]+?)\*([^\*]|$)/g, '$1<strong>$2</strong>$3');

  // 2. Unbalanced / Escaped bracket fixes
  text = text.replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&amp;/g, '&');

  // Helper for 2-level nested braces inside LaTeX commands
  const B2 = String.raw`\{(?:[^{}]|\{(?:[^{}]|\{[^{}]*\})*\})*\}`;

  // 3. Convert $$ ... $$ (display math)
  text = text.replace(/\$\$([\s\S]+?)\$\$/g, (_, math) => {
    try {
      return stashToken(katex.renderToString(math.trim(), { throwOnError: false, errorColor: '#1e293b', displayMode: true, output: 'html' }));
    } catch {
      return `$$${math}$$`;
    }
  });

  // 4. Convert $ ... $ (inline math)
  text = text.replace(/\$([^$\n]+?)\$/g, (_, math) => {
    try {
      return stashToken(katex.renderToString(math.trim(), { throwOnError: false, errorColor: '#1e293b', displayMode: false, output: 'html' }));
    } catch {
      return `$${math}$`;
    }
  });

  // 5. Convert \[ ... \] and \( ... \)
  text = text.replace(/\\\[([\s\S]+?)\\\]/g, (_, math) => {
    try {
      return stashToken(katex.renderToString(math.trim(), { throwOnError: false, errorColor: '#1e293b', displayMode: true, output: 'html' }));
    } catch {
      return math;
    }
  });
  text = text.replace(/\\\(([\s\S]+?)\\\)/g, (_, math) => {
    try {
      return stashToken(katex.renderToString(math.trim(), { throwOnError: false, errorColor: '#1e293b', displayMode: false, output: 'html' }));
    } catch {
      return math;
    }
  });

  // 6. Standalone \log, \frac, and \sqrt expressions in a single left-to-right pass
  //    so nested commands like \log_{\sqrt{5}} 125, \frac{\sqrt{5}}{2}, or \sqrt{\frac{1}{2}}
  //    render once as a whole and never get double-rendered by KaTeX.
  const logPattern = String.raw`\\log(?:_(?:${B2}|[a-zA-Z0-9]+))?(?:\s*(?:\([^)]+\)|${B2}|[a-zA-Z0-9]+))?`;
  const fracPattern = String.raw`\\frac\s*${B2}\s*${B2}`;
  const sqrtUnitPattern = String.raw`\\sqrt(?:\[[^\]]+\])?\s*${B2}`;
  const sqrtChainedPattern = String.raw`${sqrtUnitPattern}(?:\s*(?:\\cdot|\\times|\+|-|\/|\*|=)\s*${sqrtUnitPattern})*`;
  const combinedLatexRegex = new RegExp(`(${logPattern}|${fracPattern}|${sqrtChainedPattern})`, 'g');

  text = text.replace(combinedLatexRegex, (math) => {
    try {
      return stashToken(katex.renderToString(math.trim(), { throwOnError: false, errorColor: '#1e293b', displayMode: false, output: 'html' }));
    } catch {
      return math;
    }
  });

  // 7. Recurring decimals (পৌনঃপুনিক) outside math tags: \dot{5} -> 5̇
  text = text.replace(/\\dot\{([^}]+)\}/g, (_, inner) => {
    return stashToken(
      `<span style="display:inline-block;position:relative;text-align:center;padding-top:2px;"><span style="position:absolute;top:-0.45em;left:0;right:0;font-size:1.1em;line-height:1;text-align:center;">•</span>${inner}</span>`
    );
  });

  // 8. Chemistry & Physics formulas outside math tags
  // Chemical subscript numbers: H_2O, CO_2, H_2SO_4, CaCO_3
  text = text.replace(/([A-Z][a-z]?)_\{?(\d+)\}?/g, '$1<sub>$2</sub>');
  // Chemical and atomic ions: Fe^{2+}, Na^+, Cl^-, SO_4^{2-}
  text = text.replace(/\^\{?([0-9]*[+-])\}?/g, '<sup>$1</sup>');
  // Physics Vectors: \vec{v}, \vec{F}, \vec{a}
  text = text.replace(/\\vec\{([A-Za-z])\}/g, '$1⃗');

  // 11. Physics & Chemistry Arrows & States
  text = text
    .replace(/\\rightarrow|\\to|\\longrightarrow/g, ' → ')
    .replace(/\\rightleftharpoons/g, ' ⇌ ')
    .replace(/\\uparrow/g, ' ↑ ')
    .replace(/\\downarrow/g, ' ↓ ')
    .replace(/\\Delta/g, 'Δ')
    .replace(/\\Omega/g, 'Ω')
    .replace(/\\mu/g, 'µ')
    .replace(/\\lambda/g, 'λ')
    .replace(/\\theta/g, 'θ')
    .replace(/\\pi/g, 'π')
    .replace(/\\rho/g, 'ρ')
    .replace(/\\omega/g, 'ω')
    .replace(/\\alpha/g, 'α')
    .replace(/\\beta/g, 'β')
    .replace(/\\gamma/g, 'γ')
    .replace(/\\tau/g, 'τ')
    .replace(/\\eta/g, 'η');

  // 12. Mathematics, Set Theory & Geometry Symbols
  text = text
    .replace(/\\mathbb\{N\}/g, 'ℕ')
    .replace(/\\mathbb\{R\}/g, 'ℝ')
    .replace(/\\mathbb\{Z\}/g, 'ℤ')
    .replace(/\\mathbb\{Q\}/g, 'ℚ')
    .replace(/\\mathbb\{C\}/g, 'ℂ')
    .replace(/\\in(?![a-zA-Z])/g, ' ∈ ')
    .replace(/\\notin/g, ' ∉ ')
    .replace(/\\subset/g, ' ⊂ ')
    .replace(/\\subseteq/g, ' ⊆ ')
    .replace(/\\cup/g, ' ∪ ')
    .replace(/\\cap/g, ' ∩ ')
    .replace(/\\emptyset/g, ' ∅ ')
    .replace(/\\le(?![a-zA-Z])/g, ' ≤ ')
    .replace(/\\ge(?![a-zA-Z])/g, ' ≥ ')
    .replace(/\\neq/g, ' ≠ ')
    .replace(/\\times/g, ' × ')
    .replace(/\\cdot/g, ' · ')
    .replace(/\\div/g, ' ÷ ')
    .replace(/\\pm/g, ' ± ')
    .replace(/\\mp/g, ' ∓ ')
    .replace(/\\approx/g, ' ≈ ')
    .replace(/\\equiv/g, ' ≡ ')
    .replace(/\\propto/g, ' ∝ ')
    .replace(/\\infty/g, ' ∞ ')
    .replace(/\\therefore/g, ' ∴ ')
    .replace(/\\because/g, ' ∵ ')
    .replace(/\^\{?\s*(?:\\circ|\\degree)\s*\}?/g, '°')
    .replace(/\\circ/g, '°')
    .replace(/\\degree/g, '°')
    .replace(/\\angle/g, '∠')
    .replace(/\\triangle/g, '△')
    .replace(/\\perp/g, '⊥')
    .replace(/\\parallel/g, '∥')
    .replace(/\\cong/g, '≅')
    .replace(/\\text\{([^}]+)\}/g, '$1')
    .replace(/\\(?:sin|cos|tan|cot|sec|csc|ln|det)\b/g, (m) => m.slice(1))
    .replace(/\\(?:left|right)\s*([()[\]{}|])/g, '$1')
    .replace(/\\left\(/g, '(')
    .replace(/\\right\)/g, ')')
    .replace(/\\\{/g, '{')
    .replace(/\\\}/g, '}');

  // 13. Exponent characters outside math tags: ^2, ^3, ^4
  text = text.replace(/\^\{?(-?\d+)\}?/g, (_, p1) => {
    const superMap: Record<string, string> = {
      '0': '⁰', '1': '¹', '2': '²', '3': '³', '4': '⁴',
      '5': '⁵', '6': '⁶', '7': '⁷', '8': '⁸', '9': '⁹',
      '-': '⁻'
    };
    return p1.split('').map((c: string) => superMap[c] || c).join('');
  });

  // 10. Restore tokenized KaTeX / HTML spans
  text = text.replace(/\uE000(\d+)\uE001/g, (_, idx) => tokens[Number(idx)] ?? '');

  if (MATH_HTML_CACHE.size >= MAX_MATH_CACHE_SIZE) {
    MATH_HTML_CACHE.clear();
  }
  MATH_HTML_CACHE.set(rawKey, text);

  return text;
}
