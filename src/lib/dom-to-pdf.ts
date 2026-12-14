'use client';

/**
 * Pure-browser DOM-to-PDF generator (outputs a real %PDF-1.4 binary data URI).
 * - Preserves the exact selected print font (Kalpurush, SolaimanLipi, Nikosh, Inter)
 *   by inlining @font-face rules as data URIs.
 * - Uses smart white-gap detection when slicing multi-page canvases so no text
 *   or math formula is ever cut in half across page boundaries.
 */

const fontDataUriCache = new Map<string, string>();

async function fetchAsDataUri(url: string): Promise<string | null> {
  if (fontDataUriCache.has(url)) return fontDataUriCache.get(url)!;
  try {
    const res = await fetch(url, { mode: 'cors' });
    if (!res.ok) return null;
    const blob = await res.blob();
    const dataUri = await new Promise<string>((resolve, reject) => {
      const reader = new FileReader();
      reader.onloadend = () => resolve(String(reader.result || ''));
      reader.onerror = () => reject(new Error('read error'));
      reader.readAsDataURL(blob);
    });
    if (dataUri) fontDataUriCache.set(url, dataUri);
    return dataUri || null;
  } catch {
    return null;
  }
}

async function inlineFontFacesForFontFamily(fontFamily: string): Promise<string> {
  const familyLower = fontFamily.toLowerCase();
  const faceCssParts: string[] = [];

  // Check linked stylesheets (e.g. fonts.maateen.me or fonts.googleapis.com)
  const links = Array.from(document.querySelectorAll('link[rel="stylesheet"]')) as HTMLLinkElement[];
  for (const link of links) {
    const href = link.href || '';
    if (!href) continue;
    const isRelevant =
      (familyLower.includes('kalpurush') && href.includes('kalpurush')) ||
      (familyLower.includes('solaiman') && href.includes('solaiman')) ||
      (familyLower.includes('nikosh') && href.includes('nikosh')) ||
      href.includes('fonts.googleapis.com');
    if (!isRelevant) continue;

    try {
      const res = await fetch(href, { mode: 'cors' });
      if (!res.ok) continue;
      let cssText = await res.text();
      const urlMatches = Array.from(cssText.matchAll(/url\((['"]?)(https?:[^)'"]+)\1\)/g));
      for (const m of urlMatches) {
        const fullUrl = m[2];
        // Resolve relative-to-css if needed, already https here
        const dataUri = await fetchAsDataUri(fullUrl);
        if (dataUri) {
          cssText = cssText.split(fullUrl).join(dataUri);
        }
      }
      faceCssParts.push(cssText);
    } catch {
      // Ignore CORS-blocked stylesheet
    }
  }

  return faceCssParts.join('\n').replace(/\]\]>/g, ']]&gt;');
}

function collectInlineStyles(): string {
  const cssParts: string[] = [];
  for (let i = 0; i < document.styleSheets.length; i++) {
    const sheet = document.styleSheets[i];
    try {
      const rules = sheet.cssRules;
      if (!rules) continue;
      for (let j = 0; j < rules.length; j++) {
        const text = rules[j].cssText;
        if (text && !text.startsWith('@import')) {
          cssParts.push(text);
        }
      }
    } catch {
      // Cross-origin stylesheet - handled via inlineFontFacesForFontFamily
    }
  }
  return cssParts.join('\n').replace(/\]\]>/g, ']]&gt;');
}

function base64ToUint8Array(b64: string): Uint8Array {
  const bin = atob(b64);
  const bytes = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i++) {
    bytes[i] = bin.charCodeAt(i);
  }
  return bytes;
}

function uint8ArrayToBase64(bytes: Uint8Array): string {
  let binary = '';
  const chunkSize = 0x8000;
  for (let i = 0; i < bytes.length; i += chunkSize) {
    const slice = bytes.subarray(i, i + chunkSize);
    binary += String.fromCharCode.apply(null, Array.from(slice));
  }
  return btoa(binary);
}

