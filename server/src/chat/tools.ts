import { z } from 'zod';
import type { Extreme } from '../metrics/availability.js';
import { DEFAULT_MIN_DROP_PCT, type Incident } from '../metrics/incidents.js';
import type { MetricsService } from '../metrics/service.js';
import { dayStart, toLocalIso, weekdayOf } from '../metrics/time.js';
import type { ToolDeclaration } from './model.js';

// Herramientas de solo lectura. El modelo elige cuál usar; las cifras salen de las mismas funciones que el tablero.

const day = z
  .string()
  .refine((value) => dayStart(value) !== null, 'debe ser una fecha AAAA-MM-DD')
  .describe('Día en hora de Colombia, AAAA-MM-DD');
const hour = z.number().int().min(0).max(23);
const range = { desde: day.optional(), hasta: day.optional() };
const ordered = ({ desde, hasta }: { desde?: string; hasta?: string }) => !desde || !hasta || desde <= hasta;
const orderedError = { path: ['desde'], message: 'no puede ser posterior a hasta' };

const NO_DATA = { error: 'No hay datos para ese filtro' };

type Tool = { description: string; schema: z.ZodType; run: (args: unknown) => unknown };

function tool<S extends z.ZodType>(description: string, schema: S, run: (args: z.output<S>) => unknown): Tool {
  return { description, schema, run: (args) => run(schema.parse(args)) };
}

export type Toolbox = { declarations: ToolDeclaration[]; run: (name: string, args: unknown) => unknown };

