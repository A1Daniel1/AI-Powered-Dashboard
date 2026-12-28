import type { Dataset } from '../data/dataset.js';
import { byDay, byHour, compareDays, inPeriod, inTimeFilter, summarize, type Period, type TimeFilter } from './availability.js';
import { DEFAULT_MIN_DROP_PCT, detectIncidents, type Incident } from './incidents.js';
import { stepMinutesFor, toSeries } from './series.js';
import { DAY, dayStart } from './time.js';

export type DayRange = { from?: string; to?: string }; // AAAA-MM-DD, ambos días incluidos
export type MetricsService = ReturnType<typeof createMetricsService>;

// Une los datos con las funciones de métricas. Los datos no cambian, así que lo general se calcula una sola vez.
export function createMetricsService({ readings, quality }: Dataset) {
  if (readings.length === 0) throw new Error('No hay lecturas para calcular métricas');
  const full: Period = { from: readings[0].t, to: readings[readings.length - 1].t };
  const incidentsByThreshold = new Map<number, Incident[]>();

  const periodOf = ({ from, to }: DayRange): Period => ({
    from: from === undefined ? full.from : Math.max(full.from, dayStart(from)!),
    to: to === undefined ? full.to : Math.min(full.to, dayStart(to)! + DAY - 1),
  });

  const detect = (threshold: number) => {
    let incidents = incidentsByThreshold.get(threshold);
    if (!incidents) {
      incidents = detectIncidents(readings, threshold);
      incidentsByThreshold.set(threshold, incidents);
    }
    return incidents;
  };

  // Se detecta sobre todos los datos y después se filtra: el cierre nocturno necesita varios días para reconocerse.
  // Un mínimo mayor al normal solo filtra el porcentaje reportado. Si también subiera el de detección, se perderían
  // caídas grandes que empiezan por tramos, como la de 70,3 % del 10 de febrero.
  const outagesIn = (period: Period, minDropPct: number) => {
    const own = detect(Math.min(minDropPct, DEFAULT_MIN_DROP_PCT)).filter(
      // Cada caída pertenece al día en que empieza, para no contarla dos veces si cruza la medianoche.
      ({ start, dropPct }) => start >= period.from && start <= period.to && dropPct >= minDropPct,
    );
    return {
      outages: own.filter(({ kind }) => kind === 'caida'),
      nightlyClosures: own.filter(({ kind }) => kind === 'cierre_nocturno'),
    };
  };

  const compute = (period: Period) => {
    const own = inPeriod(readings, period);
    const summary = summarize(own, period);
    if (!summary) return null;
    const last = own[own.length - 1];
    const { outages, nightlyClosures } = outagesIn(period, DEFAULT_MIN_DROP_PCT);
    return {
      period,
      summary: { ...summary, last: { at: last.t, value: last.v }, outages: outages.length, nightlyClosures: nightlyClosures.length },
      hours: byHour(own, period),
      quality,
    };
  };

  const overall = compute(full)!;
  const days = byDay(readings, full);
  const fullSeries = toSeries(readings, stepMinutesFor(full.to - full.from));

  return {
    // null si el rango no tiene lecturas.
    metrics: (range: DayRange = {}) => (range.from || range.to ? compute(periodOf(range)) : overall),
    outages: (range: DayRange = {}, minDropPct = DEFAULT_MIN_DROP_PCT) => {
      const period = periodOf(range);
      return inPeriod(readings, period).length === 0 ? null : { period, minDropPct, ...outagesIn(period, minDropPct) };
    },
    series: (range: DayRange = {}) => {
      if (!range.from && !range.to) return { period: full, ...fullSeries };
      const period = periodOf(range);
      const own = inPeriod(readings, period);
      return own.length === 0 ? null : { period, ...toSeries(own, stepMinutesFor(period.to - period.from)) };
    },
    // Promedio y extremos de las lecturas que cumplen el filtro; null si ninguna lo cumple.
    stats: (range: DayRange, filter: TimeFilter) => {
      const period = periodOf(range);
      const summary = summarize(inTimeFilter(inPeriod(readings, period), filter), period);
      if (!summary) return null;
      const { avg, max, min, readings: count } = summary;
      return { avg, max, min, readings: count };
    },
    days: () => days,
    compare: (dayA: string, dayB: string) => compareDays(readings, dayA, dayB),
  };
}
