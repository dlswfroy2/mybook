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
  type QuerySnapshot,
  type DocumentData,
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
const PENDING_DELETE_KEY = 'topgrade_question_bank_pending_deletes_v1';
const QB_IDB_NAME = 'topgrade_qb_cache_v1';
const QB_IDB_STORE = 'bank_cache';
const QB_IDB_KEY = 'all_questions';
const QB_IDB_DELETED_KEY = 'deleted_ids_v1';
const QB_IDB_PENDING_DELETES_KEY = 'pending_deletes_v1';
const QB_BROADCAST_CHANNEL = 'topgrade_qb_sync_v1';
// Live Firestore rules ALREADY permit `questions/{id}` for authenticated users (`isAuthed()`).
// Each bank question is stored as its own doc with `isQuestionBank: true` (no `userId`),
// so it bypasses the 1 MiB single-doc ceiling AND never pollutes `my-questions` user docs.
const CLOUD_COLLECTION = 'questions';
const LEGACY_CENTRAL_DOC_ID = 'central_question_bank_items';

// In-memory cache preserves full questions (including diagram imageUrl) even when localStorage hits quota
let memoryCache: BankQuestion[] | null = null;
let lastKnownDeletedIds: Set<string> = new Set();
let pendingCloudDeletes: Set<string> = new Set();
let cloudDocIdByQuestionId: Map<string, string> = new Map();
let localStorageQuotaExceeded = false;
let hasReceivedAuthoritativeServerSnapshot = false;
let qbBroadcastChannel: BroadcastChannel | null = null;
let pendingIdbWritePromise: Promise<void> | null = null;
let idbInstancePromise: Promise<IDBDatabase | null> | null = null;
let deletedMetaHydrated = false;
let debouncedIdbTimer: ReturnType<typeof setTimeout> | null = null;
let latestPendingIdbList: BankQuestion[] | null = null;
let lastLocalStorageFallbackWriteAt = 0;
let inFlightBackgroundSyncPromise: Promise<void> | null = null;
let lastBackgroundSyncAt = 0;

function getQbBroadcastChannel(): BroadcastChannel | null {
  if (typeof window === 'undefined' || typeof BroadcastChannel === 'undefined') return null;
  if (!qbBroadcastChannel) {
    try {
      qbBroadcastChannel = new BroadcastChannel(QB_BROADCAST_CHANNEL);
      qbBroadcastChannel.onmessage = (event) => {
        const msg = event?.data;
        if (!msg || typeof msg !== 'object') return;
        if (Array.isArray(msg.deletedIds) && msg.deletedIds.length > 0) {
          for (const rawId of msg.deletedIds) {
            if (rawId) lastKnownDeletedIds.add(String(rawId));
          }
          if (memoryCache) {
            memoryCache = memoryCache.filter((q) => !lastKnownDeletedIds.has(q.id));
          }
        }
        if (msg.type === 'qb-updated') {
          // Reload fresh cache from IndexedDB on sibling tabs, then notify UI listeners
          memoryCache = null;
          loadBankFromIndexedDbCacheAsync()
            .catch(() => {})
            .finally(() => {
              try {
                window.dispatchEvent(new CustomEvent('topgrade-qb-updated'));
              } catch {}
            });
        }
      };
    } catch {
      qbBroadcastChannel = null;
    }
  }
  return qbBroadcastChannel;
}

function broadcastBankUpdate(deletedIds?: string[]) {
  const ch = getQbBroadcastChannel();
  if (!ch) return;
  try {
    ch.postMessage({
      type: 'qb-updated',
      at: Date.now(),
      ...(deletedIds && deletedIds.length > 0 ? { deletedIds } : {}),
    });
  } catch {}
}

function getCandidateCloudDocIds(questionId: string): string[] {
  const ids = new Set<string>();
  const mapped = cloudDocIdByQuestionId.get(questionId);
  if (mapped) ids.add(mapped);
  ids.add(toCloudDocId(questionId));
  ids.add(questionId);
  return Array.from(ids).filter(Boolean);
}

function openBankCacheIdb(): Promise<IDBDatabase | null> {
  if (typeof window === 'undefined' || !window.indexedDB) return Promise.resolve(null);
  if (idbInstancePromise) return idbInstancePromise;
  idbInstancePromise = new Promise((resolve) => {
    try {
      const req = window.indexedDB.open(QB_IDB_NAME, 1);
      req.onupgradeneeded = () => {
        const db = req.result;
        if (!db.objectStoreNames.contains(QB_IDB_STORE)) {
          db.createObjectStore(QB_IDB_STORE);
        }
      };
      req.onsuccess = () => {
        const db = req.result;
        db.onversionchange = () => {
          db.close();
          idbInstancePromise = null;
        };
        db.onclose = () => {
          idbInstancePromise = null;
        };
        resolve(db);
      };
      req.onerror = () => {
        idbInstancePromise = null;
        resolve(null);
      };
      req.onblocked = () => {
        idbInstancePromise = null;
        resolve(null);
      };
    } catch {
      idbInstancePromise = null;
      resolve(null);
    }
  });
  return idbInstancePromise;
}

