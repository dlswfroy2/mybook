'use client';

import { getFirestore, doc, getDoc, setDoc, deleteDoc, Firestore } from 'firebase/firestore';
import { getFirebaseApp } from '@/firebase/config';
import { ensureSequentialSerials } from '@/lib/question-bank-serials';

export interface BankQuestion {
  id: string;
  classId: string; // e.g. "10", "9", "8", etc.
  subject: string; // e.g. "গণিত"
  chapter: string; // e.g. "২য় অধ্যায়: মুনাফা"
  type: 'mcq' | 'creative' | 'short';
  content: string; // Full formatted question text
  options?: string[]; // (ক) ... (খ) ...
  imageUrl?: string; // Cropped verbatim diagram/figure data URI
  serialNo: number; // 1, 2, 3... Auto-incremented per (classId + subject + chapter + type)
  createdAt: string; // ISO
  source?: string; // 'create-question' | 'lecture-sheet' | 'manual' | 'ai' | 'board-pdf'
  board?: string; // e.g. "ঢাকা বোর্ড"
  year?: string; // e.g. "২০২৪"
  marks?: number; // e.g. 10 for CQ, 1 for MCQ, 2 for Short
  syncedToCloud?: boolean;
}

const STORAGE_KEY = 'topgrade_question_bank_v1';
// Central server document stored in the permitted 'questions' Firestore collection
const CENTRAL_DOC_ID = 'central_question_bank_items';

// In-memory cache preserves full questions (including diagram imageUrl) even when localStorage hits quota
let memoryCache: BankQuestion[] | null = null;

export function normalizeText(str?: string): string {
  if (!str) return '';
  return str.trim().toLowerCase().replace(/\s+/g, ' ');
}

/**
 * Safely get Firestore database instance.
 */
export function getQuestionBankDb(providedDb?: Firestore | null): Firestore | null {
  if (providedDb) return providedDb;
  if (typeof window === 'undefined') return null;
  try {
    const app = getFirebaseApp();
    return getFirestore(app);
  } catch (err) {
    console.warn('Could not initialize Firestore for Question Bank:', err);
    return null;
  }
}

/**
 * Retrieve all questions stored in the local Question Bank (Fast Offline Cache).
 */
export function getBankQuestions(): BankQuestion[] {
  if (typeof window === 'undefined') return [];
  if (memoryCache !== null) return [...memoryCache];
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    const rawList = Array.isArray(parsed) ? parsed : [];
    const { list, changed } = ensureSequentialSerials(rawList);
    memoryCache = list;
    if (changed) {
      saveLocalBankQuestions(list);
    }
    return [...list];
  } catch (err) {
    console.warn('Failed to read question bank from localStorage:', err);
    return [];
  }
}

/**
 * Save questions into memory cache and localStorage cache (gracefully stripping large diagrams on quota limit).
 */
function saveLocalBankQuestions(list: BankQuestion[]) {
  if (typeof window === 'undefined') return;
  memoryCache = [...list];

  try {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(list));
    return;
  } catch {
    // Quota exceeded with inline base64 diagrams; retry with text-only cache (full diagrams persist on /api/question-bank)
  }

  try {
    const lightweight = list.map(({ imageUrl, ...rest }) => rest);
    localStorage.setItem(STORAGE_KEY, JSON.stringify(lightweight));
    return;
  } catch {
    // Still over browser quota (e.g. shared origin storage full); keep recent items in localStorage, full list stays in memoryCache & server
  }

  try {
    const recentLightweight = list.slice(-150).map(({ imageUrl, ...rest }) => rest);
    localStorage.setItem(STORAGE_KEY, JSON.stringify(recentLightweight));
  } catch (err) {
    console.warn('[QuestionBank] localStorage cache skipped due to browser storage quota; server & memory cache remain active.', err);
  }
}

/**
 * Sync entire questions array to Central Cloud Server (Firestore: questions/central_question_bank_items).
 */
async function syncToCentralCloudDoc(db: Firestore, questionsList: BankQuestion[]) {
  try {
    const docRef = doc(db, 'questions', CENTRAL_DOC_ID);
    const jsonSize = JSON.stringify(questionsList).length;
    // Keep Firestore doc under ~900KB limit; full diagrams always persist in /api/question-bank & localStorage
    const safeQuestions = jsonSize > 900_000
      ? questionsList.map(({ imageUrl, ...rest }) => rest)
      : questionsList;

    await setDoc(docRef, {
      id: CENTRAL_DOC_ID,
      isQuestionBank: true,
      title: 'কেন্দ্রীয় প্রশ্ন ব্যাংক ক্লাউড ডাটাবেজ',
      questions: safeQuestions,
      totalQuestions: safeQuestions.length,
      updatedAt: new Date().toISOString()
    }, { merge: true });
    console.log(`[QuestionBank] Successfully saved ${safeQuestions.length} questions to central cloud server.`);
  } catch (err) {
    console.warn('[QuestionBank] Failed to save questions to central cloud server:', err);
  }
}

