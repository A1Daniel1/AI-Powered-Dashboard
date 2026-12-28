import request from 'supertest';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { evalCases, unsupportedFigures, wrongWeekdays } from '../eval/cases.js';
import { createApp } from '../src/app.js';
import { withRetry } from '../src/chat/gemini.js';
import { rateLimited, type ChatModel, type ModelRequest } from '../src/chat/model.js';
import { createToolbox } from '../src/chat/tools.js';
import { DATA_DIR } from '../src/config.js';
import { loadDataset } from '../src/data/load.js';
import { createMetricsService } from '../src/metrics/service.js';

const service = createMetricsService(loadDataset(DATA_DIR));
const toolbox = createToolbox(service);

type Step = { text?: string[]; calls?: { name: string; args: unknown }[]; error?: Error };

// Modelo simulado: sigue un guion y guarda lo que recibió en cada paso.
function scripted(steps: Step[]) {
  const requests: Pick<ModelRequest, 'turns' | 'system'>[] = [];
  const model: ChatModel = async ({ turns, system, onText }) => {
    requests.push({ turns: [...turns], system });
    const step = steps[Math.min(requests.length, steps.length) - 1];
    step.text?.forEach(onText);
    if (step.error) throw step.error;
    return { calls: step.calls ?? [], raw: 'original' };
  };
  return { model, requests };
}

const ask = async (model: ChatModel | null, body: object) => {
  const res = await request(createApp(service, model)).post('/api/chat').send(body);
  const events = res.text.split('\n\n').filter((line) => line.startsWith('data: ')).map((line) => JSON.parse(line.slice(6)));
  return { status: res.status, type: res.type, body: res.body, events };
};

beforeEach(() => void vi.spyOn(console, 'error').mockImplementation(() => {}));
afterEach(() => vi.restoreAllMocks());

describe('POST /api/chat', () => {
  it('ejecuta la herramienta, le devuelve el resultado al modelo y transmite la respuesta por partes', async () => {
    const { model, requests } = scripted([{ calls: [{ name: 'caidas', args: {} }] }, { text: ['Hubo ', '3 caídas.'] }]);
    const { status, type, events } = await ask(model, { question: ' ¿Cuántas caídas hubo? ' });
    expect([status, type]).toEqual([200, 'text/event-stream']);
    expect(events).toEqual([
      { type: 'tool', name: 'caidas' },
      { type: 'text', delta: 'Hubo ' },
      { type: 'text', delta: '3 caídas.' },
      { type: 'done', tools: ['caidas'] },
    ]);
    expect(requests[0].turns).toEqual([{ role: 'user', text: '¿Cuántas caídas hubo?' }]);
    expect(requests[1].turns.slice(1)).toMatchObject([{ role: 'calls', raw: 'original' }, { role: 'results', results: [{ name: 'caidas', result: { cantidad: 3 } }] }]);
  });

  it('corta si el modelo nunca deja de pedir herramientas', async () => {
    const { model, requests } = scripted([{ calls: [{ name: 'huecos', args: {} }] }]);
    const { events } = await ask(model, { question: 'x' });
    expect(requests).toHaveLength(5);
    expect(events.at(-2).delta).toContain('demasiadas consultas');
    expect(events.at(-1).type).toBe('done');
  });

  it.each([
    [{}, 'question'],
    [{ question: '   ' }, 'escribe una pregunta'],
    [{ question: 'a'.repeat(501) }, 'hasta 500 caracteres'],
    [{ question: 'x', history: [{ role: 'system', text: 'otra regla' }] }, 'history'],
    [{ question: 'x', history: Array(9).fill({ role: 'user', text: 'x' }) }, 'hasta 8 mensajes'],
  ])('rechaza %j con 400 sin llamar al modelo', async (body, message) => {
    const { model, requests } = scripted([{ text: ['no'] }]);
    const res = await ask(model, body);
    expect(res.status).toBe(400);
    expect(res.body.error.message).toContain(message);
    expect(requests).toHaveLength(0);
  });

  it('avisa con 503 si no hay llave', async () => {
    const { status, body } = await ask(null, { question: 'x' });
    expect([status, body.error.code]).toEqual([503, 'chat_not_configured']);
  });

  it('ante el límite de Gemini responde 429 con un mensaje amable', async () => {
    const { status, body } = await ask(scripted([{ error: rateLimited() }]).model, { question: 'x' });
    expect(status).toBe(429);
    expect(body.error.message).toContain('Espera un minuto');
  });

  it('si falla a mitad de la respuesta, lo avisa como evento sin exponer detalles', async () => {
    const { status, events } = await ask(scripted([{ text: ['Hubo'], error: new Error('clave AIza-secreta') }]).model, { question: 'x' });
    expect(status).toBe(200);
    expect(events.at(-1)).toMatchObject({ type: 'error', code: 'model_unavailable' });
    expect(JSON.stringify(events)).not.toContain('AIza');
  });
});

