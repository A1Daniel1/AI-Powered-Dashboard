import type { Reading } from '../src/metrics/minutes.js';

export const MINUTE = 60_000;

// Hora de Colombia, por ejemplo 2026-02-09T20:40.
export const at = (local: string) => Date.parse(`${local}:00-05:00`);

export const flat = (value: number, minutes: number) => Array<number>(minutes).fill(value);

// Una entrada por minuto; si trae varios valores, van cada 10 segundos dentro de ese minuto.
export const series = (startLocal: string, minutes: (number | number[])[]): Reading[] =>
  minutes.flatMap((values, i) =>
    [values].flat().map((v, j) => ({ t: at(startLocal) + i * MINUTE + j * 10_000, v })),
  );

// Un CSV con el formato del monitor. Las horas van como 06:11:20 del 1 de febrero.
export const csv = (cells: Record<string, string | number>, metric = 'synthetic_monitoring_visible_stores') =>
  [
    ['Plot name', 'metric (sf_metric)', 'Value Prefix', 'Value Suffix', ...Object.keys(cells).map(header)].join(','),
    ['NOW', metric, '', '', ...Object.values(cells)].join(','),
  ].join('\n');

const header = (time: string) => (/^\d{2}:\d{2}:\d{2}$/.test(time) ? `Sun Feb 01 2026 ${time} GMT-0500 (hora estándar de Colombia)` : time);
