import { CartesianGrid, Line, LineChart, ReferenceArea, ResponsiveContainer, Tooltip, XAxis, YAxis } from 'recharts';
import { dateTime, dayOf, integer, millions, shortDay, time } from './format';
import type { Outage, Outages, Series } from './types';

const HOUR = 3_600_000;
const DAY = 24 * HOUR;
const COLOMBIA_OFFSET = 5 * HOUR; // medianoche en Colombia = 05:00 UTC

const axis = { tick: { fontSize: 12, fill: 'var(--muted)' }, tickLine: false, axisLine: { stroke: 'var(--border)' } };
const line = { type: 'linear' as const, strokeWidth: 2, dot: false, isAnimationActive: false };
const yAxis = <YAxis {...axis} axisLine={false} width={48} tickFormatter={(v: number) => (v === 0 ? '0' : millions(v))} domain={[0, 'auto']} />;
const grid = <CartesianGrid vertical={false} stroke="var(--grid)" />;

type SeriesChartProps = { series: Series; outages: Outages };

export function SeriesChart({ series, outages }: SeriesChartProps) {
  const data = series.points.map(({ t, avg }) => ({ t: Date.parse(t), avg }));
  const from = data[0].t;
  const to = data[data.length - 1].t;
  const longRange = to - from > 2 * DAY;
  const step = longRange ? DAY : 3 * HOUR;
  const ticks: number[] = [];
  const origin = COLOMBIA_OFFSET + (longRange ? DAY / 2 : 0); // en rangos largos, el nombre del día va al mediodía
  for (let t = Math.ceil((from - origin) / step) * step + origin; t <= to; t += step) ticks.push(t);

  // Una caída de minutos sería invisible en 11 días: se dibuja con un ancho mínimo.
  const minWidth = (to - from) * 0.005;
  const area = (outage: Outage, color: string, opacity: number) => {
    const start = Date.parse(outage.start);
    const end = Math.max(Date.parse(outage.end), start + minWidth);
    if (start > to || end < from) return null;
    return <ReferenceArea key={outage.start} x1={Math.max(start, from)} x2={Math.min(end, to)} fill={color} fillOpacity={opacity} strokeOpacity={0} />;
  };

  return (
    <>
      <div className="chart" role="img" aria-label="Tiendas visibles en el tiempo, con las caídas marcadas. El detalle está en la tabla de caídas.">
        <ResponsiveContainer width="100%" height="100%">
          <LineChart data={data} margin={{ top: 8, right: 12, bottom: 0, left: 0 }}>
            {grid}
            <XAxis {...axis} dataKey="t" type="number" scale="time" domain={[from, to]} ticks={ticks} minTickGap={16}
              tickFormatter={(t: number) => (longRange ? shortDay(new Date(t - COLOMBIA_OFFSET).toISOString().slice(0, 10)) : time(t))} />
            {yAxis}
            {outages.nightlyClosures.map((o) => area(o, 'var(--closure)', 0.3))}
            {outages.outages.map((o) => area(o, 'var(--outage)', 0.35))}
            <Tooltip isAnimationActive={false} labelFormatter={(t) => dateTime(Number(t))} formatter={(v) => [integer(Number(v)), 'Tiendas visibles']} />
            <Line {...line} dataKey="avg" stroke="var(--series-1)" />
          </LineChart>
        </ResponsiveContainer>
      </div>
      <ul className="legend">
        <li><i className="swatch" style={{ background: 'var(--outage)' }} />Caída</li>
        <li><i className="swatch" style={{ background: 'var(--closure)' }} />Cierre nocturno (patrón diario)</li>
        <li>Los cortes de la línea son periodos sin datos</li>
      </ul>
    </>
  );
}

type DayChartProps = { a: { day: string; series: Series }; b: { day: string; series: Series } };

export function DayChart({ a, b }: DayChartProps) {
  // Une los dos días por minuto del día para superponerlos.
  const byMinute = new Map<number, { minute: number; a?: number | null; b?: number | null }>();
  for (const [key, { series }] of [['a', a], ['b', b]] as const) {
    for (const { t, avg } of series.points) {
      if (dayOf(t) !== (key === 'a' ? a.day : b.day)) continue;
      const minute = Number(t.slice(11, 13)) * 60 + Number(t.slice(14, 16));
      byMinute.set(minute, { ...byMinute.get(minute), minute, [key]: avg });
    }
  }
  // Un minuto que falta en un día no debe cortar la línea del otro, pero sí la propia: se completa con null.
  const data = [...byMinute.values()].sort((x, y) => x.minute - y.minute).map((row) => ({ minute: row.minute, a: row.a ?? null, b: row.b ?? null }));
  const clock = (minute: number) => time(`2026-01-01T${String(Math.floor(minute / 60)).padStart(2, '0')}:${String(minute % 60).padStart(2, '0')}:00-05:00`);

  return (
    <>
      <div className="chart" role="img" aria-label={`Tiendas visibles por hora: ${shortDay(a.day)} y ${shortDay(b.day)}.`}>
        <ResponsiveContainer width="100%" height="100%">
          <LineChart data={data} margin={{ top: 8, right: 12, bottom: 0, left: 0 }}>
            {grid}
            <XAxis {...axis} dataKey="minute" type="number" domain={[0, 1440]} ticks={[0, 180, 360, 540, 720, 900, 1080, 1260]} minTickGap={16} tickFormatter={clock} />
            {yAxis}
            <Tooltip isAnimationActive={false} labelFormatter={(m) => clock(Number(m))} formatter={(v, name) => [integer(Number(v)), name]} />
            <Line {...line} dataKey="a" name={shortDay(a.day)} stroke="var(--series-1)" />
            <Line {...line} dataKey="b" name={shortDay(b.day)} stroke="var(--series-2)" />
          </LineChart>
        </ResponsiveContainer>
      </div>
      <ul className="legend">
        <li><i className="stroke" style={{ background: 'var(--series-1)' }} />{shortDay(a.day)}</li>
        <li><i className="stroke" style={{ background: 'var(--series-2)' }} />{shortDay(b.day)}</li>
      </ul>
    </>
  );
}
