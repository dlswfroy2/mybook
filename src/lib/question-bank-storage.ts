'use client';

import {
  getFirestore,
  collection,
  query,
  where,
  doc,
  getDoc,
  getDocs,
  setDoc,
  onSnapshot,
  writeBatch,
  Firestore,
} from 'firebase/firestore';
import { getAuth } from 'firebase/auth';
import { getFirebaseApp } from '@/firebase/config';
import { ensureSequentialSerials, normalizeCurriculumClassId } from '@/lib/question-bank-serials';

export interface BankQuestion {
  id: string;
  classId: string; // e.g. "10", "9", "8", etc.
  subject: string; // e.g. "গণিত"
  chapter: string; // e.g. "২য় অধ্যায়: মুনাফা"
  type: 'mcq' | 'creative' | 'short';
  content: string; // Full formatted question text
  options?: string[]; // (ক) ... (খ) ...
  imageUrl?: string; // Cropped verbatim diagram/figure data URI
  serialNo: number; // 1, 2, 3... Auto-incremented per (classId + subject + type)
  createdAt: string; // ISO
  updatedAt?: string; // ISO
  source?: string; // 'create-question' | 'lecture-sheet' | 'manual' | 'ai' | 'board-pdf'
  board?: string; // e.g. "ঢাকা বোর্ড"
  year?: string; // e.g. "২০২৪"
  marks?: number; // e.g. 10 for CQ, 1 for MCQ, 2 for Short
  difficulty?: 'easy' | 'medium' | 'hard';
  syncedToCloud?: boolean;
  deleted?: boolean;
}

const STORAGE_KEY = 'topgrade_question_bank_v1';
const TOMBSTONE_KEY = 'topgrade_question_bank_deleted_v1';
const QB_IDB_NAME = 'topgrade_qb_cache_v1';
const QB_IDB_STORE = 'bank_cache';
const QB_IDB_KEY = 'all_questions';
// Live Firestore rules ALREADY permit `questions/{id}` for authenticated users (`isAuthed()`).
// Each bank question is stored as its own doc with `isQuestionBank: true` (no `userId`),
// so it bypasses the 1 MiB single-doc ceiling AND never pollutes `my-questions` user docs.
const CLOUD_COLLECTION = 'questions';
const LEGACY_CENTRAL_DOC_ID = 'central_question_bank_items';

// In-memory cache preserves full questions (including diagram imageUrl) even when localStorage hits quota
let memoryCache: BankQuestion[] | null = null;
let lastKnownDeletedIds: Set<string> = new Set();
let localStorageQuotaExceeded = false;

function openBankCacheIdb(): Promise<IDBDatabase | null> {
  if (typeof window === 'undefined' || !window.indexedDB) return Promise.resolve(null);
  return new Promise((resolve) => {
    try {
      const req = window.indexedDB.open(QB_IDB_NAME, 1);
      req.onupgradeneeded = () => {
        const db = req.result;
        if (!db.objectStoreNames.contains(QB_IDB_STORE)) {
          db.createObjectStore(QB_IDB_STORE);
        }
      };
      req.onsuccess = () => resolve(req.result);
      req.onerror = () => resolve(null);
      req.onblocked = () => resolve(null);
    } catch {
      resolve(null);
    }
  });
}

async function writeBankToIndexedDbAsync(list: BankQuestion[]): Promise<void> {
  const idb = await openBankCacheIdb();
  if (!idb) return;
  try {
    await new Promise<void>((resolve) => {
      const tx = idb.transaction(QB_IDB_STORE, 'readwrite');
      const store = tx.objectStore(QB_IDB_STORE);
      store.put(list, QB_IDB_KEY);
      tx.oncomplete = () => resolve();
      tx.onerror = () => resolve();
      tx.onabort = () => resolve();
    });
  } catch {}
}

/**
 * Loads full 10,000+ question bank cache from dedicated IndexedDB in <50ms on page mount.
 */
export async function loadBankFromIndexedDbCacheAsync(): Promise<BankQuestion[]> {
  if (typeof window === 'undefined') return [];
  if (memoryCache && memoryCache.length > 0) {
    return [...memoryCache];
  }
  const idb = await openBankCacheIdb();
  if (!idb) return getBankQuestions();
  try {
    const raw = await new Promise<any>((resolve) => {
      const tx = idb.transaction(QB_IDB_STORE, 'readonly');
      const store = tx.objectStore(QB_IDB_STORE);
      const req = store.get(QB_IDB_KEY);
      req.onsuccess = () => resolve(req.result);
      req.onerror = () => resolve(null);
    });
    if (!Array.isArray(raw) || raw.length === 0) return getBankQuestions();

    const deletedIds = getLocalDeletedIds();
    const filtered = raw.filter((q: any) => q && q.id && q.content && !q.deleted && !deletedIds.has(q.id));
    if (memoryCache && memoryCache.length > filtered.length) {
      return [...memoryCache];
    }
    const { list } = ensureSequentialSerials(filtered);
    memoryCache = list;
    return [...list];
  } catch {
    return getBankQuestions();
  }
}

