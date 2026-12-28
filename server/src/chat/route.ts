import type { RequestHandler } from 'express';
import { z } from 'zod';
import { HttpError } from '../http/errors.js';
import type { MetricsService } from '../metrics/service.js';
import { runChat, type ChatEvent } from './chat.js';
import { modelUnavailable, type ChatModel } from './model.js';
import { createToolbox } from './tools.js';

export const MAX_QUESTION_LENGTH = 500;
const MAX_HISTORY = 8;
const TIMEOUT_MS = 50_000; // menos que el máximo de la función en Vercel (60 s)

const bodySchema = z.strictObject({
  question: z
    .string('debe ser un texto')
    .trim()
    .min(1, 'escribe una pregunta')
    .max(MAX_QUESTION_LENGTH, `la pregunta puede tener hasta ${MAX_QUESTION_LENGTH} caracteres`),
  history: z
    .array(z.strictObject({ role: z.enum(['user', 'model']), text: z.string().min(1).max(4_000) }))
    .max(MAX_HISTORY, `hasta ${MAX_HISTORY} mensajes`)
    .default([]),
});

type StreamEvent = ChatEvent | { type: 'error'; code: string; message: string };

// Responde con Server-Sent Events. Un error antes del primer evento sale como error HTTP normal; después, como evento.
export function chatRoute(service: MetricsService, model: ChatModel | null): RequestHandler {
  const toolbox = createToolbox(service);

  return async (req, res) => {
    const { question, history } = bodySchema.parse(req.body);
    if (!model) throw new HttpError(503, 'chat_not_configured', 'El asistente no está configurado: falta la llave de Gemini en el servidor.');

    const disconnected = new AbortController();
    res.on('close', () => disconnected.abort());
    const signal = AbortSignal.any([disconnected.signal, AbortSignal.timeout(TIMEOUT_MS)]);

    const send = (event: StreamEvent) => {
      if (!res.headersSent) {
        res.set({ 'Content-Type': 'text/event-stream; charset=utf-8', 'Cache-Control': 'no-cache, no-transform', 'X-Accel-Buffering': 'no' });
      }
      res.write(`data: ${JSON.stringify(event)}\n\n`);
    };

    try {
      await runChat({ model, toolbox, question, history, emit: send, signal });
    } catch (error) {
      if (disconnected.signal.aborted) return;
      if (!(error instanceof HttpError)) console.error(error);
      const known = error instanceof HttpError ? error : modelUnavailable();
      if (!res.headersSent) throw known;
      send({ type: 'error', code: known.code, message: known.message });
    }
    res.end();
  };
}