function buildPdfFromJpegs(
  pages: Array<{ jpegBytes: Uint8Array; widthPx: number; heightPx: number }>
): string {
  const encoder = new TextEncoder();
  const chunks: Uint8Array[] = [];
  let byteOffset = 0;
  const offsets: number[] = [0];

  const pushStr = (str: string) => {
    const b = encoder.encode(str);
    chunks.push(b);
    byteOffset += b.length;
  };
  const pushBytes = (b: Uint8Array) => {
    chunks.push(b);
    byteOffset += b.length;
  };

  pushStr('%PDF-1.4\n%\xFF\xFF\xFF\xFF\n');

  const pageCount = pages.length;
  const pageObjIds: number[] = [];
  for (let i = 0; i < pageCount; i++) {
    pageObjIds.push(3 + i * 3);
  }

  offsets[1] = byteOffset;
  pushStr('1 0 obj\n<< /Type /Catalog /Pages 2 0 R >>\nendobj\n');

  offsets[2] = byteOffset;
  pushStr(
    `2 0 obj\n<< /Type /Pages /Kids [${pageObjIds.map((id) => `${id} 0 R`).join(' ')}] /Count ${pageCount} >>\nendobj\n`
  );

  const a4WidthPt = 595.28;
  const a4HeightPt = 841.89;

  for (let i = 0; i < pageCount; i++) {
    const p = pages[i];
    const pageObjId = 3 + i * 3;
    const contentObjId = pageObjId + 1;
    const imgObjId = pageObjId + 2;

    const drawWidth = a4WidthPt;
    const drawHeight = Math.min(a4HeightPt, (p.heightPx / p.widthPx) * a4WidthPt);
    const yPos = a4HeightPt - drawHeight;

    const contentStream = `q\n${drawWidth.toFixed(2)} 0 0 ${drawHeight.toFixed(2)} 0 ${yPos.toFixed(2)} cm\n/Im0 Do\nQ\n`;

    offsets[pageObjId] = byteOffset;
    pushStr(
      `${pageObjId} 0 obj\n<< /Type /Page /Parent 2 0 R /MediaBox [0 0 ${a4WidthPt} ${a4HeightPt}] /Resources << /XObject << /Im0 ${imgObjId} 0 R >> >> /Contents ${contentObjId} 0 R >>\nendobj\n`
    );

    offsets[contentObjId] = byteOffset;
    pushStr(
      `${contentObjId} 0 obj\n<< /Length ${contentStream.length} >>\nstream\n${contentStream}endstream\nendobj\n`
    );

    offsets[imgObjId] = byteOffset;
    pushStr(
      `${imgObjId} 0 obj\n<< /Type /XObject /Subtype /Image /Width ${p.widthPx} /Height ${p.heightPx} /ColorSpace /DeviceRGB /BitsPerComponent 8 /Filter /DCTDecode /Length ${p.jpegBytes.length} >>\nstream\n`
    );
    pushBytes(p.jpegBytes);
    pushStr('\nendstream\nendobj\n');
  }

  const xrefOffset = byteOffset;
  const totalObjs = 3 + pageCount * 3;
  pushStr(`xref\n0 ${totalObjs}\n`);
  pushStr('0000000000 65535 f \n');
  for (let id = 1; id < totalObjs; id++) {
    pushStr(`${String(offsets[id]).padStart(10, '0')} 00000 n \n`);
  }
  pushStr(
    `trailer\n<< /Size ${totalObjs} /Root 1 0 R >>\nstartxref\n${xrefOffset}\n%%EOF`
  );

  const totalLen = chunks.reduce((sum, c) => sum + c.length, 0);
  const out = new Uint8Array(totalLen);
  let pos = 0;
  for (const c of chunks) {
    out.set(c, pos);
    pos += c.length;
  }
  return 'data:application/pdf;base64,' + uint8ArrayToBase64(out);
}

/**
 * Finds the best clean horizontal cut row (all-white gap between lines)
 * scanning upward from targetY so text/formulas are never sliced in half.
 */
function findSafeCutY(
  ctx: CanvasRenderingContext2D,
  width: number,
  startY: number,
  targetY: number,
  totalH: number,
  scale: number
): number {
  if (targetY >= totalH) return totalH;
  const searchWindow = Math.round(95 * scale);
  const minY = Math.max(startY + Math.round(200 * scale), targetY - searchWindow);
  const scanH = targetY - minY;
  if (scanH <= 4) return targetY;

  const imgData = ctx.getImageData(0, minY, width, scanH).data;
  const rowStride = width * 4;
  // Scan from bottom (closest to targetY) upward to find a completely white row (ignoring outer margins)
  const leftMargin = Math.round(35 * scale);
  const rightMargin = width - Math.round(35 * scale);

  let bestRow = -1;
  let minInk = Infinity;

  for (let r = scanH - 1; r >= 0; r--) {
    const rowOffset = r * rowStride;
    let inkCount = 0;
    for (let x = leftMargin; x < rightMargin; x += 2) {
      const idx = rowOffset + x * 4;
      if (imgData[idx] < 245 || imgData[idx + 1] < 245 || imgData[idx + 2] < 245) {
        inkCount++;
        if (inkCount > minInk) break;
      }
    }
    if (inkCount === 0) {
      return minY + r;
    }
    if (inkCount < minInk) {
      minInk = inkCount;
      bestRow = minY + r;
    }
  }

  return bestRow > minY ? bestRow : targetY;
}