/**
 * Fetches /api/question-bank directly (even when signed in) to seed memory + IndexedDB
 * on fresh browsers so all 11,000+ questions appear immediately without manual Sync.
 */
export async function loadLocalApiBankSeedAsync(): Promise<BankQuestion[]> {
  if (typeof window === 'undefined') return getBankQuestions();
  const localSeed = getBankQuestions();
  const deletedIds = getLocalDeletedIds();
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), 5000);
  try {
    const res = await fetch('/api/question-bank', {
      method: 'GET',
      cache: 'no-store',
      signal: controller.signal,
    });
    if (!res.ok) return localSeed;
    const data = await res.json();
    if (!data?.success || !Array.isArray(data.questions) || data.questions.length === 0) {
      return localSeed;
    }

    const mergedMap = new Map<string, BankQuestion>();
    for (const q of data.questions) {
      if (q && q.id && q.content && !q.deleted && !deletedIds.has(q.id)) {
        mergedMap.set(q.id, q);
      }
    }
    for (const q of localSeed) {
      if (q && q.id && q.content && !q.deleted && !deletedIds.has(q.id)) {
        mergedMap.set(q.id, q);
      }
    }
    const { list } = ensureSequentialSerials(Array.from(mergedMap.values()));
    saveLocalBankQuestions(list);
    return [...list];
  } catch {
    return localSeed;
  } finally {
    clearTimeout(timer);
  }
}

export function normalizeText(str?: string): string {
  if (!str) return '';
  return str.trim().toLowerCase().replace(/\s+/g, ' ');
}

/**
 * Normalize question ID into a dedicated Firestore document ID in `questions`.
 */
function toCloudDocId(questionId: string): string {
  return questionId.startsWith('qb_') ? questionId : `qb_${questionId}`;
}

let inFlightSyncPromise: Promise<BankSyncResult> | null = null;

function withTimeout<T>(promise: Promise<T>, ms: number, timeoutMessage: string): Promise<T> {
  return new Promise((resolve, reject) => {
    const timer = setTimeout(() => reject(new Error(timeoutMessage)), ms);
    promise.then(
      (val) => {
        clearTimeout(timer);
        resolve(val);
      },
      (err) => {
        clearTimeout(timer);
        reject(err);
      }
    );
  });
}

function sanitizeForFirestore<T extends Record<string, any>>(obj: T): Record<string, any> {
  const out: Record<string, any> = {};
  for (const [k, v] of Object.entries(obj)) {
    if (v === undefined) continue;
    if (Array.isArray(v)) {
      out[k] = v.filter((item) => item !== undefined);
    } else {
      out[k] = v;
    }
  }
  return out;
}

function toCloudDocPayload(q: BankQuestion): Record<string, any> {
  const base = sanitizeForFirestore({
    ...q,
    isQuestionBank: true,
    syncedToCloud: true,
    deleted: false,
    updatedAt: q.updatedAt || q.createdAt || new Date().toISOString(),
  });
  // Keep each single question doc safely below Firestore's 1 MiB ceiling (counting UTF-8 bytes)
  const utf8Size = typeof Blob !== 'undefined' ? new Blob([JSON.stringify(base)]).size : JSON.stringify(base).length * 2;
  if (utf8Size > 900_000 && base.imageUrl) {
    delete base.imageUrl;
  }
  return base;
}

function getLocalDeletedIds(): Set<string> {
  if (typeof window === 'undefined') return new Set(lastKnownDeletedIds);
  try {
    const raw = localStorage.getItem(TOMBSTONE_KEY);
    if (raw) {
      const parsed = JSON.parse(raw);
      if (Array.isArray(parsed)) {
        lastKnownDeletedIds = new Set(parsed.map(String));
      }
    }
  } catch {}
  return new Set(lastKnownDeletedIds);
}

