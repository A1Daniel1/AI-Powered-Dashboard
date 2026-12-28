import { MINUTE } from './time.js';

export type Reading = { t: number; v: number }; // t en milisegundos UTC
export type Minute = { t: number; avg: number; min: number };

// Agrupa por minuto. Espera las lecturas ordenadas por tiempo.
export function toMinutes(readings: Reading[]): Minute[] {
  const minutes: Minute[] = [];
  let sum = 0;
  let count = 0;
  for (const { t, v } of readings) {
    const start = Math.floor(t / MINUTE) * MINUTE;
    let current = minutes.at(-1);
    if (current?.t !== start) {
      current = { t: start, avg: v, min: v };
      minutes.push(current);
      sum = 0;
      count = 0;
    }
    sum += v;
    count += 1;
    current.avg = sum / count;
    current.min = Math.min(current.min, v);
  }
  return minutes;
}