async function idbPutKey(key: string, value: any): Promise<void> {
  const idb = await openBankCacheIdb();
  if (!idb) return;
  try {
    await new Promise<void>((resolve) => {
      const tx = idb.transaction(QB_IDB_STORE, 'readwrite');
      tx.objectStore(QB_IDB_STORE).put(value, key);
      tx.oncomplete = () => resolve();
      tx.onerror = () => resolve();
      tx.onabort = () => resolve();
    });
  } catch {
    // If cached handle closed unexpectedly, reset so next call reopens cleanly
    idbInstancePromise = null;
  }
}

async function idbGetKey<T = any>(key: string): Promise<T | null> {
  const idb = await openBankCacheIdb();
  if (!idb) return null;
  try {
    return await new Promise<T | null>((resolve) => {
      const tx = idb.transaction(QB_IDB_STORE, 'readonly');
      const req = tx.objectStore(QB_IDB_STORE).get(key);
      req.onsuccess = () => resolve((req.result as T) ?? null);
      req.onerror = () => resolve(null);
    });
  } catch {
    idbInstancePromise = null;
    return null;
  }
}

async function writeBankToIndexedDbAsync(list: BankQuestion[]): Promise<void> {
  if (debouncedIdbTimer) {
    clearTimeout(debouncedIdbTimer);
    debouncedIdbTimer = null;
  }
  latestPendingIdbList = null;
  const task = idbPutKey(QB_IDB_KEY, list);
  pendingIdbWritePromise = task;
  await task;
  if (pendingIdbWritePromise === task) pendingIdbWritePromise = null;
}

function scheduleBankIndexedDbWrite(list: BankQuestion[], delayMs = 450): void {
  latestPendingIdbList = list;
  if (debouncedIdbTimer) clearTimeout(debouncedIdbTimer);
  debouncedIdbTimer = setTimeout(() => {
    debouncedIdbTimer = null;
    const toWrite = latestPendingIdbList;
    latestPendingIdbList = null;
    if (toWrite) {
      writeBankToIndexedDbAsync(toWrite).catch(() => {});
    }
  }, delayMs);
}

async function hydrateDeletedMetaFromIdb(force = false): Promise<void> {
  if (deletedMetaHydrated && !force) return;
  const [idbDeleted, idbPending] = await Promise.all([
    idbGetKey<string[]>(QB_IDB_DELETED_KEY),
    idbGetKey<string[]>(QB_IDB_PENDING_DELETES_KEY),
  ]);
  if (Array.isArray(idbDeleted)) {
    for (const id of idbDeleted) {
      if (id) lastKnownDeletedIds.add(String(id));
    }
  }
  if (Array.isArray(idbPending)) {
    for (const id of idbPending) {
      if (id) pendingCloudDeletes.add(String(id));
    }
  }
  deletedMetaHydrated = true;
}

/**
 * Loads full 10,000+ question bank cache from dedicated IndexedDB in <50ms on page mount.
 */
export async function loadBankFromIndexedDbCacheAsync(): Promise<BankQuestion[]> {
  if (typeof window === 'undefined') return [];
  // Ensure cross-tab BroadcastChannel listener is initialized on first mount
  getQbBroadcastChannel();
  await hydrateDeletedMetaFromIdb();
  const deletedIds = getLocalDeletedIds();
  const pendingDeletes = getLocalPendingDeletes();

  if (memoryCache !== null) {
    const cleaned = memoryCache.filter(
      (q) => q && q.id && q.content && !q.deleted && !deletedIds.has(q.id) && !pendingDeletes.has(q.id)
    );
    memoryCache = cleaned;
    return [...cleaned];
  }

  try {
    const raw = await idbGetKey<any[]>(QB_IDB_KEY);
    if (!Array.isArray(raw) || raw.length === 0) return getBankQuestions();

    const filtered = raw.filter(
      (q: any) => q && q.id && q.content && !q.deleted && !deletedIds.has(q.id) && !pendingDeletes.has(q.id)
    );
    const { list } = ensureSequentialSerials(filtered);
    memoryCache = list;
    return [...list];
  } catch {
    return getBankQuestions();
  }
}

/**
 * Fetches /api/question-bank directly to seed memory + IndexedDB
 * ONLY when no authoritative Firestore cloud snapshot has been loaded yet.
 */
export async function loadLocalApiBankSeedAsync(): Promise<BankQuestion[]> {
  if (typeof window === 'undefined') return getBankQuestions();
  const localSeed = getBankQuestions();
  if (hasReceivedAuthoritativeServerSnapshot) return localSeed;
  await hydrateDeletedMetaFromIdb();
  const deletedIds = getLocalDeletedIds();
  const pendingDeletes = getLocalPendingDeletes();
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), 5000);
  try {
    const res = await fetch('/api/question-bank', {
      method: 'GET',
      cache: 'no-store',
      signal: controller.signal,
    });
    if (!res.ok || hasReceivedAuthoritativeServerSnapshot) return getBankQuestions();
    const data = await res.json();
    if (!data?.success || !Array.isArray(data.questions) || data.questions.length === 0) {
      return localSeed;
    }

    const mergedMap = new Map<string, BankQuestion>();
    for (const q of data.questions) {
      if (q && q.id && q.content && !q.deleted && !deletedIds.has(q.id) && !pendingDeletes.has(q.id)) {
        mergedMap.set(q.id, q);
      }
    }
    for (const q of localSeed) {
      if (q && q.id && q.content && !q.deleted && !deletedIds.has(q.id) && !pendingDeletes.has(q.id)) {
        mergedMap.set(q.id, q);
      }
    }
    const { list } = ensureSequentialSerials(Array.from(mergedMap.values()));
    saveLocalBankQuestions(list, true);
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
        // Merge into in-memory set so IDB-hydrated tombstones (>2000) are never truncated away
        for (const item of parsed) {
          if (item) lastKnownDeletedIds.add(String(item));
        }
      }
    }
  } catch {}
  return new Set(lastKnownDeletedIds);
}