function saveLocalDeletedIds(ids: Set<string>) {
  lastKnownDeletedIds = new Set(ids);
  if (typeof window === 'undefined') return;
  try {
    const arr = Array.from(ids).slice(-2000);
    localStorage.setItem(TOMBSTONE_KEY, JSON.stringify(arr));
  } catch {}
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

function isFirebaseUserSignedIn(): boolean {
  if (typeof window === 'undefined') return false;
  try {
    return Boolean(getAuth(getFirebaseApp()).currentUser);
  } catch {
    return false;
  }
}

/**
 * Retrieve all active questions stored in local cache (instant load).
 */
export function getBankQuestions(): BankQuestion[] {
  if (typeof window === 'undefined') return [];
  if (memoryCache !== null) return [...memoryCache];
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    const deletedIds = getLocalDeletedIds();
    const rawList = Array.isArray(parsed)
      ? parsed.filter((q: any) => q && q.id && q.content && !q.deleted && !deletedIds.has(q.id))
      : [];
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
 * Save questions into memory cache, async IndexedDB full-store cache, and compact localStorage fallback.
 */
function saveLocalBankQuestions(list: BankQuestion[], silent = false) {
  if (typeof window === 'undefined') return;
  const activeOnly = list.filter(q => q && q.id && q.content && !q.deleted);
  memoryCache = [...activeOnly];

  // Always persist full list (all 500,000+ questions + diagrams) asynchronously to IndexedDB without blocking UI
  writeBankToIndexedDbAsync(activeOnly);
  if (!silent) {
    try {
      window.dispatchEvent(new CustomEvent('topgrade-qb-updated'));
    } catch {}
  }

  if (!localStorageQuotaExceeded && activeOnly.length <= 800) {
    try {
      localStorage.setItem(STORAGE_KEY, JSON.stringify(activeOnly));
      return;
    } catch {
      localStorageQuotaExceeded = true;
    }
  } else if (activeOnly.length > 800) {
    localStorageQuotaExceeded = true;
  }

  try {
    const recentLightweight = activeOnly.slice(-120).map(({ imageUrl, ...rest }) => rest);
    localStorage.setItem(STORAGE_KEY, JSON.stringify(recentLightweight));
  } catch {
    // Keep silent if localStorage quota is completely full; IndexedDB + Firestore remain active
  }
}

/**
 * Batch-write individual question documents to Firestore (`questions/{id}` with `isQuestionBank: true`).
 * Uses small byte-safe chunks (<= 20 docs AND <= 150 KB UTF-8 per batch) + per-batch timeout so slow mobile networks never hang.
 */
async function pushQuestionsToCloudCollection(
  db: Firestore,
  items: BankQuestion[],
  onProgress?: (uploadedSoFar: number, total: number) => void
): Promise<{ uploadedCount: number; failedError?: string }> {
  if (!db || items.length === 0) return { uploadedCount: 0 };

  // Group items into small byte-safe batches (max 20 docs & max 150 KB UTF-8 per batch)
  const batches: Array<{ docs: BankQuestion[]; payloads: Record<string, any>[] }> = [];
  let curDocs: BankQuestion[] = [];
  let curPayloads: Record<string, any>[] = [];
  let curBytes = 0;

  for (const q of items) {
    if (!q?.id || !q?.content) continue;
    const payload = toCloudDocPayload(q);
    const estBytes = typeof Blob !== 'undefined'
      ? new Blob([JSON.stringify(payload)]).size
      : JSON.stringify(payload).length * 2;

    if (curDocs.length > 0 && (curDocs.length >= 15 || curBytes + estBytes > 80_000)) {
      batches.push({ docs: curDocs, payloads: curPayloads });
      curDocs = [];
      curPayloads = [];
      curBytes = 0;
    }
    curDocs.push(q);
    curPayloads.push(payload);
    curBytes += estBytes;
  }
  if (curDocs.length > 0) {
    batches.push({ docs: curDocs, payloads: curPayloads });
  }

  let uploadedCount = 0;
  for (const chunk of batches) {
    const batch = writeBatch(db);
    chunk.docs.forEach((q, idx) => {
      const ref = doc(db, CLOUD_COLLECTION, toCloudDocId(q.id));
      batch.set(ref, chunk.payloads[idx], { merge: true });
    });

    try {
      await withTimeout(
        batch.commit(),
        25000,
        'সার্ভারে আপলোড করতে বেশি সময় লাগছে (নেটওয়ার্ক ধীর)।'
      );
      uploadedCount += chunk.docs.length;
      onProgress?.(uploadedCount, items.length);
    } catch (err: any) {
      return {
        uploadedCount,
        failedError: err?.message || 'আপলোড মাঝপথে আটকে গেছে; পুনরায় সিঙ্ক করলে বাকি অংশ আপলোড হবে।',
      };
    }
  }

  return { uploadedCount };
}

/**
 * Reconcile authoritative Firestore docs with local cache + deleted tombstones.
 */
function reconcileCloudSnapshot(
  docsData: Array<Record<string, any>>,
  localList: BankQuestion[],
  deletedIds: Set<string>
): { unifiedList: BankQuestion[]; localOnlyToUpload: BankQuestion[]; cloudCount: number } {
  const cloudMap = new Map<string, BankQuestion>();
  const nextDeletedIds = new Set<string>(deletedIds);

  for (const data of docsData) {
    if (!data || !data.id || data.id === LEGACY_CENTRAL_DOC_ID) continue;
    const itemId = String(data.id);
    if (data.deleted === true) {
      nextDeletedIds.add(itemId);
      cloudMap.delete(itemId);
    } else if (data.content && !nextDeletedIds.has(itemId)) {
      cloudMap.set(itemId, {
        ...(data as BankQuestion),
        id: itemId,
        deleted: false,
        syncedToCloud: true,
      });
    }
  }

  const parseIsoMs = (v?: string) => {
    if (!v) return 0;
    const t = Date.parse(v);
    return Number.isFinite(t) ? t : 0;
  };

  const cloudCount = cloudMap.size;
  const localOnlyToUpload: BankQuestion[] = [];
  for (const lq of localList) {
    if (!lq || !lq.id || !lq.content) continue;
    if (nextDeletedIds.has(lq.id) || lq.deleted) continue;
    const existingCloud = cloudMap.get(lq.id);
    if (!existingCloud) {
      // Only upload genuinely unsynced offline items (syncedToCloud === false) or when cloud is completely empty.
      // If cloudCount > 0 and lq.syncedToCloud !== false, it was deleted on another device — never resurrect it!
      if (cloudCount === 0 || lq.syncedToCloud === false) {
        const normalized = { ...lq, deleted: false, syncedToCloud: true };
        cloudMap.set(lq.id, normalized);
        localOnlyToUpload.push(normalized);
      }
    } else if (parseIsoMs(lq.updatedAt) > parseIsoMs(existingCloud.updatedAt)) {
      // Keep newer local edit (prevents jumping back to stale chapter/text during in-flight cloud sync)
      cloudMap.set(lq.id, { ...lq, deleted: false, syncedToCloud: true });
    }
  }

  const { list: unifiedList } = ensureSequentialSerials(Array.from(cloudMap.values()));
  saveLocalDeletedIds(nextDeletedIds);
  saveLocalBankQuestions(unifiedList, true);

  return { unifiedList, localOnlyToUpload, cloudCount };
}

export interface BankSyncResult {
  questions: BankQuestion[];
  cloudSynced: boolean;
  cloudCount: number;
  uploadedCount: number;
  error?: string;
}

/**
 * Detailed sync with status + bounded timeouts + single-flight lock so Mobile never hangs spinning forever.
 */
export async function syncBankWithServerDetailed(
  providedDb?: Firestore | null,
  onProgress?: (uploadedSoFar: number, totalToUpload: number) => void
): Promise<BankSyncResult> {
  if (inFlightSyncPromise) {
    return inFlightSyncPromise;
  }

  inFlightSyncPromise = (async (): Promise<BankSyncResult> => {
    const localList = getBankQuestions();
    const deletedIds = getLocalDeletedIds();
    const db = getQuestionBankDb(providedDb);

    // Best-effort local API read with strict 2.5s timeout so Vercel/mobile never blocks
    const apiItems: BankQuestion[] = [];
    if (typeof window !== 'undefined') {
      const controller = new AbortController();
      const abortTimer = setTimeout(() => controller.abort(), 2500);
      try {
        const res = await fetch('/api/question-bank', {
          method: 'GET',
          cache: 'no-store',
          signal: controller.signal,
        });
        if (res.ok) {
          const data = await res.json();
          if (data?.success && Array.isArray(data.questions)) {
            for (const sq of data.questions) {
              if (sq && sq.id && sq.content && !deletedIds.has(sq.id)) {
                apiItems.push(sq);
              }
            }
          }
        }
      } catch {
        // Ignore timeout/offline/serverless API errors
      } finally {
        clearTimeout(abortTimer);
      }
    }

    const mergedSeedMap = new Map<string, BankQuestion>();
    for (const q of [...apiItems, ...localList]) {
      if (q && q.id && q.content && !deletedIds.has(q.id)) {
        mergedSeedMap.set(q.id, q);
      }
    }
    const seedList = ensureSequentialSerials(Array.from(mergedSeedMap.values())).list;
    saveLocalBankQuestions(seedList);

    if (!db) {
      return {
        questions: seedList,
        cloudSynced: false,
        cloudCount: 0,
        uploadedCount: 0,
        error: 'ক্লাউড ডাটাবেজ পাওয়া যায়নি।',
      };
    }

    if (!isFirebaseUserSignedIn()) {
      return {
        questions: seedList,
        cloudSynced: false,
        cloudCount: 0,
        uploadedCount: 0,
        error: 'সার্ভার সিঙ্কের জন্য অনুগ্রহ করে আগে লগইন করুন।',
      };
    }

    try {
      // 1. Read all per-question docs in `questions` where `isQuestionBank == true` (bounded by 15s timeout)
      const qbQuery = query(collection(db, CLOUD_COLLECTION), where('isQuestionBank', '==', true));
      const snap = await withTimeout(
        getDocs(qbQuery),
        15000,
        'মেইন সার্ভার থেকে প্রশ্ন ডাউনলোড করতে বেশি সময় লাগছে।'
      );
      const cloudDocsData: Array<Record<string, any>> = [];
      snap.forEach((docSnap) => {
        if (docSnap.id === LEGACY_CENTRAL_DOC_ID) return;
        const d = docSnap.data();
        if (d) {
          cloudDocsData.push({ ...d, id: d.id || docSnap.id });
        }
      });

      // 2. Check legacy central doc quickly (max 4s timeout, non-blocking on slow networks)
      const legacyCandidates: BankQuestion[] = [...seedList];
      const seenIds = new Set(legacyCandidates.map(q => q.id));
      try {
        const legacyRef = doc(db, CLOUD_COLLECTION, LEGACY_CENTRAL_DOC_ID);
        const legacySnap = await withTimeout(getDoc(legacyRef), 4000, 'legacy timeout');
        if (legacySnap.exists()) {
          const legacyData = legacySnap.data();
          if (Array.isArray(legacyData?.questions)) {
            for (const fq of legacyData.questions) {
              if (fq && fq.id && fq.content && !seenIds.has(fq.id)) {
                seenIds.add(fq.id);
                legacyCandidates.push(fq);
              }
            }
          }
        }
      } catch {
        // Legacy doc optional
      }

      const { unifiedList, localOnlyToUpload } = reconcileCloudSnapshot(
        cloudDocsData,
        legacyCandidates,
        deletedIds
      );

      // 3. Upload local-only questions in small fast batches with progress
      let uploadedCount = 0;
      if (localOnlyToUpload.length > 0) {
        onProgress?.(0, localOnlyToUpload.length);
        const pushRes = await pushQuestionsToCloudCollection(db, localOnlyToUpload, onProgress);
        uploadedCount = pushRes.uploadedCount;
        if (pushRes.failedError) {
          return {
            questions: unifiedList,
            cloudSynced: false,
            cloudCount: cloudDocsData.length + uploadedCount,
            uploadedCount,
            error: `${toBengaliNumberLocal(uploadedCount)}টি আপলোড হয়েছে — ${pushRes.failedError}`,
          };
        }
      }

      // Best-effort mirror to local dev /api/question-bank
      if (typeof window !== 'undefined' && unifiedList.length > 0 && apiItems.length < unifiedList.length) {
        fetch('/api/question-bank', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ questions: unifiedList }),
        }).catch(() => {});
      }

      return {
        questions: unifiedList,
        cloudSynced: true,
        cloudCount: unifiedList.length,
        uploadedCount,
      };
    } catch (err: any) {
      console.warn('[QuestionBank] Firestore sync error:', err);
      return {
        questions: seedList,
        cloudSynced: false,
        cloudCount: 0,
        uploadedCount: 0,
        error: err?.message || 'ফায়ারবেস ক্লাউড সার্ভারে সংযোগ করা যায়নি।',
      };
    }
  })();

  try {
    return await inFlightSyncPromise;
  } finally {
    inFlightSyncPromise = null;
  }
}

