import { NextRequest, NextResponse } from 'next/server';
import { getAvailableApiKeys } from '@/ai/genkit';

export interface ScannedQuestionResult {
  questionNumber: number;
  scannedAnswer: string | null;
  correctAnswer: string | null;
  isCorrect: boolean | null;
  status: 'correct' | 'wrong' | 'unanswered' | 'multiple';
}

export interface ScanOmrOutput {
  studentName: string;
  rollNumber: string;
  className?: string;
  subjectCode: string;
  subjectName?: string;
  setCode: string;
  totalQuestions: number;
  attemptedCount: number;
  correctCount: number;
  wrongCount: number;
  unansweredCount: number;
  multipleCount: number;
  totalMarks: number;
  obtainedMarks: number;
  percentage: number;
  questions: ScannedQuestionResult[];
  rawAiResponse?: string;
}

function normalizeOption(val: any): string | null {
  if (!val) return null;
  const s = String(val).trim().toUpperCase();
  if (s === 'MULTIPLE' || s.includes('MULTI') || s.includes('BOTH')) return 'MULTIPLE';
  if (s === 'A' || s === 'ক' || s === '(ক)' || s === '1') return 'ক';
  if (s === 'B' || s === 'খ' || s === '(খ)' || s === '2') return 'খ';
  if (s === 'C' || s === 'গ' || s === '(গ)' || s === '3') return 'গ';
  if (s === 'D' || s === 'ঘ' || s === '(ঘ)' || s === '4') return 'ঘ';
  return null;
}

