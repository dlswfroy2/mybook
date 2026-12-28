import { collection, getDocs, query, where, type Firestore } from 'firebase/firestore';
import { subjectNameNormalization } from '@/lib/subjects';

export interface BookReferenceResult {
  referenceTitles: string[];
  referencePdfUrls: string[];
}

const REF_CACHE_TTL_MS = 10 * 60 * 1000;
const MAX_REF_CACHE_ENTRIES = 60;
const refResultCache = new Map<string, { value: BookReferenceResult; expiresAt: number }>();

/**
 * Fetches matching NCTB board books, guide books, and uploaded PDF/image sheets
 * from Firestore ('books' and 'pdf-sheets') for the given class, subject, and chapter.
 * Automatically covers both existing and any future uploaded PDFs/links.
 */
export async function fetchClassSubjectReferences(
  db: Firestore | null | undefined,
  classId: string,
  subject: string,
  chapter?: string
): Promise<BookReferenceResult> {
  if (!db || !classId || !subject) {
    return { referenceTitles: [], referencePdfUrls: [] };
  }

  const cacheKey = `${String(classId).trim()}::${subject.trim().toLowerCase()}::${(chapter || '').trim().toLowerCase()}`;
  const cached = refResultCache.get(cacheKey);
  if (cached && Date.now() < cached.expiresAt) {
    return cached.value;
  }

  let timer: ReturnType<typeof setTimeout> | undefined;
  try {
    const normalizedName = (subjectNameNormalization[subject] || subject).trim();
    const alternateNames = Object.entries(subjectNameNormalization)
      .filter(([key, val]) => val === normalizedName || key === normalizedName)
      .map(([key]) => key);
    const namesToQuery = Array.from(new Set([subject.trim(), normalizedName, ...alternateNames])).filter(Boolean).slice(0, 10);

    // Query by subject only and filter classId client-side: avoids Firestore's single-`in`-per-query restriction
    // for classes 9/10 and eliminates the need for composite (classId, subject) indexes.
    const booksQ = query(collection(db, 'books'), where('subject', 'in', namesToQuery));
    const sheetsQ = query(collection(db, 'pdf-sheets'), where('subject', 'in', namesToQuery));

    const [booksSnap, sheetsSnap] = await Promise.race([
      Promise.all([getDocs(booksQ), getDocs(sheetsQ)]),
      new Promise<[null, null]>((resolve) => {
        timer = setTimeout(() => resolve([null, null]), 1500);
      }),
    ]);

    const items: Array<{ title: string; url: string; score: number }> = [];
    const chapterLower = (chapter || '').trim().toLowerCase();
    const classStr = String(classId).trim();
    const allowedClasses = classStr === '9' || classStr === '10' ? new Set(['9', '10']) : new Set([classStr]);

    const pushDoc = (d: any, baseScore: number) => {
      const docClass = String(d?.classId ?? '').trim();
      if (docClass && !allowedClasses.has(docClass)) return;
      const url = String(d?.pdfUrl || '').trim();
      const title = String(d?.chapterName || d?.fileName || '').trim();
      if (!url && !title) return;
      let score = baseScore;
      if (chapterLower && title.toLowerCase().includes(chapterLower)) score += 10;
      if (d?.isGuide === false) score += 3;
      items.push({ title: title || subject, url, score });
    };

    if (booksSnap) {
      booksSnap.forEach((docSnap) => pushDoc(docSnap.data(), 5));
    }
    if (sheetsSnap) {
      sheetsSnap.forEach((docSnap) => pushDoc(docSnap.data(), 2));
    }

    items.sort((a, b) => b.score - a.score);

    const referenceTitles = Array.from(new Set(items.map((x) => x.title).filter(Boolean))).slice(0, 6);
    const referencePdfUrls = Array.from(new Set(items.map((x) => x.url).filter(Boolean))).slice(0, 3);
    const result: BookReferenceResult = { referenceTitles, referencePdfUrls };

    // Only cache when Firestore actually responded (avoid caching transient timeouts)
    if (booksSnap || sheetsSnap) {
      if (refResultCache.size >= MAX_REF_CACHE_ENTRIES) {
        const oldestKey = refResultCache.keys().next().value;
        if (oldestKey) refResultCache.delete(oldestKey);
      }
      refResultCache.set(cacheKey, { value: result, expiresAt: Date.now() + REF_CACHE_TTL_MS });
    }

    return result;
  } catch {
    return { referenceTitles: [], referencePdfUrls: [] };
  } finally {
    if (timer) clearTimeout(timer);
  }
}
