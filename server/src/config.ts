import dotenv from 'dotenv';
import path from 'node:path';
import { z } from 'zod';

// Funciona igual desde src/ (desarrollo) y dist/ (producción): ambas cuelgan de server/.
export const ROOT = path.resolve(import.meta.dirname, '..', '..');
export const DATA_DIR = path.join(ROOT, 'server', 'data', 'caso');

dotenv.config({ path: path.join(ROOT, '.env'), quiet: true });

// En .env una variable vacía (PORT=) equivale a no definirla.
const emptyAsUndefined = (value: unknown) => (value === '' ? undefined : value);

const schema = z.object({
  PORT: z.preprocess(emptyAsUndefined, z.coerce.number().int().min(1).max(65535).default(3000)),
  GEMINI_API_KEY: z.preprocess(emptyAsUndefined, z.string().trim().optional()),
  GEMINI_MODEL: z.preprocess(emptyAsUndefined, z.string().trim().default('gemini-3.5-flash-lite')),
});

const parsed = schema.safeParse(process.env);
if (!parsed.success) {
  throw new Error(`Configuración inválida en .env:\n${z.prettifyError(parsed.error)}`);
}

export const config = {
  port: parsed.data.PORT,
  geminiApiKey: parsed.data.GEMINI_API_KEY,
  geminiModel: parsed.data.GEMINI_MODEL,
};
