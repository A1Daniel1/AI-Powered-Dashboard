import { describe, expect, it } from 'vitest';
import { buildDataset } from '../src/data/dataset.js';
import { loadDataset } from '../src/data/load.js';
import { parseCsv, parseHeaderDate } from '../src/data/parse.js';
import { at, csv } from './helpers.js';

const T0 = at('2026-02-01T06:11');

describe('parseHeaderDate', () => {
  it('convierte la fecha según su zona horaria', () => {
    expect(parseHeaderDate('Sun Feb 01 2026 06:11:20 GMT-0500 (hora estándar de Colombia)')).toBe(Date.UTC(2026, 1, 1, 11, 11, 20));
    expect(parseHeaderDate('Sun Feb 01 2026 06:11:20 GMT+0000')).toBe(Date.UTC(2026, 1, 1, 6, 11, 20));
  });

  it.each(['', 'total', '2026-02-01', 'Mon Feb 30 2026 06:11:20 GMT-0500', 'Sun Feb 01 2026 25:11:20 GMT-0500', 'Sun Foo 01 2026 06:11:20 GMT-0500'])(
    'rechaza "%s"',
    (text) => expect(parseHeaderDate(text)).toBeNull(),
  );
});

describe('parseCsv', () => {
  it('distingue el cero de la celda vacía y cuenta lo que descarta', () => {
    const content = csv({ '06:11:00': 100, '06:11:10': '', '06:11:20': 0, '06:11:30': 'abc', '06:11:40': -5, 'fecha rara': 7 });
    expect(parseCsv(content)).toEqual({
      readings: [{ t: T0, v: 100 }, { t: T0 + 20_000, v: 0 }],
      invalidDates: 1,
      invalidValues: 2,
    });
  });

  it('ignora las filas vacías y acepta finales de línea de Windows', () => {
    const content = `\uFEFF${csv({ '06:11:00': 100 }).replace('\n', '\r\n\r\n,,,,\r\n')}\r\n`;
    expect(parseCsv(content).readings).toEqual([{ t: T0, v: 100 }]);
  });

  it.each([
    ['vacío', '', 'no tiene filas de datos'],
    ['sin fechas', 'a,b,c,d,e\n1,2,3,4,5', 'no tiene columnas con fecha'],
    ['de otra métrica', csv({ '06:11:00': 1 }, 'otra'), 'trae una métrica distinta'],
    ['sin lecturas', csv({ '06:11:00': '' }), 'no tiene lecturas válidas'],
  ])('rechaza un archivo %s', (_name, content, message) => expect(() => parseCsv(content)).toThrow(message));
});

describe('buildDataset', () => {
  it('une archivos, quita duplicados y lecturas repetidas, y ordena por hora', () => {
    const first = csv({ '06:11:00': 1, '06:11:10': 2 });
    const { readings, quality } = buildDataset([
      { name: 'c.csv', content: csv({ '06:11:10': 2, '06:11:20': 3 }) },
      { name: 'b.csv', content: first.replace('\n', '\r\n') }, // mismo contenido con otros finales de línea
      { name: 'a.csv', content: first },
    ]);
    expect(readings.map(({ v }) => v)).toEqual([1, 2, 3]);
    expect(quality).toMatchObject({
      files: 3,
      uniqueFiles: 2,
      duplicates: [{ file: 'b.csv', sameAs: 'a.csv' }],
      readings: 3,
      repeatedReadings: 1,
      conflicts: 0,
    });
  });

  it('cuenta los conflictos, omite los archivos dañados y sigue', () => {
    const { readings, quality } = buildDataset([
      { name: 'a.csv', content: csv({ '06:11:00': 1 }) },
      { name: 'b.csv', content: csv({ '06:11:00': 9 }) },
      { name: 'malo.csv', content: 'nada' },
    ]);
    expect(readings).toEqual([{ t: T0, v: 1 }]);
    expect(quality.conflicts).toBe(1);
    expect(quality.skipped).toEqual([{ file: 'malo.csv', reason: 'no tiene filas de datos' }]);
  });

  it('reporta un hueco solo si pasan más de 60 segundos', () => {
    const { quality } = buildDataset([{ name: 'a.csv', content: csv({ '06:11:00': 1, '06:12:00': 1, '06:15:00': 1 }) }]);
    expect(quality.gaps).toEqual([{ from: T0 + 60_000, to: T0 + 240_000, minutes: 3 }]);
  });
});

it('loadDataset explica el problema si la carpeta no existe', () => {
  expect(() => loadDataset('no-existe')).toThrow('No hay archivos CSV en no-existe');
});
