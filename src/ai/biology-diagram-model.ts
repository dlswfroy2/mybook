import { getAvailableApiKeys, createAiClient, CANDIDATE_MODELS } from '@/ai/genkit';
import { generateAuthenticExamDiagramSvg, svgToDataUri } from '@/ai/question-standards';
import { findCuratedBiologyDiagram } from '@/ai/biology-svg-library';

const IMAGE_GEN_MODELS = [
  'gemini-2.5-flash-image',
  'gemini-3.1-flash-image',
  'gemini-3.1-flash-lite-image',
];

const VISION_TEXT_MODELS = [
  'gemini-2.5-flash',
  'gemini-flash-latest',
  'gemini-3-flash-preview',
];

export interface GeneratedDiagramAsset {
  dataUri: string;
  mimeType: string;
  base64: string;
  isRaster: boolean;
  labelsSummary?: string;
  curatedId?: string;
}

/**
 * Generates an authentic Bangladesh SSC/HSC Board Exam style black-and-white 2D Biology diagram
 * using Gemini native image generation, with vector SVG fallback if image generation is unavailable.
 */
export async function generateBiologyBoardDiagramImage(
  description: string,
  mode: 'exam' | 'lecture' = 'exam',
  excludeDiagramIds?: Set<string>
): Promise<GeneratedDiagramAsset | null> {
  if (!description || description.trim().length < 4) return null;

  const keys = getAvailableApiKeys();
  const prompt =
    mode === 'lecture'
      ? `Create a clean, high-resolution, black-and-white Biology textbook diagram in the exact style of Bangladesh NCTB / SSC / HSC Board Biology textbooks on a pure snow-white (#FFFFFF) background.
Topic & Parts: ${description}
STRICT STYLE RULES:
- Flat 2D orthographic scientific line-art ONLY, drawn with crisp, thin, uniform pure black ink lines (#000000) on pure white (#FFFFFF).
- NO 3D shading, NO gray gradients, NO shadows, NO color fills, NO decorative outer frames or borders.
- Clean straight black pointer lines pointing accurately to each biological part with concise clear labels.`
      : `Create a clean, high-resolution, black-and-white Biology exam diagram modeled strictly after printed Bangladesh SSC / HSC Board Exam Biology question papers (like Dhaka/Dinajpur/Sylhet/Chattogram Board Biology papers) on a pure snow-white (#FFFFFF) background.
Diagram Specification: ${description}
STRICT BOARD EXAM RULES:
- Flat 2D orthographic scientific line-art ONLY, drawn with crisp, thin, precise pure black ink lines (#000000) on pure snow-white (#FFFFFF).
- NO 3D shading, NO grayscale gradients, NO shadows, NO colors, NO decorative boxes, NO outer border or frame.
- Use ONLY short capital-letter or figure labels (such as A, B, C, X, Y, P, Q or চিত্র-A, চিত্র-B / চিত্র-১, চিত্র-২) with thin straight pointer lines pointing to the exact anatomical/biological parts.
- NEVER write full Bengali or English part names, definitions, or answers inside the image.
- Keep generous clean white margin around the drawing so it prints cleanly like an official board exam paper.`;

  for (const key of keys) {
    for (const model of IMAGE_GEN_MODELS) {
      const controller = new AbortController();
      const timer = setTimeout(() => controller.abort(), 18000);
      try {
        const res = await fetch(
          `https://generativelanguage.googleapis.com/v1beta/models/${model}:generateContent?key=${encodeURIComponent(key)}`,
          {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            signal: controller.signal,
            body: JSON.stringify({
              contents: [{ parts: [{ text: prompt }] }],
              generationConfig: {
                responseModalities: ['IMAGE'],
              },
            }),
          }
        );

        if (!res.ok) {
          continue;
        }
        const json: any = await res.json();
        const parts: any[] = json?.candidates?.[0]?.content?.parts || [];
        const imgPart = parts.find((p) => p?.inlineData?.data && p?.inlineData?.mimeType);
        if (imgPart?.inlineData?.data) {
          const mimeType = String(imgPart.inlineData.mimeType || 'image/png');
          const base64 = String(imgPart.inlineData.data);
          return {
            dataUri: `data:${mimeType};base64,${base64}`,
            mimeType,
            base64,
            isRaster: true,
          };
        }
      } catch {
        // try next model/key
      } finally {
        clearTimeout(timer);
      }
    }
  }

  // Prefer curated NCTB board-standard Biology SVG library when image quota is unavailable
  const curated = findCuratedBiologyDiagram(description, excludeDiagramIds);
  if (curated) {
    excludeDiagramIds?.add(curated.id);
    const uri = svgToDataUri(curated.svg);
    if (uri) {
      return {
        dataUri: uri,
        mimeType: 'image/svg+xml',
        base64: '',
        isRaster: false,
        labelsSummary: curated.labelsSummary,
        curatedId: curated.id,
      };
    }
  }

  // Fallback to crisp black-and-white Biology vector SVG so a diagram is still produced
  const fallbackSvg = await generateAuthenticExamDiagramSvg(description, 'জীববিজ্ঞান', mode);
  if (fallbackSvg) {
    const uri = svgToDataUri(fallbackSvg);
    if (uri) {
      return {
        dataUri: uri,
        mimeType: 'image/svg+xml',
        base64: '',
        isRaster: false,
      };
    }
  }

  return null;
}

