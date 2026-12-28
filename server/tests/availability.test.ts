import { describe, expect, it } from 'vitest';
import { byDay, byHour, compareDays, summarize } from '../src/metrics/availability.js';
import type { Reading } from '../src/metrics/minutes.js';
import { toSeries } from '../src/metrics/series.js';
import { at, flat, series } from './helpers.js';

const periodOf = (readings: Reading[]) => ({ from: readings[0].t, to: readings[readings.length - 1].t });

describe('summarize', () => {
  it('da promedio, extremos con su hora y cobertura', () => {
    const readings = series('2026-02-01T10:00', [[10, 20, 60]]);
    const period = { from: at('2026-02-01T10:00'), to: at('2026-02-01T10:00') + 50_000 }; // espera 6 lecturas
    expect(summarize(readings, period)).toEqual({
      avg: 30,
      max: { at: readings[2].t, value: 60 },
      min: { at: readings[0].t, value: 10 },
      readings: 3,
      coveragePct: 50,
    });
  });

  it('da null sin lecturas', () => expect(summarize([], { from: 0, to: 1 })).toBeNull());
});

it('byDay separa los días a la medianoche de Colombia', () => {
  const readings = series('2026-02-01T23:59', [100, 300]);
  expect(byDay(readings, periodOf(readings))).toMatchObject([
    { day: '2026-02-01', weekday: 'domingo', avg: 100 },
    { day: '2026-02-02', weekday: 'lunes', avg: 300 },
  ]);
});

it('byHour junta la misma hora de varios días y deja en null las horas sin lecturas', () => {
  const readings = [...series('2026-02-01T10:00', [100]), ...series('2026-02-02T10:30', [300])];
  const hours = byHour(readings, periodOf(readings));
  expect(hours).toHaveLength(24);
  expect(hours[10]).toMatchObject({ hour: 10, avg: 200, min: 100, max: 300, readings: 2 });
  expect(hours[3]).toEqual({ hour: 3, avg: null, max: null, min: null, readings: 0, coveragePct: 0 });
});

describe('compareDays', () => {
  it('compara solo los minutos que tienen ambos días', () => {
    const readings = [
      ...series('2026-02-01T10:00', [...flat(1, 60), ...flat(200, 60)]), // de 10 a 12
      ...series('2026-02-02T11:00', [...flat(250, 60), ...flat(9999, 60)]), // de 11 a 13
    ];
    expect(compareDays(readings, '2026-02-01', '2026-02-02')).toEqual({
      a: { day: '2026-02-01', avg: 200 },
      b: { day: '2026-02-02', avg: 250 },
      diff: 50,
      diffPct: 25,
      commonMinutes: 60,
      hours: [{ hour: 11, a: 200, b: 250, diffPct: 25, commonMinutes: 60 }],
    });
  });

  it('da null sin minutos en común y no divide por cero', () => {
    const readings = [...series('2026-02-01T10:00', [0]), ...series('2026-02-02T10:00', [5]), ...series('2026-02-03T11:00', [5])];
    expect(compareDays(readings, '2026-02-01', '2026-02-03')).toBeNull();
    expect(compareDays(readings, '2026-02-01', '2026-02-02')).toMatchObject({ diff: 5, diffPct: null });
  });
});

describe('toSeries', () => {
  it('agrupa por paso y corta la línea donde faltan datos', () => {
    const readings = [...series('2026-02-01T10:00', [[10, 20], 30]), ...series('2026-02-01T10:05', [40])];
    const t = readings[0].t;
    expect(toSeries(readings, 1)).toEqual({
      stepMinutes: 1,
      points: [
        { t, avg: 15, min: 10, max: 20 },
        { t: t + 60_000, avg: 30, min: 30, max: 30 },
        { t: t + 120_000, avg: null, min: null, max: null },
        { t: t + 300_000, avg: 40, min: 40, max: 40 },
      ],
    });
  });
});
