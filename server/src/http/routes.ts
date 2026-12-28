import { Router } from 'express';
import { z } from 'zod';
import { DEFAULT_MIN_DROP_PCT, type Incident } from '../metrics/incidents.js';
import type { MetricsService } from '../metrics/service.js';
import { dayStart, toLocalIso } from '../metrics/time.js';
import { HttpError } from './errors.js';

z.config(z.locales.es());

const day = z
  .string('debe aparecer una sola vez, como AAAA-MM-DD')
  .refine((value) => dayStart(value) !== null, 'debe ser una fecha válida con formato AAAA-MM-DD');

const rangeFields = { from: day.optional(), to: day.optional() };
const ordered = ({ from, to }: { from?: string; to?: string }) => !from || !to || from <= to;
const orderedError = { path: ['from'], message: 'no puede ser posterior a to' };

// Objetos estrictos: un parámetro mal escrito da error en vez de ignorarse en silencio.
const rangeQuery = z.strictObject(rangeFields).refine(ordered, orderedError);

const MIN_DROP_ERROR = 'debe ser un número entero de 5 a 90';
const outagesQuery = z
  .strictObject({
    ...rangeFields,
    minDrop: z
      .string(MIN_DROP_ERROR)
      .regex(/^\d{1,2}$/, MIN_DROP_ERROR)
      .transform(Number)
      .refine((value) => value >= 5 && value <= 90, MIN_DROP_ERROR)
      .default(DEFAULT_MIN_DROP_PCT),
  })
  .refine(ordered, orderedError);

const daysQuery = z.strictObject({
  compare: z
    .string('debe aparecer una sola vez, con dos fechas separadas por coma')
    .transform((value) => value.split(','))
    .pipe(z.tuple([day, day], 'debe traer dos fechas separadas por coma'))
    .refine(([a, b]) => a !== b, 'debe traer dos días distintos')
    .optional(),
});

export function apiRoutes(service: MetricsService): Router {
  const router = Router();

  router.get('/metrics', (req, res) => {
    const { period, summary, hours, quality } = found(service.metrics(rangeQuery.parse(req.query)));
    res.json({
      period: periodJson(period),
      summary: { ...summary, max: extremeJson(summary.max), min: extremeJson(summary.min), last: extremeJson(summary.last) },
      hours,
      // Describe todos los archivos cargados, aunque se pida un rango.
      quality: { ...quality, gaps: quality.gaps.map((gap) => ({ ...gap, ...periodJson(gap) })) },
    });
  });

  router.get('/outages', (req, res) => {
    const { minDrop, ...range } = outagesQuery.parse(req.query);
    const result = found(service.outages(range, minDrop));
    res.json({
      period: periodJson(result.period),
      minDrop,
      outages: result.outages.map(incidentJson),
      nightlyClosures: result.nightlyClosures.map(incidentJson),
    });
  });

  router.get('/series', (req, res) => {
    const { period, stepMinutes, points } = found(service.series(rangeQuery.parse(req.query)));
    res.json({ period: periodJson(period), stepMinutes, points: points.map((point) => ({ ...point, t: toLocalIso(point.t) })) });
  });

  router.get('/days', (req, res) => {
    const { compare } = daysQuery.parse(req.query);
    const days = service.days().map((summary) => ({ ...summary, max: extremeJson(summary.max), min: extremeJson(summary.min) }));
    if (!compare) {
      res.json({ days });
      return;
    }
    const missing = compare.find((wanted) => !days.some((summary) => summary.day === wanted));
    if (missing) throw new HttpError(404, 'no_data', `No hay datos del ${missing}`);
    const comparison = service.compare(...compare);
    if (!comparison) throw new HttpError(404, 'no_data', 'Esos días no tienen horas en común para comparar');
    res.json({ days, comparison });
  });

  return router;
}

function found<T>(result: T | null): T {
  if (result === null) throw new HttpError(404, 'no_data', 'No hay datos en ese rango de fechas');
  return result;
}

const periodJson = ({ from, to }: { from: number; to: number }) => ({ from: toLocalIso(from), to: toLocalIso(to) });
const extremeJson = ({ at, value }: { at: number; value: number }) => ({ at: toLocalIso(at), value });
const incidentJson = ({ kind: _kind, start, end, ...rest }: Incident) => ({ start: toLocalIso(start), end: toLocalIso(end), ...rest });
