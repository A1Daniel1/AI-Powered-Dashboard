import { createApp } from './app.js';
import { DATA_DIR } from './config.js';
import { loadDataset } from './data/load.js';
import { createMetricsService } from './metrics/service.js';

// Carga los datos y arma la app. Lo usan el servidor local (index.ts) y la función de Vercel (api/index.js).
export function bootstrap() {
  const dataset = loadDataset(DATA_DIR);
  const { files, uniqueFiles, duplicates, skipped, readings } = dataset.quality;
  console.log(`Datos: ${readings} lecturas de ${uniqueFiles} archivos (${files} en total, ${duplicates.length} duplicados, ${skipped.length} omitidos)`);
  for (const { file, reason } of skipped) console.warn(`Se omitió ${file}: ${reason}`);
  return createApp(createMetricsService(dataset));
}
