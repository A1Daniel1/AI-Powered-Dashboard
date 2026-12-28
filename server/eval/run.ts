import { setTimeout as sleep } from 'node:timers/promises';
import { runChat } from '../src/chat/chat.js';
import { createGeminiModel } from '../src/chat/gemini.js';
import { createToolbox } from '../src/chat/tools.js';
import { config, DATA_DIR } from '../src/config.js';
import { loadDataset } from '../src/data/load.js';
import { createMetricsService } from '../src/metrics/service.js';
import { evalCases, type Answer } from './cases.js';

// Mide el chatbot con el Gemini real: npm run eval
const PAUSE_MS = 5_000; // el plan gratuito de Gemini limita las solicitudes por minuto

if (!config.geminiApiKey) {
  console.error('Falta GEMINI_API_KEY en .env: la evaluación usa el modelo real.');
  process.exit(1);
}

const service = createMetricsService(loadDataset(DATA_DIR));
const model = createGeminiModel(config.geminiApiKey, config.geminiModel);
const toolbox = createToolbox(service);
const cases = evalCases(service);
const latencies: number[] = [];
let passed = 0;

console.log(`Modelo: ${config.geminiModel}\n`);
for (const [i, { name, question, check }] of cases.entries()) {
  if (i > 0) await sleep(PAUSE_MS);
  const answer: Answer = { text: '', tools: [] };
  const start = performance.now();
  let failures: string[];
  try {
    await runChat({
      model,
      toolbox,
      question,
      history: [],
      signal: AbortSignal.timeout(50_000),
      emit: (event) => {
        if (event.type === 'text') answer.text += event.delta;
        if (event.type === 'done') answer.tools = event.tools;
      },
    });
    latencies.push(performance.now() - start);
    failures = check(answer);
  } catch (error) {
    failures = [`error: ${(error as Error).message}`];
  }
  if (failures.length === 0) passed += 1;
  console.log(`${failures.length === 0 ? 'OK   ' : 'FALLA'} ${name} (${((performance.now() - start) / 1000).toFixed(1)} s)`);
  console.log(`      ${question}`);
  console.log(`      ${answer.text.trim().replace(/\s+/g, ' ') || '(sin respuesta)'}`);
  console.log(`      Consultas: ${answer.tools.join(', ') || 'ninguna'}`);
  for (const failure of failures) console.log(`      - ${failure}`);
}

const seconds = (ms: number) => `${(ms / 1000).toFixed(1)} s`;
console.log(`\nExactitud: ${passed}/${cases.length} (${Math.round((passed / cases.length) * 100)} %)`);
if (latencies.length > 0) {
  console.log(`Latencia: promedio ${seconds(latencies.reduce((a, b) => a + b, 0) / latencies.length)}, máxima ${seconds(Math.max(...latencies))}`);
}
process.exitCode = passed === cases.length ? 0 : 1;
