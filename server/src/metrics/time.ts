// Fechas en hora de Colombia: UTC-5 todo el año, sin horario de verano.

export const MINUTE = 60_000;
export const HOUR = 60 * MINUTE;
export const DAY = 24 * HOUR;
const OFFSET = -5 * HOUR;

const WEEKDAYS = ['domingo', 'lunes', 'martes', 'miércoles', 'jueves', 'viernes', 'sábado'];

const local = (t: number) => new Date(t + OFFSET);

export const localDay = (t: number) => local(t).toISOString().slice(0, 10);
export const localHour = (t: number) => local(t).getUTCHours();
export const weekdayIndex = (t: number) => local(t).getUTCDay(); // 0 = domingo
export const weekdayOf = (t: number) => WEEKDAYS[weekdayIndex(t)];

// Ejemplo: 2026-02-10T15:25:00-05:00
export const toLocalIso = (t: number) => `${local(t).toISOString().slice(0, 19)}-05:00`;

// Inicio del día AAAA-MM-DD, o null si la fecha no existe (por ejemplo, 2026-02-30).
export function dayStart(day: string): number | null {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(day)) return null;
  const t = Date.parse(`${day}T00:00:00-05:00`);
  return Number.isNaN(t) || localDay(t) !== day ? null : t;
}
