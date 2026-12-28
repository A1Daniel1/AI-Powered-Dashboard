import type { Reading } from '../metrics/minutes.js';
import { MINUTE } from '../metrics/time.js';

// Cada CSV es ancho: 4 columnas descriptivas y luego una columna por lectura.
//   Plot name,metric (sf_metric),Value Prefix,Value Suffix,Sun Feb 01 2026 06:11:20 GMT-0500 (...),...
//   NOW,synthetic_monitoring_visible_stores,,,42558,...

const METRIC = 'synthetic_monitoring_visible_stores';
const FIRST_READING_COLUMN = 4;
const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];

export type ParsedFile = {
  readings: Reading[];
  invalidDates: number; // columnas con fecha ilegible
  invalidValues: number; // celdas con texto o números negativos
};

// Formato estricto en vez de Date.parse, que acepta fechas distintas según el motor.
export function parseHeaderDate(text: string): number | null {
  const match = /^\w{3} (\w{3}) (\d{2}) (\d{4}) (\d{2}):(\d{2}):(\d{2}) GMT([+-])(\d{2})(\d{2})(?: \(.*\))?$/.exec(text.trim());
  if (!match) return null;
  const month = MONTHS.indexOf(match[1]);
  const [day, year, hour, minute, second] = match.slice(2, 7).map(Number);
  const local = Date.UTC(year, month, day, hour, minute, second);
  const date = new Date(local);
  // Date.UTC convierte "Feb 30" en marzo: si algo cambió, la fecha no existe.
  const exists = month >= 0 && date.getUTCMonth() === month && date.getUTCDate() === day && date.getUTCHours() === hour;
  if (!exists || minute > 59 || second > 59) return null;
  const offset = (match[7] === '-' ? -1 : 1) * (Number(match[8]) * 60 + Number(match[9])) * MINUTE;
  return local - offset;
}

// Lanza un error si el archivo no sirve; los valores sueltos inválidos se descartan y se cuentan.
export function parseCsv(content: string): ParsedFile {
  if (content.includes('"')) throw new Error('usa comillas, un formato que no esperamos');
  const rows = content
    .replace(/^\uFEFF/, '')
    .split(/\r?\n/)
    .map((line) => line.split(','))
    .filter((cells) => cells.some((cell) => cell.trim() !== ''));
  if (rows.length < 2) throw new Error('no tiene filas de datos');

  const [header, ...dataRows] = rows;
  const dates = header.slice(FIRST_READING_COLUMN).map(parseHeaderDate);
  if (!dates.some((t) => t !== null)) throw new Error('no tiene columnas con fecha');

  const result: ParsedFile = { readings: [], invalidDates: dates.filter((t) => t === null).length, invalidValues: 0 };
  for (const row of dataRows) {
    if (row[1]?.trim() !== METRIC) throw new Error(`trae una métrica distinta de ${METRIC}`);
    dates.forEach((t, i) => {
      const cell = row[FIRST_READING_COLUMN + i]?.trim() ?? '';
      if (t === null || cell === '') return; // celda vacía: sin lectura, no cero
      const v = Number(cell);
      if (Number.isFinite(v) && v >= 0) result.readings.push({ t, v });
      else result.invalidValues += 1;
    });
  }
  if (result.readings.length === 0) throw new Error('no tiene lecturas válidas');
  return result;
}
