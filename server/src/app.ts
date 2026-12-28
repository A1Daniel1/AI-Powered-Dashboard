import express from 'express';
import fs from 'node:fs';
import path from 'node:path';
import { ROOT } from './config.js';
import { errorHandler, notFound } from './http/errors.js';
import { apiRoutes } from './http/routes.js';
import type { MetricsService } from './metrics/service.js';

export function createApp(service: MetricsService) {
  const app = express();
  app.use(express.json({ limit: '1mb' }));

  app.get('/health', (_req, res) => {
    res.json({ status: 'ok' });
  });

  app.use('/api', apiRoutes(service));

  // Si la web está compilada, este mismo servidor la entrega.
  const web = path.join(ROOT, 'web', 'dist');
  if (fs.existsSync(web)) {
    app.use(express.static(web));
    app.get(/^(?!\/api(\/|$)).*/, (_req, res) => res.sendFile('index.html', { root: web }));
  }

  app.use(notFound);
  app.use(errorHandler);
  return app;
}