function toBengaliNumberLocal(n: number): string {
  const digits = ['০', '১', '২', '৩', '৪', '৫', '৬', '৭', '৮', '৯'];
  return String(n).replace(/\d/g, d => digits[parseInt(d, 10)] ?? d);
}

/**
 * Fetch all questions from Central Server and return the merged list.
 */
export async function fetchBankQuestionsFromFirestore(providedDb?: Firestore | null): Promise<BankQuestion[]> {
  const res = await syncBankWithServerDetailed(providedDb);
  return res.questions;
}

/**
 * Subscribe to real-time updates from Firestore (`questions` where `isQuestionBank == true`).
 * Any save, edit, or deletion on PC or Mobile updates all other open devices immediately!
 */
export function subscribeToBankQuestions(
  providedDb: Firestore | null | undefined,
  onUpdate: (questions: BankQuestion[], cloudSynced: boolean) => void,
  options?: { isUserAuthed?: boolean }
): () => void {
  const db = getQuestionBankDb(providedDb);
  if (!db || (!isFirebaseUserSignedIn() && !options?.isUserAuthed)) return () => {};

  let isFirstSnapshot = true;
  let receivedSnapshot = false;
  const qbQuery = query(collection(db, CLOUD_COLLECTION), where('isQuestionBank', '==', true));

  // If onSnapshot takes >4s (e.g. cold cache over long-polling), perform a fast single getDocs fallback
  const fallbackTimer = setTimeout(() => {
    if (!receivedSnapshot) {
      syncBankWithServerDetailed(db)
        .then((res) => {
          if (!receivedSnapshot && res.questions.length > 0) {
            onUpdate(res.questions, res.cloudSynced);
          }
        })
        .catch(() => {});
    }
  }, 12000);

  const unsubscribe = onSnapshot(
    qbQuery,
    (snapshot) => {
      receivedSnapshot = true;
      clearTimeout(fallbackTimer);
      const docsData: Array<Record<string, any>> = [];
      snapshot.forEach((docSnap) => {
        if (docSnap.id === LEGACY_CENTRAL_DOC_ID) return;
        const d = docSnap.data();
        if (d) docsData.push({ ...d, id: d.id || docSnap.id });
      });

      const localList = getBankQuestions();
      const deletedIds = getLocalDeletedIds();
      const { unifiedList, localOnlyToUpload } = reconcileCloudSnapshot(
        docsData,
        localList,
        deletedIds
      );

      onUpdate(unifiedList, true);

      // Upload local-only questions once on first snapshot if no manual sync is already in flight
      if (isFirstSnapshot && localOnlyToUpload.length > 0 && !inFlightSyncPromise) {
        isFirstSnapshot = false;
        pushQuestionsToCloudCollection(db, localOnlyToUpload).catch((err) => {
          console.warn('[QuestionBank] Background initial upload warning:', err);
        });
      }
      isFirstSnapshot = false;
    },
    (err) => {
      clearTimeout(fallbackTimer);
      console.warn('[QuestionBank] Real-time listener warning:', err);
      onUpdate(getBankQuestions(), false);
    }
  );

  return () => {
    clearTimeout(fallbackTimer);
    unsubscribe();
  };
}