function saveLocalDeletedIds(ids: Set<string>) {
  lastKnownDeletedIds = new Set(ids);
  if (typeof window === 'undefined') return;
  const fullArr = Array.from(lastKnownDeletedIds);
  // Persist unlimited tombstones to IndexedDB
  idbPutKey(QB_IDB_DELETED_KEY, fullArr).catch(() => {});
  // Keep compact fallback in localStorage
  try {
    localStorage.setItem(TOMBSTONE_KEY, JSON.stringify(fullArr.slice(-2000)));
  } catch {}
}

function getLocalPendingDeletes(): Set<string> {
  if (typeof window === 'undefined') return new Set(pendingCloudDeletes);
  try {
    const raw = localStorage.getItem(PENDING_DELETE_KEY);
    if (raw) {
      const parsed = JSON.parse(raw);
      if (Array.isArray(parsed)) {
        for (const item of parsed) {
          if (item) pendingCloudDeletes.add(String(item));
        }
      }
    }
  } catch {}
  return new Set(pendingCloudDeletes);
}

function saveLocalPendingDeletes(ids: Set<string>) {
  pendingCloudDeletes = new Set(ids);
  if (typeof window === 'undefined') return;
  const fullArr = Array.from(pendingCloudDeletes);
  idbPutKey(QB_IDB_PENDING_DELETES_KEY, fullArr).catch(() => {});
  try {
    localStorage.setItem(PENDING_DELETE_KEY, JSON.stringify(fullArr.slice(-2000)));
  } catch {}
}

async function syncLocalApiDelete(ids: string[]): Promise<void> {
  if (typeof window === 'undefined' || ids.length === 0) return;
  try {
    if (ids.length === 1) {
      await fetch(`/api/question-bank?id=${encodeURIComponent(ids[0])}`, {
        method: 'DELETE',
      });
    } else {
      await fetch('/api/question-bank', {
        method: 'DELETE',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ ids }),
      });
    }
  } catch {
    // Ignore on static/serverless hosting where filesystem API is unavailable
  }
}

/**
 * Permanently delete question docs from Firestore in small reliable chunks (<= 50 ops/batch)
 * with timeout + 1 automatic retry across ALL candidate doc IDs (real docSnap.id, qb_<id>, raw <id>).
 */
async function deleteQuestionsFromCloudCollection(
  db: Firestore,
  ids: string[]
): Promise<{ succeededIds: string[]; failedIds: string[]; failedError?: string }> {
  if (!db || ids.length === 0) {
    return { succeededIds: [], failedIds: ids };
  }

  const uniqueIds = Array.from(new Set(ids.filter(Boolean)));
  const succeededIds: string[] = [];
  const failedIds: string[] = [];
  let lastError: string | undefined;

  // Each question may have up to 2 candidate doc IDs; keep batch size small for slow mobile links
  const CHUNK_SIZE = 25;
  for (let i = 0; i < uniqueIds.length; i += CHUNK_SIZE) {
    const chunk = uniqueIds.slice(i, i + CHUNK_SIZE);
    let committed = false;

    for (let attempt = 0; attempt < 2 && !committed; attempt++) {
      try {
        const batch = writeBatch(db);
        const seenDocIds = new Set<string>();
        for (const id of chunk) {
          for (const docId of getCandidateCloudDocIds(id)) {
            if (seenDocIds.has(docId) || docId === LEGACY_CENTRAL_DOC_ID) continue;
            seenDocIds.add(docId);
            batch.delete(doc(db, CLOUD_COLLECTION, docId));
          }
        }
        await withTimeout(
          batch.commit(),
          20000,
          'সার্ভার থেকে মুছতে বেশি সময় লাগছে (নেটওয়ার্ক ধীর)।'
        );
        committed = true;
      } catch (err: any) {
        lastError = err?.message || 'সার্ভার থেকে ডিলিট ব্যর্থ হয়েছে।';
        if (attempt === 0) {
          await new Promise((r) => setTimeout(r, 800));
        }
      }
    }

    if (committed) {
      chunk.forEach((id) => {
        succeededIds.push(id);
        cloudDocIdByQuestionId.delete(id);
      });
    } else {
      failedIds.push(...chunk);
    }
  }

  return { succeededIds, failedIds, ...(failedIds.length > 0 ? { failedError: lastError } : {}) };
}

/**
 * Safely get Firestore database instance (prefers shared app singleton).
 */
