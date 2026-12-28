// Detección de caídas. Las reglas están explicadas en docs/01-requisitos.md.

const MINUTE = 60_000;
const DAY_MINUTES = 1440;
const COLOMBIA_OFFSET = -5 * 60 * MINUTE; // UTC-5 todo el año

const WINDOW_MINUTES = 30;
const MIN_WINDOW_MINUTES = 10; // referencia mínima para poder evaluar
const LEVEL_MINUTES = 3;
const GAP_RESET_MINUTES = 5;
const MERGE_MINUTES = 3;
const RECURRING_TOLERANCE_MINUTES = 60;

export const DEFAULT_MIN_DROP_PCT = 15;

export type Reading = { t: number; v: number }; // t en milisegundos UTC
export type Severity = 'critica' | 'alta' | 'media';
export type IncidentKind = 'caida' | 'cierre_nocturno';

export type Incident = {
  start: number;
  end: number; // fin del último minuto en caída (no incluido)
  minutes: number;
  level: number; // nivel previo: mediana de los 3 minutos anteriores
  min: number;
  dropPct: number;
  severity: Severity;
  kind: IncidentKind;
};

type Drop = Pick<Incident, 'start' | 'end' | 'level' | 'min'>;
type Minute = { t: number; avg: number; min: number };

// Espera las lecturas ordenadas por tiempo y sin repetidas.
export function detectIncidents(readings: Reading[], minDropPct = DEFAULT_MIN_DROP_PCT): Incident[] {
  const events = mergeNear(findDrops(toMinutes(readings), minDropPct))
    .map(describe)
    // La caída se abre contra la mediana de 30 minutos, pero se reporta contra la de 3.
    // Solo cuenta si el porcentaje reportado también llega al umbral.
    .filter((event) => event.dropPct >= minDropPct);
  const totalDays = new Set(readings.map((r) => localDay(r.t))).size;
  return events.map((event) => ({ ...event, kind: isRecurring(event, events, totalDays) ? 'cierre_nocturno' : 'caida' }));
}

function findDrops(minutes: Minute[], minDropPct: number): Drop[] {
  const threshold = minDropPct / 100;
  const drops: Drop[] = [];
  let window: number[] = [];
  let open: (Drop & { prevAvg: number }) | null = null;

  const close = () => {
    if (open) drops.push({ start: open.start, end: open.end, level: open.level, min: open.min });
    open = null;
  };

  let previous: Minute | undefined;
  for (const minute of minutes) {
    if (previous && minute.t - previous.t > GAP_RESET_MINUTES * MINUTE) {
      close();
      window = [];
    }
    previous = minute;

    if (open) {
      const backToLevel = minute.avg >= open.level * (1 - threshold / 2);
      const jumpedBack =
        minute.avg >= open.prevAvg * (1 + threshold / 2) && minute.avg >= open.min + (open.level - open.min) / 2;
      if (!backToLevel && !jumpedBack) {
        open.min = Math.min(open.min, minute.min);
        open.end = minute.t + MINUTE;
        open.prevAvg = minute.avg;
        continue;
      }
      close();
    }

    if (window.length >= MIN_WINDOW_MINUTES) {
      const level = median(window.slice(-LEVEL_MINUTES));
      const belowWindow = minute.avg < median(window) * (1 - threshold);
      const sudden = minute.avg < level * (1 - 0.6 * threshold);
      if (belowWindow && sudden) {
        open = { start: minute.t, end: minute.t + MINUTE, level, min: minute.min, prevAvg: minute.avg };
        continue;
      }
    }
    window.push(minute.avg);
    if (window.length > WINDOW_MINUTES) window.shift();
  }
  close();
  return drops;
}

function mergeNear(drops: Drop[]): Drop[] {
  const merged: Drop[] = [];
  for (const drop of drops) {
    const last = merged.at(-1);
    if (last && drop.start - last.end <= MERGE_MINUTES * MINUTE) {
      last.end = drop.end;
      last.min = Math.min(last.min, drop.min);
    } else {
      merged.push({ ...drop });
    }
  }
  return merged;
}

function describe(drop: Drop): Omit<Incident, 'kind'> {
  const dropPct = Number((((drop.level - drop.min) / drop.level) * 100).toFixed(1));
  return { ...drop, minutes: (drop.end - drop.start) / MINUTE, dropPct, severity: severityOf(dropPct) };
}

function severityOf(dropPct: number): Severity {
  if (dropPct >= 40) return 'critica';
  return dropPct >= 25 ? 'alta' : 'media';
}

// Se repite a la misma hora en al menos 3 días y en el 40 % de los días con datos.
function isRecurring(event: Drop, all: Drop[], totalDays: number): boolean {
  const days = new Set(all.filter((other) => sameTimeOfDay(event.start, other.start)).map((other) => localDay(other.start)));
  return days.size >= 3 && days.size >= totalDays * 0.4;
}

function sameTimeOfDay(a: number, b: number): boolean {
  const diff = Math.abs((a - b) / MINUTE) % DAY_MINUTES;
  return Math.min(diff, DAY_MINUTES - diff) <= RECURRING_TOLERANCE_MINUTES;
}

function toMinutes(readings: Reading[]): Minute[] {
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

const localDay = (t: number) => new Date(t + COLOMBIA_OFFSET).toISOString().slice(0, 10);

function median(values: number[]): number {
  const sorted = [...values].sort((a, b) => a - b);
  return sorted[Math.floor(sorted.length / 2)];
}