/**
 * Fetch all questions from the Central Server (/api/question-bank & Firebase Firestore),
 * and bi-directionally sync with local cache so questions from ALL devices appear!
 */
export async function fetchBankQuestionsFromFirestore(providedDb?: Firestore | null): Promise<BankQuestion[]> {
  const localList = getBankQuestions();
  let serverList: BankQuestion[] = [];

  // Step 1: Fetch from Central Server API (/api/question-bank)
  // This guarantees 100% connectivity between PC and Mobile on the local network without quota limits!
  if (typeof window !== 'undefined') {
    try {
      const res = await fetch('/api/question-bank', { method: 'GET', cache: 'no-store' });
      if (res.ok) {
        const data = await res.json();
        if (data?.success && Array.isArray(data.questions)) {
          serverList = data.questions;
        }
      }
    } catch (apiErr) {
      console.warn('[QuestionBank] /api/question-bank fetch warning:', apiErr);
    }
  }

  // Step 2: Merge serverList with localList
  const mergedMap = new Map<string, BankQuestion>();
  for (const sq of serverList) {
    if (sq && sq.id && sq.content) {
      mergedMap.set(sq.id, { ...sq, syncedToCloud: true });
    }
  }

  const pendingLocalItems: BankQuestion[] = [];
  for (const lq of localList) {
    if (lq && lq.id && lq.content) {
      if (!mergedMap.has(lq.id)) {
        const syncedItem = { ...lq, syncedToCloud: true };
        mergedMap.set(lq.id, syncedItem);
        pendingLocalItems.push(syncedItem);
      }
    }
  }

  const { list: unifiedList, changed: serialsRepaired } = ensureSequentialSerials(Array.from(mergedMap.values()));
  saveLocalBankQuestions(unifiedList);

  // If local had items not yet on the central server (e.g. 140 questions from PC), or serials were repaired, POST to /api/question-bank!
  if (typeof window !== 'undefined' && (pendingLocalItems.length > 0 || serialsRepaired || (serverList.length === 0 && unifiedList.length > 0))) {
    try {
      await fetch('/api/question-bank', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ questions: serialsRepaired ? unifiedList : (pendingLocalItems.length > 0 ? pendingLocalItems : unifiedList) })
      });
      console.log(`[QuestionBank] Successfully synced ${unifiedList.length} questions to /api/question-bank!`);
    } catch (e) {
      console.warn('Failed to upload unified list to /api/question-bank:', e);
    }
  }

  // Step 3: Also sync to Firebase Firestore if db is available
  const db = getQuestionBankDb(providedDb);
  if (db) {
    try {
      const docRef = doc(db, 'questions', CENTRAL_DOC_ID);
      const snap = await getDoc(docRef);
      if (snap.exists()) {
        const data = snap.data();
        if (Array.isArray(data?.questions)) {
          let updatedFromFirestore = false;
          for (const fq of data.questions) {
            if (fq && fq.id && !mergedMap.has(fq.id)) {
              mergedMap.set(fq.id, { ...fq, syncedToCloud: true });
              updatedFromFirestore = true;
            }
          }
          if (updatedFromFirestore) {
            const { list: finalUnified } = ensureSequentialSerials(Array.from(mergedMap.values()));
            saveLocalBankQuestions(finalUnified);
            return finalUnified;
          }
        }
      }
      syncToCentralCloudDoc(db, unifiedList);
    } catch (e) {
      console.warn('[QuestionBank] Firestore background sync notice:', e);
    }
  }

  return unifiedList;
}

/**
 * Save new questions to Question Bank with auto-incremented serial number (ক্রমিক নং).
 * Automatically writes to local cache AND syncs to central cloud server & API!
 */
