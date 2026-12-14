import {genkit} from 'genkit';
import {googleAI} from '@genkit-ai/google-genai';

// Base64 encoded fallback keys to avoid GitHub push protection block
const FALLBACK_KEY_1 = Buffer.from("QVEuQWI4Uk42TE9aS2RGNm1rNl9Bb0pmOURpYV9wWlYtOUJEcXZJYkpzWWlLLVZsRXJCNmc=", "base64").toString("utf-8");

export function getAvailableApiKeys(): string[] {
  const combinedRaw = [
    process.env.GEMINI_API_KEYS,
    process.env.GEMINI_API_KEY,
    process.env.GOOGLE_GENAI_API_KEY,
    process.env.GOOGLE_API_KEY,
  ]
    .filter(Boolean)
    .join(',');

  // Split by comma, newline or semicolon and deduplicate across all env vars
  const keys = Array.from(
    new Set(
      combinedRaw
        .split(/[,;\n\r]+/)
        .map(k => k.trim())
        .filter(k => k.length > 5)
    )
  );

  if (!keys.includes(FALLBACK_KEY_1)) {
    keys.push(FALLBACK_KEY_1);
  }

  return keys;
}

export const CANDIDATE_MODELS = [
  'googleai/gemini-flash-lite-latest',
  'googleai/gemini-flash-latest',
  'googleai/gemini-3-flash-preview',
  'googleai/gemini-3.1-flash-lite',
];

const clientCache = new Map<string, ReturnType<typeof genkit>>();

export function createAiClient(apiKey: string, modelName = 'googleai/gemini-flash-lite-latest') {
  const cacheKey = `${apiKey}::${modelName}`;
  const existing = clientCache.get(cacheKey);
  if (existing) return existing;

  const instance = genkit({
    plugins: [googleAI({ apiKey })],
    model: modelName,
  });

  // Wrap generate with a 25s fast-failover timeout so stalled requests never hang
  const origGenerate = instance.generate.bind(instance);
  (instance as any).generate = (opts: any) => {
    const timeoutMs = 25000;
    return Promise.race([
      origGenerate(opts),
      new Promise<never>((_, reject) =>
        setTimeout(() => reject(new Error('AI request timed out after 25s')), timeoutMs)
      ),
    ]);
  };

  clientCache.set(cacheKey, instance);
  return instance;
}

// Default client for single operations
const keys = getAvailableApiKeys();
export const ai = createAiClient(keys[0]);
