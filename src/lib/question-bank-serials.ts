/**
 * Shared helper for maintaining strictly sequential serial numbers (ক্রমিক নং)
 * per (classId + subject + type) regardless of chapter or save source.
 */

export interface SerializedQuestionLike {
  id: string;
  classId?: string;
  subject?: string;
  type?: string;
  serialNo?: number;
  createdAt?: string;
}

export function normalizeBankKeyPart(str?: string): string {
  if (!str) return '';
  return str.trim().toLowerCase().replace(/\s+/g, ' ');
}

export function normalizeCurriculumClassId(classId?: string | number | null): string {
  const s = String(classId || '').trim();
  if (s === '9' || s === '10') return '9-10';
  return s;
}

export function isSameCurriculumClass(a?: string | number | null, b?: string | number | null): boolean {
  const na = normalizeCurriculumClassId(a);
  const nb = normalizeCurriculumClassId(b);
  return Boolean(na) && na === nb;
}

export function getSerialGroupKey(q: SerializedQuestionLike): string {
  return `${normalizeCurriculumClassId(q.classId || '10')}::${normalizeBankKeyPart(q.subject)}::${String(q.type || 'creative').trim()}`;
}

/**
 * Ensures every (classId + subject + type) group has unique, strictly increasing
 * sequential serialNo values (1, 2, 3, ...), fixing any duplicates or missing serials
 * while preserving chronological creation order.
 */
export function ensureSequentialSerials<T extends SerializedQuestionLike>(
  list: T[]
): { list: T[]; changed: boolean } {
  if (!Array.isArray(list) || list.length === 0) {
    return { list: list || [], changed: false };
  }

  const groupIndices = new Map<string, number[]>();
  list.forEach((item, idx) => {
    const key = getSerialGroupKey(item);
    const arr = groupIndices.get(key);
    if (arr) arr.push(idx);
    else groupIndices.set(key, [idx]);
  });

  let changed = false;
  const result = [...list];

  for (const indices of groupIndices.values()) {
    const seenSerials = new Set<number>();
    let needsRepair = false;

    for (const idx of indices) {
      const s = Number(result[idx].serialNo);
      if (!Number.isInteger(s) || s < 1 || s > indices.length || seenSerials.has(s)) {
        needsRepair = true;
        break;
      }
      seenSerials.add(s);
    }

    if (!needsRepair) continue;

    // Sort stably by createdAt (oldest first), then existing serialNo, then original array position
    const sorted = [...indices].sort((aIdx, bIdx) => {
      const a = result[aIdx];
      const b = result[bIdx];
      const aTime = a.createdAt ? Date.parse(a.createdAt) : NaN;
      const bTime = b.createdAt ? Date.parse(b.createdAt) : NaN;
      if (Number.isFinite(aTime) && Number.isFinite(bTime) && aTime !== bTime) {
        return aTime - bTime;
      }
      const aSerial = Number(a.serialNo) || 0;
      const bSerial = Number(b.serialNo) || 0;
      if (aSerial !== bSerial) return aSerial - bSerial;
      return aIdx - bIdx;
    });

    sorted.forEach((origIdx, order) => {
      const nextSerial = order + 1;
      if (result[origIdx].serialNo !== nextSerial) {
        result[origIdx] = { ...result[origIdx], serialNo: nextSerial };
        changed = true;
      }
    });
  }

  return { list: result, changed };
}
