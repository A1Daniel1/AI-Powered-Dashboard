import request from 'supertest';
import { describe, expect, it } from 'vitest';
import { createApp } from '../src/app.js';
import { DATA_DIR } from '../src/config.js';
import { loadDataset } from '../src/data/load.js';
import { createMetricsService } from '../src/metrics/service.js';

// Los 201 CSV del caso, de punta a punta. Son las cifras de docs/01-requisitos.md.
const app = createApp(createMetricsService(loadDataset(DATA_DIR)), null);
const get = async (url: string) => {
  const res = await request(app).get(url);
  return { status: res.status, body: res.body };
};

describe('GET /api/metrics', () => {
  it('resume todos los datos y su calidad', async () => {
    const { status, body } = await get('/api/metrics');
    expect(status).toBe(200);
    expect(body.period).toEqual({ from: '2026-02-01T06:11:20-05:00', to: '2026-02-11T15:00:00-05:00' });
    expect(body.summary).toMatchObject({
      avg: 3_208_767,
      max: { at: '2026-02-06T16:01:10-05:00', value: 6_198_472 },
      last: { at: '2026-02-11T15:00:00-05:00', value: 5_630_566 },
      readings: 67_141,
      coveragePct: 74.96,
      outages: 3,
      nightlyClosures: 10,
    });
    expect(body.quality).toMatchObject({ files: 201, uniqueFiles: 197, skipped: [], repeatedReadings: 535, conflicts: 0, invalidDates: 0, invalidValues: 0 });
    expect(body.quality.duplicates).toHaveLength(4);
    expect(body.quality.gaps).toHaveLength(17);
    expect(body.hours).toHaveLength(24);
  });

  it('da lo mismo para un día que GET /api/days', async () => {
    const { body } = await get('/api/metrics?from=2026-02-10&to=2026-02-10');
    const { body: all } = await get('/api/days');
    const { day: _day, weekday: _weekday, ...expected } = all.days.find((d: { day: string }) => d.day === '2026-02-10');
    expect(body.summary).toMatchObject({ ...expected, outages: 1, nightlyClosures: 1 });
  });
});

describe('GET /api/outages', () => {
  it('da las 3 caídas y aparte los 10 cierres nocturnos', async () => {
    const { body } = await get('/api/outages');
    expect(body.minDrop).toBe(15);
    expect(body.outages).toMatchObject([
      { start: '2026-02-05T21:08:00-05:00', minutes: 7, dropPct: 32.9, severity: 'alta' },
      { start: '2026-02-08T18:32:00-05:00', minutes: 8, dropPct: 41.1, severity: 'critica' },
      { start: '2026-02-10T15:25:00-05:00', level: 5_382_320, min: 1_600_223, minutes: 75, dropPct: 70.3, severity: 'critica' },
    ]);
    expect(body.nightlyClosures).toHaveLength(10);
  });

  it('reconoce el cierre nocturno aunque se pida un solo día, y lo cuenta el día en que empieza', async () => {
    const { body } = await get('/api/outages?from=2026-02-07&to=2026-02-07');
    expect(body.outages).toEqual([]);
    expect(body.nightlyClosures.map((o: { start: string }) => o.start)).toEqual(['2026-02-07T23:03:00-05:00']);
  });

  it.each([
    [30, [32.9, 41.1, 70.3]],
    [40, [41.1, 70.3]],
    [50, [70.3]],
    [80, []],
  ])('con un mínimo de %i %% deja solo las caídas de ese tamaño', async (minDrop, expected) => {
    const { body } = await get(`/api/outages?minDrop=${minDrop}`);
    expect(body.outages.map((o: { dropPct: number }) => o.dropPct)).toEqual(expected);
  });
});

describe('GET /api/series', () => {
  it('usa un punto por minuto en un día y uno cada 10 minutos en todo el rango', async () => {
    const { body: day } = await get('/api/series?from=2026-02-10&to=2026-02-10');
    expect(day.stepMinutes).toBe(1);
    expect(day.points[0].t).toBe('2026-02-10T00:00:00-05:00');
    const { body: all } = await get('/api/series');
    expect(all.stepMinutes).toBe(10);
    expect(all.points.length).toBeLessThan(1_600);
    expect(Math.max(...all.points.map((p: { max: number | null }) => p.max ?? 0))).toBe(6_198_472);
  });
});

describe('GET /api/days', () => {
  it('da los 11 días y no compara si no se pide', async () => {
    const { body } = await get('/api/days');
    expect(body.days).toHaveLength(11);
    expect(body).not.toHaveProperty('comparison');
  });

  it('compara dos días', async () => {
    const { body } = await get('/api/days?compare=2026-02-09,2026-02-10');
    expect(body.comparison).toMatchObject({
      a: { day: '2026-02-09', avg: 3_064_022 },
      b: { day: '2026-02-10', avg: 3_202_499 },
      diffPct: 4.5,
      commonMinutes: 1075,
    });
  });
});

describe('errores', () => {
  it.each([
    ['/api/metrics?from=2026-02-30', 'from: debe ser una fecha válida'],
    ['/api/metrics?from=ayer', 'from: debe ser una fecha válida'],
    ['/api/metrics?from=', 'from: debe ser una fecha válida'],
    ['/api/metrics?from=2026-02-01&from=2026-02-02', 'from: debe aparecer una sola vez'],
    ['/api/metrics?from=2026-02-10&to=2026-02-01', 'from: no puede ser posterior a to'],
    ['/api/metrics?desde=2026-02-10', 'desde'],
    ['/api/series?paso=1', 'paso'],
    ['/api/outages?minDrop=4', 'minDrop: debe ser un número entero de 5 a 90'],
    ['/api/outages?minDrop=mucho', 'minDrop: debe ser un número entero de 5 a 90'],
    ['/api/days?compare=2026-02-09', 'compare: debe traer dos fechas'],
    ['/api/days?compare=2026-02-09,x', 'debe ser una fecha válida'],
    ['/api/days?compare=2026-02-09,2026-02-09', 'compare: debe traer dos días distintos'],
  ])('%s responde 400 y explica el problema', async (url, message) => {
    const { status, body } = await get(url);
    expect(status).toBe(400);
    expect(body.error.code).toBe('validation');
    expect(body.error.message).toContain(message);
  });

  it.each(['/api/metrics?from=2026-03-01', '/api/outages?to=2025-01-01', '/api/days?compare=2026-02-09,2026-03-01'])(
    '%s responde 404 porque no hay datos',
    async (url) => {
      const { status, body } = await get(url);
      expect(status).toBe(404);
      expect(body.error.code).toBe('no_data');
    },
  );
});