export function createToolbox(service: MetricsService): Toolbox {
  const tools = new Map<string, Tool>(
    Object.entries({
      resumen_datos: tool(
        'Resumen de todos los datos: rango de fechas, promedio, máximo, mínimo, última lectura, número de caídas, cobertura y calidad de los archivos.',
        z.strictObject({}),
        () => {
          const { period, summary, quality } = service.metrics()!;
          return {
            desde: moment(period.from),
            hasta: moment(period.to),
            promedio: summary.avg,
            maximo: extreme(summary.max),
            minimo: extreme(summary.min),
            ultima_lectura: extreme(summary.last),
            caidas: summary.outages,
            cierres_nocturnos: summary.nightlyClosures,
            cobertura_pct: summary.coveragePct,
            lecturas: summary.readings,
            archivos: quality.files,
            archivos_duplicados: quality.duplicates.length,
            huecos: quality.gaps.length,
          };
        },
      ),
      resumen_por_dia: tool('Promedio, máximo, mínimo y cobertura de cada día. Sirve para saber qué día fue el mejor o el peor.', z.strictObject({}), () =>
        service.days().map((d) => ({
          dia: `${d.weekday} ${d.day}`,
          promedio: d.avg,
          maximo: extreme(d.max),
          minimo: extreme(d.min),
          cobertura_pct: d.coveragePct,
        })),
      ),
      estadistica: tool(
        'Promedio, máximo y mínimo (con su momento) filtrando por fechas, días de la semana y franja horaria. Úsala también para el pico o el punto más bajo de un rango.',
        z
          .strictObject({
            ...range,
            dias_semana: z.array(z.number().int().min(0).max(6)).min(1).max(7).optional().describe('0 = domingo ... 6 = sábado'),
            hora_desde: hour.optional().describe('Hora en que empieza la franja, 0 a 23'),
            hora_hasta: z.number().int().min(1).max(24).optional().describe('Hora en que termina la franja, 1 a 24. De 12 a 2 de la tarde: hora_desde 12 y hora_hasta 14'),
          })
          .refine(ordered, orderedError)
          .refine(({ hora_desde = 0, hora_hasta = 24 }) => hora_desde < hora_hasta, { path: ['hora_desde'], message: 'debe ser anterior a hora_hasta' }),
        ({ hora_desde = 0, hora_hasta = 24, ...args }) => {
          const stats = service.stats(
            { from: args.desde, to: args.hasta },
            { weekdays: args.dias_semana, fromHour: hora_desde, toHour: hora_hasta - 1 },
          );
          if (!stats) return NO_DATA;
          return {
            franja: `${hora_desde}:00 a ${hora_hasta}:00`,
            promedio: stats.avg,
            maximo: extreme(stats.max),
            minimo: extreme(stats.min),
            lecturas: stats.readings,
          };
        },
      ),
      caidas: tool(
        'Caídas reales con inicio, fin, duración, porcentaje y severidad. Aparte, los cierres nocturnos, que son el patrón diario y no una falla.',
        z
          .strictObject({
            ...range,
            minimo_pct: z.number().int().min(5).max(90).optional().describe(`Porcentaje mínimo de caída; por defecto ${DEFAULT_MIN_DROP_PCT}`),
          })
          .refine(ordered, orderedError),
        ({ desde, hasta, minimo_pct }) => {
          const result = service.outages({ from: desde, to: hasta }, minimo_pct);
          if (!result) return NO_DATA;
          const worst = result.outages.reduce<Incident | null>((a, b) => (a && a.dropPct >= b.dropPct ? a : b), null);
          return {
            cantidad: result.outages.length,
            caidas: result.outages.map(incident),
            peor: worst && incident(worst),
            cierres_nocturnos: { cantidad: result.nightlyClosures.length, inicios: result.nightlyClosures.map(({ start }) => moment(start)) },
          };
        },
      ),
      comparar_dias: tool(
        'Compara el promedio de dos días usando solo los minutos que ambos tienen. La diferencia es del día b respecto al día a.',
        z.strictObject({ dia_a: day, dia_b: day }).refine(({ dia_a, dia_b }) => dia_a !== dia_b, { path: ['dia_b'], message: 'debe ser distinto de dia_a' }),
        ({ dia_a, dia_b }) => {
          const result = service.compare(dia_a, dia_b);
          if (!result) return NO_DATA;
          return {
            a: { dia: dia_a, promedio: result.a.avg },
            b: { dia: dia_b, promedio: result.b.avg },
            diferencia: result.diff,
            diferencia_pct: result.diffPct,
            minutos_comparados: result.commonMinutes,
          };
        },
      ),
      patron_horario: tool('Promedio por hora del día (0 a 23). Sirve para saber a qué hora suele haber más o menos tiendas.', z.strictObject(range).refine(ordered, orderedError), ({ desde, hasta }) =>
        service.metrics({ from: desde, to: hasta })?.hours.map(({ hour: hora, avg }) => ({ hora, promedio: avg })) ?? NO_DATA,
      ),
      huecos: tool('Periodos sin lecturas del monitor. Son falta de datos, no caídas.', z.strictObject({}), () =>
        service.metrics()!.quality.gaps.map(({ from, to, minutes }) => ({ desde: moment(from), hasta: moment(to), minutos: minutes })),
      ),
    }),
  );

  return {
    declarations: [...tools].map(([name, { description, schema }]) => ({ name, description, parameters: jsonSchema(schema) })),
    // Un error de argumentos vuelve al modelo como resultado, para que se corrija.
    run: (name, args) => {
      const found = tools.get(name);
      if (!found) return { error: `No existe la herramienta ${name}` };
      try {
        return found.run(args);
      } catch (error) {
        if (!(error instanceof z.ZodError)) throw error;
        return { error: `Argumentos inválidos. ${error.issues.map((i) => `${i.path.join('.')}: ${i.message}`).join('; ')}` };
      }
    },
  };
}

function jsonSchema(schema: z.ZodType) {
  const { $schema: _version, ...rest } = z.toJSONSchema(schema);
  return rest;
}

// Ejemplo: "viernes 2026-02-06 16:01". Incluye el día de la semana para que el modelo no lo deduzca.
const moment = (t: number) => `${weekdayOf(t)} ${toLocalIso(t).slice(0, 16).replace('T', ' ')}`;
const extreme = ({ at, value }: Extreme) => ({ momento: moment(at), tiendas_visibles: value });
const incident = ({ start, end, minutes, level, min, dropPct, severity }: Incident) => ({
  inicio: moment(start),
  fin: moment(end),
  minutos: minutes,
  nivel_previo: level,
  punto_mas_bajo: min,
  tiendas_menos: level - min,
  caida_pct: dropPct,
  severidad: severity,
});
