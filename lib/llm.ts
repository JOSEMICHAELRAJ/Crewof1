import OpenAI from 'openai';

// Groq exposes an OpenAI-compatible API; we use the openai SDK against it.
const BASE_URL = 'https://api.groq.com/openai/v1';
export const DEFAULT_MODEL = 'openai/gpt-oss-120b'; // 20b produced empty responses

/** An LLM failure with an HTTP status suitable for the API response (503 config/availability, 502 upstream). */
export class LlmError extends Error {
  constructor(message: string, public status = 502) {
    super(message);
    this.name = 'LlmError';
  }
}

let cached: { key: string; client: OpenAI } | null = null;

/** Lazily build the client so a missing key yields a clear error instead of crashing at import time. */
export function getLlmClient(): OpenAI {
  const key = process.env.GROQ_API_KEY?.trim();
  if (!key) {
    throw new LlmError(
      'GROQ_API_KEY is not set. Add it to your .env file and restart the server.',
      503
    );
  }
  if (!cached || cached.key !== key) {
    cached = { key, client: new OpenAI({ apiKey: key, baseURL: BASE_URL, timeout: 45_000, maxRetries: 1 }) };
  }
  return cached.client;
}

export function isLlmConfigured(): boolean {
  return !!process.env.GROQ_API_KEY?.trim();
}

interface ChatArgs {
  system: string;
  user: string;
  model?: string;
  temperature?: number;
  maxTokens?: number;
}

/** Single-turn chat completion. Throws LlmError on any failure, including an empty response. */
export async function chat({ system, user, model = DEFAULT_MODEL, temperature = 0.7, maxTokens = 400 }: ChatArgs): Promise<string> {
  const client = getLlmClient();
  let content: string | null | undefined;
  try {
    const completion = await client.chat.completions.create({
      model,
      messages: [
        { role: 'system', content: system },
        { role: 'user', content: user },
      ],
      temperature,
      max_tokens: maxTokens,
    });
    content = completion.choices[0]?.message?.content;
  } catch (e) {
    const status = (e as { status?: number }).status;
    if (status === 401 || status === 403) {
      throw new LlmError('The LLM provider rejected GROQ_API_KEY. Check the key in .env.', 503);
    }
    if (status === 429) {
      throw new LlmError('The LLM provider is rate limiting requests. Try again shortly.', 503);
    }
    const msg = e instanceof Error ? e.message : String(e);
    throw new LlmError(`LLM request failed: ${msg.slice(0, 200)}`, 502);
  }
  const text = content?.trim() ?? '';
  if (!text) throw new LlmError('The LLM returned an empty response. Try again.', 502);
  return text;
}
