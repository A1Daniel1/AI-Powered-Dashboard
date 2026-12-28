// Todo se muestra en hora de Colombia, sin importar la zona del navegador.
const timeZone = 'America/Bogota';
const formatter = (options: Intl.DateTimeFormatOptions) => {
  const format = new Intl.DateTimeFormat('es-CO', { timeZone, ...options });
  return (value: string | number) => format.format(new Date(value));
};

export const time = formatter({ hour: 'numeric', minute: '2-digit' });
export const dateTime = formatter({ weekday: 'short', day: 'numeric', month: 'short', hour: 'numeric', minute: '2-digit' });
const weekdayDay = formatter({ weekday: 'short', day: 'numeric' });
const longDay = formatter({ weekday: 'long', day: 'numeric', month: 'long' });

const noon = (day: string) => `${day}T12:00:00-05:00`;
export const shortDay = (day: string) => weekdayDay(noon(day));
export const fullDay = (day: string) => longDay(noon(day)).replace(',', '');
export const dayOf = (iso: string) => iso.slice(0, 10); // el API ya responde en hora de Colombia

const decimal = new Intl.NumberFormat('es-CO', { maximumFractionDigits: 1 });
export const integer = (value: number) => Math.round(value).toLocaleString('es-CO');
export const millions = (value: number) => `${decimal.format(value / 1e6)} M`;
export const percent = (value: number) => `${decimal.format(value)}\u00a0%`;