export interface BiologyVisionQuestionParams {
  className: string;
  subject: string;
  chapter: string;
  subCat: 'creative' | 'mcq' | 'short';
  count: number;
  difficulty: string;
  focusInstruction?: string;
  includeAnswers?: boolean;
  cqSubParts?: 'all' | 'g_only' | 'gh_only' | 'g_gh';
  assignedTopics?: string[];
  avoidQuestions?: string[];
  sharedUsedDiagramIds?: Set<string>;
  sharedUsedDataUris?: Set<string>;
}

export interface BiologyVisionQuestionOutput {
  topicTitle?: string;
  content: string;
  answer?: string;
  imageUrl?: string;
}

/**
 * Dedicated Two-Step Biology Model:
 * 1) Plans syllabus-accurate, board-standard Biology diagram specs (single or multi-figure like চিত্র-A, চিত্র-B).
 * 2) Draws crisp board-standard B&W Biology diagram images.
 * 3) Uses Multimodal Vision to inspect the actual generated diagram & its labels (A, B, C, X, Y) and write 100% matching questions.
 */
export async function generateBiologyDiagramBatchWithVision(
  params: BiologyVisionQuestionParams
): Promise<BiologyVisionQuestionOutput[]> {
  const keys = getAvailableApiKeys();
  const count = Math.max(1, Math.min(params.count, 6));

  const topicHints =
    params.assignedTopics && params.assignedTopics.length > 0
      ? `প্রয়োজনে এই টপিকগুলো ব্যবহার করো: ${params.assignedTopics.join(', ')}`
      : '';
  const avoidText =
    params.avoidQuestions && params.avoidQuestions.length > 0
      ? `\nনিচের পুরোনো প্রশ্ন/টপিক এড়িয়ে নতুন প্রশ্ন বানাবে:\n- ${params.avoidQuestions.slice(0, 10).join('\n- ')}`
      : '';

  const planPrompt = `You are a Bangladesh NCTB SSC/HSC Biology Board Exam Question Setter.
Plan ${count} distinct, high-yield, board-standard Biology diagram specifications for:
Class: ${params.className}
Subject: ${params.subject}
Chapter: ${params.chapter || 'সকল অধ্যায়'}
Question Type: ${params.subCat === 'creative' ? 'সৃজনশীল (CQ)' : params.subCat === 'mcq' ? 'বহুনির্বাচনী (MCQ)' : 'সংক্ষিপ্ত প্রশ্ন'}
Difficulty: ${params.difficulty || 'mixed'}
${params.focusInstruction ? `Special Instruction: ${params.focusInstruction}` : ''}
${topicHints}
${avoidText}

Requirements:
- Each item must describe an authentic NCTB Biology textbook figure (or side-by-side pair like "চিত্র-A: ... এবং চিত্র-B: ...") that is ideal for board exams.
- Specify exact short letter labels to mark on key parts (e.g., A, B, C or X, Y or P, Q) so questions can reference them directly.
- STRICTLY UNIQUE DIAGRAMS: Every single item among the ${count} items MUST depict a COMPLETELY DIFFERENT biological structure/organelle/tissue/organ (for example: 1. Plant & Animal cell, 2. Mitochondria & Chloroplast, 3. Simple Permanent Tissue, 4. Xylem & Phloem, 5. Neuron/Kidney/Stomata). NEVER repeat the same organelle or diagram twice!

Output strictly JSON (no markdown):
{
  "specs": [
    {
      "topicTitle": "সংক্ষিপ্ত টপিকের নাম (বাংলায়)",
      "diagramDescription": "Detailed English + Bengali visual specification of the 2D Biology figure(s), arrangement (single or side-by-side চিত্র-A & চিত্র-B), and exact pointer labels (e.g. A pointing to ..., B pointing to ...)."
    }
  ]
}`;

  let specs: Array<{ topicTitle: string; diagramDescription: string }> = [];
  for (const key of keys) {
    let done = false;
    for (const model of CANDIDATE_MODELS) {
      try {
        const client = createAiClient(key, model);
        const resp: any = await client.generate({
          model,
          prompt: planPrompt,
          config: {
            responseMimeType: 'application/json',
            maxOutputTokens: 2048,
            temperature: 0.75,
          },
        });
        const raw = String(resp?.text || '').replace(/```(?:json)?|```/gi, '').trim();
        const parsed = JSON.parse(raw);
        if (Array.isArray(parsed?.specs) && parsed.specs.length > 0) {
          specs = parsed.specs
            .filter((s: any) => s && typeof s.diagramDescription === 'string' && s.diagramDescription.trim().length > 4)
            .slice(0, count);
          done = true;
          break;
        }
      } catch {
        // try next
      }
    }
    if (done) break;
  }

  if (specs.length === 0) {
    specs = Array.from({ length: count }, (_, i) => ({
      topicTitle: `${params.chapter || 'জীববিজ্ঞান'} চিত্র-${i + 1}`,
      diagramDescription: `Bangladesh NCTB Class ${params.className} Biology textbook diagram for ${params.chapter || params.subject} (figure ${i + 1}) with clear pointer arrows labeled A, B, C.`,
    }));
  }

  // Reserve unique curated/generated diagrams sequentially so no two questions ever share the same diagram
  const usedDiagramIds = params.sharedUsedDiagramIds || new Set<string>();
  const usedDataUris = params.sharedUsedDataUris || new Set<string>();
  const specAssets = [];
  for (const spec of specs) {
    let asset = await generateBiologyBoardDiagramImage(`${spec.topicTitle} ${spec.diagramDescription}`, 'exam', usedDiagramIds);
    if (asset?.dataUri && usedDataUris.has(asset.dataUri)) {
      // Force fresh non-duplicate SVG if exact URI collided
      const freshSvg = await generateAuthenticExamDiagramSvg(spec.diagramDescription, 'জীববিজ্ঞান', 'exam');
      if (freshSvg) {
        asset = { dataUri: svgToDataUri(freshSvg), mimeType: 'image/svg+xml', base64: '', isRaster: false };
      }
    }
    if (asset?.dataUri) usedDataUris.add(asset.dataUri);
    specAssets.push({ spec, asset });
  }

  const results = await Promise.all(
    specAssets.map(async ({ spec, asset }) => {

      const questionTypeRule =
        params.subCat === 'creative'
          ? params.cqSubParts === 'g_only'
            ? `একটি বোর্ড-মান সৃজনশীল (CQ) প্রশ্ন তৈরি করো। প্রথমে সংক্ষিপ্ত উদ্দীপক ("নিচের চিত্রটি/চিত্রগুলো লক্ষ্য করো এবং প্রশ্নগুলোর উত্তর দাও:") এবং তারপর কেবল গ. [৩] লিখবে।`
          : params.cqSubParts === 'gh_only'
            ? `একটি বোর্ড-মান সৃজনশীল (CQ) প্রশ্ন তৈরি করো। প্রথমে সংক্ষিপ্ত উদ্দীপক ("নিচের চিত্রটি/চিত্রগুলো লক্ষ্য করো এবং প্রশ্নগুলোর উত্তর দাও:") এবং তারপর কেবল ঘ. [৪] লিখবে।`
          : params.cqSubParts === 'g_gh'
            ? `একটি বোর্ড-মান সৃজনশীল (CQ) প্রশ্ন তৈরি করো। প্রথমে সংক্ষিপ্ত উদ্দীপক ("নিচের চিত্রটি/চিত্রগুলো লক্ষ্য করো এবং প্রশ্নগুলোর উত্তর দাও:") এবং তারপর কেবল গ. [৩] ও ঘ. [৪] লিখবে।`
            : `একটি বোর্ড-মান সৃজনশীল (CQ) প্রশ্ন তৈরি করো। প্রথমে উদ্দীপক ("নিচের চিত্রটি/চিত্রগুলো লক্ষ্য করো এবং প্রশ্নগুলোর উত্তর দাও:") এবং তারপর আলাদা লাইনে ক. [১], খ. [২], গ. [৩], ঘ. [৪] লিখবে। গ ও ঘ অবশ্যই চিত্রের চিহ্নিত অংশ (যেমন: A, B, C / X, Y / চিত্র-A, চিত্র-B) অনুযায়ী হবে।`
          : params.subCat === 'mcq'
            ? `চিত্রটির ওপর ভিত্তি করে একটি বোর্ড-মান বহুনির্বাচনী (MCQ) প্রশ্ন এবং ৪টি অপশন লিখবে:\nপ্রশ্ন...\n(ক) ...  (খ) ...\n(গ) ...  (ঘ) ...`
            : `চিত্রটির ওপর ভিত্তি করে একটি বোর্ড-মান সংক্ষিপ্ত প্রশ্ন লিখবে (২ নম্বরের উপযোগী)।`;

      const answerFieldRule = params.includeAnswers
        ? `,\n  "answer": "সৃজনশীল হলে ক (১-২ বাক্য), খ (৩-৪ বাক্য), গ (পূর্ণ ৩ প্যারা) ও ঘ (পূর্ণ ৪ প্যারা) বোর্ড-মান উত্তর; MCQ হলে সঠিক অপশন ও ব্যাখ্যা; সংক্ষিপ্ত হলে পূর্ণাঙ্গ উত্তর।"`
        : '';

      const visionPromptText = `তুমি বাংলাদেশের শিক্ষা বোর্ডের (এসএসসি/এইচএসসি) জীববিজ্ঞান প্রশ্নপত্র প্রণয়নকারী।
${asset?.isRaster ? 'সংযুক্ত চিত্রটি ভালোভাবে পর্যবেক্ষণ করো। চিত্রটিতে যে লেবেলগুলো (যেমন: A, B, C / X, Y / চিত্র-A, চিত্র-B) দৃশ্যমান আছে, হুবহু সেই লেবেল ও গঠন অনুযায়ী প্রশ্ন তৈরি করবে।' : asset?.labelsSummary ? `চিত্রের প্রকৃত অংশ ও লেবেলসমূহ (হুবহু এই লেবেল অনুযায়ী প্রশ্ন তৈরি করবে): ${asset.labelsSummary}` : `চিত্রের বিবরণ: ${spec.diagramDescription}`}
শ্রেণি: ${params.className}, বিষয়: ${params.subject}, অধ্যায়: ${params.chapter || 'নির্ধারিত অধ্যায়'}, টপিক: ${spec.topicTitle}।
কঠিন্য: ${params.difficulty || 'mixed'}।
নিয়ম:
১. ${questionTypeRule}
২. প্রশ্নটি শতভাগ প্রমিত বাংলায় ও বোর্ড পরীক্ষার মানে তৈরি করবে। চিত্রে যা নেই এমন কোনো অপ্রাসঙ্গিক লেবেল প্রশ্নে লিখবে না।
৩. ${params.includeAnswers ? 'বোর্ড-মান নির্ভুল উত্তর `"answer"` ফিল্ডে দেবে।' : 'উত্তর দেবে না।'}

Output strictly in JSON (no markdown):
{
  "topicTitle": "${spec.topicTitle}",
  "content": "প্রশ্নের সম্পূর্ণ পাঠ্য..."${answerFieldRule}
}`;

      for (const key of keys) {
        for (const model of VISION_TEXT_MODELS) {
          const controller = new AbortController();
          const timer = setTimeout(() => controller.abort(), 20000);
          try {
            const parts: any[] = [{ text: visionPromptText }];
            if (asset?.isRaster && asset.base64) {
              parts.push({
                inlineData: {
                  mimeType: asset.mimeType,
                  data: asset.base64,
                },
              });
            }

            const res = await fetch(
              `https://generativelanguage.googleapis.com/v1beta/models/${model}:generateContent?key=${encodeURIComponent(key)}`,
              {
                method: 'POST',
                headers: { 'Content-Type': 'application/json' },
                signal: controller.signal,
                body: JSON.stringify({
                  contents: [{ parts }],
                  generationConfig: {
                    responseMimeType: 'application/json',
                    maxOutputTokens: params.includeAnswers ? 4096 : 2048,
                    temperature: 0.5,
                  },
                }),
              }
            );
            if (!res.ok) continue;
            const json: any = await res.json();
            const text = String(json?.candidates?.[0]?.content?.parts?.[0]?.text || '')
              .replace(/```(?:json)?|```/gi, '')
              .trim();
            const parsed = JSON.parse(text);
            if (parsed?.content && typeof parsed.content === 'string') {
              return {
                topicTitle: parsed.topicTitle || spec.topicTitle,
                content: parsed.content.trim(),
                ...(params.includeAnswers && parsed.answer ? { answer: String(parsed.answer).trim() } : {}),
                imageUrl: asset?.dataUri || '',
              };
            }
          } catch {
            // try next
          } finally {
            clearTimeout(timer);
          }
        }
      }

      return null;
    })
  );

  return results.filter((r): r is NonNullable<typeof r> => r !== null && Boolean(r.content));
}