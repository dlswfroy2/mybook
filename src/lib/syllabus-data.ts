
'use client';
/**
 * @fileOverview Syllabus data services for defining subject chapters for exams.
 */

import {
  collection,
  doc,
  setDoc,
  getDoc,
  Firestore,
  serverTimestamp,
  Timestamp,
  getDocs,
  query,
  where,
  deleteDoc,
} from 'firebase/firestore';
import { errorEmitter } from '@/firebase/error-emitter';
import { FirestorePermissionError, type SecurityRuleContext } from '@/firebase/errors';

export interface SyllabusMarksItem {
  label: string;
  marks: number;
  details?: string;
}

export interface SyllabusTermSection {
  termName: string;
  examStartDate?: string;
  examEndDate?: string;
  chapters: string[];
  topics?: string;
  marksNote?: string;
}

export interface SyllabusMonthlyItem {
  month: string;
  chapters: string[];
  focus?: string;
}

export interface Syllabus {
  id?: string;
  academicYear: string;
  examName: string;
  className: string;
  subjectName: string;
  chapters: string[];
  chapterComments?: Record<string, string>;
  chapterTopics?: Record<string, string[]>;
  marksDistribution?: SyllabusMarksItem[];
  totalMarks?: number;
  questionStructureNote?: string;
  monthlyPlan?: SyllabusMonthlyItem[];
  termBreakdown?: SyllabusTermSection[];
  aiSummary?: string;
  createdAt?: Date;
  updatedAt: Date;
}

export type NewSyllabus = Omit<Syllabus, 'id' | 'updatedAt' | 'createdAt'>;

export const getSyllabusId = (academicYear: string, examName: string, className: string, subjectName: string) => {
    const sanitizedExam = examName.replace(/[^\p{L}\p{N}]+/gu, '-');
    const sanitizedSubject = subjectName.replace(/[^\p{L}\p{N}]+/gu, '-');
    return `${academicYear}_${sanitizedExam}_${className}_${sanitizedSubject}`;
};

/**
 * Saves or updates a syllabus configuration.
 */
export const saveSyllabus = async (db: Firestore, data: NewSyllabus) => {
    const docId = getSyllabusId(data.academicYear, data.examName, data.className, data.subjectName);
    const docRef = doc(db, COLLECTION_NAME, docId);
    
    const dataToSave = {
        ...data,
        createdAt: serverTimestamp(), // Only effective if creating new
        updatedAt: serverTimestamp(),
    };

    await setDoc(docRef, dataToSave, { merge: true })
        .catch(async (serverError) => {
            const permissionError = new FirestorePermissionError({
                path: COLLECTION_NAME,
                operation: 'write',
                requestResourceData: dataToSave,
            } satisfies SecurityRuleContext);
            errorEmitter.emit('permission-error', permissionError);
            throw permissionError;
        });
};

const COLLECTION_NAME = 'syllabi';

/**
 * Fetches a specific syllabus for an exam, class, and subject.
 */
export const getSyllabus = async (db: Firestore, academicYear: string, examName: string, className: string, subjectName: string): Promise<Syllabus | null> => {
    const docId = getSyllabusId(academicYear, examName, className, subjectName);
    const docRef = doc(db, COLLECTION_NAME, docId);

    try {
        const docSnap = await getDoc(docRef);
        if (docSnap.exists()) {
            const data = docSnap.data();
            return {
                id: docSnap.id,
                ...data,
                createdAt: data.createdAt instanceof Timestamp ? data.createdAt.toDate() : (data.createdAt ? new Date(data.createdAt) : undefined),
                updatedAt: data.updatedAt instanceof Timestamp ? data.updatedAt.toDate() : (data.updatedAt ? new Date(data.updatedAt) : new Date()),
            } as Syllabus;
        }
        return null;
    } catch (e: any) {
        if (e.code === 'permission-denied') {
            errorEmitter.emit('permission-error', new FirestorePermissionError({
                path: COLLECTION_NAME,
                operation: 'get',
            } satisfies SecurityRuleContext));
        }
        console.error("Error fetching syllabus:", e);
        return null;
    }
};

/**
 * Lists all saved syllabi for a given academicYear and className (optionally filtered by examName).
 */
export const listSyllabiForClass = async (
  db: Firestore,
  academicYear: string,
  className: string,
  examName?: string
): Promise<Syllabus[]> => {
  if (!db || !academicYear || !className) return [];
  try {
    const constraints = [
      where('academicYear', '==', academicYear),
      where('className', '==', className),
    ];
    if (examName) constraints.push(where('examName', '==', examName));
    const snap = await getDocs(query(collection(db, COLLECTION_NAME), ...constraints));
    return snap.docs.filter((d) => !String(d.data()?.type || '').startsWith('central_gazette')).map((d) => {
      const data = d.data() as any;
      return {
        id: d.id,
        ...data,
        createdAt: data.createdAt instanceof Timestamp ? data.createdAt.toDate() : (data.createdAt ? new Date(data.createdAt) : undefined),
        updatedAt: data.updatedAt instanceof Timestamp ? data.updatedAt.toDate() : (data.updatedAt ? new Date(data.updatedAt) : new Date()),
      } as Syllabus;
    });
  } catch (e) {
    console.error('Error listing syllabi:', e);
    return [];
  }
};

