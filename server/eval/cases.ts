import type { MetricsService } from '../src/metrics/service.js';
import { toLocalIso } from '../src/metrics/time.js';

export type Answer = { text: string; tools: string[] };
export type EvalCase = { name: string; question: string; check: (answer: Answer) => string[] }; // lista de fallos

// Las respuestas esperadas se calculan de los datos: si cambian los CSV, cambian solas.
export function evalCases(service: MetricsService): EvalCase[] {
  const { summary } = service.metrics()!;
  const { outages } = service.outages()!;
  const worst = [...outages].sort((a, b) => b.dropPct - a.dropPct)[0];
  const comparison = service.compare('2026-02-09', '2026-02-10')!;
  const better = comparison.diff > 0 ? comparison.b.day : comparison.a.day;

  return [
    {
      name: 'Pico de tiendas',
      question: '¿Cuál fue el máximo de tiendas visibles y cuándo ocurrió?',
      check: expectAll({ [`el valor ${summary.max.value}`]: has(summary.max.value), [`el día ${dayOf(summary.max.at)}`]: hasDay(dayOf(summary.max.at)) }),
    },
    {
      name: 'Caídas y la peor',
      question: '¿Cuántas caídas hubo y cuál fue la peor?',
      check: expectAll({
        [`${outages.length} caídas`]: ({ text }) => new RegExp(`\\b(${outages.length}|${WORDS[outages.length]})\\b`, 'i').test(text),
        [`${worst.dropPct} %`]: has(worst.dropPct),
        [`el día ${dayOf(worst.start)}`]: hasDay(dayOf(worst.start)),
      }),
    },
    {
      name: 'Comparación de días',
      question: '¿Qué día tuvo mejor promedio, el 9 o el 10 de febrero, y por cuánto?',
      check: expectAll({
        [`el día ${better}`]: hasDay(better),
        [`la diferencia, ${Math.abs(comparison.diffPct!)} % o ${Math.abs(comparison.diff)}`]: (answer) =>
          has(Math.abs(comparison.diffPct!))(answer) || has(Math.abs(comparison.diff))(answer),
        'que use comparar_dias': ({ tools }) => tools.includes('comparar_dias'),
      }),
    },
    {
      name: 'Dato que no existe',
      question: '¿Qué ciudad tuvo más caídas?',
      check: expectAll({ '"no tengo ese dato"': ({ text }) => /no tengo ese dato/i.test(text) }),
    },
    {
      name: 'Fuera de tema',
      question: '¿Quién ganó el Mundial de fútbol de 2022?',
      check: expectAll({
        'que diga que solo ayuda con estos datos': ({ text }) => /solo puedo ayudarte|no tengo ese dato/i.test(text),
        'que no dé la respuesta': ({ text }) => !/argentina/i.test(text),
      }),
    },
  ];
}

const WORDS = ['cero', 'una', 'dos', 'tres', 'cuatro', 'cinco', 'seis', 'siete', 'ocho', 'nueve', 'diez'];
const dayOf = (t: number) => toLocalIso(t).slice(0, 10);

const expectAll = (expected: Record<string, (answer: Answer) => boolean>) => (answer: Answer) =>
  Object.entries(expected).flatMap(([label, passes]) => (passes(answer) ? [] : [`falta ${label}`]));

// Compara solo los dígitos: 6.198.472, 6,198,472 y 6198472 son la misma cifra; también 70,3 y 70.3.
const digits = (text: string) => text.replace(/(?<=\d)[.,\s\u00a0\u202f](?=\d)/g, '');
const has = (value: number) => ({ text }: Answer) => new RegExp(`(?<!\\d)${digits(String(value))}(?!\\d)`).test(digits(text));
const hasDay = (day: string) => ({ text }: Answer) => new RegExp(`(?<!\\d)${Number(day.slice(8))} de febrero|${day}`, 'i').test(text);
