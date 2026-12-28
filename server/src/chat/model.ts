import { HttpError } from '../http/errors.js';

// Contrato con el modelo. El resto del chat no sabe que es Gemini, y las pruebas usan uno simulado.

export type ToolDeclaration = { name: string; description: string; parameters: unknown };
export type ToolCall = { name: string; args: unknown };

export type Turn =
  | { role: 'user' | 'model'; text: string }
  | { role: 'calls'; raw: unknown } // respuesta original del modelo: Gemini exige recibirla intacta
  | { role: 'results'; results: { name: string; result: unknown }[] };

export type ModelRequest = {
  system: string;
  turns: Turn[];
  tools: ToolDeclaration[];
  onText: (delta: string) => void;
  signal: AbortSignal;
};

export type ModelReply = { calls: ToolCall[]; raw: unknown };
export type ChatModel = (request: ModelRequest) => Promise<ModelReply>;

export const rateLimited = () =>
  new HttpError(429, 'rate_limited', 'Recibí muchas preguntas seguidas. Espera un minuto y vuelve a intentarlo.');
export const modelUnavailable = () =>
  new HttpError(503, 'model_unavailable', 'El asistente no está disponible en este momento. El tablero sigue funcionando.');