export function getQuestionBankDb(providedDb?: Firestore | null): Firestore | null {
  if (providedDb) return providedDb;
  if (typeof window === 'undefined') return null;
  try {
    const winDb = (window as any).__FIREBASE_FIRESTORE__ as Firestore | undefined;
    if (winDb) return winDb;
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
  if (memoryCache !== null) {
    const deletedIds = getLocalDeletedIds();
    const pendingDeletes = getLocalPendingDeletes();
    return memoryCache.filter(
      (q) => q && q.id && q.content && !q.deleted && !deletedIds.has(q.id) && !pendingDeletes.has(q.id)
    );
  }
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    const deletedIds = getLocalDeletedIds();
    const pendingDeletes = getLocalPendingDeletes();
    const rawList = Array.isArray(parsed)
      ? parsed.filter(
          (q: any) =>
            q && q.id && q.content && !q.deleted && !deletedIds.has(q.id) && !pendingDeletes.has(q.id)
        )
      : [];
    const { list, changed } = ensureSequentialSerials(rawList);
    memoryCache = list;
    if (changed) {
      saveLocalBankQuestions(list, true);
    }
    return [...list];
  } catch (err) {
    console.warn('Failed to read question bank from localStorage:', err);
    return [];
  }
}

/**
 * Save questions into memory cache, async IndexedDB full-store cache, compact localStorage fallback,
 * same-tab CustomEvent, and cross-tab BroadcastChannel.
 */
