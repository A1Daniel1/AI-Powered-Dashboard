import { setTimeout as sleep } from 'node:timers/promises';
import { GoogleGenAI, type Content, type Part } from '@google/genai';
import { modelUnavailable, rateLimited, type ChatModel, type ToolCall, type Turn } from './model.js';

const MAX_RETRY_WAIT_MS = 8_000;

export function createGeminiModel(apiKey: string, model: string): ChatModel {
  const ai = new GoogleGenAI({ apiKey });

  return async ({ system, turns, tools, onText, signal }) => {
    const parts: Part[] = [];
    const calls: ToolCall[] = [];
    await withRetry(async () => {
      const stream = await ai.models.generateContentStream({
        model,
        contents: turns.map(toContent),
        config: {
          systemInstruction: system,
          temperature: 0,
          abortSignal: signal,
          tools: [{ functionDeclarations: tools.map(({ parameters, ...tool }) => ({ ...tool, parametersJsonSchema: parameters })) }],
        },
      });
      for await (const chunk of stream) {
        for (const part of chunk.candidates?.[0]?.content?.parts ?? []) {
          parts.push(part);
          if (part.functionCall) calls.push({ name: part.functionCall.name ?? '', args: part.functionCall.args ?? {} });
          else if (part.text && !part.thought) onText(part.text);
        }
      }
    }, { canRetry: () => parts.length === 0, signal });
    return { calls, raw: { role: 'model', parts } satisfies Content };
  };
}

function toContent(turn: Turn): Content {
  if (turn.role === 'calls') return turn.raw as Content;
  if (turn.role === 'results') {
    return { role: 'user', parts: turn.results.map(({ name, result }) => ({ functionResponse: { name, response: { result } } })) };
  }
  return { role: turn.role, parts: [{ text: turn.text }] };
}

type RetryOptions = { canRetry: () => boolean; signal: AbortSignal; wait?: (ms: number) => Promise<unknown> };

// Ante un límite o una sobrecarga reintenta una vez, si la espera es corta y aún no se envió texto.
// Los errores del proveedor se registran, pero al usuario solo le llega un mensaje amable.
export async function withRetry(run: () => Promise<void>, { canRetry, signal, wait = (ms) => sleep(ms, undefined, { signal }) }: RetryOptions) {
  try {
    await run();
  } catch (first) {
    const delay = retryDelay(first);
    if (delay === null || delay > MAX_RETRY_WAIT_MS || !canRetry() || signal.aborted) throw translate(first);
    try {
      await wait(delay);
      await run();
    } catch (second) {
      throw translate(second);
    }
  }
}

const statusOf = (error: unknown) => (error as { status?: number } | null)?.status;

function retryDelay(error: unknown): number | null {
  const status = statusOf(error);
  if (status !== 429 && status !== 503) return null;
  // Google indica la espera en el mensaje: "retryDelay":"22s"
  const seconds = /"retryDelay"\s*:\s*"([\d.]+)s"/.exec((error as Error).message)?.[1];
  return seconds ? Math.ceil(Number(seconds) * 1000) : 2_000;
}

function translate(error: unknown) {
  console.error('Error de Gemini:', statusOf(error) ?? '', (error as Error)?.message);
  return statusOf(error) === 429 ? rateLimited() : modelUnavailable();
}
