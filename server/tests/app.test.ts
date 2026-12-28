import express from 'express';
import request from 'supertest';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { z } from 'zod';
import { createApp } from '../src/app.js';
import { errorHandler, HttpError } from '../src/http/errors.js';
import { createMetricsService } from '../src/metrics/service.js';
import { buildDataset } from '../src/data/dataset.js';
import { csv } from './helpers.js';

const testApp = () => createApp(createMetricsService(buildDataset([{ name: 'a.csv', content: csv({ '06:11:00': 1 }) }])), null);

afterEach(() => vi.restoreAllMocks());

describe('app', () => {
  it('GET /health responde ok', async () => {
    const res = await request(testApp()).get('/health');
    expect(res.status).toBe(200);
    expect(res.body).toEqual({ status: 'ok' });
  });

  it('responde 404 en JSON si la ruta del API no existe', async () => {
    const res = await request(testApp()).get('/api/no-existe');
    expect(res.status).toBe(404);
    expect(res.body.error.code).toBe('not_found');
  });

  it('responde 400 si el cuerpo no es JSON válido', async () => {
    const res = await request(testApp()).post('/api/x').type('json').send('{mal');
    expect(res.status).toBe(400);
    expect(res.body.error.code).toBe('invalid_json');
  });
});

describe('errorHandler', () => {
  const appThatThrows = (error: Error) => {
    const app = express();
    app.get('/', async () => {
      throw error;
    });
    return app.use(errorHandler);
  };

  it('respeta el estado y el mensaje de HttpError', async () => {
    const res = await request(appThatThrows(new HttpError(409, 'conflict', 'Ya existe'))).get('/');
    expect(res.status).toBe(409);
    expect(res.body).toEqual({ error: { code: 'conflict', message: 'Ya existe' } });
  });

  it('un error de validación de zod da 400 e indica el campo', async () => {
    const { error } = z.object({ desde: z.string() }).safeParse({});
    const res = await request(appThatThrows(error!)).get('/');
    expect(res.status).toBe(400);
    expect(res.body.error.code).toBe('validation');
    expect(res.body.error.message).toMatch(/^desde: /);
  });

  it('un error inesperado da 500 sin exponer detalles', async () => {
    const log = vi.spyOn(console, 'error').mockImplementation(() => {});
    const res = await request(appThatThrows(new Error('dato secreto'))).get('/');
    expect(res.status).toBe(500);
    expect(res.text).not.toContain('dato secreto');
    expect(log).toHaveBeenCalledOnce();
  });
});
