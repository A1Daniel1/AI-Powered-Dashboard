import { useState, type ReactNode } from 'react';
import { DayChart, SeriesChart } from './charts';
import { dateTime, dayOf, fullDay, integer, millions, percent, shortDay } from './format';
import type { Comparison, DaySummary, Metrics, Outages, Series } from './types';
import { useApi } from './useApi';

const SEVERITY = { critica: 'Crítica', alta: 'Alta', media: 'Media' };
const rangeQuery = (day: string | null) => (day ? `?from=${day}&to=${day}` : '');

export function Dashboard() {
  const [day, setDay] = useState<string | null>(null);
  const days = useApi<{ days: DaySummary[] }>('/api/days');
  const allOutages = useApi<Outages>('/api/outages');
  const metrics = useApi<Metrics>(`/api/metrics${rangeQuery(day)}`);
  const series = useApi<Series>(`/api/series${rangeQuery(day)}`);

  const error = days.error ?? allOutages.error ?? metrics.error ?? series.error;
  if (error) return <p className="notice" role="alert">No se pudieron cargar los datos: {error}</p>;
  if (!days.data || !allOutages.data || !metrics.data || !series.data) return <p className="notice" role="status">Cargando datos…</p>;

  const { summary, quality } = metrics.data;
  const outages = allOutages.data;
  const outageDays = new Set(outages.outages.map(({ start }) => dayOf(start)));
  const shown = outages.outages.filter(({ start }) => !day || dayOf(start) === day);
  const loading = metrics.loading || series.loading;

  return (
    <div className="dashboard" aria-busy={loading}>
      <nav className="chips" aria-label="Filtrar por día">
        <button type="button" aria-pressed={day === null} onClick={() => setDay(null)}>Todos</button>
        {days.data.days.map((d) => (
          <button key={d.day} type="button" aria-pressed={day === d.day} onClick={() => setDay(d.day)}
            title={outageDays.has(d.day) ? 'Tuvo una caída' : undefined}>
            {shortDay(d.day)}
            {outageDays.has(d.day) && <i className="dot"><span className="sr-only">, con caída</span></i>}
          </button>
        ))}
      </nav>

      <div className={loading ? 'content loading' : 'content'}>
        <section className="tiles" aria-label="Indicadores">
          <Tile label="Promedio de tiendas visibles" value={millions(summary.avg)} detail={integer(summary.avg)} />
          <Tile label="Máximo" value={millions(summary.max.value)} detail={dateTime(summary.max.at)} />
          <Tile label="Caídas" value={String(summary.outages)} detail={`${count(summary.nightlyClosures, 'cierre nocturno', 'cierres nocturnos')} aparte`} />
          <Tile label="Cobertura de los datos" value={percent(summary.coveragePct)} detail={`${integer(summary.readings)} lecturas`} />
        </section>

        <section className="card">
          <h2>{day ? `Tiendas visibles, ${fullDay(day)}` : 'Tiendas visibles, 1 al 11 de febrero'}</h2>
          <SeriesChart series={series.data} outages={outages} />
        </section>

        <section className="card">
          <h2>Caídas</h2>
          <p className="muted">Bajas de golpe de 15 % o más. El cierre de cada noche no cuenta como falla.</p>
          {shown.length === 0 ? <p>No hubo caídas este día.</p> : (
            <div className="scroll">
              <table>
                <thead><tr><th>Inicio</th><th className="num">Duración</th><th className="num">Caída</th><th className="num">Tiendas menos</th><th>Severidad</th></tr></thead>
                <tbody>
                  {shown.map((o) => (
                    <tr key={o.start}>
                      <td><button type="button" className="link" onClick={() => setDay(dayOf(o.start))}>{dateTime(o.start)}</button></td>
                      <td className="num">{o.minutes} min</td>
                      <td className="num">{percent(o.dropPct)}</td>
                      <td className="num">{integer(o.level - o.min)}</td>
                      <td><span className={`badge ${o.severity}`}>{SEVERITY[o.severity]}</span></td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </section>
      </div>

      <CompareDays days={days.data.days} />

      <p className="muted">
        Fuente: {quality.files} archivos CSV del monitor ({quality.duplicates.length} duplicados descartados), con {quality.gaps.length} periodos sin datos. Horas de Colombia.
      </p>
    </div>
  );
}

const count = (n: number, one: string, many: string) => `${n} ${n === 1 ? one : many}`;

function Tile({ label, value, detail }: { label: string; value: string; detail: ReactNode }) {
  return (
    <div className="card tile">
      <span className="muted">{label}</span>
      <strong>{value}</strong>
      <span className="muted">{detail}</span>
    </div>
  );
}

function CompareDays({ days }: { days: DaySummary[] }) {
  const [a, setA] = useState('2026-02-09');
  const [b, setB] = useState('2026-02-10');
  const result = useApi<{ comparison: Comparison }>(`/api/days?compare=${a},${b}`);
  const seriesA = useApi<Series>(`/api/series${rangeQuery(a)}`);
  const seriesB = useApi<Series>(`/api/series${rangeQuery(b)}`);

  const error = result.error ?? seriesA.error ?? seriesB.error;
  const loading = result.loading || seriesA.loading || seriesB.loading;
  const comparison = result.data?.comparison;

  return (
    <section className="card">
      <h2>Día contra día</h2>
      <div className="selects">
        <DaySelect label="Comparar" value={b} exclude={a} days={days} onChange={setB} />
        <DaySelect label="con" value={a} exclude={b} days={days} onChange={setA} />
      </div>
      {error && <p role="alert">{error}</p>}
      {!error && !loading && comparison && seriesA.data && seriesB.data && (
        <>
          <p>
            El {fullDay(b)} tuvo en promedio <strong>{describeDiff(comparison)}</strong> que el {fullDay(a)}{' '}
            <span className="muted">({integer(comparison.b.avg)} contra {integer(comparison.a.avg)}, en los {integer(comparison.commonMinutes)} minutos que ambos tienen)</span>
          </p>
          <DayChart a={{ day: a, series: seriesA.data }} b={{ day: b, series: seriesB.data }} />
        </>
      )}
      {!error && loading && <p className="chart muted" role="status">Cargando comparación…</p>}
    </section>
  );
}

function describeDiff({ diff, diffPct }: Comparison) {
  if (diffPct === 0) return 'prácticamente las mismas tiendas visibles';
  const size = diffPct === null ? integer(Math.abs(diff)) : percent(Math.abs(diffPct));
  return `${size} ${diff > 0 ? 'más' : 'menos'} tiendas visibles`;
}

type DaySelectProps = { label: string; value: string; exclude: string; days: DaySummary[]; onChange: (day: string) => void };

function DaySelect({ label, value, exclude, days, onChange }: DaySelectProps) {
  return (
    <label>
      {label}
      <select value={value} onChange={(e) => onChange(e.target.value)}>
        {days.map(({ day }) => <option key={day} value={day} disabled={day === exclude}>{fullDay(day)}</option>)}
      </select>
    </label>
  );
}