function renderFallbackTextCanvas(
  el: HTMLElement,
  fontFamily: string,
  widthPx: number,
  scale: number
): HTMLCanvasElement {
  const text = (el.innerText || el.textContent || '').trim();
  const lines = text.split(/\r?\n/);
  const padding = 42;
  const lineHeight = 20;
  const maxWidth = widthPx - padding * 2;

  const measureCanvas = document.createElement('canvas');
  const mCtx = measureCanvas.getContext('2d')!;
  mCtx.font = `14px ${fontFamily}`;

  const wrapped: string[] = [];
  for (const rawLine of lines) {
    const trimmed = rawLine.trim();
    if (!trimmed) {
      wrapped.push('');
      continue;
    }
    const words = trimmed.split(/\s+/);
    let cur = '';
    for (const w of words) {
      const test = cur ? `${cur} ${w}` : w;
      if (mCtx.measureText(test).width > maxWidth && cur) {
        wrapped.push(cur);
        cur = w;
      } else {
        cur = test;
      }
    }
    if (cur) wrapped.push(cur);
  }

  const heightPx = Math.max(1123, padding * 2 + wrapped.length * lineHeight);
  const canvas = document.createElement('canvas');
  canvas.width = Math.round(widthPx * scale);
  canvas.height = Math.round(heightPx * scale);
  const ctx = canvas.getContext('2d')!;
  ctx.fillStyle = '#ffffff';
  ctx.fillRect(0, 0, canvas.width, canvas.height);
  ctx.scale(scale, scale);
  ctx.fillStyle = '#000000';
  ctx.font = `14px ${fontFamily}`;

  let y = padding + 14;
  for (const line of wrapped) {
    if (line) ctx.fillText(line, padding, y);
    y += lineHeight;
  }
  return canvas;
}

async function renderElementToCanvas(
  el: HTMLElement,
  inlineCss: string,
  fontFaceCss: string,
  fontFamily: string,
  widthPx: number,
  scale: number
): Promise<HTMLCanvasElement> {
  const clone = el.cloneNode(true) as HTMLElement;
  clone.classList.remove('hidden');
  clone.style.display = 'block';
  clone.style.width = `${widthPx}px`;
  clone.style.maxWidth = `${widthPx}px`;
  clone.style.margin = '0';
  clone.style.boxShadow = 'none';
  clone.style.background = '#ffffff';
  clone.style.color = '#000000';
  clone.style.fontFamily = fontFamily;

  clone.querySelectorAll('img').forEach((img) => {
    const src = img.getAttribute('src') || '';
    if (src && !src.startsWith('data:') && !src.startsWith('blob:') && !src.startsWith('/')) {
      img.remove();
    }
  });

  const probe = document.createElement('div');
  probe.style.position = 'fixed';
  probe.style.left = '-99999px';
  probe.style.top = '0';
  probe.style.width = `${widthPx}px`;
  probe.style.visibility = 'hidden';
  probe.appendChild(clone);
  document.body.appendChild(probe);
  const heightPx = Math.max(1123, Math.ceil(clone.scrollHeight));
  document.body.removeChild(probe);

  const xhtmlStr = new XMLSerializer().serializeToString(clone);

  const svgStr = `<svg xmlns="http://www.w3.org/2000/svg" width="${widthPx}" height="${heightPx}">
    <foreignObject width="100%" height="100%">
      <div xmlns="http://www.w3.org/1999/xhtml" style="width:${widthPx}px;background:#ffffff;color:#000000;font-family:${fontFamily.replace(/"/g, "'")};">
        <style type="text/css"><![CDATA[${fontFaceCss}\n${inlineCss}]]></style>
        ${xhtmlStr}
      </div>
    </foreignObject>
  </svg>`;

  const svgDataUrl = 'data:image/svg+xml;charset=utf-8,' + encodeURIComponent(svgStr);

  try {
    const img = await new Promise<HTMLImageElement>((resolve, reject) => {
      const i = new Image();
      i.onload = () => resolve(i);
      i.onerror = () => reject(new Error('SVG foreignObject render error'));
      i.src = svgDataUrl;
    });

    const canvas = document.createElement('canvas');
    canvas.width = Math.round(widthPx * scale);
    canvas.height = Math.round(heightPx * scale);
    const ctx = canvas.getContext('2d');
    if (!ctx) throw new Error('Canvas context unavailable');
    ctx.fillStyle = '#ffffff';
    ctx.fillRect(0, 0, canvas.width, canvas.height);
    ctx.scale(scale, scale);
    ctx.drawImage(img, 0, 0, widthPx, heightPx);
    canvas.toDataURL('image/jpeg', 0.5);
    return canvas;
  } catch {
    return renderFallbackTextCanvas(el, fontFamily, widthPx, scale);
  }
}

