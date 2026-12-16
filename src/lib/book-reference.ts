import { collection, getDocs, query, where, type Firestore } from 'firebase/firestore';
import { subjectNameNormalization } from '@/lib/subjects';

export interface BookReferenceResult {
  referenceTitles: string[];
  referencePdfUrls: string[];
}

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

  try {
    const normalizedName = (subjectNameNormalization[subject] || subject).trim();
    const alternateNames = Object.entries(subjectNameNormalization)
      .filter(([key, val]) => val === normalizedName || key === normalizedName)
      .map(([key]) => key);
    const namesToQuery = Array.from(new Set([subject.trim(), normalizedName, ...alternateNames])).filter(Boolean).slice(0, 10);

    const classFilter = (classId === '9' || classId === '10')
      ? where('classId', 'in', ['9', '10'])
      : where('classId', '==', String(classId));

    const booksQ = query(collection(db, 'books'), classFilter, where('subject', 'in', namesToQuery));
    const sheetsQ = query(collection(db, 'pdf-sheets'), classFilter, where('subject', 'in', namesToQuery));

    const [booksSnap, sheetsSnap] = await Promise.race([
      Promise.all([getDocs(booksQ), getDocs(sheetsQ)]),
      new Promise<[null, null]>((resolve) => setTimeout(() => resolve([null, null]), 2500)),
    ]);

    const items: Array<{ title: string; url: string; score: number }> = [];
    const chapterLower = (chapter || '').trim().toLowerCase();

    const pushDoc = (d: any, baseScore: number) => {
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

    return { referenceTitles, referencePdfUrls };
  } catch {
    return { referenceTitles: [], referencePdfUrls: [] };
  }
}
