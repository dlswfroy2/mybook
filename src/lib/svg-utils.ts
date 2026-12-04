/**
 * Client-and-server-safe SVG sanitization, validation, and data-URI utilities.
 */

/**
 * Validates that an SVG actually contains detailed geometric/anatomical/apparatus vector paths
 * rather than a trivial 1-2 rectangle/circle placeholder.
 */
export function isDetailedDiagramSvg(rawSvg?: string): boolean {
  if (!rawSvg || typeof rawSvg !== 'string') return false;
  const match = rawSvg.match(/<svg[\s\S]*?<\/svg>/i);
  if (!match) return false;
  const svg = match[0];

  // Count vector primitives excluding a full-canvas background rect
  const pathCount = (svg.match(/<path\b/gi) || []).length;
  const circleCount = (svg.match(/<circle\b/gi) || []).length;
  const ellipseCount = (svg.match(/<ellipse\b/gi) || []).length;
  const polygonCount = (svg.match(/<(?:polygon|polyline)\b/gi) || []).length;
  const lineCount = (svg.match(/<line\b/gi) || []).length;
  const rectCount = Math.max(0, (svg.match(/<rect\b/gi) || []).length - 1);

  const totalPrimitives = pathCount * 2 + circleCount + ellipseCount + polygonCount * 2 + lineCount + rectCount;
  return totalPrimitives >= 6 && (pathCount >= 1 || circleCount + ellipseCount + polygonCount + lineCount >= 5);
}

/**
 * Sanitizes an inline <svg>...</svg> string and encodes it as a safe data URI.
 */
export function svgToDataUri(rawSvg?: string): string {
  if (!rawSvg || typeof rawSvg !== 'string') return '';
  const match = rawSvg.match(/<svg[\s\S]*?<\/svg>/i);
  if (!match) return '';

  let svg = match[0]
    .replace(/<script[\s\S]*?<\/script>/gi, '')
    .replace(/\son[a-z]+\s*=\s*(?:"[^"]*"|'[^']*'|[^\s>]+)/gi, '')
    .replace(/\r?\n+/g, ' ')
    .trim();

  if (!/xmlns\s*=/i.test(svg)) {
    svg = svg.replace(/^<svg/i, '<svg xmlns="http://www.w3.org/2000/svg"');
  }

  return `data:image/svg+xml;charset=utf-8,${encodeURIComponent(svg)}`;
}

/**
 * Extracts inline <svg>...</svg> from text (e.g. AI generated text) and returns clean text + imageUrl data URI.
 */
export function extractInlineSvgFromText(rawText: string): { text: string; imageUrl?: string } {
  if (!rawText || !/<svg[\s\S]*?<\/svg>/i.test(rawText)) {
    return { text: rawText };
  }
  const match = rawText.match(/<svg[\s\S]*?<\/svg>/i);
  const imageUrl = match ? svgToDataUri(match[0]) : undefined;
  const cleanedText = rawText.replace(/<svg[\s\S]*?<\/svg>/gi, '').replace(/\n{3,}/g, '\n\n').trim();
  return {
    text: cleanedText,
    ...(imageUrl ? { imageUrl } : {}),
  };
}
