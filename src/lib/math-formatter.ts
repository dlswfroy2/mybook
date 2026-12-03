import katex from 'katex';

/**
 * Universal math, physics, and chemistry formatter that transforms LaTeX,
 * math equations, and scientific symbols into HTML rendered with KaTeX and standard Unicode.
 */
export function formatMathToHtml(text: string): string {
  if (!text) return '';

  const tokens: string[] = [];
  const stashToken = (html: string) => {
    const idx = tokens.length;
    tokens.push(html);
    return `\uE000${idx}\uE001`;
  };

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
      return stashToken(katex.renderToString(math.trim(), { throwOnError: false, displayMode: true, output: 'html' }));
    } catch {
      return `$$${math}$$`;
    }
  });

  // 4. Convert $ ... $ (inline math)
  text = text.replace(/\$([^$\n]+?)\$/g, (_, math) => {
    try {
      return stashToken(katex.renderToString(math.trim(), { throwOnError: false, displayMode: false, output: 'html' }));
    } catch {
      return `$${math}$`;
    }
  });

  // 5. Convert \[ ... \] and \( ... \)
  text = text.replace(/\\\[([\s\S]+?)\\\]/g, (_, math) => {
    try {
      return stashToken(katex.renderToString(math.trim(), { throwOnError: false, displayMode: true, output: 'html' }));
    } catch {
      return math;
    }
  });
  text = text.replace(/\\\(([\s\S]+?)\\\)/g, (_, math) => {
    try {
      return stashToken(katex.renderToString(math.trim(), { throwOnError: false, displayMode: false, output: 'html' }));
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
      return stashToken(katex.renderToString(math.trim(), { throwOnError: false, displayMode: false, output: 'html' }));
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

  return text;
}
