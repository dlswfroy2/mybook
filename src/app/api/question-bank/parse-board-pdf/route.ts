import { NextRequest, NextResponse } from 'next/server';
import { parseBoardPdfBatch } from '@/ai/flows/parse-board-pdf-questions';

export const maxDuration = 120;

export async function POST(req: NextRequest) {
  try {
    const body = await req.json();
    const {
      mediaDataUris,
      board,
      year,
      classId,
      subject,
      chapters,
      fixedChapter,
    } = body || {};

    if (!Array.isArray(mediaDataUris) || mediaDataUris.length === 0) {
      return NextResponse.json(
        { success: false, error: 'কোনো PDF বা ছবির ডাটা পাওয়া যায়নি।' },
        { status: 400 }
      );
    }

    if (!classId || !subject) {
      return NextResponse.json(
        { success: false, error: 'শ্রেণি ও বিষয় নির্বাচন করা আবশ্যক।' },
        { status: 400 }
      );
    }

    const result = await parseBoardPdfBatch({
      mediaDataUris,
      board: board || 'বোর্ড পরীক্ষা',
      year: year || '',
      classId: String(classId),
      subject: String(subject),
      chapters: Array.isArray(chapters) ? chapters : undefined,
      fixedChapter: typeof fixedChapter === 'string' && fixedChapter.trim() ? fixedChapter.trim() : undefined,
    });

    return NextResponse.json({
      success: true,
      detectedSubject: result.detectedSubject,
      questions: result.questions,
    });
  } catch (err: any) {
    console.error('[/api/question-bank/parse-board-pdf] Error:', err);
    return NextResponse.json(
      {
        success: false,
        error: err?.message || 'PDF বিশ্লেষণে সমস্যা হয়েছে।',
      },
      { status: 500 }
    );
  }
}