/**
 * Build, deduplicate, save locally, and immediately persist new questions to Firestore `questions/{id}` (`isQuestionBank: true`).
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
    difficulty?: 'easy' | 'medium' | 'hard';
  }>,
  providedDb?: Firestore | null
): { addedCount: number; skippedCount: number; savedItems: BankQuestion[]; syncPromise: Promise<{ synced: boolean; error?: string }> } {
  if (typeof window === 'undefined') {
    return { addedCount: 0, skippedCount: 0, savedItems: [], syncPromise: Promise.resolve({ synced: false }) };
  }

  const { list: existing } = ensureSequentialSerials(getBankQuestions());
  const savedItems: BankQuestion[] = [];
  let skippedCount = 0;
  const deletedIds = getLocalDeletedIds();
  const baseTimestamp = Date.now();

  // Precompute O(1) exact-match lookup structures (content + options)
  const dedupSet = new Set<string>();
  const maxSerialByGroup = new Map<string, number>();
  for (const q of existing) {
    const cClass = normalizeCurriculumClassId(q.classId);
    const cSubj = normalizeText(q.subject);
    const cChap = normalizeText(q.chapter);
    const cType = q.type || 'creative';
    const exactQ = String(q.content || '').trim();
    const exactOpts = Array.isArray(q.options) ? q.options.map(o => String(o || '').trim()).join('||') : '';
    const exactImg = String(q.imageUrl || '').trim();
    dedupSet.add(`${cClass}::${cSubj}::${cChap}::${cType}::${exactQ}::${exactOpts}::${exactImg}`);
    const gKey = `${cClass}::${cSubj}::${cType}`;
    const prevMax = maxSerialByGroup.get(gKey) || 0;
    const sNo = Number(q.serialNo) || 0;
    if (sNo > prevMax) maxSerialByGroup.set(gKey, sNo);
  }

  for (let idx = 0; idx < newItems.length; idx++) {
    const item = newItems[idx];
    const cleanClass = String(item.classId || '10').trim();
    const cleanSubj = item.subject?.trim() || 'সাধারণ';
    const cleanChap = item.chapter?.trim() || 'সাধারণ অধ্যায়';
    const cleanType = item.type || 'creative';
    const cleanContent = item.content?.trim();

    if (!cleanContent) continue;

    // O(1) Exact-match dedup check
    const normSubj = normalizeText(cleanSubj);
    const normChap = normalizeText(cleanChap);
    const exactContentKey = cleanContent;
    const exactOptsKey = Array.isArray(item.options) ? item.options.map(o => String(o || '').trim()).join('||') : '';
    const exactImgKey = String(item.imageUrl || '').trim();
    const normClass = normalizeCurriculumClassId(cleanClass);
    const dedupKey = `${normClass}::${normSubj}::${normChap}::${cleanType}::${exactContentKey}::${exactOptsKey}::${exactImgKey}`;
    if (dedupSet.has(dedupKey)) {
      skippedCount++;
      continue;
    }
    dedupSet.add(dedupKey);

    const gKey = `${normClass}::${normSubj}::${cleanType}`;
    const newSerial = (maxSerialByGroup.get(gKey) || 0) + 1;
    maxSerialByGroup.set(gKey, newSerial);
    const nowIso = new Date(baseTimestamp + idx).toISOString();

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
      createdAt: nowIso,
      updatedAt: nowIso,
      source: item.source || 'ai',
      ...(item.board?.trim() ? { board: item.board.trim() } : {}),
      ...(item.year?.trim() ? { year: item.year.trim() } : {}),
      marks: item.marks || (cleanType === 'creative' ? 10 : cleanType === 'short' ? 2 : 1),
      ...(item.difficulty ? { difficulty: item.difficulty } : {}),
      syncedToCloud: false,
    };

    deletedIds.delete(newQuestion.id);
    existing.push(newQuestion);
    savedItems.push(newQuestion);
  }

  saveLocalDeletedIds(deletedIds);
  saveLocalBankQuestions(existing);

  // Local API backup (useful in dev)
  if (savedItems.length > 0) {
    fetch('/api/question-bank', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ questions: savedItems }),
    }).catch(() => {});
  }

  // Immediate per-document Firestore push so PC & Mobile see it instantaneously
  const db = getQuestionBankDb(providedDb);
  const syncPromise = (async () => {
    if (!db || savedItems.length === 0) {
      return { synced: savedItems.length === 0 };
    }
    if (!isFirebaseUserSignedIn()) {
      return { synced: false, error: 'মূল সার্ভারে সেভ করতে অনুগ্রহ করে লগইন করুন।' };
    }
    try {
      await pushQuestionsToCloudCollection(db, savedItems);
      const marked = existing.map(q =>
        savedItems.some(s => s.id === q.id) ? { ...q, syncedToCloud: true } : q
      );
      saveLocalBankQuestions(marked);
      return { synced: true };
    } catch (err: any) {
      console.error('[QuestionBank] Cloud save failed:', err);
      return { synced: false, error: err?.message || 'ক্লাউড সার্ভারে সেভ ব্যর্থ হয়েছে' };
    }
  })();

  return { addedCount: savedItems.length, skippedCount, savedItems, syncPromise };
}

/**
 * Async wrapper for saving questions directly to the main Firestore cloud server.
 */
