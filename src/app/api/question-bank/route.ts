import { NextRequest, NextResponse } from 'next/server';
import fs from 'fs';
import path from 'path';
import { ensureSequentialSerials, getSerialGroupKey } from '@/lib/question-bank-serials';

const DATA_DIR = path.join(process.cwd(), 'data');
const FILE_PATH = path.join(DATA_DIR, 'question-bank.json');

// Helper to ensure data directory and file exist
function getStoredQuestions(): any[] {
  try {
    if (!fs.existsSync(DATA_DIR)) {
      fs.mkdirSync(DATA_DIR, { recursive: true });
    }
    if (!fs.existsSync(FILE_PATH)) {
      fs.writeFileSync(FILE_PATH, JSON.stringify([]), 'utf-8');
      return [];
    }
    const raw = fs.readFileSync(FILE_PATH, 'utf-8');
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? parsed : [];
  } catch (err) {
    console.error('Error reading question-bank.json:', err);
    return [];
  }
}

function saveStoredQuestions(questions: any[]): boolean {
  try {
    if (!fs.existsSync(DATA_DIR)) {
      fs.mkdirSync(DATA_DIR, { recursive: true });
    }
    fs.writeFileSync(FILE_PATH, JSON.stringify(questions, null, 2), 'utf-8');
    return true;
  } catch (err) {
    console.error('Error writing question-bank.json:', err);
    return false;
  }
}

// GET: Return all active questions from central server
export async function GET() {
  const rawQuestions = getStoredQuestions().filter((q: any) => q && q.id && q.content && !q.deleted);
  const { list: questions, changed } = ensureSequentialSerials(rawQuestions);
  if (changed) {
    saveStoredQuestions(questions);
  }
  return NextResponse.json({
    success: true,
    total: questions.length,
    questions
  });
}

// POST: Save, update, or remove (when deleted: true) questions on central server
export async function POST(req: NextRequest) {
  try {
    const body = await req.json();
    const { list: existing } = ensureSequentialSerials(
      getStoredQuestions().filter((q: any) => q && q.id && q.content && !q.deleted)
    );
    const mergedMap = new Map<string, any>();
    const maxSerialByGroup = new Map<string, number>();

    // 1. Add existing and track highest serialNo per (classId + subject + type)
    for (const q of existing) {
      if (q && q.id) {
        mergedMap.set(q.id, q);
        const gKey = getSerialGroupKey(q);
        const prevMax = maxSerialByGroup.get(gKey) || 0;
        maxSerialByGroup.set(gKey, Math.max(prevMax, Number(q.serialNo) || 0));
      }
    }

    // 2. Apply incoming items: remove deleted tombstones, upsert active items sequentially
    const incoming: any[] = Array.isArray(body?.questions) 
      ? body.questions 
      : Array.isArray(body?.items) 
        ? body.items 
        : body?.question 
          ? [body.question] 
          : [];

    for (const inQ of incoming) {
      if (!inQ || !inQ.id) continue;
      if (inQ.deleted === true) {
        mergedMap.delete(inQ.id);
        continue;
      }
      if (inQ.content) {
        if (mergedMap.has(inQ.id)) {
          mergedMap.set(inQ.id, inQ);
        } else {
          const gKey = getSerialGroupKey(inQ);
          const nextSerial = (maxSerialByGroup.get(gKey) || 0) + 1;
          maxSerialByGroup.set(gKey, nextSerial);
          mergedMap.set(inQ.id, { ...inQ, serialNo: nextSerial });
        }
      }
    }

    const { list: unified } = ensureSequentialSerials(Array.from(mergedMap.values()));
    saveStoredQuestions(unified);

    return NextResponse.json({
      success: true,
      total: unified.length,
      questions: unified
    });
  } catch (err: any) {
    console.error('POST /api/question-bank error:', err);
    return NextResponse.json(
      { success: false, error: err.message || 'Failed to save questions' },
      { status: 500 }
    );
  }
}

// DELETE: Remove one (?id=...) or multiple (JSON body { ids: [...] }) questions from central server
export async function DELETE(req: NextRequest) {
  try {
    const { searchParams } = new URL(req.url);
    const singleId = searchParams.get('id');
    const idsToDelete = new Set<string>();
    if (singleId) idsToDelete.add(singleId);

    if (idsToDelete.size === 0) {
      try {
        const body = await req.json();
        if (Array.isArray(body?.ids)) {
          for (const rawId of body.ids) {
            if (rawId) idsToDelete.add(String(rawId));
          }
        }
      } catch {
        // Empty body
      }
    }

    if (idsToDelete.size === 0) {
      return NextResponse.json({ success: false, error: 'Question ID(s) required' }, { status: 400 });
    }

    const existing = getStoredQuestions();
    const filtered = existing.filter((q: any) => q && q.id && !idsToDelete.has(String(q.id)) && !q.deleted);
    const { list: compacted } = ensureSequentialSerials(filtered);
    saveStoredQuestions(compacted);

    return NextResponse.json({
      success: true,
      deletedCount: Math.max(0, existing.length - compacted.length),
      total: compacted.length
    });
  } catch (err: any) {
    console.error('DELETE /api/question-bank error:', err);
    return NextResponse.json(
      { success: false, error: err.message || 'Failed to delete question' },
      { status: 500 }
    );
  }
}