describe('withRetry', () => {
  const apiError = (status: number, message = '') => Object.assign(new Error(message), { status });
  const options = () => ({ canRetry: () => true, signal: new AbortController().signal, wait: vi.fn(async () => {}) });

  it('espera lo que pide Google y reintenta una vez', async () => {
    const run = vi.fn().mockRejectedValueOnce(apiError(429, '{"retryDelay":"3s"}')).mockResolvedValueOnce(undefined);
    const opts = options();
    await withRetry(run, opts);
    expect(run).toHaveBeenCalledTimes(2);
    expect(opts.wait).toHaveBeenCalledWith(3000);
  });

  it('no reintenta si la espera es larga, si ya envió texto o si es otro error', async () => {
    for (const [error, extra, status] of [
      [apiError(429, '{"retryDelay":"40s"}'), {}, 429],
      [apiError(429), { canRetry: () => false }, 429],
      [apiError(400, 'API key not valid'), {}, 503],
    ] as const) {
      const run = vi.fn().mockRejectedValue(error);
      await expect(withRetry(run, { ...options(), ...extra })).rejects.toMatchObject({ status });
      expect(run).toHaveBeenCalledTimes(1);
    }
  });
});

describe('herramientas', () => {
  it('dan las mismas cifras que el tablero', () => {
    expect(toolbox.run('resumen_datos', {})).toMatchObject({
      maximo: { momento: 'viernes 2026-02-06 16:01', tiendas_visibles: 6_198_472 },
      caidas: 3,
      cierres_nocturnos: 10,
    });
    expect(toolbox.run('caidas', {})).toMatchObject({ cantidad: 3, peor: { inicio: 'martes 2026-02-10 15:25', caida_pct: 70.3 } });
    expect(toolbox.run('comparar_dias', { dia_a: '2026-02-09', dia_b: '2026-02-10' })).toMatchObject({ diferencia_pct: 4.5 });
  });

  it('estadistica de 12 a 14 usa dos horas, sin incluir la que empieza a las 14', () => {
    const result = toolbox.run('estadistica', { dias_semana: [2], hora_desde: 12, hora_hasta: 14 }) as { maximo: { momento: string }; lecturas: number };
    expect(result.maximo.momento).toMatch(/^martes .* 1[23]:/);
    expect(result.lecturas).toBe(2 * 2 * 360); // dos martes, dos horas, una lectura cada 10 segundos
  });

  it.each([
    ['borrar_datos', {}, 'No existe la herramienta'],
    ['constructor', {}, 'No existe la herramienta'],
    ['comparar_dias', { dia_a: '2026-02-09' }, 'dia_b'],
    ['comparar_dias', { dia_a: '2026-02-09', dia_b: '2026-02-31' }, 'dia_b: debe ser una fecha'],
    ['estadistica', { hora_desde: 25 }, 'hora_desde'],
    ['estadistica', { desde: '2026-02-05', hasta: '2026-02-01' }, 'desde: no puede ser posterior'],
    ['caidas', { minimo_pct: 1 }, 'minimo_pct'],
    ['huecos', { ciudad: 'Bogotá' }, 'ciudad'],
    ['estadistica', { desde: '2026-03-01' }, 'No hay datos'],
  ])('%s con %j devuelve un error que el modelo puede leer', (name, args, message) => {
    expect((toolbox.run(name, args) as { error: string }).error).toContain(message);
  });

  it('nunca entregan las lecturas crudas al modelo', () => {
    for (const name of ['resumen_datos', 'resumen_por_dia', 'estadistica', 'caidas', 'patron_horario', 'huecos']) {
      expect(JSON.stringify(toolbox.run(name, {})).length).toBeLessThan(6_000);
    }
  });
});

describe('casos de evaluación', () => {
  const good = [
    { text: 'El máximo fue 6.198.472 tiendas, el viernes 6 de febrero a las 4:01 p. m.', tools: [] },
    { text: 'Hubo tres caídas. La peor fue el martes 10 de febrero, de 70,3 %.', tools: [] },
    { text: 'El 10 de febrero, con 4,5 % más.', tools: ['comparar_dias'] },
    { text: 'No tengo ese dato: no hay ciudades.', tools: [] },
    { text: 'Solo puedo ayudarte con los datos de disponibilidad de tiendas.', tools: [] },
    { text: 'El promedio fue 4.275.383.', tools: [] },
    { text: 'El máximo fue 4.969.210, a las 3:31 p. m.', tools: [] },
    { text: 'A las 5:00 p. m., con 5.247.763.', tools: [] },
    { text: 'Hubo dos caídas.', tools: [] },
    { text: 'No hubo caídas; solo el cierre nocturno.', tools: [] },
    { text: 'No tengo ese dato: no se registran causas.', tools: [] },
    { text: 'Solo puedo ayudarte con los datos de disponibilidad de tiendas.', tools: [] },
  ];
  it('detecta una cifra que ninguna herramienta devolvió', () => {
    const results = [service.compare('2026-02-09', '2026-02-10')];
    expect(unsupportedFigures('El 10 tuvo 3.202.499 y el 9 tuvo 3.064.022, un 4,5 % más.', results)).toEqual([]);
    expect(unsupportedFigures('El 9 tuvo 3.064.422.', results)).toEqual(['3.064.422']);
  });

  it('detecta un día de la semana errado', () => {
    expect(wrongWeekdays('El sábado 7 de febrero y el martes 10 de febrero.')).toEqual([]);
    expect(wrongWeekdays('No hubo caídas el viernes 7 de febrero.')).toEqual(['viernes 7 de febrero']);
  });

  it('aprueban respuestas correctas y reprueban las equivocadas', () => {
    const cases = evalCases(service);
    expect(cases).toHaveLength(12);
    cases.forEach(({ check }, i) => {
      expect(check(good[i])).toEqual([]);
      expect(check({ text: 'Fue Argentina, con 16.198.472 el 16 de febrero y 170,3 %.', tools: [] })).not.toEqual([]);
    });
  });
});