export async function addQuestionsToBankAsync(
  newItems: Parameters<typeof addQuestionsToBank>[0],
  providedDb?: Firestore | null
): Promise<{ addedCount: number; skippedCount: number; savedItems: BankQuestion[]; synced: boolean; error?: string }> {
  const res = addQuestionsToBank(newItems, providedDb);
  const syncResult = await res.syncPromise;
  return {
    addedCount: res.addedCount,
    skippedCount: res.skippedCount,
    savedItems: res.savedItems,
    synced: syncResult.synced,
    error: syncResult.error,
  };
}

/**
 * Delete a question by its unique ID across ALL devices using a Firestore tombstone (`deleted: true`).
 */

/**
 * Update a single question in place across local cache, IndexedDB, /api/question-bank, and Firestore.
 */
export function updateQuestionInBank(
  id: string,
  patch: Partial<Pick<BankQuestion, 'content' | 'options' | 'chapter' | 'type' | 'board' | 'year' | 'marks' | 'difficulty'>>,
  providedDb?: Firestore | null
): BankQuestion | null {
  if (typeof window === 'undefined') return null;
  const existing = getBankQuestions();
  let updatedItem: BankQuestion | null = null;
  const nowIso = new Date().toISOString();

  const nextList = existing.map((q) => {
    if (q.id !== id) return q;
    updatedItem = {
      ...q,
      ...patch,
      updatedAt: nowIso,
    };
    return updatedItem;
  });

  if (!updatedItem) return null;
  saveLocalBankQuestions(nextList);

  fetch('/api/question-bank', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ questions: [updatedItem] }),
  }).catch(() => {});

  const db = getQuestionBankDb(providedDb);
  if (db && isFirebaseUserSignedIn()) {
    setDoc(
      doc(db, CLOUD_COLLECTION, toCloudDocId(id)),
      toCloudDocPayload(updatedItem),
      { merge: true }
    ).catch((err) => {
      console.warn('[QuestionBank] Cloud update failed:', err);
    });
  }

  return updatedItem;
}

