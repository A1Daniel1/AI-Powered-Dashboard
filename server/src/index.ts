import { createApp } from './app.js';
import { config, DATA_DIR } from './config.js';
import { loadDataset } from './data/load.js';
import { createMetricsService } from './metrics/service.js';

const dataset = loadDataset(DATA_DIR);
const { files, uniqueFiles, duplicates, skipped, readings } = dataset.quality;
console.log(`Datos: ${readings} lecturas de ${uniqueFiles} archivos (${files} en total, ${duplicates.length} duplicados, ${skipped.length} omitidos)`);
for (const { file, reason } of skipped) console.warn(`Se omitió ${file}: ${reason}`);

createApp(createMetricsService(dataset)).listen(config.port, (error) => {
  if (error) {
    console.error(`No se pudo iniciar en el puerto ${config.port}: ${error.message}`);
    process.exit(1);
  }
  console.log(`API en http://localhost:${config.port}`);
});