function saveLocalBankQuestions(
  list: BankQuestion[],
  silent = false,
  deletedIdsToBroadcast?: string[],
  options?: { skipIdbWrite?: boolean }
) {
  if (typeof window === 'undefined') return;
  const deletedIds = getLocalDeletedIds();
  const pendingDeletes = getLocalPendingDeletes();
  const activeOnly = list.filter(
    (q) => q && q.id && q.content && !q.deleted && !deletedIds.has(q.id) && !pendingDeletes.has(q.id)
  );
  memoryCache = [...activeOnly];

  if (!options?.skipIdbWrite) {
    // Coalesce rapid silent snapshot bursts instead of cloning 20k+ items on every callback
    if (silent) {
      scheduleBankIndexedDbWrite(activeOnly, 450);
    } else {
      writeBankToIndexedDbAsync(activeOnly).catch(() => {});
    }
  }
  if (!silent) {
    try {
      window.dispatchEvent(new CustomEvent('topgrade-qb-updated'));
    } catch {}
    broadcastBankUpdate(deletedIdsToBroadcast);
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

  // Throttle lightweight fallback writes so rapid snapshots don't repeatedly stringify on the main thread
  const now = Date.now();
  if (silent && now - lastLocalStorageFallbackWriteAt < 5000) return;
  lastLocalStorageFallbackWriteAt = now;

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
 * Reconcile authoritative Firestore docs with local cache + deleted tombstones + pending deletes.
 */
function reconcileCloudSnapshot(
  docsData: Array<Record<string, any> & { __cloudDocId?: string }>,
  localList: BankQuestion[],
  deletedIds: Set<string>,
  options?: { isFromServer?: boolean }
): { unifiedList: BankQuestion[]; localOnlyToUpload: BankQuestion[]; cloudCount: number } {
  const cloudMap = new Map<string, BankQuestion>();
  const nextDeletedIds = new Set<string>(deletedIds);
  const pendingDeletes = getLocalPendingDeletes();
  const isFromServer = options?.isFromServer !== false;

  for (const data of docsData) {
    if (!data || !data.id || data.id === LEGACY_CENTRAL_DOC_ID) continue;
    const itemId = String(data.id);
    if (data.__cloudDocId) {
      cloudDocIdByQuestionId.set(itemId, String(data.__cloudDocId));
    }
    if (data.deleted === true || pendingDeletes.has(itemId)) {
      nextDeletedIds.add(itemId);
      cloudMap.delete(itemId);
    } else if (data.content && !nextDeletedIds.has(itemId)) {
      const { __cloudDocId, ...cleanDoc } = data;
      cloudMap.set(itemId, {
        ...(cleanDoc as BankQuestion),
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
    if (nextDeletedIds.has(lq.id) || pendingDeletes.has(lq.id) || lq.deleted) continue;
    const existingCloud = cloudMap.get(lq.id);
    if (!existingCloud) {
      // Only upload genuinely unsynced offline items (syncedToCloud === false)
      // or when an authoritative server confirms the cloud collection is completely empty.
      // Any item missing from a non-empty cloud snapshot was deleted elsewhere — never resurrect it!
      if (lq.syncedToCloud === false || (isFromServer && cloudCount === 0 && lq.syncedToCloud !== true)) {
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

export interface BankDeleteResult {
  deletedCount: number;
  cloudSynced: boolean;
  failedCount: number;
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
    await hydrateDeletedMetaFromIdb();
    const localList = getBankQuestions();
    const deletedIds = getLocalDeletedIds();
    const pendingDeletes = getLocalPendingDeletes();
    const db = getQuestionBankDb(providedDb);

    if (!db) {
      return {
        questions: localList,
        cloudSynced: false,
        cloudCount: 0,
        uploadedCount: 0,
        error: 'ক্লাউড ডাটাবেজ পাওয়া যায়নি।',
      };
    }

    if (!isFirebaseUserSignedIn()) {
      // When signed out, optionally seed from local /api/question-bank if local cache is empty
      let seedList = localList;
      if (seedList.length === 0) {
        seedList = await loadLocalApiBankSeedAsync();
      }
      return {
        questions: seedList,
        cloudSynced: false,
        cloudCount: 0,
        uploadedCount: 0,
        error: 'সার্ভার সিঙ্কের জন্য অনুগ্রহ করে আগে লগইন করুন।',
      };
    }

    try {
      // 0. Flush any pending offline deletes FIRST so they cannot be resurrected
      if (pendingDeletes.size > 0) {
        const flushIds = Array.from(pendingDeletes);
        const delRes = await deleteQuestionsFromCloudCollection(db, flushIds);
        if (delRes.succeededIds.length > 0) {
          const nextPending = getLocalPendingDeletes();
          delRes.succeededIds.forEach((id) => nextPending.delete(id));
          saveLocalPendingDeletes(nextPending);
        }
        syncLocalApiDelete(flushIds).catch(() => {});
      }

      // 1. Read all per-question docs in `questions` where `isQuestionBank == true` (bounded by 20s timeout)
      const qbQuery = query(collection(db, CLOUD_COLLECTION), where('isQuestionBank', '==', true));
      const snap = await withTimeout(
        getDocs(qbQuery),
        20000,
        'মেইন সার্ভার থেকে প্রশ্ন ডাউনলোড করতে বেশি সময় লাগছে।'
      );
      const cloudDocsData: Array<Record<string, any> & { __cloudDocId?: string }> = [];
      snap.forEach((docSnap) => {
        if (docSnap.id === LEGACY_CENTRAL_DOC_ID) return;
        const d = docSnap.data();
        if (d) {
          cloudDocsData.push({
            ...d,
            id: d.id || docSnap.id,
            __cloudDocId: docSnap.id,
          });
        }
      });

      // 2. Only read legacy central doc when per-question Firestore collection is completely empty.
      // Once Firestore has per-question docs, never re-import the stale legacy doc (prevents deleted duplicates from returning!).
      const localCandidates: BankQuestion[] = [...localList];
      if (cloudDocsData.length === 0) {
        const seenIds = new Set(localCandidates.map((q) => q.id));
        try {
          const legacyRef = doc(db, CLOUD_COLLECTION, LEGACY_CENTRAL_DOC_ID);
          const legacySnap = await withTimeout(getDoc(legacyRef), 4000, 'legacy timeout');
          if (legacySnap.exists()) {
            const legacyData = legacySnap.data();
            if (Array.isArray(legacyData?.questions)) {
              for (const fq of legacyData.questions) {
                if (
                  fq &&
                  fq.id &&
                  fq.content &&
                  !seenIds.has(fq.id) &&
                  !deletedIds.has(fq.id) &&
                  !pendingDeletes.has(fq.id)
                ) {
                  seenIds.add(fq.id);
                  localCandidates.push(fq);
                }
              }
            }
          }
        } catch {
          // Legacy doc optional
        }
      }

      hasReceivedAuthoritativeServerSnapshot = true;
      const { unifiedList, localOnlyToUpload } = reconcileCloudSnapshot(
        cloudDocsData,
        localCandidates,
        getLocalDeletedIds(),
        { isFromServer: true }
      );

      // 3. Upload local-only unsynced questions in small fast batches with progress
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

      // Broadcast final synced list to sibling tabs
      broadcastBankUpdate();

      return {
        questions: unifiedList,
        cloudSynced: true,
        cloudCount: unifiedList.length,
        uploadedCount,
      };
    } catch (err: any) {
      console.warn('[QuestionBank] Firestore sync error:', err);
      return {
        questions: getBankQuestions(),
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

  getQbBroadcastChannel();
  let isFirstServerSnapshot = true;
  let receivedServerSnapshot = false;
  let hasProcessedAnySnapshot = false;
  let snapshotDebounceTimer: ReturnType<typeof setTimeout> | null = null;
  let pendingSnapshot: QuerySnapshot<DocumentData, DocumentData> | null = null;
  let isCancelled = false;
  const qbQuery = query(collection(db, CLOUD_COLLECTION), where('isQuestionBank', '==', true));

  // If no authoritative server snapshot arrives within 6s (e.g. cold cache over slow mobile 4G),
  // perform a single getDocs sync fallback.
  const fallbackTimer = setTimeout(() => {
    if (!receivedServerSnapshot && !isCancelled) {
      syncBankWithServerDetailed(db)
        .then((res) => {
          if (!isCancelled && !receivedServerSnapshot && res.cloudSynced) {
            onUpdate(res.questions, res.cloudSynced);
          }
        })
        .catch(() => {});
    }
  }, 6000);

  const processSnapshot = async (snapshot: any) => {
    if (isCancelled || !snapshot) return;
    const isFromServer = !snapshot.metadata.fromCache;
    if (isFromServer) {
      receivedServerSnapshot = true;
      hasReceivedAuthoritativeServerSnapshot = true;
      clearTimeout(fallbackTimer);
    }

    await hydrateDeletedMetaFromIdb();
    if (isCancelled) return;

    // Also flush any pending offline deletes when the server reconnects
    if (isFromServer && getLocalPendingDeletes().size > 0 && !inFlightSyncPromise) {
      const pendingIds = Array.from(getLocalPendingDeletes());
      deleteQuestionsFromCloudCollection(db, pendingIds)
        .then((delRes) => {
          if (delRes.succeededIds.length > 0) {
            const nextPending = getLocalPendingDeletes();
            delRes.succeededIds.forEach((id) => nextPending.delete(id));
            saveLocalPendingDeletes(nextPending);
          }
        })
        .catch(() => {});
    }

    const docsData: Array<Record<string, any> & { __cloudDocId?: string }> = [];
    snapshot.forEach((docSnap: any) => {
      if (docSnap.id === LEGACY_CENTRAL_DOC_ID) return;
      const d = docSnap.data();
      if (d) {
        docsData.push({
          ...d,
          id: d.id || docSnap.id,
          __cloudDocId: docSnap.id,
        });
      }
    });

    const localList = getBankQuestions();
    const deletedIds = getLocalDeletedIds();
    const { unifiedList, localOnlyToUpload } = reconcileCloudSnapshot(
      docsData,
      localList,
      deletedIds,
      { isFromServer }
    );

    onUpdate(unifiedList, isFromServer);

    // Upload genuinely unsynced offline questions once after first authoritative server snapshot
    if (isFromServer && isFirstServerSnapshot && localOnlyToUpload.length > 0 && !inFlightSyncPromise) {
      isFirstServerSnapshot = false;
      pushQuestionsToCloudCollection(db, localOnlyToUpload).catch((err) => {
        console.warn('[QuestionBank] Background initial upload warning:', err);
      });
    }
    if (isFromServer) {
      isFirstServerSnapshot = false;
    }
  };

  const unsubscribe = onSnapshot(
    qbQuery,
    (snapshot) => {
      if (isCancelled) return;
      const isFromServer = !snapshot.metadata.fromCache;
      // Deliver first snapshot (or first authoritative server snapshot) immediately;
      // coalesce subsequent rapid bursts (e.g. during batch upload/delete) so the UI never freezes.
      if (!hasProcessedAnySnapshot || (isFromServer && !receivedServerSnapshot)) {
        hasProcessedAnySnapshot = true;
        if (snapshotDebounceTimer) {
          clearTimeout(snapshotDebounceTimer);
          snapshotDebounceTimer = null;
        }
        pendingSnapshot = null;
        processSnapshot(snapshot).catch(() => {});
        return;
      }

      pendingSnapshot = snapshot;
      if (snapshotDebounceTimer) clearTimeout(snapshotDebounceTimer);
      snapshotDebounceTimer = setTimeout(() => {
        snapshotDebounceTimer = null;
        const latest = pendingSnapshot;
        pendingSnapshot = null;
        if (latest) {
          processSnapshot(latest).catch(() => {});
        }
      }, 500);
    },
    (err) => {
      clearTimeout(fallbackTimer);
      console.warn('[QuestionBank] Real-time listener warning:', err);
      onUpdate(getBankQuestions(), false);
    }
  );

  return () => {
    isCancelled = true;
    clearTimeout(fallbackTimer);
    if (snapshotDebounceTimer) clearTimeout(snapshotDebounceTimer);
    pendingSnapshot = null;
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
      const pushRes = await pushQuestionsToCloudCollection(db, savedItems);
      if (pushRes.uploadedCount > 0) {
        const uploadedIds = new Set(savedItems.slice(0, pushRes.uploadedCount).map((s) => s.id));
        const current = getBankQuestions();
        const marked = current.map((q) =>
          uploadedIds.has(q.id) ? { ...q, syncedToCloud: true } : q
        );
        saveLocalBankQuestions(marked);
      }
      if (pushRes.failedError) {
        return { synced: false, error: pushRes.failedError };
      }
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
 * Update a single question in place across local cache, IndexedDB, /api/question-bank, BroadcastChannel, and Firestore.
 */
export async function updateQuestionInBankAsync(
  id: string,
  patch: Partial<Pick<BankQuestion, 'content' | 'options' | 'chapter' | 'type' | 'board' | 'year' | 'marks' | 'difficulty'>>,
  providedDb?: Firestore | null
): Promise<{ item: BankQuestion | null; cloudSynced: boolean; error?: string }> {
  if (typeof window === 'undefined') return { item: null, cloudSynced: false };
  const existing = getBankQuestions();
  let updatedItem: BankQuestion | null = null;
  const nowIso = new Date().toISOString();

  const nextList = existing.map((q) => {
    if (q.id !== id) return q;
    updatedItem = {
      ...q,
      ...patch,
      updatedAt: nowIso,
      syncedToCloud: false,
    };
    return updatedItem;
  });

  if (!updatedItem) return { item: null, cloudSynced: false };
  const savedItem = updatedItem as BankQuestion;
  saveLocalBankQuestions(nextList);

  fetch('/api/question-bank', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ questions: [savedItem] }),
  }).catch(() => {});

  const db = getQuestionBankDb(providedDb);
  if (!db) {
    return { item: savedItem, cloudSynced: false, error: 'ক্লাউড ডাটাবেজ পাওয়া যায়নি।' };
  }
  if (!isFirebaseUserSignedIn()) {
    return { item: savedItem, cloudSynced: false, error: 'সার্ভারে আপডেট করতে অনুগ্রহ করে লগইন করুন।' };
  }

  try {
    const targetDocId = getCandidateCloudDocIds(id)[0] || toCloudDocId(id);
    await withTimeout(
      setDoc(doc(db, CLOUD_COLLECTION, targetDocId), toCloudDocPayload(savedItem), { merge: true }),
      15000,
      'সার্ভারে আপডেট করতে বেশি সময় লাগছে।'
    );
    const marked = getBankQuestions().map((q) =>
      q.id === id && q.updatedAt === nowIso ? { ...q, syncedToCloud: true } : q
    );
    saveLocalBankQuestions(marked, true);
    broadcastBankUpdate();
    return { item: { ...savedItem, syncedToCloud: true }, cloudSynced: true };
  } catch (err: any) {
    console.warn('[QuestionBank] Cloud update failed:', err);
    return { item: savedItem, cloudSynced: false, error: err?.message || 'ক্লাউড সার্ভারে আপডেট ব্যর্থ হয়েছে।' };
  }
}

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
      syncedToCloud: false,
    };
    return updatedItem;
  });

  if (!updatedItem) return null;
  const savedItem = updatedItem as BankQuestion;
  saveLocalBankQuestions(nextList);

  fetch('/api/question-bank', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ questions: [savedItem] }),
  }).catch(() => {});

  const db = getQuestionBankDb(providedDb);
  if (db && isFirebaseUserSignedIn()) {
    const targetDocId = getCandidateCloudDocIds(id)[0] || toCloudDocId(id);
    setDoc(
      doc(db, CLOUD_COLLECTION, targetDocId),
      toCloudDocPayload(savedItem),
      { merge: true }
    )
      .then(() => {
        const marked = getBankQuestions().map((q) =>
          q.id === id && q.updatedAt === nowIso ? { ...q, syncedToCloud: true } : q
        );
        saveLocalBankQuestions(marked, true);
      })
      .catch((err) => {
        console.warn('[QuestionBank] Cloud update failed:', err);
      });
  }

  return savedItem;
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
    const updated = { ...q, chapter: newChapter, updatedAt: nowIso, syncedToCloud: false };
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
    const succeededIds = new Set<string>();
    const CHUNK_SIZE = 25;
    for (let i = 0; i < updatedItems.length; i += CHUNK_SIZE) {
      const chunk = updatedItems.slice(i, i + CHUNK_SIZE);
      try {
        const batch = writeBatch(db);
        chunk.forEach((item) => {
          const targetDocId = getCandidateCloudDocIds(item.id)[0] || toCloudDocId(item.id);
          batch.set(doc(db, CLOUD_COLLECTION, targetDocId), toCloudDocPayload(item), { merge: true });
        });
        await withTimeout(batch.commit(), 20000, 'সার্ভারে অধ্যায় আপডেট করতে বেশি সময় লাগছে।');
        chunk.forEach((item) => succeededIds.add(item.id));
      } catch (err) {
        console.warn('[QuestionBank] Cloud batch chapter update failed:', err);
      }
    }
    if (succeededIds.size > 0) {
      const marked = getBankQuestions().map((q) =>
        succeededIds.has(q.id) && q.updatedAt === nowIso ? { ...q, syncedToCloud: true } : q
      );
      saveLocalBankQuestions(marked, true);
      broadcastBankUpdate();
    }
  }

  return updatedItems.length;
}

/**
 * Permanently delete one or more questions from local memory, IndexedDB, cross-tab BroadcastChannel,
 * local /api/question-bank JSON, and Firestore (chunked + retried across all candidate doc IDs).
 * Returns truthful server sync status so the UI never shows a false success toast.
 */
export async function batchDeleteQuestionsFromBankDetailed(
  ids: string[],
  providedDb?: Firestore | null
): Promise<BankDeleteResult> {
  if (typeof window === 'undefined' || ids.length === 0) {
    return { deletedCount: 0, cloudSynced: true, failedCount: 0 };
  }

  const uniqueIds = Array.from(new Set(ids.filter(Boolean).map(String)));
  const idSet = new Set(uniqueIds);
  const existing = getBankQuestions();
  const filtered = existing.filter((q) => !idSet.has(q.id));
  const { list: compacted } = ensureSequentialSerials(filtered);
  const deletedCount = Math.max(0, existing.length - filtered.length);

  // 1. Immediately record tombstones AND pending cloud deletes BEFORE async cloud commit
  const deletedIds = getLocalDeletedIds();
  const pendingDeletes = getLocalPendingDeletes();
  uniqueIds.forEach((id) => {
    deletedIds.add(id);
    pendingDeletes.add(id);
  });
  saveLocalDeletedIds(deletedIds);
  saveLocalPendingDeletes(pendingDeletes);

  // 2. Update memory, IndexedDB (once), localStorage, current tab, and sibling tabs immediately
  saveLocalBankQuestions(compacted, false, uniqueIds, { skipIdbWrite: true });
  await Promise.all([
    writeBankToIndexedDbAsync(compacted),
    idbPutKey(QB_IDB_DELETED_KEY, Array.from(deletedIds)),
    idbPutKey(QB_IDB_PENDING_DELETES_KEY, Array.from(pendingDeletes)),
    syncLocalApiDelete(uniqueIds),
  ]);

  // 3. Permanently delete from Firestore
  const db = getQuestionBankDb(providedDb);
  if (!db) {
    return {
      deletedCount,
      cloudSynced: false,
      failedCount: uniqueIds.length,
      error: 'ক্লাউড ডাটাবেজ পাওয়া যায়নি।',
    };
  }
  if (!isFirebaseUserSignedIn()) {
    return {
      deletedCount,
      cloudSynced: false,
      failedCount: uniqueIds.length,
      error: 'সার্ভার থেকে স্থায়ীভাবে মুছতে অনুগ্রহ করে আগে লগইন করুন।',
    };
  }

  const delRes = await deleteQuestionsFromCloudCollection(db, uniqueIds);
  if (delRes.succeededIds.length > 0) {
    const nextPending = getLocalPendingDeletes();
    delRes.succeededIds.forEach((id) => nextPending.delete(id));
    saveLocalPendingDeletes(nextPending);
  }

  if (delRes.failedIds.length > 0) {
    return {
      deletedCount,
      cloudSynced: false,
      failedCount: delRes.failedIds.length,
      error: delRes.failedError || `${toBengaliNumberLocal(delRes.failedIds.length)}টি প্রশ্ন সার্ভারে ডিলিট হয়নি; নেটওয়ার্ক ঠিক হলে স্বয়ংক্রিয়ভাবে মুছে যাবে।`,
    };
  }

  return {
    deletedCount,
    cloudSynced: true,
    failedCount: 0,
  };
}

export async function batchDeleteQuestionsFromBank(
  ids: string[],
  providedDb?: Firestore | null
): Promise<number> {
  const res = await batchDeleteQuestionsFromBankDetailed(ids, providedDb);
  return res.deletedCount;
}

export async function deleteQuestionFromBankAsync(
  id: string,
  providedDb?: Firestore | null
): Promise<BankDeleteResult> {
  return batchDeleteQuestionsFromBankDetailed([id], providedDb);
}

export function deleteQuestionFromBank(
  id: string,
  providedDb?: Firestore | null
): boolean {
  if (typeof window === 'undefined') return false;
  const hadItem = getBankQuestions().some((q) => q.id === id);
  batchDeleteQuestionsFromBankDetailed([id], providedDb).catch((err) => {
    console.warn('[QuestionBank] Cloud delete failed:', err);
  });
  return hadItem;
}

/**
 * Clear questions matching specific filter criteria from local cache, local API, and cloud server.
 */
export function clearQuestionsFromBank(
  filters?: { classId?: string; subject?: string; chapter?: string },
  providedDb?: Firestore | null
): void {
  if (typeof window === 'undefined') return;
  if (!filters || (!filters.classId && !filters.subject && !filters.chapter)) {
    memoryCache = [];
    localStorage.removeItem(STORAGE_KEY);
    writeBankToIndexedDbAsync([]).catch(() => {});
    broadcastBankUpdate();
    return;
  }
  const existing = getBankQuestions();
  const idsToDelete: string[] = [];
  for (const q of existing) {
    const matchClass = !filters.classId || String(q.classId).trim() === String(filters.classId).trim();
    const matchSubj = !filters.subject || normalizeText(q.subject) === normalizeText(filters.subject);
    const matchChap = !filters.chapter || normalizeText(q.chapter) === normalizeText(filters.chapter);
    if (matchClass && matchSubj && matchChap) {
      idsToDelete.push(q.id);
    }
  }
  if (idsToDelete.length > 0) {
    batchDeleteQuestionsFromBankDetailed(idsToDelete, providedDb).catch(() => {});
  }
}

/**
 * Automatically flush any pending offline deletions AND unsynced local questions to the server
 * in the background (when reconnecting online, focusing a tab, or opening the app).
 */
export async function syncPendingBankQuestionsInBackground(providedDb?: Firestore | null): Promise<void> {
  if (typeof window === 'undefined') return;
  if (typeof navigator !== 'undefined' && !navigator.onLine) return;
  if (inFlightBackgroundSyncPromise) return inFlightBackgroundSyncPromise;
  const now = Date.now();
  if (now - lastBackgroundSyncAt < 10_000) return;
  lastBackgroundSyncAt = now;

  inFlightBackgroundSyncPromise = (async () => {
    const db = getQuestionBankDb(providedDb);
    await hydrateDeletedMetaFromIdb();

    // 1. Flush pending offline deletes FIRST so deleted duplicates never come back on reconnect
    const pendingDeletes = getLocalPendingDeletes();
    if (pendingDeletes.size > 0) {
      const delIds = Array.from(pendingDeletes);
      syncLocalApiDelete(delIds).catch(() => {});
      if (db && isFirebaseUserSignedIn()) {
        try {
          const delRes = await deleteQuestionsFromCloudCollection(db, delIds);
          if (delRes.succeededIds.length > 0) {
            const nextPending = getLocalPendingDeletes();
            delRes.succeededIds.forEach((id) => nextPending.delete(id));
            saveLocalPendingDeletes(nextPending);
          }
        } catch {}
      }
    }

    // 2. Push any unsynced local additions/edits
    const current = await loadBankFromIndexedDbCacheAsync();
    const pending = current.filter((q) => !q.syncedToCloud && !q.deleted);
    if (pending.length === 0) return;

    fetch('/api/question-bank', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ questions: pending }),
    }).catch(() => {});

    if (!db || !isFirebaseUserSignedIn()) return;
    try {
      const res = await pushQuestionsToCloudCollection(db, pending);
      if (res.uploadedCount > 0) {
        const pendingIds = new Set(pending.slice(0, res.uploadedCount).map((p) => p.id));
        const updated = getBankQuestions().map((q) =>
          pendingIds.has(q.id) ? { ...q, syncedToCloud: true } : q
        );
        saveLocalBankQuestions(updated, true);
        broadcastBankUpdate();
      }
    } catch {}
  })().finally(() => {
    inFlightBackgroundSyncPromise = null;
  });

  return inFlightBackgroundSyncPromise;
}
