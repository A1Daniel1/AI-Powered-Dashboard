import { createHash } from 'node:crypto';
import type { Reading } from '../metrics/minutes.js';
import { MINUTE } from '../metrics/time.js';
import { parseCsv } from './parse.js';

export type SourceFile = { name: string; content: string };
export type Gap = { from: number; to: number; minutes: number };

export type Quality = {
  files: number;
  uniqueFiles: number;
  duplicates: { file: string; sameAs: string }[];
  skipped: { file: string; reason: string }[];
  readings: number;
  repeatedReadings: number; // misma hora y mismo valor en dos archivos
  conflicts: number; // misma hora con valores distintos: se conserva el primero
  invalidDates: number;
  invalidValues: number;
  gaps: Gap[];
};

export type Dataset = { readings: Reading[]; quality: Quality };

// Une los archivos en una sola serie ordenada y sin repetidos.
export function buildDataset(files: SourceFile[]): Dataset {
  const fileByHash = new Map<string, string>();
  const valueByTime = new Map<number, number>();
  const quality: Quality = {
    files: files.length,
    uniqueFiles: 0,
    duplicates: [],
    skipped: [],
    readings: 0,
    repeatedReadings: 0,
    conflicts: 0,
    invalidDates: 0,
    invalidValues: 0,
    gaps: [],
  };

  // Orden fijo por nombre: el resultado no depende de cómo liste la carpeta el sistema.
  for (const { name, content } of [...files].sort((a, b) => (a.name < b.name ? -1 : 1))) {
    const hash = createHash('sha256').update(content.replace(/\r\n/g, '\n')).digest('hex');
    const sameAs = fileByHash.get(hash);
    if (sameAs !== undefined) {
      quality.duplicates.push({ file: name, sameAs });
      continue;
    }
    fileByHash.set(hash, name);

    try {
      const parsed = parseCsv(content);
      quality.uniqueFiles += 1;
      quality.invalidDates += parsed.invalidDates;
      quality.invalidValues += parsed.invalidValues;
      for (const { t, v } of parsed.readings) {
        const known = valueByTime.get(t);
        if (known === undefined) valueByTime.set(t, v);
        else if (known === v) quality.repeatedReadings += 1;
        else quality.conflicts += 1;
      }
    } catch (error) {
      quality.skipped.push({ file: name, reason: (error as Error).message });
    }
  }

  const readings = [...valueByTime].map(([t, v]) => ({ t, v })).sort((a, b) => a.t - b.t);
  quality.readings = readings.length;
  quality.gaps = findGaps(readings);
  return { readings, quality };
}

// Más de 60 segundos sin lecturas es falta de datos, no una caída.
function findGaps(readings: Reading[]): Gap[] {
  const gaps: Gap[] = [];
  for (let i = 1; i < readings.length; i++) {
    const from = readings[i - 1].t;
    const to = readings[i].t;
    if (to - from > MINUTE) gaps.push({ from, to, minutes: Math.round((to - from) / MINUTE) });
  }
  return gaps;
}