export interface SyllabusGazette {
  id: string;
  type: 'central_gazette';
  academicYear: string; // 'all' or '2026', '2027', etc.
  classId: string; // 'all' or '6'..'10'
  classIds?: string[]; // optional multi-class list e.g. ['6','7','8']
  title: string;
  fileName: string;
  pdfUrl: string;
  active: boolean;
  uploadedBy?: string;
  createdAt?: Date;
}

const GAZETTE_CHUNK_SIZE = 700_000;

export const saveCentralGazette = async (
  db: Firestore,
  data: Omit<SyllabusGazette, 'id' | 'type' | 'createdAt'>
): Promise<string> => {
  const id = `gazette__${Date.now()}_${Math.random().toString(36).slice(2, 7)}`;
  const docRef = doc(db, COLLECTION_NAME, id);
  const rawUrl = String(data.pdfUrl || '');
  if (rawUrl.startsWith('data:') && rawUrl.length > GAZETTE_CHUNK_SIZE) {
    const chunks: string[] = [];
    for (let i = 0; i < rawUrl.length; i += GAZETTE_CHUNK_SIZE) {
      chunks.push(rawUrl.slice(i, i + GAZETTE_CHUNK_SIZE));
    }
    await setDoc(docRef, {
      ...data,
      pdfUrl: '__CHUNKED__',
      chunkCount: chunks.length,
      type: 'central_gazette',
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });
    await Promise.all(
      chunks.map((chunk, idx) =>
        setDoc(doc(db, COLLECTION_NAME, `${id}__chunk_${idx}`), {
          type: 'central_gazette_chunk',
          parentId: id,
          index: idx,
          data: chunk,
        })
      )
    );
    return id;
  }

  await setDoc(docRef, {
    ...data,
    type: 'central_gazette',
    createdAt: serverTimestamp(),
    updatedAt: serverTimestamp(),
  });
  return id;
};

export const listCentralGazettes = async (
  db: Firestore,
  academicYear?: string,
  classId?: string
): Promise<SyllabusGazette[]> => {
  if (!db) return [];
  try {
    const snap = await getDocs(
      query(collection(db, COLLECTION_NAME), where('type', '==', 'central_gazette'))
    );
    const filteredDocs = snap.docs.filter((d) => {
      const data = d.data() as any;
      const gYear = String(data.academicYear || 'all');
      const gClass = String(data.classId || 'all');
      const gClassIds = Array.isArray(data.classIds) ? data.classIds.map(String) : [];
      const yearOk = !academicYear || gYear === 'all' || gYear === academicYear;
      const classOk = !classId || gClass === 'all' || gClass === classId || gClassIds.includes(classId);
      return yearOk && classOk;
    });

    const list: SyllabusGazette[] = await Promise.all(
      filteredDocs.map(async (d) => {
        const data = d.data() as any;
        let pdfUrl = String(data.pdfUrl || '');
        if (pdfUrl === '__CHUNKED__') {
          try {
            const chunksSnap = await getDocs(
              query(collection(db, COLLECTION_NAME), where('parentId', '==', d.id))
            );
            const parts = chunksSnap.docs
              .map((cd) => cd.data() as { index: number; data: string })
              .sort((a, b) => (a.index || 0) - (b.index || 0));
            pdfUrl = parts.map((p) => p.data || '').join('');
          } catch (chunkErr) {
            console.warn('Could not reassemble gazette chunks:', d.id, chunkErr);
            pdfUrl = '';
          }
        }
        return {
          id: d.id,
          type: 'central_gazette' as const,
          academicYear: String(data.academicYear || 'all'),
          classId: String(data.classId || 'all'),
          classIds: Array.isArray(data.classIds) ? data.classIds.map(String) : undefined,
          title: String(data.title || data.fileName || 'প্রজ্ঞাপন'),
          fileName: String(data.fileName || ''),
          pdfUrl,
          active: data.active !== false,
          uploadedBy: data.uploadedBy || '',
          createdAt: data.createdAt instanceof Timestamp ? data.createdAt.toDate() : new Date(),
        };
      })
    );

    return list.sort((a, b) => (b.createdAt?.getTime() || 0) - (a.createdAt?.getTime() || 0));
  } catch (e) {
    console.error('Error listing central gazettes:', e);
    return [];
  }
};

export const toggleCentralGazette = async (
  db: Firestore,
  id: string,
  active: boolean
): Promise<void> => {
  if (!db || !id) return;
  await setDoc(doc(db, COLLECTION_NAME, id), { active, updatedAt: serverTimestamp() }, { merge: true });
};

export const deleteCentralGazette = async (db: Firestore, id: string): Promise<void> => {
  if (!db || !id) return;
  try {
    const chunksSnap = await getDocs(
      query(collection(db, COLLECTION_NAME), where('parentId', '==', id))
    );
    await Promise.all(chunksSnap.docs.map((cd) => deleteDoc(cd.ref)));
  } catch {
    // ignore chunk cleanup errors
  }
  await deleteDoc(doc(db, COLLECTION_NAME, id));
};
export const deleteSyllabus = async (db: Firestore, id: string): Promise<void> => {
  if (!db || !id) return;
  await deleteDoc(doc(db, COLLECTION_NAME, id));
};