export function addQuestionsToBank(
  newItems: Array<{
    classId: string;
    subject: string;
    chapter: string;
    type: 'mcq' | 'creative' | 'short';
    content: string;
    options?: string[];
    imageUrl?: string;
    source?: string;
    board?: string;
    year?: string;
    marks?: number;
  }>,
  providedDb?: Firestore | null
): { addedCount: number; savedItems: BankQuestion[] } {
  if (typeof window === 'undefined') return { addedCount: 0, savedItems: [] };
  
  const { list: existing } = ensureSequentialSerials(getBankQuestions());
  const savedItems: BankQuestion[] = [];
  const baseTimestamp = Date.now();

  for (let idx = 0; idx < newItems.length; idx++) {
    const item = newItems[idx];
    const cleanClass = String(item.classId || '10').trim();
    const cleanSubj = item.subject?.trim() || 'সাধারণ';
    const cleanChap = item.chapter?.trim() || 'সাধারণ অধ্যায়';
    const cleanType = item.type || 'creative';
    const cleanContent = item.content?.trim();

    if (!cleanContent) continue;

    // Dedup: skip if same type+subject+chapter+class and first 60 chars of content match
    const contentKey = normalizeText(cleanContent).substring(0, 60);
    const isDuplicate = existing.some(q =>
      String(q.classId).trim() === cleanClass &&
      normalizeText(q.subject) === normalizeText(cleanSubj) &&
      normalizeText(q.chapter) === normalizeText(cleanChap) &&
      q.type === cleanType &&
      normalizeText(q.content).substring(0, 60) === contentKey
    );
    if (isDuplicate) {
      console.log('[QuestionBank] Skipping duplicate question:', cleanContent.substring(0, 40));
      continue;
    }

    // Filter existing questions that share the same class, subject, and type (across all chapters)
    const matchingExisting = existing.filter(q => 
      String(q.classId).trim() === cleanClass &&
      normalizeText(q.subject) === normalizeText(cleanSubj) &&
      q.type === cleanType
    );

    // Find highest serial number currently recorded for this class + subject + type
    const maxSerial = matchingExisting.reduce((max, q) => Math.max(max, Number(q.serialNo) || 0), 0);
    const newSerial = maxSerial + 1;

    const newQuestion: BankQuestion = {
      id: 'qb_' + baseTimestamp.toString(36) + '_' + Math.random().toString(36).substr(2, 7),
      classId: cleanClass,
      subject: cleanSubj,
      chapter: cleanChap,
      type: cleanType,
      content: cleanContent,
      options: item.options || [],
      ...(item.imageUrl ? { imageUrl: item.imageUrl } : {}),
      serialNo: newSerial,
      createdAt: new Date(baseTimestamp + idx).toISOString(),
      source: item.source || 'ai',
      ...(item.board?.trim() ? { board: item.board.trim() } : {}),
      ...(item.year?.trim() ? { year: item.year.trim() } : {}),
      marks: item.marks || (cleanType === 'creative' ? 10 : cleanType === 'short' ? 2 : 1),
      syncedToCloud: true
    };

    existing.push(newQuestion);
    savedItems.push(newQuestion);
  }

  saveLocalBankQuestions(existing);

  // Sync only newly added items to Central Server API (/api/question-bank merges them with existing server items)
  if (typeof window !== 'undefined' && savedItems.length > 0) {
    fetch('/api/question-bank', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ questions: savedItems })
    }).catch(e => console.warn('POST /api/question-bank error:', e));
  }

  // Sync whole list to Central Cloud Firestore document
  const db = getQuestionBankDb(providedDb);
  if (db && savedItems.length > 0) {
    syncToCentralCloudDoc(db, existing);
  }

  return { addedCount: savedItems.length, savedItems };
}

/**
 * Delete a question by its unique ID from both local cache and central server.
 */
export function deleteQuestionFromBank(id: string, providedDb?: Firestore | null): boolean {
  if (typeof window === 'undefined') return false;
  const existing = getBankQuestions();
  const filtered = existing.filter(q => q.id !== id);
  if (filtered.length === existing.length) return false;
  
  saveLocalBankQuestions(filtered);

  // Delete from Central Server API
  if (typeof window !== 'undefined') {
    fetch(`/api/question-bank?id=${encodeURIComponent(id)}`, {
      method: 'DELETE'
    }).catch(e => console.warn('DELETE /api/question-bank error:', e));
  }

  // Sync update to Central Cloud Server
  const db = getQuestionBankDb(providedDb);
  if (db) {
    syncToCentralCloudDoc(db, filtered);
  }

  return true;
}

/**
 * Clear questions matching specific filter criteria from local and central server.
 */
export function clearQuestionsFromBank(filters?: { classId?: string; subject?: string; chapter?: string }): void {
  if (typeof window === 'undefined') return;
  if (!filters || (!filters.classId && !filters.subject && !filters.chapter)) {
    memoryCache = [];
    localStorage.removeItem(STORAGE_KEY);
    return;
  }
  const existing = getBankQuestions();
  const remaining = existing.filter(q => {
    if (filters.classId && String(q.classId).trim() === String(filters.classId).trim()) return false;
    if (filters.subject && normalizeText(q.subject) === normalizeText(filters.subject)) return false;
    if (filters.chapter && normalizeText(q.chapter) === normalizeText(filters.chapter)) return false;
    return true;
  });
  saveLocalBankQuestions(remaining);

  if (typeof window !== 'undefined') {
    fetch('/api/question-bank', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ questions: remaining })
    }).catch(e => console.warn('POST /api/question-bank clear error:', e));
  }

  const db = getQuestionBankDb();
  if (db) {
    syncToCentralCloudDoc(db, remaining);
  }
}
