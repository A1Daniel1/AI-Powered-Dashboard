import express from 'express';
import fs from 'node:fs';
import path from 'node:path';
import type { ChatModel } from './chat/model.js';
import { chatRoute } from './chat/route.js';
import { ROOT } from './config.js';
import { errorHandler, notFound } from './http/errors.js';
import { apiRoutes } from './http/routes.js';
import type { MetricsService } from './metrics/service.js';

export function createApp(service: MetricsService, model: ChatModel | null) {
  const app = express();
  app.use(express.json({ limit: '1mb' }));

  app.get('/health', (_req, res) => {
    res.json({ status: 'ok' });
  });

  app.use('/api', apiRoutes(service));
  app.post('/api/chat', chatRoute(service, model));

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