export async function batchUpdateQuestionsChapterInBank(
  updates: Array<{ id: string; chapter: string }>,
  providedDb?: Firestore | null
): Promise<number> {
  if (typeof window === 'undefined' || updates.length === 0) return 0;
  const updateMap = new Map(updates.map((u) => [u.id, u.chapter]));
  const existing = getBankQuestions();
  const nowIso = new Date().toISOString();
  const updatedItems: BankQuestion[] = [];

  const nextList = existing.map((q) => {
    const newChapter = updateMap.get(q.id);
    if (!newChapter || q.chapter === newChapter) return q;
    const updated = { ...q, chapter: newChapter, updatedAt: nowIso };
    updatedItems.push(updated);
    return updated;
  });

  if (updatedItems.length === 0) return 0;
  saveLocalBankQuestions(nextList);

  fetch('/api/question-bank', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ questions: updatedItems }),
  }).catch(() => {});

  const db = getQuestionBankDb(providedDb);
  if (db && isFirebaseUserSignedIn()) {
    const commits: Promise<void>[] = [];
    for (let i = 0; i < updatedItems.length; i += 400) {
      const chunk = updatedItems.slice(i, i + 400);
      const batch = writeBatch(db);
      chunk.forEach((item) => {
        batch.set(doc(db, CLOUD_COLLECTION, toCloudDocId(item.id)), toCloudDocPayload(item), { merge: true });
      });
      commits.push(
        batch.commit().catch((err) => {
          console.warn('[QuestionBank] Cloud batch chapter update failed:', err);
        })
      );
    }
    await Promise.all(commits);
  }

  return updatedItems.length;
}

