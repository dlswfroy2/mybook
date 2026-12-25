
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
export const saveSyllabus = (db: Firestore, data: NewSyllabus) => {
    const docId = getSyllabusId(data.academicYear, data.examName, data.className, data.subjectName);
    const docRef = doc(db, COLLECTION_NAME, docId);
    
    const dataToSave = {
        ...data,
        createdAt: serverTimestamp(), // Only effective if creating new
        updatedAt: serverTimestamp(),
    };

    // Non-blocking setDoc for offline stability
    setDoc(docRef, dataToSave, { merge: true })
        .catch(async (serverError) => {
            const permissionError = new FirestorePermissionError({
                path: COLLECTION_NAME,
                operation: 'write',
                requestResourceData: dataToSave,
            } satisfies SecurityRuleContext);
            errorEmitter.emit('permission-error', permissionError);
        });
        
    return Promise.resolve();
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
    return snap.docs.map((d) => {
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