import { describe, expect, it } from 'vitest';
import { detectIncidents } from '../src/metrics/incidents.js';
import { at, flat, series } from './helpers.js';

describe('detectIncidents', () => {
  it('detecta una caída con inicio, duración, porcentaje y severidad', () => {
    const incidents = detectIncidents(series('2026-02-10T15:00', [...flat(1000, 30), ...flat(300, 5), ...flat(1000, 5)]));
    expect(incidents).toEqual([
      {
        start: at('2026-02-10T15:30'),
        end: at('2026-02-10T15:35'),
        minutes: 5,
        level: 1000,
        min: 300,
        dropPct: 70,
        severity: 'critica',
        kind: 'caida',
      },
    ]);
  });

  describe('el porcentaje reportado también debe llegar al umbral', () => {
    // Niveles reales del 9 de febrero, 8:40 p. m.: 15,04 % bajo la mediana de 30 minutos,
    // pero 13,8 % entre el nivel de los 3 minutos previos y el punto más bajo.
    const february9 = series('2026-02-09T20:10', [
      ...flat(4_233_197, 27),
      ...flat(4_064_626, 3),
      [3_504_370, 3_688_700],
      ...flat(4_064_626, 5),
    ]);

    it('descarta el caso del 9 de febrero con el umbral de 15 %', () => {
      expect(detectIncidents(february9)).toEqual([]);
    });

    it('lo cuenta si el umbral baja a 13 %', () => {
      expect(detectIncidents(february9, 13)).toMatchObject([
        { start: at('2026-02-09T20:40'), minutes: 1, dropPct: 13.8, kind: 'caida' },
      ]);
    });

    it('cuenta la caída cuyo porcentaje reportado es exactamente el umbral', () => {
      const exact = series('2026-02-09T20:10', [...flat(1050, 27), ...flat(1000, 3), 850, ...flat(1000, 5)]);
      expect(detectIncidents(exact)).toMatchObject([{ dropPct: 15 }]);
    });
  });

  describe('une los tramos de una misma caída', () => {
    const twoStretches = (recovered: number) =>
      series('2026-02-10T15:00', [...flat(1000, 30), ...flat(600, 5), ...flat(1000, recovered), ...flat(300, 5), ...flat(1000, 40)]);

    it('si los separan 3 minutos, es una sola caída con el punto más bajo de ambos', () => {
      expect(detectIncidents(twoStretches(3))).toMatchObject([
        { start: at('2026-02-10T15:30'), end: at('2026-02-10T15:43'), minutes: 13, min: 300, dropPct: 70 },
      ]);
    });

    it('si los separan 4 minutos, son dos caídas', () => {
      expect(detectIncidents(twoStretches(4))).toMatchObject([{ dropPct: 40 }, { dropPct: 70 }]);
    });
  });

  it('separa el cierre que se repite cada noche de una caída aislada', () => {
    const days = ['01', '02', '03', '04'];
    const readings = days.flatMap((day) => [
      ...(day === '03' ? series('2026-02-03T15:00', [...flat(1000, 30), ...flat(500, 5), ...flat(1000, 5)]) : []),
      ...series(`2026-02-${day}T22:33`, [...flat(1000, 30), ...flat(5, 30)]),
    ]);
    const incidents = detectIncidents(readings);
    expect(incidents.filter((i) => i.kind === 'cierre_nocturno')).toHaveLength(4);
    expect(incidents.filter((i) => i.kind === 'caida')).toMatchObject([{ start: at('2026-02-03T15:30'), dropPct: 50 }]);
  });

  it('no marca como caída el cambio de nivel después de un hueco', () => {
    const readings = [...series('2026-02-08T18:00', flat(1000, 30)), ...series('2026-02-08T19:30', flat(400, 30))];
    expect(detectIncidents(readings)).toEqual([]);
  });

  it('no marca como caída una bajada gradual', () => {
    const readings = series('2026-02-08T20:00', Array.from({ length: 90 }, (_, i) => 1000 * 0.98 ** i));
    expect(detectIncidents(readings)).toEqual([]);
  });
});