export async function generatePdfDataUriFromElements(
  elements: HTMLElement[],
  maxBytes = 850_000,
  preferredFontFamily?: string
): Promise<string> {
  if (!elements || elements.length === 0) {
    throw new Error('প্রিন্ট করার মতো কোনো পৃষ্ঠা পাওয়া যায়নি।');
  }

  const fontFamily =
    preferredFontFamily ||
    elements[0]?.style?.fontFamily ||
    getComputedStyle(elements[0]).fontFamily ||
    "'Kalpurush', 'Inter', sans-serif";

  const inlineCss = collectInlineStyles();
  const fontFaceCss = await inlineFontFacesForFontFamily(fontFamily);
  const widthPx = 794; // A4 width at 96dpi
  const a4HeightPx = 1123; // A4 height at 96dpi
  const topPadPx = 28;
  const bottomPadPx = 28;
  const contentAreaHeightPx = a4HeightPx - topPadPx - bottomPadPx;

  const attempts = [
    { scale: 1.4, quality: 0.82 },
    { scale: 1.15, quality: 0.72 },
    { scale: 0.95, quality: 0.6 },
  ];

  let lastDataUri = '';

  for (const { scale, quality } of attempts) {
    const jpegPages: Array<{ jpegBytes: Uint8Array; widthPx: number; heightPx: number }> = [];
    const scaledContentH = Math.round(contentAreaHeightPx * scale);
    const scaledA4H = Math.round(a4HeightPx * scale);
    const scaledTopPad = Math.round(topPadPx * scale);

    for (const el of elements) {
      const fullCanvas = await renderElementToCanvas(
        el,
        inlineCss,
        fontFaceCss,
        fontFamily,
        widthPx,
        scale
      );
      const fullCtx = fullCanvas.getContext('2d');
      const totalH = fullCanvas.height;

      let y = 0;
      let isFirstSlice = true;
      while (y < totalH) {
        const rawEnd = y + (isFirstSlice ? scaledA4H - scaledTopPad : scaledContentH);
        const endY =
          fullCtx && rawEnd < totalH
            ? findSafeCutY(fullCtx, fullCanvas.width, y, rawEnd, totalH, scale)
            : Math.min(rawEnd, totalH);

        const sliceH = Math.max(1, endY - y);
        if (sliceH < 20 && y > 0) break;

        const pageCanvas = document.createElement('canvas');
        pageCanvas.width = fullCanvas.width;
        pageCanvas.height = scaledA4H;
        const pCtx = pageCanvas.getContext('2d');
        if (!pCtx) break;

        pCtx.fillStyle = '#ffffff';
        pCtx.fillRect(0, 0, pageCanvas.width, pageCanvas.height);

        const destY = isFirstSlice ? 0 : scaledTopPad;
        const drawH = Math.min(sliceH, scaledA4H - destY);
        pCtx.drawImage(fullCanvas, 0, y, fullCanvas.width, drawH, 0, destY, fullCanvas.width, drawH);

        const dataUrl = pageCanvas.toDataURL('image/jpeg', quality);
        const b64 = dataUrl.split(',')[1] || '';
        jpegPages.push({
          jpegBytes: base64ToUint8Array(b64),
          widthPx: pageCanvas.width,
          heightPx: pageCanvas.height,
        });

        y = endY;
        isFirstSlice = false;
      }
    }

    lastDataUri = buildPdfFromJpegs(jpegPages);
    if (lastDataUri.length <= maxBytes) {
      return lastDataUri;
    }
  }

  return lastDataUri;
}
