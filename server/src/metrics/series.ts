import type { Reading } from './minutes.js';
import { DAY, MINUTE } from './time.js';

export type SeriesPoint = { t: number; avg: number | null; min: number | null; max: number | null };
export type Series = { stepMinutes: number; points: SeriesPoint[] };

// Hasta dos días, un punto por minuto; en rangos más largos, uno cada 10 minutos (unos 1.500 en total).
export const stepMinutesFor = (durationMs: number) => (durationMs <= 2 * DAY ? 1 : 10);

// Donde faltan datos agrega un punto en null para que el gráfico corte la línea en vez de unir los extremos.
export function toSeries(readings: Reading[], stepMinutes: number): Series {
  const step = stepMinutes * MINUTE;
  const points: SeriesPoint[] = [];
  let sum = 0;
  let count = 0;
  let current: { t: number; avg: number; min: number; max: number } | undefined;
  for (const { t, v } of readings) {
    const start = Math.floor(t / step) * step;
    if (current?.t !== start) {
      if (current && start - current.t > step) points.push({ t: current.t + step, avg: null, min: null, max: null });
      current = { t: start, avg: v, min: v, max: v };
      points.push(current);
      sum = 0;
      count = 0;
    }
    sum += v;
    count += 1;
    current.avg = Math.round(sum / count);
    current.min = Math.min(current.min, v);
    current.max = Math.max(current.max, v);
  }
  return { stepMinutes, points };
}
