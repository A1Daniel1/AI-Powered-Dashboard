import { toMinutes, type Reading } from './minutes.js';
import { DAY, dayStart, HOUR, localDay, localHour, MINUTE, weekdayIndex, weekdayOf } from './time.js';

// "Disponibilidad" es la cantidad de tiendas visibles: los datos no traen el total para calcular un porcentaje.

const STEP = 10_000; // el monitor registra una lectura cada 10 segundos

export type Period = { from: number; to: number }; // ambos extremos incluidos
export type Extreme = { at: number; value: number };
export type Summary = { avg: number; max: Extreme; min: Extreme; readings: number; coveragePct: number };
export type DaySummary = Summary & { day: string; weekday: string };
export type HourSummary = { hour: number; avg: number | null; max: number | null; min: number | null; readings: number; coveragePct: number };
export type DayComparison = {
  a: { day: string; avg: number };
  b: { day: string; avg: number };
  diff: number; // b - a
  diffPct: number | null; // respecto a a
  commonMinutes: number;
  hours: { hour: number; a: number; b: number; diffPct: number | null; commonMinutes: number }[];
};

export const inPeriod = (readings: Reading[], { from, to }: Period) => readings.filter(({ t }) => t >= from && t <= to);

export type TimeFilter = { weekdays?: number[]; fromHour?: number; toHour?: number }; // 0 = domingo; horas incluidas

export const inTimeFilter = (readings: Reading[], { weekdays, fromHour = 0, toHour = 23 }: TimeFilter) =>
  readings.filter(({ t }) => {
    const hour = localHour(t);
    return hour >= fromHour && hour <= toHour && (!weekdays || weekdays.includes(weekdayIndex(t)));
  });

// La cobertura compara las lecturas que hay con las que debería haber en el periodo.
export function summarize(readings: Reading[], period: Period): Summary | null {
  if (readings.length === 0) return null;
  let sum = 0;
  let max = readings[0];
  let min = readings[0];
  for (const reading of readings) {
    sum += reading.v;
    if (reading.v > max.v) max = reading;
    if (reading.v < min.v) min = reading;
  }
  const expected = Math.floor((period.to - period.from) / STEP) + 1;
  return {
    avg: Math.round(sum / readings.length),
    max: { at: max.t, value: max.v },
    min: { at: min.t, value: min.v },
    readings: readings.length,
    coveragePct: percent(readings.length, expected),
  };
}

export function byDay(readings: Reading[], period: Period): DaySummary[] {
  return [...groupBy(readings, ({ t }) => localDay(t))].map(([day, own]) => {
    const start = dayStart(day)!;
    const dayPeriod = { from: Math.max(start, period.from), to: Math.min(start + DAY - STEP, period.to) };
    return { day, weekday: weekdayOf(start), ...summarize(own, dayPeriod)! };
  });
}

// Las 24 horas del día; las que no tienen lecturas van en null, no en cero.
export function byHour(readings: Reading[], period: Period): HourSummary[] {
  const expected = Array<number>(24).fill(0);
  for (let t = period.from; t <= period.to; t += STEP) expected[localHour(t)] += 1;
  const groups = groupBy(readings, ({ t }) => localHour(t));
  return expected.map((count, hour) => {
    const own = summarize(groups.get(hour) ?? [], period);
    return {
      hour,
      avg: own?.avg ?? null,
      max: own?.max.value ?? null,
      min: own?.min.value ?? null,
      readings: own?.readings ?? 0,
      coveragePct: percent(own?.readings ?? 0, count),
    };
  });
}

// Usa solo los minutos que ambos días tienen: comparar un día completo con uno a medias daría una diferencia falsa.
export function compareDays(readings: Reading[], dayA: string, dayB: string): DayComparison | null {
  const minutesOf = (day: string) => {
    const start = dayStart(day)!;
    const own = inPeriod(readings, { from: start, to: start + DAY - 1 });
    return new Map(toMinutes(own).map(({ t, avg }) => [(t - start) / MINUTE, avg]));
  };
  const minutesA = minutesOf(dayA);
  const minutesB = minutesOf(dayB);
  const common = [...minutesA.keys()].filter((minute) => minutesB.has(minute));
  if (common.length === 0) return null;

  const averages = (minutes: number[]) => {
    const a = mean(minutes.map((minute) => minutesA.get(minute)!));
    const b = mean(minutes.map((minute) => minutesB.get(minute)!));
    return { a: Math.round(a), b: Math.round(b), diffPct: a === 0 ? null : round((b / a - 1) * 100, 1), commonMinutes: minutes.length };
  };
  const total = averages(common);
  return {
    a: { day: dayA, avg: total.a },
    b: { day: dayB, avg: total.b },
    diff: total.b - total.a,
    diffPct: total.diffPct,
    commonMinutes: total.commonMinutes,
    hours: [...groupBy(common, (minute) => Math.floor((minute * MINUTE) / HOUR))].map(([hour, minutes]) => ({ hour, ...averages(minutes) })),
  };
}

function groupBy<T, K>(items: T[], keyOf: (item: T) => K): Map<K, T[]> {
  const groups = new Map<K, T[]>();
  for (const item of items) {
    const key = keyOf(item);
    const group = groups.get(key);
    if (group) group.push(item);
    else groups.set(key, [item]);
  }
  return groups;
}

const mean = (values: number[]) => values.reduce((sum, value) => sum + value, 0) / values.length;
const round = (value: number, decimals: number) => Number(value.toFixed(decimals));
const percent = (part: number, total: number) => (total === 0 ? 0 : round((part / total) * 100, 2));