export async function batchDeleteQuestionsFromBank(
  ids: string[],
  providedDb?: Firestore | null
): Promise<number> {
  if (typeof window === 'undefined' || ids.length === 0) return 0;
  const idSet = new Set(ids);
  const existing = getBankQuestions();
  const filtered = existing.filter((q) => !idSet.has(q.id));
  const { list: compacted } = ensureSequentialSerials(filtered);
  const deletedIds = getLocalDeletedIds();
  ids.forEach((id) => deletedIds.add(id));
  saveLocalDeletedIds(deletedIds);
  saveLocalBankQuestions(compacted);

  const db = getQuestionBankDb(providedDb);
  if (db && isFirebaseUserSignedIn()) {
    const nowIso = new Date().toISOString();
    const commits: Promise<void>[] = [];
    for (let i = 0; i < ids.length; i += 400) {
      const chunk = ids.slice(i, i + 400);
      const batch = writeBatch(db);
      chunk.forEach((id) => {
        batch.set(
          doc(db, CLOUD_COLLECTION, toCloudDocId(id)),
          { id, isQuestionBank: true, deleted: true, updatedAt: nowIso },
          { merge: true }
        );
      });
      commits.push(
        batch.commit().catch((err) => {
          console.warn('[QuestionBank] Cloud batch delete failed:', err);
        })
      );
    }
    await Promise.all(commits);
  }

  return existing.length - filtered.length;
}

export function deleteQuestionFromBank(
  id: string,
  providedDb?: Firestore | null
): boolean {
  if (typeof window === 'undefined') return false;
  const existing = getBankQuestions();
  const filtered = existing.filter(q => q.id !== id);
  const { list: compacted } = ensureSequentialSerials(filtered);
  const deletedIds = getLocalDeletedIds();
  deletedIds.add(id);
  saveLocalDeletedIds(deletedIds);
  saveLocalBankQuestions(compacted);

  fetch(`/api/question-bank?id=${encodeURIComponent(id)}`, {
    method: 'DELETE',
  }).catch(() => {});

  const db = getQuestionBankDb(providedDb);
  if (db && isFirebaseUserSignedIn()) {
    setDoc(
      doc(db, CLOUD_COLLECTION, toCloudDocId(id)),
      {
        id,
        isQuestionBank: true,
        deleted: true,
        updatedAt: new Date().toISOString(),
      },
      { merge: true }
    ).catch((err) => {
      console.warn('[QuestionBank] Cloud delete tombstone failed:', err);
    });
  }

  return filtered.length !== existing.length;
}

/**
 * Clear questions matching specific filter criteria from local cache and cloud server.
 */
export function clearQuestionsFromBank(
  filters?: { classId?: string; subject?: string; chapter?: string },
  providedDb?: Firestore | null
): void {
  if (typeof window === 'undefined') return;
  if (!filters || (!filters.classId && !filters.subject && !filters.chapter)) {
    memoryCache = [];
    localStorage.removeItem(STORAGE_KEY);
    return;
  }
  const existing = getBankQuestions();
  const deletedIds = getLocalDeletedIds();
  const toDelete: BankQuestion[] = [];
  const remaining = existing.filter(q => {
    const matchClass = !filters.classId || String(q.classId).trim() === String(filters.classId).trim();
    const matchSubj = !filters.subject || normalizeText(q.subject) === normalizeText(filters.subject);
    const matchChap = !filters.chapter || normalizeText(q.chapter) === normalizeText(filters.chapter);
    if (matchClass && matchSubj && matchChap) {
      toDelete.push(q);
      deletedIds.add(q.id);
      return false;
    }
    return true;
  });

  const { list: compactedRemaining } = ensureSequentialSerials(remaining);
  saveLocalDeletedIds(deletedIds);
  saveLocalBankQuestions(compactedRemaining);

  const db = getQuestionBankDb(providedDb);
  if (db && isFirebaseUserSignedIn() && toDelete.length > 0) {
    const now = new Date().toISOString();
    const BATCH_LIMIT = 350;
    for (let i = 0; i < toDelete.length; i += BATCH_LIMIT) {
      const batch = writeBatch(db);
      for (const q of toDelete.slice(i, i + BATCH_LIMIT)) {
        batch.set(
          doc(db, CLOUD_COLLECTION, toCloudDocId(q.id)),
          { id: q.id, isQuestionBank: true, deleted: true, updatedAt: now },
          { merge: true }
        );
      }
      batch.commit().catch((err) => console.warn('[QuestionBank] Cloud batch delete error:', err));
    }
  }
}


/**
 * Automatically push any locally saved but unsynced questions to the server in the background
 * (e.g. when reconnecting online or opening the app) without requiring manual Sync.
 */
export async function syncPendingBankQuestionsInBackground(providedDb?: Firestore | null): Promise<void> {
  if (typeof window === 'undefined') return;
  if (typeof navigator !== 'undefined' && !navigator.onLine) return;
  const db = getQuestionBankDb(providedDb);
  const current = await loadBankFromIndexedDbCacheAsync();
  const pending = current.filter(q => !q.syncedToCloud && !q.deleted);
  if (pending.length === 0) return;

  // Always mirror to local/server API
  fetch('/api/question-bank', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ questions: pending }),
  }).catch(() => {});

  if (!db || !isFirebaseUserSignedIn()) return;
  try {
    const res = await pushQuestionsToCloudCollection(db, pending);
    if (res.uploadedCount > 0) {
      const pendingIds = new Set(pending.map(p => p.id));
      const updated = current.map(q => (pendingIds.has(q.id) ? { ...q, syncedToCloud: true } : q));
      saveLocalBankQuestions(updated);
    }
  } catch {}
}