export async function POST(req: NextRequest) {
  try {
    const body = await req.json();
    const {
      imageUri,
      questionCount = 30,
      answerKey = {},
      answerKeysBySet = {},
      negativeMark = 0,
      markPerQuestion = 1,
      classId = '',
      subject = '',
      examType = '',
    } = body;

    if (!imageUri) {
      return NextResponse.json(
        { error: 'ওএমআর শিটের ছবি পাওয়া যায়নি। অনুগ্রহ করে মোবাইল দিয়ে পরিষ্কার ছবি তুলুন।' },
        { status: 400 }
      );
    }

    // Extract base64 and mimeType
    let mimeType = 'image/jpeg';
    let base64Data = imageUri;
    const match = imageUri.match(/^data:([^;]+);base64,(.+)$/);
    if (match) {
      mimeType = match[1];
      base64Data = match[2];
    }

    const promptText = `Universal High-Speed Optical Mark Recognition (OMR) Sheet Scanner.
Analyze this photo of an OMR answer sheet (বোর্ড বা যেকোনো স্কুলের বহুনির্বাচনী ওএমআর শিট) and extract filled bubbles with extreme precision.

Expected context:
${classId ? `- Class: ${classId}` : ''}
${subject ? `- Subject: ${subject}` : ''}
${examType ? `- Exam: ${examType}` : ''}

Instructions:
1. Roll Number (রোল নম্বর):
   - Look at the Roll No boxes and bubble columns (0-9 or ০-৯).
   - Read darkened bubbles or handwritten digits. Convert Bengali digits to English digits if needed.
   - Return clean string e.g. "1", "12", "105". If unreadable, return "".
2. Question Set Code (প্রশ্ন সেট কোড):
   - Find which set circle is filled: 'ক' (A), 'খ' (B), 'গ' (C), or 'ঘ' (D). Default 'ক'.
3. Subject Code (বিষয় কোড):
   - 3-digit subject code if visible (e.g. "109"), else "".
4. MCQ Answer Bubbles 1 to ${questionCount}:
   - For each question from 1 to ${questionCount}:
     - Look at the 4 options: (ক, খ, গ, ঘ) or (A, B, C, D).
     - If ONE bubble is darkened, return 'ক', 'খ', 'গ', or 'ঘ' (map A->ক, B->খ, C->গ, D->ঘ).
     - If NO bubble is filled, return null.
     - If TWO or MORE bubbles are filled, return "MULTIPLE".

Return ONLY valid JSON matching this exact structure:
{
  "studentName": "",
  "rollNumber": "101",
  "className": "${classId || ''}",
  "subjectCode": "",
  "subjectName": "${subject || ''}",
  "setCode": "ক",
  "answers": {
    "1": "ক",
    "2": "খ"
  }
}`;

    const apiKeys = getAvailableApiKeys();
    // Prioritize ultra-fast models that respond in ~1 second
    const candidateModels = [
      'gemini-3.5-flash-lite',
      'gemini-3.1-flash-lite',
      'gemini-flash-lite-latest',
      'gemini-3.8-flash',
    ];

    let rawJsonText = '';
    let lastErrorMsg = '';

    for (const key of apiKeys) {
      for (const model of candidateModels) {
        try {
          const url = `https://generativelanguage.googleapis.com/v1beta/models/${model}:generateContent?key=${key}`;
          const res = await fetch(url, {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({
              contents: [{
                parts: [
                  { text: promptText },
                  { inlineData: { mimeType, data: base64Data } }
                ]
              }],
              generationConfig: {
                responseMimeType: 'application/json',
                temperature: 0.1,
              }
            }),
            signal: AbortSignal.timeout(6500)
          });

          if (!res.ok) {
            const errData = await res.json().catch(() => ({}));
            lastErrorMsg = errData?.error?.message || `HTTP ${res.status}`;
            continue;
          }

          const data = await res.json();
          const text = data?.candidates?.[0]?.content?.parts?.[0]?.text?.trim();
          if (text && text.includes('{')) {
            rawJsonText = text;
            break;
          }
        } catch (err: any) {
          lastErrorMsg = err?.message || 'Timeout/Network error';
        }
      }
      if (rawJsonText) break;
    }

    if (!rawJsonText) {
      return NextResponse.json(
        { error: lastErrorMsg || 'ওএমআর শিট স্ক্যান ব্যর্থ হয়েছে। অনুগ্রহ করে আলোযুক্ত স্থানে পরিষ্কার ছবি তুলুন।' },
        { status: 500 }
      );
    }

    // Parse AI JSON
    let parsedData: any = {};
    try {
      const jsonMatch = rawJsonText.match(/\{[\s\S]*\}/);
      if (jsonMatch) {
        parsedData = JSON.parse(jsonMatch[0]);
      } else {
        parsedData = JSON.parse(rawJsonText);
      }
    } catch {
      return NextResponse.json(
        { error: 'ওএমআর ডাটা প্রক্রিয়াকরণ সম্ভব হয়নি। অনুগ্রহ করে পুনরায় স্ক্যান করুন।' },
        { status: 422 }
      );
    }

    const rawAnswers = parsedData.answers || {};
    const studentName = String(parsedData.studentName || '').trim();
    const rollNumber = String(parsedData.rollNumber || '').trim();
    const parsedClassName = String(parsedData.className || classId || '').trim();
    const subjectName = String(parsedData.subjectName || subject || '').trim();
    const subjectCode = String(parsedData.subjectCode || '').trim();
    const setCode = normalizeOption(parsedData.setCode) || 'ক';

    const effectiveAnswerKey = (answerKeysBySet && answerKeysBySet[setCode])
      ? answerKeysBySet[setCode]
      : (answerKey || {});

    const questions: ScannedQuestionResult[] = [];
    let attemptedCount = 0;
    let correctCount = 0;
    let wrongCount = 0;
    let unansweredCount = 0;
    let multipleCount = 0;

    for (let q = 1; q <= questionCount; q++) {
      const rawVal = rawAnswers[String(q)] || rawAnswers[q];
      const scanned = normalizeOption(rawVal);
      const correct = normalizeOption(effectiveAnswerKey[q]);

      let status: 'correct' | 'wrong' | 'unanswered' | 'multiple' = 'unanswered';
      let isCorrect: boolean | null = null;

      if (!scanned) {
        status = 'unanswered';
        unansweredCount++;
        isCorrect = false;
      } else if (scanned === 'MULTIPLE') {
        status = 'multiple';
        multipleCount++;
        attemptedCount++;
        isCorrect = false;
        wrongCount++;
      } else {
        attemptedCount++;
        if (correct) {
          if (scanned === correct) {
            status = 'correct';
            correctCount++;
            isCorrect = true;
          } else {
            status = 'wrong';
            wrongCount++;
            isCorrect = false;
          }
        } else {
          status = 'correct';
          isCorrect = null;
        }
      }

      questions.push({
        questionNumber: q,
        scannedAnswer: scanned,
        correctAnswer: correct,
        isCorrect,
        status,
      });
    }

    const totalMarks = questionCount * markPerQuestion;
    const rawScore = (correctCount * markPerQuestion) - (wrongCount * negativeMark);
    const obtainedMarks = Math.max(0, Math.round(rawScore * 100) / 100);
    const percentage = totalMarks > 0 ? Math.round((obtainedMarks / totalMarks) * 100) : 0;

    const output: ScanOmrOutput = {
      studentName,
      rollNumber,
      className: parsedClassName,
      subjectName,
      subjectCode,
      setCode,
      totalQuestions: questionCount,
      attemptedCount,
      correctCount,
      wrongCount,
      unansweredCount,
      multipleCount,
      totalMarks,
      obtainedMarks,
      percentage,
      questions,
      rawAiResponse: rawJsonText,
    };

    return NextResponse.json(output);
  } catch (err: any) {
    console.error('Scan OMR API Error:', err);
    return NextResponse.json(
      { error: err?.message || 'অভ্যন্তরীণ সার্ভার ত্রুটি।' },
      { status: 500 }
    );
  }
}
